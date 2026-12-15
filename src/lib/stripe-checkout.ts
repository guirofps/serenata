import { createServerFn } from "@tanstack/react-start";
import { bracoCobravel } from "@/lib/braco-cobravel";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { MOEDA } from "@/lib/i18n";
import { MARCA_ATIVA } from "@/lib/marca-identidade";
import { stripeApi, confirmarSessaoStripe, ErroStripe } from "../../api/lib/stripe";
import { marcarSeVeioDeEmail } from "@/lib/toque-email.server";
import { localeStripeDe, mercadoDoPais, usdDe, type Mercado } from "@/lib/mercados";
import { CONTROLE_LOCAL, bracoLocalCobravel, bracoPedido, testeLocalLigado, valorLocalDoBraco } from "@/lib/preco-local";
import { paisDaRequisicao } from "@/lib/pais-requisicao.server";
import { marcarMoedaDoPedido } from "@/lib/pais-quiz";
import { impressaoDoCorpo } from "@/lib/impressao-corpo";
import { contaStripeDoQuiz } from "@/lib/stripe-conta";
import { porcentoDaRoleta } from "@/lib/cupom";
import { marcarCupomDoPedido } from "@/lib/cupom-pedido";
import { comItemDaEscada, itemDaEscadaBallad } from "@/lib/oferta-escada";
import { chaveDepoisDaMorta, decidirSessao } from "@/lib/stripe-sessao-viva";

// O CHECKOUT DA BALLAD GIFT, do lado do servidor.
//
// Espelha o `criarPix` da Serenata nas regras que importam (ver o cabeçalho
// de `api/lib/stripe.ts`): o preço sai do banco, nunca do navegador; não se
// cobra música que não existe; o pedido nasce pendente ANTES do pagamento,
// pra que o webhook saiba de quem é o dinheiro sem adivinhar.

/** O preço do braço que ESTA sessão sorteou, em centavos. Mesmo leitor do PIX. */
export async function valorCentavosDaSessao(
  db: ReturnType<typeof supabaseAdmin>,
  attribution: unknown,
): Promise<number> {
  const braco = (attribution as { exp?: Record<string, string> } | null)?.exp?.preco ?? "A";
  const { data } = await db.from("experimentos").select("variantes").eq("id", "preco").maybeSingle();
  const variantes = (data?.variantes ?? []) as Array<{ nome?: string; plano?: { valor?: number | string } }>;
  const achado = bracoCobravel(variantes, braco);
  const valor = Number(achado?.plano?.valor);
  // Sem linha no banco, o preço do catálogo. NUNCA um número vindo do cliente.
  const reais = Number.isFinite(valor) && valor > 0 ? valor : MOEDA.en.valor;
  return Math.round(reais * 100);
}

/**
 * O QUE O CAIXA COBRA NESTE PAÍS, pros três caixas da música (Stripe, ficha
 * da dLocal, cartão da dLocal): o preço do braço de `preco` (em dólar) na
 * tabela do país, e, onde o país tem teste de preço próprio (`preco_co`,
 * 12/11), no braço daquele teste. Um lugar só, pra regra não virar três cópias.
 *
 * `bracoEnviado` é o que a FOLHA mandou (o que a tela mostra); ver
 * `bracoPedido`. Só é olhado quando o mercado DESTA requisição tem teste, e
 * passa pela regra do braço cobrável com a linha do banco. Banco fora do ar
 * na leitura da linha = controle: é o que a tela mostra sem config.
 *
 * `bracoPreco` (vai pro evento do caixa) é `null` em país sem teste E com o
 * teste parado: "A" ali quer dizer "sorteado no A", não "o teste não rodava".
 */
export async function valorLocalDaSessao(
  db: ReturnType<typeof supabaseAdmin>,
  attribution: unknown,
  mercado: Mercado,
  bracoEnviado?: unknown,
  /** O cupom da folha. Só o da roleta (11/12) desconta; o resto é ignorado. */
  cupom?: string | null,
  /**
   * O plano da escada (`oferta_escada`, 15/12): só `video_escada` soma o vídeo
   * por cima da música (com o desconto da roleta só na música). O servidor não
   * confere o braço, como na Serenata: quem forçar leva o combo pelo catálogo.
   */
  item?: unknown,
): Promise<{
  valorLocal: number;
  valorDoPedido: number;
  bracoPreco: string | null;
  cupom: string | null;
  musicaLocal: number;
  itemLocal: number;
  bumpVideo: boolean;
}> {
  const centavos = await valorCentavosDaSessao(db, attribution);
  const porcento = porcentoDaRoleta(cupom);
  const aplicado = porcento ? String(cupom).trim().toUpperCase() : null;
  const comItem = (musica: { valorLocal: number }) => {
    const total = comItemDaEscada(mercado, musica.valorLocal, item);
    return {
      valorLocal: total,
      valorDoPedido: usdDe(mercado, total),
      musicaLocal: musica.valorLocal,
      itemLocal: total - musica.valorLocal,
      bumpVideo: total > musica.valorLocal,
    };
  };
  if (!mercado.teste)
    return { ...comItem(valorLocalDoBraco(mercado, centavos, null, porcento)), bracoPreco: null, cupom: aplicado };
  let braco = CONTROLE_LOCAL;
  let ligado = false;
  try {
    const { data, error } = await db
      .from("experimentos")
      .select("ativo, variantes")
      .eq("id", mercado.teste.id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    const config = data
      ? { ativo: Boolean(data.ativo), variantes: (Array.isArray(data.variantes) ? data.variantes : []) as Array<{ nome?: string; peso?: number | null }> }
      : null;
    ligado = testeLocalLigado(mercado, config);
    braco = bracoLocalCobravel(mercado, config, bracoPedido(mercado.teste.id, bracoEnviado, attribution));
  } catch (err) {
    console.error(`[preco-local] linha ${mercado.teste.id} não lida, cobrando o controle:`, err);
  }
  return { ...comItem(valorLocalDoBraco(mercado, centavos, braco, porcento)), bracoPreco: ligado ? braco : null, cupom: aplicado };
}

export function urlDoSite(): string {
  const u = process.env.VITE_APP_URL;
  return u?.startsWith("http") ? u.replace(/\/+$/, "") : MARCA_ATIVA.url;
}

export type ResultadoCheckout =
  | {
      ok: true;
      clientSecret: string;
      sessaoId: string;
      /** A chave pública da conta que criou a sessão: o iframe só abre com a mesma conta. */
      chavePublica?: string;
    }
  | { ok: false; erro: "sem-musica" | "ja-pago" | "indisponivel" | "falhou" };

export const criarCheckoutStripe = createServerFn({ method: "POST" })
  .validator((data: { sessionId: string; bracoLocal?: string; cupom?: string; item?: string }) => ({
    ...data,
    // Teste `oferta_escada` (15/12): só o item da escada passa.
    item: itemDaEscadaBallad(data?.item) ?? undefined,
  }))
  .handler(async ({ data }): Promise<ResultadoCheckout> => {
    // Só a marca que vende em dólar. A Serenata nunca abre isto, nem por engano.
    if (MARCA_ATIVA.chave !== "ballad" || !process.env.STRIPE_SECRET_KEY) {
      return { ok: false, erro: "indisponivel" };
    }
    const sessionId = String(data.sessionId ?? "").slice(0, 100);
    if (!sessionId) return { ok: false, erro: "falhou" };
    const db = supabaseAdmin();

    const { data: quiz } = await db
      .from("quiz_responses")
      .select("id, email, respostas, attribution, locale")
      .eq("session_id", sessionId)
      .maybeSingle();
    if (!quiz) return { ok: false, erro: "sem-musica" };
    // O IDIOMA DA COMPRA vem da linha do quiz, gravada no primeiro passo, e não
    // do navegador: é a mesma fonte que os e-mails, a página presente e o
    // editor usam. Muda só a LÍNGUA do caixa; o preço é o mesmo nos dois (a
    // linha `preco` do banco da Ballad não olha idioma).
    const espanhol = quiz.locale === "es";

    // NUNCA COBRAR POR ALGO QUE AINDA NÃO FOI PRODUZIDO.
    const { data: musica } = await db
      .from("musicas")
      .select("id, titulo, letra")
      .eq("quiz_response_id", quiz.id)
      .not("letra", "is", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!musica) return { ok: false, erro: "sem-musica" };

    const { data: jaPago } = await db
      .from("pedidos")
      .select("id")
      .eq("quiz_response_id", quiz.id)
      .eq("status", "pago")
      .limit(1);
    if (jaPago?.length) return { ok: false, erro: "ja-pago" };

    // O CAIXA NA MOEDA DO PAÍS DO ACESSO (21/10 no México, 29/10 nos outros;
    // `mercados.ts`): o preço tabelado do país (US$ 19 → $199 MXN, 14,99 €,
    // $39.900 COP…). O país é o do cabeçalho DESTA requisição, nunca um valor
    // do navegador. O pedido continua em dólar, no equivalente do que se
    // cobrou. Fora dos mercados locais, dólar, como sempre.
    const pais = paisDaRequisicao();
    const mercado = mercadoDoPais(pais);
    const moeda = mercado.moeda;
    // O pedido grava o dólar do que se COBROU (o México tem preço próprio, $199).
    // Na Colômbia o valor é o do braço do `preco_co` (`valorLocalDaSessao`).
    const { valorLocal: valorNaMoeda, valorDoPedido, bracoPreco, cupom, musicaLocal, itemLocal, bumpVideo } =
      await valorLocalDaSessao(db, quiz.attribution, mercado, data.bracoLocal, data.cupom, data.item);
    // Teste `stripe_conta` (03/11): qual conta cobra (ver `stripe-conta.ts`).
    const conta = contaStripeDoQuiz(String(quiz.id));
    const nome = String((quiz.respostas as Record<string, unknown> | null)?.nome ?? "").trim().slice(0, 40);
    const email = String(quiz.email ?? "").trim() || undefined;

    try {
      // Reabrir a folha não cria outra sessão: mesma chave, mesma resposta do
      // Stripe (a idempotência deles dura 24h). O valor entra na chave pra um
      // braço de preço diferente nunca reaproveitar a sessão errada.
      // DUAS CHAMADAS AO MESMO TEMPO com a mesma chave (toque duplo, ou o React
      // montando a folha duas vezes) fazem o Stripe responder 409 pra segunda:
      // "outra requisição com esta chave em andamento". Não é erro de verdade,
      // é espera: um instante depois ele devolve a MESMA sessão já criada.
      const corpo = {
          ui_mode: "embedded",
          mode: "payment",
          // SÓ CARTÃO na conta do Reino Unido (teste `stripe_conta`, 03/11). Ela
          // nasceu com Link, Amazon Pay, Klarna e outros ligados, e com mais de
          // um método o Stripe mostra o cartão FECHADO numa lista (um toque a
          // mais antes de digitar). A conta de sempre só tem cartão. Apple Pay e
          // Google Pay continuam: são carteiras do tipo `card`. Assim o teste
          // compara a conta, não o caixa.
          ...(conta === "uk" ? { payment_method_types: ["card"] } : {}),
          // O idioma DA PÁGINA, nunca o do navegador: o Stripe seguia o do
          // aparelho, e um americano com o celular em espanhol (comum nos EUA)
          // via o caixa em outra língua que não a da página que acabou de ler.
          // Quem comprou pelo `/es` vê o caixa em espanhol latino (`es-419`, o
          // código do Stripe pra espanhol da América Latina).
          // 29/10: o espanhol do caixa segue o país (`es` na Espanha, `es-419`
          // no resto); o inglês fica inglês.
          locale: localeStripeDe(mercado, quiz.locale),
          // O NOME E A COR DO CAIXA (08/10). A conta do Stripe é de outro
          // negócio ("WPBN", botão magenta): sem isto, é esse nome que aparece
          // no Apple Pay / Google Pay e no Link, no instante de pagar. A sessão
          // sobrescreve a conta só nesta compra.
          branding_settings: { display_name: MARCA_ATIVA.nome, button_color: "#bd404d" },
          line_items: [
            {
              quantity: 1,
              price_data: {
                currency: moeda,
                unit_amount: musicaLocal,
                product_data: espanhol
                  ? {
                      name: nome ? `Una canción personalizada para ${nome}` : "Tu canción personalizada",
                      description:
                        "La canción completa cantada (2 versiones), la página regalo con sus fotos, el link y el código QR, y el MP3 para guardar.",
                    }
                  : {
                      name: nome ? `A personalized song for ${nome}` : "Your personalized song",
                      description:
                        "The full sung song (2 versions), the gift page with your photos, the link and QR code, and the MP3 to keep.",
                    },
              },
            },
            // O vídeo do combo da escada (`oferta_escada`, 15/12), em linha à parte.
            ...(bumpVideo
              ? [
                  {
                    quantity: 1,
                    price_data: {
                      currency: moeda,
                      unit_amount: itemLocal,
                      product_data: espanhol
                        ? {
                            name: "Video regalo con sus fotos",
                            description:
                              "Sus fotos al ritmo de la canción, con la letra iluminándose. Subes las fotos después de pagar.",
                          }
                        : {
                            name: "Gift video with your photos",
                            description:
                              "Your photos moving to the song, with the lyrics lighting up. You add the photos after paying.",
                          },
                    },
                  },
                ]
              : []),
          ],
          customer_email: email,
          client_reference_id: quiz.id,
          metadata: { quiz_id: quiz.id, musica_id: musica.id, session_id: sessionId, ...(bumpVideo ? { item: "video_escada" } : {}) },
          payment_intent_data: {
            // O NOME NA FATURA DO CARTÃO. A conta do Stripe ainda tem o
            // descritor de outro negócio ("STRIPEONLI"), e "não reconheço esta
            // cobrança" é o motivo nº 1 de chargeback nos EUA. O sufixo por
            // cobrança faz a fatura dizer "STRIPEONLI* BALLADGIFT" (prefixo +
            // sufixo cabem nos 22 caracteres). Some quando a conta ganhar o
            // descritor próprio, e não atrapalha se ficar.
            statement_descriptor_suffix: "BALLADGIFT",
            description: `${MARCA_ATIVA.nome} · ${musica.titulo ?? "song"}`,
            metadata: { quiz_id: quiz.id, musica_id: musica.id },
          },
          // A porta de volta no idioma da compra: `/es/gracias` é a `/obrigado`
          // em espanhol, com a mesma confirmação adiantada pelo `session_id`.
          return_url: `${urlDoSite()}${espanhol ? "/es/gracias" : "/obrigado"}?session_id={CHECKOUT_SESSION_ID}`,
        };
      // A CHAVE LEVA A IMPRESSÃO DO CORPO (16/10). O Stripe recusa a mesma chave
      // com corpo diferente (400 de idempotência), e o corpo muda sem a gente
      // mexer no código: quem fecha o caixa e REFAZ o quiz troca o nome no
      // produto, o e-mail ou o título. Com a chave só por quiz e valor, essa
      // pessoa levava `falhou` em toda tentativa por 24h (29 erros de 2
      // compradores do `/es` em 15-16/10, os dois sem pagar). Corpo igual =
      // mesma chave = mesma sessão (reabrir a folha continua sem criar outra).
      const impressao = await impressaoDoCorpo(corpo);
      // A conta entra na chave: a idempotência do Stripe é por conta, mas a
      // nossa leitura do log fica sem ambiguidade.
      const chaveBase = `ballad-checkout:v6:${conta}:${quiz.id}:${impressao}`;
      const criar = (chave: string) => stripeApi<{ id: string; client_secret: string }>("POST", "/checkout/sessions", corpo, { idempotencia: chave, conta });
      const criarComRespiro = async (chave: string) => {
        for (let tentativa = 0; ; tentativa++) {
          try {
            return await criar(chave);
          } catch (err) {
            if (!(err instanceof ErroStripe) || err.status !== 409 || tentativa >= 3) throw err;
            await new Promise((r) => setTimeout(r, 1200));
          }
        }
      };
      let sessao: { id: string; client_secret: string } = await criarComRespiro(chaveBase);

      // A SESSÃO QUE A CHAVE DEVOLVE PODE JÁ TER MORRIDO (11/11): ver
      // `stripe-sessao-viva.ts`. Pergunta o estado de agora; morta, troca por
      // uma nova (até 3 vezes); paga, manda pro obrigado.
      for (let troca = 0; troca < 3; troca++) {
        const atual = await stripeApi<{ status?: string }>("GET", `/checkout/sessions/${encodeURIComponent(sessao.id)}`, undefined, { conta }).catch(() => null);
        const decisao = decidirSessao(atual?.status);
        if (decisao === "usa") break;
        if (decisao === "ja-pago") return { ok: false, erro: "ja-pago" };
        await db.from("funnel_events").insert({
          event_name: "stripe_checkout_sessao_morta",
          session_id: sessionId,
          event_data: { sessao: sessao.id, status: atual?.status ?? null, troca },
        });
        sessao = await criarComRespiro(chaveDepoisDaMorta(chaveBase, sessao.id));
      }

      const { error } = await db.from("pedidos").upsert(
        {
          payment_id: `stripe:${sessao.id}`,
          gateway: "stripe",
          status: "pendente",
          email: email ?? null,
          valor_centavos: valorDoPedido,
          quiz_response_id: quiz.id,
          musica_id: musica.id,
          // O combo da escada: o pagamento libera o vídeo esperando as fotos.
          // NO INSERT, não num update à parte: sem a coluna, o combo falha à
          // vista em vez de cobrar o vídeo e não entregar.
          ...(bumpVideo ? { bump_video: true } : {}),
        },
        { onConflict: "payment_id", ignoreDuplicates: true },
      );
      await marcarSeVeioDeEmail(db, `stripe:${sessao.id}`);
      if (error) throw new Error(error.message);
      // A moeda e o valor local num update à parte: sem as colunas da migration
      // de 29/10, o pedido nasce igual e só este registro se perde.
      await marcarMoedaDoPedido(db, `stripe:${sessao.id}`, { moeda, valorMoeda: valorNaMoeda, pais });
      await marcarCupomDoPedido(db, `stripe:${sessao.id}`, cupom);

      await db.from("funnel_events").insert({
        event_name: "stripe_checkout_criado",
        session_id: sessionId,
        event_data: {
          sessao: sessao.id,
          valor_centavos: valorDoPedido,
          moeda,
          valor_na_moeda: valorNaMoeda,
          pais,
          conta,
          ...(bracoPreco ? { braco_preco: bracoPreco } : {}),
          ...(cupom ? { cupom } : {}),
          ...(bumpVideo ? { item: "video_escada" } : {}),
        },
      });
      return {
        ok: true,
        clientSecret: sessao.client_secret,
        sessaoId: sessao.id,
        ...(conta === "uk" ? { chavePublica: process.env.STRIPE_UK_PUBLISHABLE_KEY?.trim() } : {}),
      };
    } catch (err) {
      console.error("[stripe] criar sessão falhou:", err instanceof ErroStripe ? `${err.status} ${err.message}` : err);
      return { ok: false, erro: "falhou" };
    }
  });

/**
 * A `/obrigado` pergunta se a sessão que acabou de voltar do Stripe está paga.
 *
 * Não confia no `?session_id` como prova: ele só diz QUAL sessão consultar.
 * Quem responde é a API do Stripe, e a entrega passa pela mesma trava do
 * webhook, então chegar aqui antes dele não entrega duas vezes.
 *
 * DEVOLVE SÓ SIM OU NÃO, nunca token. O `session_id` está na URL da
 * `/obrigado`, e é nessa página que a tag de conversão carrega: quem lê a URL
 * não pode sair dali com o link de edição (CLAUDE.md, varredura de 20/08). O
 * link continua vindo de `sessaoJaPagou`, pela sessão guardada no navegador.
 */
export const confirmarCheckoutStripe = createServerFn({ method: "POST" })
  .validator((data: { sessaoId: string }) => data)
  .handler(async ({ data }): Promise<{ pago: boolean }> => {
    const id = String(data.sessaoId ?? "");
    if (MARCA_ATIVA.chave !== "ballad" || !/^cs_(test|live)_[A-Za-z0-9]+$/.test(id)) {
      return { pago: false };
    }
    try {
      const r = await confirmarSessaoStripe(supabaseAdmin(), id);
      return { pago: r.ok };
    } catch (err) {
      console.error("[stripe] confirmar na /obrigado falhou:", err);
      return { pago: false };
    }
  });
