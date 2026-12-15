import { createServerFn } from "@tanstack/react-start";
import { bracoCobravel } from "@/lib/braco-cobravel";
import { getRequestHeader } from "@tanstack/react-start/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { asaas } from "@/lib/asaas";
import { ErroGateway, type DadosCartao, type TitularCartao } from "@/lib/gateway-cartao";
import { BUMPS, ehItemBump, valorComItem, valorComMusicaExtra, type ItemBump } from "@/lib/bump";
import { EXP_NATAL_PACOTE, aceitaMusicaExtra } from "@/lib/natal-pacote";
import { centavosComCupom, codigoAplicado } from "@/lib/cupom";
import { emailPlausivel, semPontoNoFim } from "@/lib/email-limpo";
import { musicaDoQuiz, refazerSeFaltou, mandarEmailDeEntrega } from "../../api/lib/entrega";
import { liberarItensDoBump } from "../../api/lib/creditar-upsell";
import { venderNoTiktok } from "../../api/lib/tiktok-eventos";
import { ttclidDaVenda } from "@/lib/clique-recente";
import { conviteDaCompra } from "@/lib/indicacao-db";
import { descontoDoConvite } from "@/lib/indicacao";
import { outroPagamentoDoQuiz } from "@/lib/asaas-regras";
import { avisarDonos } from "@/lib/avisar-donos";
import { marcarSeVeioDeEmail } from "@/lib/toque-email.server";
import { descricaoCobrancaMusica } from "@/lib/descricao-cobranca";

// A COBRANÇA NO CARTÃO, transparente.
//
// ── POR QUE ESTE ARQUIVO EXISTE SEPARADO DO `criar-pix` ──────────
//
// Os dois cobram, mas não são a mesma coisa. O PIX cria uma cobrança e espera;
// o cartão tenta autorizar e responde na hora, sim ou não. E este aqui recebe
// NÚMERO DE CARTÃO, o que impõe regras que o outro não tem: nada do que chega
// aqui pode ser gravado, logado ou repetido numa mensagem de erro.
//
// Manter separado também é o que um auditor de PCI-DSS pede pra ver — quanto
// menor a superfície que toca cartão, menor o escopo.
//
// ── O QUE ELE HERDA DO PIX, E NÃO É NEGOCIÁVEL ───────────────────
//
// O PREÇO NUNCA VEM DO CLIENTE. Sai do braço de `preco` que aquela sessão
// sorteou, lido no servidor, exatamente como no `criar-pix.ts`. Se viesse do
// navegador, o DevTools levaria a música por R$ 1.

/**
 * O preço daquela pessoa, do braço que ela sorteou.
 *
 * Cópia deliberada da lógica do `criar-pix.ts` em vez de import: aquele módulo
 * carrega o cliente da Woovi junto, e este caminho não tem por que conhecer o
 * gateway de PIX. O que os dois compartilham de verdade — a soma do bump — vem
 * de `valorComBump`, que é testada.
 */
/**
 * O checkout hospedado da Perfect Pay do braço de preço desta sessão.
 *
 * ── POR QUE ELE VOLTA A EXISTIR ──────────────────────────────
 *
 * O cartão saiu da Perfect Pay e virou nosso, transparente, a 100%. Mas o
 * checkout dela continua de pé (ele atende o funil espanhol e quem chega com
 * cupom), e continua sendo o único outro lugar onde uma pessoa consegue pagar
 * com cartão hoje. Se o Asaas não responde, é isso ou nada.
 *
 * NUNCA confia no que está gravado: o campo é editável pelo painel de teste
 * A/B, e mandar a pessoa pra uma URL vinda do banco sem conferir é redirect
 * aberto. A distância entre "failover" e "phishing hospedado por nós" é essa
 * validação.
 */
export function checkoutAntigoDoBraco(variantes: unknown, braco: string): string | null {
  const lista = (variantes ?? []) as Array<{ nome?: string; plano?: { checkout?: unknown } }>;
  const achado = bracoCobravel(lista, braco);
  const url = achado?.plano?.checkout;
  if (typeof url !== "string") return null;
  try {
    const u = new URL(url);
    // Só HTTPS e só o domínio que a gente conhece.
    if (u.protocol !== "https:") return null;
    if (u.hostname !== "go.perfectpay.com.br") return null;
    return u.toString();
  } catch {
    return null;
  }
}

async function valorCentavosDaSessao(
  db: ReturnType<typeof supabaseAdmin>,
  attribution: unknown,
): Promise<{ centavos: number | null; checkoutAntigo: string | null }> {
  const braco = (attribution as { exp?: Record<string, string> } | null)?.exp?.preco ?? "A";
  const { data } = await db
    .from("experimentos")
    .select("variantes")
    .eq("id", "preco")
    .maybeSingle();
  const variantes = (data?.variantes ?? []) as Array<{
    nome?: string;
    plano?: { valor?: number | string };
  }>;
  const achado = bracoCobravel(variantes, braco);
  const valor = Number(achado?.plano?.valor);
  return {
    centavos: Number.isFinite(valor) && valor > 0 ? Math.round(valor * 100) : null,
    // Sai da MESMA leitura: o failover não pode custar outra ida ao banco
    // dentro de um caminho que já está acontecendo porque algo caiu.
    checkoutAntigo: checkoutAntigoDoBraco(data?.variantes, braco),
  };
}

/**
 * O IP de QUEM COMPRA, que a API do Asaas exige.
 *
 * A documentação deles é explícita: "Informe em `remoteIp` o IP do dispositivo
 * do pagador, não o IP do servidor." Mandar o IP da função serverless faria
 * todo comprador parecer a mesma pessoa e envenenaria o antifraude deles
 * contra a gente — recusa em massa, sem explicação.
 *
 * Mesma extração do `limite-uso.server.ts`: na Vercel o `x-forwarded-for` é
 * reescrito na borda, então não dá pra forjar de fora, e o primeiro item da
 * lista é o cliente.
 *
 * Aqui ele vai EM CLARO pro gateway (é o que a API pede) mas não é gravado por
 * nós — diferente do `limite-uso`, que guarda hash porque persiste.
 */
function ipDoPagador(): string | null {
  try {
    const bruto =
      getRequestHeader("x-forwarded-for") ??
      getRequestHeader("x-real-ip") ??
      getRequestHeader("cf-connecting-ip");
    const ip = String(bruto ?? "")
      .split(",")[0]
      ?.trim();
    if (ip) return ip;
    // ── SÓ EM DESENVOLVIMENTO ──────────────────────────────
    //
    // Em `vite dev` não existe `x-forwarded-for`, então a trava abaixo barrava
    // toda tentativa e o formulário nunca chegava a falar com o Asaas — o
    // sintoma era "não consegui processar agora" sem nenhuma linha de log.
    //
    // `import.meta.env.DEV` é falso no build da Vercel, então em produção a
    // regra continua inteira: sem IP do pagador, não cobra.
    if (import.meta.env?.DEV) return "127.0.0.1";
    return null;
  } catch {
    return null;
  }
}

export type ResultadoCartao =
  | { ok: true; pago: boolean; idExterno: string }
  | {
      ok: false;
      /** `ja-pago`: o quiz já foi pago, nada foi cobrado agora (08/10). */
      erro: "sem-sessao" | "sem-musica" | "sem-preco" | "sem-ip" | "gateway" | "ja-pago";
      /**
       * Pra onde mandar quem ficou sem caminho, quando houver.
       *
       * Só vem preenchido no `gateway`, e só depois das três travas abaixo.
       * `null` significa "não tem volta segura" — a tela então mostra o erro
       * e o PIX, que é o que ela já fazia.
       */
      outroCaminho?: string | null;
    }
  | { ok: false; erro: "recusado"; motivo: string };

export const cobrarCartao = createServerFn({ method: "POST" })
  .validator(
    (data: {
      sessionId: string;
      quadro?: boolean;
      /** QUAL item extra ela marcou (o preco sai de `BUMPS`). */
      bump?: ItemBump;
      cartao: DadosCartao;
      titular: TitularCartao;
      /** Cupom (recuperação ou campanha; só o código, o desconto sai de `cupom.ts`). */
      cupom?: string;
      /** Teste `natal_pacote`: marcou "mais uma música" na folha. Só o SIM. */
      musicaExtra?: boolean;
    }) => data,
  )
  .handler(async ({ data }): Promise<ResultadoCartao> => {
    const db = supabaseAdmin();

    const { data: quiz } = await db
      .from("quiz_responses")
      .select("id, email, respostas, attribution, whatsapp, locale")
      .eq("session_id", data.sessionId)
      .maybeSingle();
    if (!quiz?.id) return { ok: false, erro: "sem-sessao" };

    // A MÚSICA TEM QUE EXISTIR. Mesma trava do PIX, e pelo mesmo motivo: a
    // regra de ouro do projeto é nunca cobrar por algo que ainda não foi
    // produzido.
    const { data: musica } = await db
      .from("musicas")
      .select("id, titulo")
      .eq("quiz_response_id", quiz.id)
      .not("letra", "is", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!musica?.id) return { ok: false, erro: "sem-musica" };

    // ── ESTE QUIZ JÁ FOI PAGO? (08/10) ───────────────────────────
    //
    // Mesma trava do `criar-pix.ts` e do Stripe (`ja-pago`): quem já pagou a
    // música não passa o cartão de novo. Antes de qualquer chamada ao Asaas,
    // porque cobrança de cartão autorizada é dinheiro que sai na hora.
    const pagosDoQuiz = async () =>
      (
        await db
          .from("pedidos")
          .select("payment_id, status, dinheiro_entrou")
          .eq("quiz_response_id", quiz.id)
          .eq("status", "pago")
          .limit(20)
      ).data;
    if (outroPagamentoDoQuiz(await pagosDoQuiz(), null)) return { ok: false, erro: "ja-pago" };

    // O E-MAIL DA VENDA: o que a pessoa digitou no formulário vence o do quiz
    // quando é válido, igual ao PIX (auditoria 30/09). Antes o do quiz sempre
    // ganhava, e quem corrigiu um endereço errado no cartão recebia a entrega
    // no endereço errado.
    const emailForm = data.titular.email ? semPontoNoFim(data.titular.email).toLowerCase() : "";
    const emailTrocou =
      emailForm.length > 0 &&
      emailForm.length <= 254 &&
      emailPlausivel(emailForm) &&
      emailForm !== ((quiz.email as string | null) ?? "").toLowerCase();
    if (emailTrocou) {
      const { error: erroEmail } = await db
        .from("quiz_responses")
        .update({ email: emailForm })
        .eq("id", quiz.id);
      if (erroEmail) console.error("[criar-cartao] trocar e-mail falhou:", erroEmail.message);
    }
    const emailDaVenda: string = emailTrocou ? emailForm : ((quiz.email as string | null) ?? data.titular.email);

    const { centavos: semCupom } = await valorCentavosDaSessao(db, quiz.attribution);
    if (!semCupom) return { ok: false, erro: "sem-preco" };
    const agora = new Date();
    const base = centavosComCupom(semCupom, data.cupom, agora, "musica");
    const cupomAplicado = codigoAplicado(semCupom, data.cupom, agora, "musica");
    // SEM VOLTA PRA PERFECT PAY desde 26/09: venda sai só pelo Asaas (pedido
    // do dono). Asaas fora = mensagem e o PIX, nunca outro gateway.
    const checkoutAntigo: string | null = null;
    const item: ItemBump | null = ehItemBump(data.bump)
      ? data.bump
      : data.quadro === true
        ? "quadro"
        : null;
    // O CONVITE, com as mesmas regras do PIX (`conviteDaCompra`). O e-mail é
    // o mesmo que o pedido grava logo abaixo: o do quiz, ou o do titular.
    // Cupom e convite NÃO se somam: com o cupom da recuperação aplicado, o
    // convite nem é consultado.
    const convite =
      base === semCupom
        ? await conviteDaCompra(db, {
            attribution: quiz.attribution,
            email: emailDaVenda,
            locale: quiz.locale as string | null,
          })
        : null;
    const descontoConvite = convite ? descontoDoConvite(base) : 0;
    // TESTE `natal_pacote`: mesma conta do PIX (`criar-pix.ts`).
    const ativoNatal =
      data.musicaExtra === true
        ? (await db.from("experimentos").select("ativo").eq("id", EXP_NATAL_PACOTE).maybeSingle()).data
            ?.ativo === true
        : false;
    const musicaExtra = aceitaMusicaExtra({
      pediu: data.musicaExtra,
      ativo: ativoNatal,
      attribution: quiz.attribution,
      locale: quiz.locale as string | null,
    });
    const valorCentavos = valorComMusicaExtra(valorComItem(base - descontoConvite, item), musicaExtra);

    const ip = ipDoPagador();
    // SEM IP NÃO TENTA. O Asaas exige o campo, e mandar o IP do servidor é
    // pior que não mandar: passaria a análise dele a ver milhares de compras
    // da mesma origem.
    if (!ip) return { ok: false, erro: "sem-ip" };

    // ── A VOLTA PRO CHECKOUT ANTIGO, E AS TRÊS TRAVAS ────────────
    //
    // Se o Asaas não responde, o cartão morre num beco: a pessoa fica com a
    // mensagem de erro e nenhum outro lugar pra pagar. Cartão é ~10% das
    // vendas, uns R$ 8.000/mês, então o beco custa dinheiro de verdade.
    //
    // Mas failover largo aqui COBRA DUAS VEZES, então ele é estreito:
    //
    // 1. Só quando o erro é de INFRA. Recusa do banco jamais: mandar um cartão
    //    recusado pra outro gateway é segunda recusa e marca no antifraude.
    //    Falta de música, preço ou sessão também não — ali a pré-condição
    //    nossa falhou, e cobrar seria vender o que não foi produzido.
    // 2. Só depois de PERGUNTAR ao Asaas se a cobrança nasceu. Timeout diz que
    //    a gente não recebeu resposta, não que nada aconteceu. Se apareceu
    //    cobrança com a nossa referência, a volta está proibida.
    // 3. Só SEM o quadro. O checkout hospedado cobra o preço do plano e não
    //    conhece o order bump; mandar pra lá quem escolheu o quadro cobraria
    //    valor diferente do que ela marcou na tela. Com quadro, o caminho
    //    continua sendo o PIX, que carrega o bump certo.
    const referencia = `serenata:${quiz.id}`;
    const voltaSegura = async (): Promise<string | null> => {
      if (!checkoutAntigo) return null;
      if (item) return null;
      // Mesma razão do item: o checkout hospedado cobra o preço cheio do
      // plano, e ela viu o preço com o desconto do convite.
      if (convite) return null;
      if (await asaas.existeCobranca(referencia)) return null;
      return checkoutAntigo;
    };

    let r;
    try {
      r = await asaas.cobrar({
        valorCentavos,
        descricao: descricaoCobrancaMusica(musica.titulo),
        referencia,
        cartao: data.cartao,
        titular: data.titular,
        ipDoPagador: ip,
      });
    } catch (err) {
      // NUNCA repete o corpo enviado: ele carrega o número do cartão. Só o
      // nome do gateway e a mensagem que ele devolveu.
      console.error(
        "[cartao] asaas falhou:",
        err instanceof ErroGateway ? err.message : "erro desconhecido",
      );
      return { ok: false, erro: "gateway", outroCaminho: await voltaSegura() };
    }

    if (!r.ok) return { ok: false, erro: "recusado", motivo: r.motivo };

    // A TAXA NÃO É LIDA AQUI, DE PROPÓSITO.
    //
    // Ela precisa de uma segunda pergunta ao gateway (`value - netValue`; a
    // resposta da cobrança não traz `netValue`, porque a cobrança nasce
    // naquele instante). Fazer essa pergunta aqui põe uma ida à API entre o
    // "Autorizando…" e a resposta, na única tela do funil em que a pessoa
    // está parada com o cartão na mão.
    //
    // Não vale: é número contábil, não é entrega. Quem preenche é o job
    // `taxasFaltando`, de hora em hora, sobre tudo que estiver em branco.
    // ── O PEDIDO ─────────────────────────────────────────────
    //
    // `payment_id` no mesmo formato do resto (`gateway:id`) pra o painel e a
    // idempotência do webhook lerem tudo do mesmo jeito.
    //
    // O e-mail da venda é o do TITULAR do cartão, que é quem pagou — mas a
    // entrega segue pelo e-mail do quiz. São coisas diferentes e já nos
    // custaram uma hora de investigação numa disputa: `nome_pagador` guardava
    // a homenageada e ninguém achava o comprador.
    // ── `paid_at` NÃO PODE SER REESCRITO ─────────────────────
    //
    // O CSV de conversões do Google usa `horaGoogle(paid_at)` como horário da
    // conversão, e a deduplicação do Google é por `gclid` + nome + HORÁRIO.
    // Enquanto o horário é o mesmo, subir a mesma venda dez vezes conta uma —
    // que é o que permite agendar o upload várias vezes por dia.
    //
    // Se este upsert rodar de novo (retentativa da rede, duplo-clique que
    // passou pela trava da tela) e reescrever `paid_at`, a MESMA venda passa a
    // ter dois horários e entra duas vezes no Google. O Smart Bidding aprende
    // uma receita que não existe e sobe lance em cima dela.
    //
    // O webhook da Woovi já se protege disso saindo cedo quando o pedido está
    // pago; aqui a proteção é ler antes e só carimbar na primeira vez.
    const { data: jaExiste } = await db
      .from("pedidos")
      .select("paid_at, status")
      .eq("payment_id", `asaas:${r.idExterno}`)
      .maybeSingle();
    // O STATUS TAMBÉM NÃO VOLTA (29/10). Cartão "em análise" (`confirmado`
    // falso) gravava `pendente` por cima de uma linha que o webhook já tinha
    // marcado `pago` (a confirmação do Asaas chegando antes desta resposta):
    // a venda sumia do painel e o vigia tentava liberar de novo. Linha já paga
    // (ou estornada) fica como está.
    const statusTravado = jaExiste?.status === "pago" || jaExiste?.status === "reembolsado";

    const { data: gravado, error } = await db.from("pedidos").upsert(
      {
        payment_id: `asaas:${r.idExterno}`,
        gateway: "asaas",
        ...(statusTravado ? {} : { status: r.confirmado ? "pago" : "pendente", status_gateway: r.statusCru }),
        email: emailDaVenda,
        titular_pix: data.titular.nome,
        telefone: (quiz.whatsapp as string | null) || data.titular.telefone,
        valor_centavos: valorCentavos,
        // Só com convite: ver o mesmo bloco em `criar-pix.ts`.
        ...(convite
          ? { indicacao_codigo: convite.codigo, desconto_indicacao_centavos: descontoConvite }
          : {}),
        ...(cupomAplicado ? { cupom: cupomAplicado } : {}),
        bump_quadro: item ? BUMPS[item].quadro : false,
        bump_video: item ? BUMPS[item].video : false,
        ...(musicaExtra ? { bump_musica: true } : {}),
        quiz_response_id: quiz.id,
        musica_id: musica.id,
        // `paid_at` SÓ NA PRIMEIRA VEZ. Ver o bloco abaixo.
        ...(r.confirmado && !jaExiste ? { paid_at: new Date().toISOString() } : {}),
      },
      { onConflict: "payment_id" },
    ).select("id").maybeSingle();
    await marcarSeVeioDeEmail(db, `asaas:${r.idExterno}`);
    if (error) {
      // A COBRANÇA JÁ PASSOU no gateway. Sumir com o resultado seria cobrar e
      // não registrar — o pior desfecho possível. Grita no log e devolve o
      // sucesso; o webhook conserta a linha depois.
      console.error("[cartao] gravar pedido falhou:", error.message);
      await avisarDonos({
        assunto: "Cartão pago e pedido NÃO gravado",
        html: `<p>${error.message}<br>quiz ${quiz.id} · asaas:${r.idExterno}</p><p>Conferir no painel do Asaas.</p>`,
      });
    }

    // ── UM QUIZ, UMA ENTREGA (08/10) ─────────────────────────────
    //
    // A trava de cima vê o banco ANTES de cobrar. Entre ela e a autorização
    // cabe um PIX do mesmo quiz caindo (a folha do PIX aberta noutra aba, o QR
    // pago no aplicativo do banco enquanto ela digitava o cartão). Mesmo
    // desenho do webhook da Woovi e do Stripe: o dinheiro fica REGISTRADO
    // (o pedido acima já está `pago`), a entrega e o bump NÃO se repetem, e os
    // donos são avisados pra devolver.
    if (r.confirmado) {
      const anterior = outroPagamentoDoQuiz(await pagosDoQuiz(), `asaas:${r.idExterno}`);
      if (anterior) {
        console.error("[cartao] quiz já pago, cartão cobrado de novo:", quiz.id, r.idExterno);
        await db.from("funnel_events").insert({
          event_name: "cartao_pagou_duas_vezes",
          event_data: { quiz_response_id: quiz.id, agora: `asaas:${r.idExterno}`, anterior: anterior.payment_id },
        });
        await avisarDonos({
          assunto: "PAGOU DUAS VEZES (cartão Asaas): devolver",
          html:
            `<p>O mesmo quiz recebeu dois pagamentos.</p>` +
            `<p>quiz: ${quiz.id}<br>agora: asaas:${r.idExterno} (${valorCentavos}, cartão)` +
            `<br>antes: ${anterior.payment_id}</p>` +
            `<p>A entrega NÃO foi repetida. Devolver um dos dois no painel do Asaas.</p>`,
        });
        return { ok: true, pago: true, idExterno: r.idExterno };
      }
    }

    // ── A ENTREGA, NA HORA ───────────────────────────────────
    //
    // Diferente do PIX. Lá o pagamento é assíncrono e o webhook é o único
    // sinal que existe; aqui a autorização é SÍNCRONA — a gente acabou de
    // saber que pagou. Esperar um webhook pra mandar o e-mail seria escolher
    // o caminho mais lento e mais frágil de propósito, ainda mais com uma
    // fila que a documentação do Asaas diz que PARA depois de 15 falhas.
    //
    // O webhook continua entregando também, e isso não duplica: o
    // `mandarEmailDeEntrega` é o mesmo módulo nos dois, e o webhook sai cedo
    // quando o pedido já está pago.
    //
    // A entrega NUNCA derruba a resposta: se o e-mail falhar, a pessoa pagou e
    // precisa ver a confirmação mesmo assim. O erro vira log e o webhook (ou o
    // painel) reenvia.
    // ── O BUMP, NA HORA TAMBÉM ───────────────────────────────
    //
    // O webhook sai cedo quando o pedido já está pago, e aqui ele já nasce
    // pago: se o bump não for liberado AQUI, não é liberado nunca. Foi o que
    // aconteceu com os 10 bumps pagos no cartão até 30/09. Mesmo módulo do
    // webhook, idempotente, então os dois podem chamar a mesma venda.
    if (r.confirmado && (item || musicaExtra)) {
      const erros = await liberarItensDoBump(db, {
        email: emailDaVenda,
        pedidoId: (gravado as { id?: string } | null)?.id ?? null,
        musicaId: musica.id,
        video: item ? BUMPS[item].video : false,
        quadro: item ? BUMPS[item].quadro : false,
        musica: musicaExtra,
      });
      if (erros.length) {
        console.error("[cartao] bump pago e NÃO liberado:", erros.join(" | "), r.idExterno);
        // O webhook sai cedo com o pedido pago: se ninguém for avisado aqui,
        // quem pagou fica sem o item e ninguém fica sabendo.
        await avisarDonos({
          assunto: "Bump pago no cartão e NÃO liberado",
          html: `<p>${erros.join("<br>")}<br>${emailDaVenda} · asaas:${r.idExterno}</p><p>Liberar à mão.</p>`,
        });
      }
    }

    if (r.confirmado) {
      try {
        const musicaPronta = await musicaDoQuiz(db, quiz.id);
        if (musicaPronta) {
          await refazerSeFaltou(db, musicaPronta);
          await mandarEmailDeEntrega(db, {
            email: emailDaVenda,
            musica: musicaPronta,
            nomePagador: data.titular.nome,
          });
        }
      } catch (err) {
        console.error("[cartao] entrega falhou:", (err as Error).message);
      }
    }

    // ── O TIKTOK PELO SERVIDOR ────────────────────────────────
    //
    // Mesmo bloco do webhook do Asaas, que nunca chegava a rodar pro cartão:
    // o pedido nasce pago aqui e o webhook sai cedo (auditoria 30/09, 21
    // vendas com ttclid e zero eventos). Só na primeira confirmação, só com
    // ttclid, e com o id CRU da cobrança, que é o mesmo que a /obrigado usa.
    if (r.confirmado && !jaExiste?.paid_at) {
      // Último clique primeiro, senão o do primeiro toque (`clique-recente.ts`).
      const ttclid = ttclidDaVenda(quiz.attribution as Record<string, unknown> | null);
      if (ttclid) {
        const tiktok = await venderNoTiktok({
          eventId: r.idExterno,
          valor: valorCentavos / 100,
          moeda: "BRL",
          email: emailDaVenda,
          telefone: ((quiz.whatsapp as string | null) || data.titular.telefone) ?? null,
          ttclid,
          quando: new Date(),
        });
        if (!tiktok.ok) console.error("[cartao] tiktok não subiu:", tiktok.motivo);
      }
    }

    return { ok: true, pago: r.confirmado, idExterno: r.idExterno };
  });
