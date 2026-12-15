// O VIGIA DO PAGAMENTO QUE O WEBHOOK PERDEU.
//
// ── O DIA QUE ESCREVEU ESTE ARQUIVO ──────────────────────────────
//
// 06/09/2026. Uma cliente escreveu indignada: "A letra é gratuita! Paguei
// R$ 38,00? E aí, não entendi!", com o comprovante anexado. O nosso banco
// dizia `pendente`. A reconsulta na Woovi devolveu COMPLETED, pago 54 horas
// antes. O webhook dela se perdeu.
//
// A varredura dos outros 558 pendentes achou mais uma: uma compradora de
// 02/09 esperando havia CINCO DIAS, que nunca reclamou e ia virar contestação
// sem ninguém entender o motivo.
//
// Pior que a espera: as duas continuaram recebendo o e-mail automático de
// "o seu pagamento não entrou". A gente cobrou de novo quem já tinha pago.
//
// ── POR QUE ELE CONSERTA, E NÃO SÓ AVISA ─────────────────────────
//
// O vigia da geração (`vigia-externo.ts`) só grita, de propósito: lá o
// conserto é redisparar um evento, e durante uma queda isso só empilha
// trabalho. Aqui é o contrário. O conserto é determinístico e a prova é a
// mesma que o webhook exige — o gateway dizendo COMPLETED, com o valor
// batendo. Deixar pra alguém acordar é deixar comprador sem produto.
//
// A regra de ouro do projeto continua de pé: nunca liberar sem confirmação.
// A confirmação aqui existe, e vem da Woovi na hora.
//
// ── POR QUE FORA DO INNGEST ──────────────────────────────────────
//
// Mesmo motivo do outro vigia: em 04/09 o Inngest ficou 58 minutos sem
// executar nada e o alarme que existia pra isso era um cron dele. Um vigia
// de dinheiro não pode compartilhar destino com o orquestrador.

import type { IncomingMessage, ServerResponse } from "node:http";
import { createClient } from "@supabase/supabase-js";
import { segredoConfere } from "./lib/segredo.js";
import { musicaDoQuiz, refazerSeFaltou, mandarEmailDeEntrega } from "./lib/entrega.js";
import { woovi } from "../src/lib/woovi.js";
import { asaasPix, consultarPorReferencia, pagoEmParaPaidAt } from "../src/lib/asaas-pix.js";
import {
  creditarMusicaExtra,
  creditarUpsell,
  levouMusicaExtra,
  liberarItensDoBump,
} from "./lib/creditar-upsell.js";
import { subirVendaTiktok } from "./lib/pos-pagamento.js";
import { ofertaDaReferencia } from "../src/lib/creditos.js";
import { donosMais } from "../src/lib/donos.js";
import { avisarDonos } from "../src/lib/avisar-donos.js";
import { outroPagamentoDoQuiz } from "../src/lib/asaas-regras.js";
import { todasAsPaginas } from "../inngest/lib/paginar.js";
import { emLotes, faltamEntregar } from "../src/lib/entrega-atrasada.js";
import { confirmarPagamentoDlocal, dlocalConfigurado, idDlocalValido } from "./lib/dlocalgo.js";

const PARA = donosMais("agenciarocketfy@gmail.com");
/** Pedido pago com valor divergente que já virou aviso (29/10). */
const MARCA_DIVERGENTE = "valor_divergente_avisado";

/**
 * Quanto tempo pra trás olhar, e quantos por rodada.
 *
 * 24 horas com teto de 80 cabe folgado no `maxDuration` e cobre o caso real:
 * quem paga, paga em minutos. A janela maior serve pro caso raro de o
 * postback falhar E a pessoa demorar — e como a rodada é de 30 em 30 minutos,
 * o mesmo pedido é reconferido várias vezes antes de sair da janela.
 */
const JANELA_H = 24;
const MAX_POR_RODADA = 80;
/** Recém-criado ainda pode estar no caminho normal do webhook. */
const IDADE_MIN_MIN = 12;

/**
 * ── A SEGUNDA VARREDURA: PAGOU, A MÚSICA FICOU PRONTA DEPOIS ─────
 *
 * A varredura de cima pega o pagamento que o webhook PERDEU. Esta pega o
 * oposto: o webhook chegou certinho, mas naquele instante a música ainda não
 * existia. Ele registra `entrega: "sem-musica"` e segue (woovi.ts:414). A
 * música fica pronta minutos depois e NINGUÉM avisa o comprador.
 *
 * Nenhum dos dois vigias existentes cobria isso:
 *
 *   este mesmo arquivo, acima, só olha pedido `pendente`. O caso aqui já
 *   está `pago`, então passava direto.
 *
 *   `repescarFalhadas` recoloca a música na fila, mas quem entrega é o
 *   fluxo do pagamento, que já passou.
 *
 * Aconteceu em 09/09/2026: a kie.ai devolveu 500 por uma hora, 37 músicas
 * falharam e duas eram de comprador. Uma delas ficou pronta e o dono só
 * soube porque alguém foi olhar na mão. É o mesmo desenho de falha que virou
 * contestação em 04/09.
 *
 * A janela é maior que a de cima porque aqui o dinheiro JÁ entrou: enquanto
 * houver comprador sem entrega, vale continuar procurando.
 */
const ENTREGA_JANELA_H = 72;
const ENTREGA_MAX_POR_RODADA = 40;
/**
 * Dá tempo do caminho normal acontecer antes de a gente entrar por cima.
 * Geração leva ~2 minutos; 15 cobre a fila cheia sem pisar no webhook.
 */
const ENTREGA_IDADE_MIN_MIN = 15;

/**
 * OXXO/SPEI da Ballad (29/10). A ficha vale alguns dias e é paga na loja bem
 * depois de gerada, por isso a janela é maior que a do PIX. O teto e o tempo
 * máximo seguram a rodada dentro dos 60s da função.
 */
const DLOCAL_JANELA_H = 96;
const DLOCAL_MAX_POR_RODADA = 30;
const DLOCAL_TEMPO_MAX_MS = 40_000;

function db() {
  const url = process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase env ausente");
  return createClient(url, key, { auth: { persistSession: false } });
}

function autorizado(req: IncomingMessage): boolean {
  const esperado = process.env.CRON_SECRET;
  if (!esperado) return false;
  const cru = String(req.headers.authorization ?? "");
  return segredoConfere(cru.startsWith("Bearer ") ? cru.slice(7) : cru, esperado);
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (!autorizado(req)) {
    res.statusCode = 401;
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ erro: "nao autorizado" }));
    return;
  }

  const sb = db();
  const agora = Date.now();
  // ── UM PEDIDO SÓ, A PEDIDO DA FOLHA DO PIX (09/10) ──────────────
  //
  // Em 09/10 o Asaas segurou os postbacks e entregou em lotes (9 de uma vez às
  // 10h23, depois 50 minutos de nada). Quem pagava ficava até 30 minutos
  // olhando a folha sem a música liberar, porque o único conserto era esta
  // rodada de 30 em 30. Com `?pedido=asaas:<id>`, a sonda da folha
  // (`pixFoiPago`) pede a conferência DAQUELE pedido na hora: mesmas travas,
  // mesma entrega, sem idade mínima e sem a segunda varredura nem o aviso.
  const pedidoUnico = (() => {
    try {
      const v = new URL(req.url ?? "", "http://x").searchParams.get("pedido") ?? "";
      return /^(asaas|woovi):[A-Za-z0-9_-]{6,60}$/.test(v) ? v : null;
    } catch {
      return null;
    }
  })();
  const consertados: Array<{ email: string; pedido: string; horas: number; entregue: boolean }> = [];
  const semResposta: string[] = [];
  /** Pagou, música ficou pronta depois, e-mail de entrega nunca saiu. */
  const semEntrega: Array<{ email: string; horas: number; entregue: boolean }> = [];

  try {
    let consulta = sb
      .from("pedidos")
      .select("id, payment_id, gateway, email, telefone, quiz_response_id, valor_centavos, created_at, bump_video, bump_quadro, status_gateway")
      .eq("status", "pendente");
    if (pedidoUnico) consulta = consulta.eq("payment_id", pedidoUnico);
    const { data: pendentes } = await consulta
      // Os dois gateways de PIX. Ver o comentario dentro do laco.
      .in("gateway", ["woovi", "asaas"])
      // Um pedido só olha 7 dias: é o suporte conferindo quem disse "paguei"
      // ontem (o PIX do Asaas continua pagável depois de vencer).
      .gte("created_at", new Date(agora - (pedidoUnico ? 7 * 24 : JANELA_H) * 3600000).toISOString())
      .lte("created_at", new Date(agora - (pedidoUnico ? 0 : IDADE_MIN_MIN) * 60000).toISOString())
      // DO MAIS NOVO PRO MAIS VELHO, e isto é o conserto de 11/09/2026.
      //
      // Ascendente com teto era um ponto cego que se abria sozinho: naquele
      // dia havia 107 pendentes na janela e o teto é 80, então os 27 mais
      // RECENTES nunca eram conferidos. Um comprador ficou 4h18 sem entrega
      // na posição 88 da fila, com o vigia rodando de 30 em 30 minutos e
      // devolvendo `consertados: []` em todas.
      //
      // E a fila só passa de 80 em dia de muito PIX não pago — ou seja, o
      // vigia cegava exatamente no dia em que ele é necessário.
      //
      // Descendente inverte o risco pro lado certo: quem acabou de pagar é
      // conferido na hora, e um pedido continua sendo reconferido até 80
      // mais novos aparecerem na frente (~10h no volume de hoje). Quem paga,
      // paga em minutos — 10h é folga de sobra.
      .order("created_at", { ascending: false })
      .limit(MAX_POR_RODADA);

    for (const p of pendentes ?? []) {
      // O GATEWAY DE CADA LINHA, e não a Woovi cravada.
      //
      // Até 12/09/2026 esta varredura só olhava `gateway = woovi`. Com o PIX
      // migrado pro Asaas na noite de 11/09, pagamento no Asaas cujo webhook
      // se perdesse ficava pendente pra sempre: ninguém reconsultava. Foi o
      // formato exato de um cliente que mandou comprovante e continuava
      // "pendente" na plataforma de recuperação.
      const cliente = p.gateway === "asaas" ? asaasPix : woovi;
      const idExterno = String(p.payment_id).replace(/^(woovi|asaas):/, "");
      let st;
      try {
        // Upsell no Asaas: a linha guarda a NOSSA referência (`up:...`), e o
        // `consultar` só entende o id deles. Ver `consultarPorReferencia`.
        st = p.gateway === "asaas" && idExterno.startsWith("up:")
          ? await consultarPorReferencia(idExterno)
          : await cliente.consultar(idExterno);
      } catch {
        // Falha de rede não vira silêncio: entra no relatório e a próxima
        // rodada tenta de novo. Foi um `catch` vazio que fez a primeira
        // varredura PERDER justamente o caso que a motivou.
        semResposta.push(p.payment_id);
        continue;
      }
      if (!st?.pago) continue;

      // ── AS TRAVAS ANTES DE LIBERAR ────────────────────────────
      //
      // Valor divergente é o sinal de que estou olhando a cobrança errada, e
      // liberar produto em cima disso é pior que não liberar.
      if (st.valorCentavos != null && st.valorCentavos !== p.valor_centavos) {
        console.error(`[vigia-pagamento] valor divergente em ${p.payment_id}: ${st.valorCentavos} vs ${p.valor_centavos}`);
        // AVISA UMA VEZ (29/10). Antes era só o log: pago e não liberado em
        // silêncio. O vigia roda de 30 em 30 minutos sobre 72h, então a marca
        // no `status_gateway` (só lida pelo painel de recuperação) segura o
        // aviso repetido; o pedido continua pendente, pra liberar à mão.
        if (p.status_gateway !== MARCA_DIVERGENTE) {
          await avisarDonos({
            assunto: "PIX pago com valor divergente: NÃO liberado (vigia de pagamento)",
            html:
              `<p>${p.payment_id}: esperado ${p.valor_centavos}, pago ${st.valorCentavos}</p>` +
              `<p>${p.email ?? "sem e-mail"} · quiz ${p.quiz_response_id ?? "-"}</p>` +
              `<p>Conferir no painel do gateway e liberar ou devolver à mão.</p>`,
          }).catch((err) => console.error("[vigia-pagamento] aviso de divergência falhou:", err));
          await sb
            .from("pedidos")
            .update({ status_gateway: MARCA_DIVERGENTE })
            .eq("id", p.id)
            .eq("status", "pendente");
        }
        continue;
      }

      // A data DELES, não a de agora: um conserto de cinco dias depois não pode
      // virar receita de hoje no painel financeiro. MAS NUNCA NO FUTURO (09/10):
      // o Asaas manda só o DIA, e `diaAsaasParaInstante` crava meio-dia; um
      // pagamento das 9h confirmado aqui às 10h ficava "pago às 12h". O CSV
      // de conversões do Google leva esse horário, e conversão no futuro é
      // recusada. Dia de hoje vira agora.
      // E o meio-dia cravado de HOJE também vira agora (`pagoEmParaPaidAt`).
      const paidAt = pagoEmParaPaidAt(st.pagoEm);
      const { data: marcados, error: erroUp } = await sb
        .from("pedidos")
        .update({
          status: "pago",
          paid_at: paidAt,
          status_gateway: st.statusCru,
          taxa_centavos: st.taxaCentavos,
          titular_pix: st.titularPix,
        })
        .eq("payment_id", p.payment_id)
        // Só sai de `pendente`: se o webhook chegou entre a consulta e agora,
        // esta escrita não pisa em cima dele.
        .eq("status", "pendente")
        .select("id");
      if (erroUp) {
        console.error(`[vigia-pagamento] falha ao marcar ${p.payment_id}:`, erroUp.message);
        continue;
      }
      // Ninguém mudou: o webhook (ou outra conferência da folha, que agora roda
      // em paralelo com esta) marcou primeiro e é dele a entrega. Seguir daqui
      // mandaria a entrega em dobro.
      if (!marcados?.length) continue;

      // ── UPSELL: O PRODUTO É CRÉDITO OU QUADRO, NÃO MÚSICA ─────────
      //
      // Até 15/09/2026 isto caía no bloco de baixo, que procura música pelo
      // quiz. Upsell não tem quiz: o pedido virava pago e ninguém recebia nada.
      if (/^(woovi|asaas):up:/.test(String(p.payment_id))) {
        const oferta = ofertaDaReferencia(String(p.payment_id));
        let liberado = false;
        if (oferta && p.email) {
          const r = await creditarUpsell(sb, {
            oferta,
            email: p.email,
            pedidoId: p.id,
            nota: { gateway: p.gateway, referencia: idExterno, via: "vigia-pagamento" },
          });
          liberado = !r.erro;
          if (r.erro) console.error(`[vigia-pagamento] upsell pago e NÃO liberado ${p.payment_id}:`, r.erro);
        } else {
          console.error(`[vigia-pagamento] upsell pago sem oferta ou e-mail: ${p.payment_id}`);
        }
        consertados.push({
          email: p.email,
          pedido: p.payment_id,
          horas: Math.round((agora - Date.parse(p.created_at)) / 3600000),
          entregue: liberado,
        });
        continue;
      }

      // ── UM QUIZ, UMA ENTREGA (08/10) ─────────────────────────────
      //
      // A mesma trava dos webhooks (Woovi, Asaas, Stripe). Este é o caminho de
      // quem teve o webhook PERDIDO, e o segundo pagamento do mesmo quiz (o QR
      // vencido que continuava pagável no Asaas, caso do bb9effb8… em 06/10)
      // passaria por aqui sem trava nenhuma: entregaria de novo, calado. O
      // pedido fica `pago` (o dinheiro entrou), a entrega não se repete, e os
      // donos são avisados pra devolver.
      if (p.quiz_response_id) {
        const { data: pagosDoQuiz } = await sb
          .from("pedidos")
          .select("payment_id, status, dinheiro_entrou")
          .eq("quiz_response_id", p.quiz_response_id)
          .eq("status", "pago")
          .limit(20);
        const anterior = outroPagamentoDoQuiz(pagosDoQuiz, String(p.payment_id));
        if (anterior) {
          await avisarDonos({
            assunto: "PAGOU DUAS VEZES: devolver (vigia de pagamento)",
            html:
              `<p>O mesmo quiz recebeu dois pagamentos (o webhook do segundo se perdeu).</p>` +
              `<p>quiz: ${p.quiz_response_id}<br>agora: ${p.payment_id} (${p.valor_centavos})` +
              `<br>antes: ${anterior.payment_id}</p>` +
              `<p>A entrega NÃO foi repetida. Devolver um dos dois no painel do gateway.</p>`,
          });
          continue;
        }
      }

      // ── A ENTREGA, PELO MESMO CAMINHO DO WEBHOOK ──────────────
      let entregue = false;
      try {
        const musica = p.quiz_response_id ? await musicaDoQuiz(sb, p.quiz_response_id) : null;
        if (musica) {
          await refazerSeFaltou(sb, musica);
          const r = await mandarEmailDeEntrega(sb, { email: p.email, musica });
          entregue = r.ok;
        }
      } catch (err) {
        console.error(`[vigia-pagamento] entrega falhou em ${p.payment_id}:`, err);
      }

      // ── O RESTO DO PÓS-PAGAMENTO, IGUAL AO WEBHOOK (16/10) ────────
      //
      // Quando o vigia ganha a corrida, o webhook chega depois e sai como
      // duplicado: o que só ele fazia (bump, auditoria `asaas_pago`, venda
      // do TikTok pelo servidor) não acontecia nunca. 12,7% dos PIX em 7 dias.
      if ((p.bump_video === true || p.bump_quadro === true) && p.email) {
        try {
          const musicaBump = p.quiz_response_id ? await musicaDoQuiz(sb, p.quiz_response_id) : null;
          const erros = await liberarItensDoBump(sb, {
            email: p.email,
            pedidoId: p.id,
            musicaId: musicaBump?.id ?? null,
            video: p.bump_video === true,
            quadro: p.bump_quadro === true,
          });
          if (erros.length) {
            await avisarDonos({
              assunto: "Bump pago e NAO liberado (vigia de pagamento)",
              html: `<p>${erros.join("<br>")}<br>${p.email} · ${p.payment_id}</p>`,
            });
          }
        } catch (err) {
          console.error(`[vigia-pagamento] bump falhou em ${p.payment_id}:`, err);
        }
      }

      // A música a mais (teste `natal_pacote`): o mesmo crédito do webhook.
      // Referência da Woovi = o payment_id sem o prefixo; no Asaas, a coluna.
      if (p.email) {
        try {
          const ref = String(p.payment_id).replace(/^woovi:/, "");
          if (await levouMusicaExtra(sb, { pedidoId: p.id, referencia: ref })) {
            const erroMusica = await creditarMusicaExtra(sb, { email: p.email, pedidoId: p.id });
            if (erroMusica) {
              await avisarDonos({
                assunto: "Musica a mais paga e NAO creditada (vigia de pagamento)",
                html: `<p>${erroMusica}<br>${p.email} · ${p.payment_id}</p>`,
              });
            }
          }
        } catch (err) {
          console.error(`[vigia-pagamento] música a mais falhou em ${p.payment_id}:`, err);
        }
      }
      if (p.gateway === "asaas") {
        try {
          await sb.from("funnel_events").insert({
            event_name: "asaas_pago",
            event_data: {
              paymentId: p.payment_id,
              valor: st.valorCentavos ?? p.valor_centavos,
              taxa: st.taxaCentavos ?? null,
              quiz_response_id: p.quiz_response_id,
              via: "vigia-pagamento",
            },
          });
        } catch {
          // auditoria nunca derruba a rodada
        }
        if (p.quiz_response_id && p.email) {
          await subirVendaTiktok(sb, {
            quizId: p.quiz_response_id,
            eventId: idExterno,
            paymentId: p.payment_id,
            valorCentavos: p.valor_centavos,
            email: p.email,
            telefone: (p.telefone as string | null) ?? null,
            via: "vigia-pagamento",
          });
        }
      }

      consertados.push({
        email: p.email,
        pedido: p.payment_id,
        horas: Math.round((agora - Date.parse(p.created_at)) / 3600000),
        entregue,
      });
    }

    // ── OXXO E SPEI DA BALLAD (dLocal Go), QUANDO O AVISO SE PERDE (29/10) ──
    //
    // A ficha do OXXO é paga na loja horas (ou dias) depois, com a folha já
    // fechada: o único caminho até a entrega era o aviso da dLocal. Se ele se
    // perdesse (ou a nossa rota respondesse erro por 30 dias seguidos), o
    // mexicano pagava em dinheiro e não recebia nada. Esta passada reconsulta
    // os pendentes `dlocalgo` pela mesma `confirmarPagamentoDlocal` do aviso e
    // da folha: ela só entrega na chamada que VIROU o pedido de pendente pra
    // pago (update condicional), então correr junto com o aviso não duplica.
    //
    // Janela de 96h, contando a ficha VENCIDA há pouco: o pedido continua
    // `pendente` no banco depois que `pix_expira` passa, e a loja pode ter
    // recebido no último minuto. Só onde a dLocal está configurada: na
    // Serenata `dlocalConfigurado()` é falso e a passada nem consulta o banco.
    // Erro por pedido é anotado e a próxima rodada tenta de novo.
    if (!pedidoUnico && dlocalConfigurado()) {
      try {
        const { data: oxxo, error: erroOxxo } = await sb
          .from("pedidos")
          .select("payment_id, email, created_at")
          .eq("status", "pendente")
          .eq("gateway", "dlocalgo")
          .gte("created_at", new Date(agora - DLOCAL_JANELA_H * 3600000).toISOString())
          .lte("created_at", new Date(agora - IDADE_MIN_MIN * 60000).toISOString())
          .order("created_at", { ascending: false })
          .limit(DLOCAL_MAX_POR_RODADA);
        if (erroOxxo) throw new Error(erroOxxo.message);
        for (const p of oxxo ?? []) {
          // O `maxDuration` é de 60s e a passada do PIX vem antes: o que não
          // couber fica pra rodada seguinte, sem derrubar a resposta do cron.
          if (Date.now() - agora > DLOCAL_TEMPO_MAX_MS) break;
          const id = String(p.payment_id).replace(/^dlocalgo:/, "");
          if (!idDlocalValido(id)) continue;
          try {
            const r = await confirmarPagamentoDlocal(sb, id);
            if (r.ok && !r.duplicado) {
              consertados.push({
                email: String(p.email ?? ""),
                pedido: String(p.payment_id),
                horas: Math.round((agora - Date.parse(p.created_at as string)) / 3600000),
                entregue: r.entregue,
              });
            }
          } catch (err) {
            console.error(`[vigia-pagamento] dLocal ${p.payment_id} não respondeu:`, err);
            semResposta.push(String(p.payment_id));
          }
        }
      } catch (err) {
        console.error("[vigia-pagamento] passada da dLocal pulada nesta rodada:", err);
      }
    }

    // Conferência de um pedido só (a folha do PIX): responde aqui. A segunda
    // varredura e o aviso aos donos são da rodada do cron; o aviso, a cada
    // sonda da folha, viraria um e-mail por venda num dia de postback lento.
    if (pedidoUnico) {
      res.statusCode = 200;
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ ok: true, pedido: pedidoUnico, pago: consertados.length > 0, entregue: consertados[0]?.entregue ?? false }));
      return;
    }

    // ── SEGUNDA VARREDURA: PAGO, SEM E-MAIL DE ENTREGA ───────────
    //
    // Ver o bloco de constantes lá em cima pro caso que motivou isto.
    for (const p of await (async () => {
      // ── A JANELA INTEIRA, E NÃO OS 40 MAIS NOVOS (08/10) ──────
      //
      // Até 08/10 o teto de 40 vinha ANTES do filtro de "quem já recebeu":
      // com ~150 vendas por dia, os 40 mais novos são as últimas 4 a 6 horas,
      // todas já entregues pelo caminho normal. Quem teve a entrega falhada
      // de manhã sumia da lista à tarde e nunca mais era tentado. Agora lê os
      // pagos da janela inteira (paginado: o PostgREST corta em 1000 calado),
      // tira quem já recebeu, e SÓ ENTÃO aplica o teto. Ver
      // `src/lib/entrega-atrasada.ts`.
      //
      // FALHA FECHADA: qualquer consulta que falhar aqui pula a varredura
      // nesta rodada. "Não sei quem já recebeu" lido como "ninguém recebeu"
      // mandaria a entrega de novo pra todo comprador de três dias.
      try {
        const desde = new Date(agora - ENTREGA_JANELA_H * 3600000).toISOString();
        const ate = new Date(agora - ENTREGA_IDADE_MIN_MIN * 60000).toISOString();
        const pagos = await todasAsPaginas<{
          id: string; payment_id: string; email: string; quiz_response_id: string | null; paid_at: string;
        }>((de, fim) =>
          sb
            .from("pedidos")
            .select("id, payment_id, email, quiz_response_id, paid_at")
            .eq("status", "pago")
            .not("dinheiro_entrou", "is", false)
            .not("quiz_response_id", "is", null)
            .gte("paid_at", desde)
            .lte("paid_at", ate)
            // DESCENDENTE (11/09): quem acabou de ficar sem entrega vem
            // primeiro. O `id` desempata pra a paginação não pular linha.
            .order("paid_at", { ascending: false })
            .order("id", { ascending: false })
            .range(de, fim),
        );
        if (!pagos.length) return [];

        // Quem JÁ recebeu, em lotes: centenas de uuid num `.in()` só estouram
        // o tamanho da URL. Um `select` por pedido estouraria o tempo.
        const jaFoi = new Set<string>();
        const quizzes = [...new Set(pagos.map((x) => x.quiz_response_id).filter((x): x is string => !!x))];
        for (const lote of emLotes(quizzes, 100)) {
          const { data: enviados, error } = await sb
            .from("emails_enviados")
            .select("quiz_response_id")
            .eq("template", "entrega")
            .in("quiz_response_id", lote);
          if (error) throw new Error(`emails_enviados: ${error.message}`);
          for (const e of enviados ?? []) if (e.quiz_response_id) jaFoi.add(e.quiz_response_id as string);
        }
        return faltamEntregar(pagos, jaFoi, ENTREGA_MAX_POR_RODADA);
      } catch (err) {
        console.error("[vigia-pagamento] varredura de entrega pulada nesta rodada:", err);
        return [];
      }
    })()) {
      try {
        const musica = await musicaDoQuiz(sb, p.quiz_response_id as string);
        // Sem música pronta ainda não é o nosso caso: é geração em curso, e
        // o caminho normal ainda vai entregar. Entrar aqui mandaria o
        // "em produção" por cima de quem já recebeu esse mesmo aviso.
        if (!musica || musica.status !== "pronta") continue;

        await refazerSeFaltou(sb, musica);
        const r = await mandarEmailDeEntrega(sb, { email: p.email, musica });
        semEntrega.push({
          email: p.email,
          horas: Math.round((agora - Date.parse(p.paid_at as string)) / 3600000),
          entregue: r.ok,
        });
      } catch (err) {
        console.error(`[vigia-pagamento] entrega atrasada falhou em ${p.payment_id}:`, err);
      }
    }

    if (semEntrega.length && process.env.RESEND_API_KEY) {
      await avisarDonos({
        extras: PARA,
        assunto: `📦 ${semEntrega.length} comprador(es) pagaram e ficaram sem o e-mail de entrega`,
        html:
          `<p><strong>Estes pagaram, a música ficou pronta DEPOIS, e ninguém avisou.</strong> ` +
          `Acabei de mandar a entrega.</p>` +
          `<ul>${semEntrega.map((c) =>
            `<li>${c.email} — esperando há ${c.horas}h — ${c.entregue ? "entregue agora" : "FALHOU, olhe este"}</li>`).join("")}</ul>` +
          `<p>Quase sempre a causa é o provedor de música ter recusado no instante do pagamento. ` +
          `Vale conferir <code>scratch/falhas-24h.mjs</code> pra ver se foi uma janela ruim do provedor ` +
          `ou algo nosso.</p>`,
      });
    }

    // ── O AVISO ──────────────────────────────────────────────────
    //
    // Conserto silencioso esconde a causa. Cada linha aqui é um webhook que
    // se perdeu, e é isso que precisa ser investigado — não o conserto.
    if (consertados.length && process.env.RESEND_API_KEY) {
      await avisarDonos({
        extras: PARA,
        assunto: `💸 ${consertados.length} pagamento(s) que o webhook perdeu — já liberados`,
        html:
          `<p><strong>Achei ${consertados.length} pessoa(s) que pagaram e o nosso banco não sabia.</strong> ` +
          `Já marquei como pago e disparei a entrega.</p>` +
          `<ul>${consertados.map((c) =>
            `<li>${c.email} — esperando há ${c.horas}h — entrega ${c.entregue ? "enviada" : "FALHOU, olhe este"}</li>`).join("")}</ul>` +
          `<p>O conserto é automático; a <strong>causa não é</strong>. Cada linha acima é um postback da Woovi ` +
          `que não chegou ou que o nosso lado recusou. Vale olhar o log da Vercel no horário de cada uma.</p>` +
          (semResposta.length
            ? `<p>${semResposta.length} cobrança(s) não responderam nesta rodada; a próxima tenta de novo.</p>`
            : ""),
      });
    }

    res.statusCode = 200;
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ ok: true, conferidos: (pendentes ?? []).length, consertados, semResposta: semResposta.length, entregasAtrasadas: semEntrega }));
  } catch (err) {
    console.error("[vigia-pagamento] falhou:", err);
    res.statusCode = 500;
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ erro: String((err as Error)?.message ?? err) }));
  }
}
