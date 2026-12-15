// TESTE `video_agora` (Serenata, a ligar; aprovado pelo dono): o vídeo-presente
// oferecido NA /obrigado, logo depois de pagar a música.
//
//   A = a /obrigado de sempre. O vídeo continua sendo vendido depois, no
//       editor, a R$ 24,90.
//   B = um cartão na /obrigado, ABAIXO do "Ouvir minha música completa": o
//       vídeo por R$ 19,90 só nesta tela. Depois, ele segue no editor pelo
//       preço normal. Ela paga agora e sobe as fotos depois, no editor, igual
//       ao vídeo comprado no checkout (nasce `aguardando_fotos`).
//
// ── O PREÇO É DECIDIDO NO SERVIDOR ───────────────────────────────
//
// O navegador só diz DE ONDE vem o pedido (`origem: "video_agora"`). Os
// R$ 19,90 saem daqui (`valorDoVideoNoUpsell`) e só quando o servidor confere,
// lendo o banco: Serenata, quiz em português, experimento ATIVO, braço do quiz
// (`attribution.exp.video_agora`) começando por B, música paga em dinheiro há
// menos de 2 horas, nenhum vídeo dessa música (nem comprado, nem no bump) e
// nenhum cupom que já desconte o vídeo. Faltou qualquer uma: preço normal.
// Mandar `origem` à mão pelo DevTools não muda nada que o servidor não confira.
//
// O pedido grava o próprio `valor_centavos` (1990), e os webhooks conferem o
// pagamento contra ele (`valorAceitoNoUpsell`, `cupom.ts`).
//
// ── QUEM ENTRA NA CONTA ──────────────────────────────────────────
//
// `video_agora_exposto` {braco} sai nos DOIS braços, uma vez por sessão, quando
// o servidor diz que a pessoa é elegível. `video_agora_clicou` no B.
//
// Ler por RECEITA DE VÍDEO POR COMPRADOR EXPOSTO em 7 dias, SOMANDO o vídeo
// comprado depois no editor a R$ 24,90: o risco do B é só adiantar, mais
// barato, uma venda que sairia de qualquer jeito (hoje ~12% dos compradores
// levam o vídeo). Age depois da compra: no `POS_COMPRA` do `vigiaExperimento`.
//
// SEM IMPORT `@/`: este arquivo chega no Node da Vercel pelos upsells.

import type { SupabaseClient } from "@supabase/supabase-js";
import { centavosComCupom, codigoAplicado } from "./cupom.js";
import { VIDEO_A_CENTAVOS, centavosDoVideoDaMusica } from "./preco-video.js";

export const EXP_VIDEO_AGORA = "video_agora";
/** O que a folha da /obrigado manda pro servidor. Só diz de onde veio, nunca quanto. */
export const ORIGEM_VIDEO_AGORA = "video_agora";
export const VIDEO_AGORA_CENTAVOS = 1990;
/**
 * BALLAD (15/12, Ralph: "aplica todos esses testes ab novos na ballad tb"; US$ 9
 * escolhido por ele contra os US$ 12 de sempre). É a CHAVE em centavos de dólar
 * da tabela de cada país (`mercados.ts`, `precos[900]`): o caixa cobra o preço
 * de loja do país, e o pedido grava o dólar do que se cobrou, como a música.
 */
export const VIDEO_AGORA_USD_CENTAVOS = 900;
/** O vídeo de sempre na Ballad, a mesma chave (`creditos.ts`, `precoUsd` 12). */
const VIDEO_BALLAD_USD_CENTAVOS = 1200;
/** Quanto tempo depois de pagar a música a /obrigado ainda conta como "esta tela". */
export const JANELA_VIDEO_AGORA_MS = 2 * 3600_000;

/** Pela INICIAL, como a roleta: renomear B -> B2 não desliga em silêncio. */
export function bracoVideoAgora(v: string | null | undefined): "A" | "B" | null {
  const k = String(v ?? "")
    .trim()
    .toUpperCase();
  if (k.startsWith("B")) return "B";
  if (k.startsWith("A")) return "A";
  return null;
}

export type FatosVideoAgora = {
  ballad: boolean;
  /** `quiz_responses.locale` da música. */
  locale: string | null;
  /** A linha `video_agora` de `experimentos` está ativa. */
  ativo: boolean;
  /** `attribution.exp.video_agora` do quiz da música. */
  braco: string | null | undefined;
  /** `paid_at` do pedido da música. */
  pagoEm: string | Date | null;
  agora: Date;
  /** Falso em crédito e cortesia (R$ 0). */
  dinheiroEntrou: boolean;
  /** Já existe linha em `videos` pra essa música. */
  temVideo: boolean;
  /** A música foi comprada com o vídeo no order bump. */
  bumpVideo: boolean;
  /** Cupom do pedido da música e o da tela: se algum desconta o vídeo, fica de fora. */
  cupons: Array<string | null | undefined>;
};

export type DecisaoVideoAgora = {
  /** Entra na conta do teste (exposto), nos dois braços. */
  elegivel: boolean;
  braco: "A" | "B" | null;
  /** O preço do vídeo nesta tela, ou null = o preço normal. */
  centavos: number | null;
};

export function decidirVideoAgora(f: FatosVideoAgora): DecisaoVideoAgora {
  const braco = bracoVideoAgora(f.braco);
  const pago = f.pagoEm ? new Date(f.pagoEm).getTime() : NaN;
  const desde = f.agora.getTime() - pago;
  const naJanela = Number.isFinite(desde) && desde >= -60_000 && desde <= JANELA_VIDEO_AGORA_MS;
  // Com um cupom que já desconta o vídeo, "R$ 19,90 só aqui, depois R$ 24,90"
  // deixaria de ser verdade pra essa pessoa (METADE daria R$ 12,45 no editor).
  const normal = f.ballad ? VIDEO_BALLAD_USD_CENTAVOS : VIDEO_A_CENTAVOS;
  const cupomNoVideo = f.cupons.some(
    (c) => Boolean(c) && centavosComCupom(normal, c, f.agora, "video") < normal,
  );
  // Serenata: o funil pt. Ballad (15/12): os funis en e es.
  const idiomaCerto = f.ballad ? f.locale === "en" || f.locale === "es" : f.locale === "pt";
  const elegivel =
    idiomaCerto &&
    f.ativo &&
    braco !== null &&
    naJanela &&
    f.dinheiroEntrou &&
    !f.temVideo &&
    !f.bumpVideo &&
    !cupomNoVideo;
  const especial = f.ballad ? VIDEO_AGORA_USD_CENTAVOS : VIDEO_AGORA_CENTAVOS;
  return { elegivel, braco, centavos: elegivel && braco === "B" ? especial : null };
}

/**
 * O STATUS DE NASCIMENTO do vídeo pago no upsell. Sem foto nenhuma (o caso da
 * /obrigado, onde ela ainda não subiu nada), nasce esperando as fotos e NÃO
 * renderiza: um vídeo feito agora sairia com o fundo da marca no lugar das
 * fotos de vocês. Mesmo desenho do bump (`liberarVideoDoBump`). Com foto, o de
 * sempre (null): render na hora.
 */
export function statusDoVideoNovo(fotos: number): "aguardando_fotos" | null {
  return fotos > 0 ? null : "aguardando_fotos";
}

type Linha = Record<string, unknown> | null;

/** Os fatos, lidos do banco pela música. Erro de leitura = fora do teste. */
export async function decisaoVideoAgoraDaMusica(
  db: SupabaseClient,
  musicaId: string | null | undefined,
  opcoes: { agora: Date; ballad: boolean; cupomDaTela?: string | null },
): Promise<DecisaoVideoAgora> {
  const fora: DecisaoVideoAgora = { elegivel: false, braco: null, centavos: null };
  if (!musicaId) return fora;
  try {
    const { data: m } = await db
      .from("musicas")
      .select("id, quiz_response_id")
      .eq("id", musicaId)
      .maybeSingle();
    const quizId = (m as Linha)?.quiz_response_id as string | null | undefined;
    if (!quizId) return fora;

    const [{ data: q }, { data: pedido }, { data: video }, { data: exp }] = await Promise.all([
      db.from("quiz_responses").select("locale, attribution").eq("id", quizId).maybeSingle(),
      db
        .from("pedidos")
        .select("paid_at, dinheiro_entrou, valor_centavos, bump_video, cupom")
        .eq("quiz_response_id", quizId)
        .eq("status", "pago")
        // O PRIMEIRO pago é a música (a mesma regra do `sessaoJaPagou`).
        .order("paid_at", { ascending: true, nullsFirst: false })
        .limit(1)
        .maybeSingle(),
      db.from("videos").select("id").eq("musica_id", musicaId).limit(1).maybeSingle(),
      db.from("experimentos").select("ativo").eq("id", EXP_VIDEO_AGORA).maybeSingle(),
    ]);
    const p = pedido as Linha;
    if (!p) return fora;
    const attribution = (q as Linha)?.attribution as
      { exp?: Record<string, string> } | null | undefined;
    return decidirVideoAgora({
      ballad: opcoes.ballad,
      locale: ((q as Linha)?.locale as string | null | undefined) ?? null,
      ativo: (exp as Linha)?.ativo === true,
      braco: attribution?.exp?.[EXP_VIDEO_AGORA],
      pagoEm: (p.paid_at as string | null | undefined) ?? null,
      agora: opcoes.agora,
      dinheiroEntrou: p.dinheiro_entrou !== false && Number(p.valor_centavos ?? 1) > 0,
      temVideo: Boolean(video),
      bumpVideo: p.bump_video === true,
      cupons: [p.cupom as string | null | undefined, opcoes.cupomDaTela],
    });
  } catch (err) {
    console.error("[video_agora] leitura falhou:", err);
    return fora;
  }
}

/**
 * O PREÇO DO VÍDEO NO UPSELL (PIX e cartão), num lugar só.
 *
 * Com `origem` da /obrigado e o servidor confirmando o braço B: R$ 19,90, sem
 * cupom em cima. Em qualquer outro caso, o de sempre: o preço da música
 * (`centavosDoVideoDaMusica`) com o cupom que vier.
 */
export async function valorDoVideoNoUpsell(
  db: SupabaseClient,
  args: {
    musicaId: string | null | undefined;
    origem: string | null | undefined;
    cupom: string | null | undefined;
    agora: Date;
    ballad: boolean;
  },
): Promise<{ valorCentavos: number; cupomAplicado: string | null; videoAgora: boolean }> {
  // Só a Serenata cobra por aqui (PIX e cartão do Asaas). A Ballad cobra pelo
  // Stripe e pela dLocal, que leem `decisaoVideoAgoraDaMusica` direto.
  if (args.origem === ORIGEM_VIDEO_AGORA && args.musicaId && !args.ballad) {
    const d = await decisaoVideoAgoraDaMusica(db, args.musicaId, {
      agora: args.agora,
      ballad: args.ballad,
      cupomDaTela: args.cupom,
    });
    if (d.centavos) return { valorCentavos: d.centavos, cupomAplicado: null, videoAgora: true };
  }
  const catalogo = await centavosDoVideoDaMusica(db, args.musicaId ?? null);
  return {
    valorCentavos: centavosComCupom(catalogo, args.cupom, args.agora, "video"),
    cupomAplicado: codigoAplicado(catalogo, args.cupom, args.agora, "video"),
    videoAgora: false,
  };
}
