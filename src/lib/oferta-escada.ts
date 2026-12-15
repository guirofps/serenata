// TESTE `oferta_escada` (Serenata, 15/12; Ralph escolheu a opção 1 de três
// desenhos, `docs/oferta-3-opcoes.html`): a caixa de preço da oferta vira uma
// escada de três planos.
//
//   A = o preço único de hoje (R$ 38).
//   B = três planos, com "Música + vídeo" já marcado e o selo "Recomendado":
//       só a música R$ 38 · música + vídeo R$ 54,90 (de R$ 62,90) ·
//       presente completo, com o quadro, R$ 69,90 (de R$ 87,70).
//
// ── O PREÇO SAI DO CATÁLOGO DO SERVIDOR ──────────────────────────
//
// O plano vira um item do order bump (`video_escada`, `completo_escada` em
// `bump.ts`): o navegador diz QUAL plano, o servidor soma o item ao preço do
// braço de `preco` (`criar-pix.ts`, `criar-cartao.ts`), e o pagamento libera o
// vídeo (esperando as fotos) e o quadro pelo mesmo caminho do bump. O que a
// tela mostra é `valorComItem` da mesma base: tela e cobrança não divergem.
//
// ── O RISCADO É VERDADE ──────────────────────────────────────────
//
// A soma dos avulsos que já vendemos depois da compra (vídeo e quadro, preços
// de `creditos.ts`). Nunca um número escrito à mão.
//
// ── "RECOMENDADO", NÃO "MAIS ESCOLHIDO" ──────────────────────────
//
// Sem dado, "mais escolhido" seria alegação inventada.
//
// ── QUEM FICA DE FORA ────────────────────────────────────────────
//
// Cupom, convite e crédito: já pagam outro valor, e a escada falaria de um
// preço que não é o deles. A roleta (`roleta_checkout`) convive: o desconto
// dela é só na música, e o item soma por cima.
//
// ── COMO LER ─────────────────────────────────────────────────────
//
// RECEITA POR LEAD por braço (`attribution.exp.oferta_escada`), SOMANDO os
// vídeos e quadros comprados depois no editor nos dois braços. O risco é o
// combo só antecipar, mais barato, o vídeo que ~12% já compram a R$ 24,90.
// Exposto: `oferta_escada_exposto` {braco}, nos dois braços. Plano no clique:
// `oferta_escada_plano` {plano}. Age antes do clique de comprar, então fica
// FORA do `POS_COMPRA` do vigia.

import { BUMPS, valorComItem, type ItemBump } from "./bump";
import { OFERTAS } from "./creditos";
import { comPorcento, valorNaMoeda, type Mercado } from "./mercados";

export const EXP_ESCADA = "oferta_escada";

export type PlanoEscada = "musica" | "video" | "completo";

/** Na ordem da tela. O do meio nasce marcado. */
export const PLANOS_ESCADA: readonly PlanoEscada[] = ["musica", "video", "completo"];
export const PLANO_PADRAO: PlanoEscada = "video";

const ITEM: Record<PlanoEscada, ItemBump | null> = {
  musica: null,
  video: "video_escada",
  completo: "completo_escada",
};

export function itemDoPlano(plano: PlanoEscada): ItemBump | null {
  return ITEM[plano];
}

/**
 * Pela inicial: renomear B -> B2 pra desgrudar sorteados não desliga em silêncio.
 * Serenata: o funil pt. Ballad (15/12): en e es, com DOIS planos (lá não há
 * quadro), ver "BALLAD" abaixo.
 */
export function escadaLigada(variante: string | null | undefined, locale: string, ballad: boolean): boolean {
  const idioma = ballad ? locale === "en" || locale === "es" : locale === "pt";
  if (!idioma) return false;
  return String(variante ?? "").trim().toUpperCase().startsWith("B");
}

export function podeVerEscada(a: { temCupom: boolean; temConvite: boolean; temCredito: boolean }): boolean {
  return !a.temCupom && !a.temConvite && !a.temCredito;
}

const centavosAvulso = (id: "video" | "quadro"): number =>
  Math.round((OFERTAS.find((o) => o.id === id)?.precoBrl ?? 0) * 100);

export type DegrauEscada = {
  plano: PlanoEscada;
  item: ItemBump | null;
  /** O que o servidor cobra: base + item. */
  porCentavos: number;
  /** A soma dos avulsos, riscada. `null` na música sozinha. */
  deCentavos: number | null;
};

/** Os três degraus sobre o preço da música desta pessoa (centavos). */
export function planosDaEscada(baseCentavos: number): DegrauEscada[] {
  return PLANOS_ESCADA.map((plano) => {
    const item = ITEM[plano];
    const avulsos = item
      ? (BUMPS[item].video ? centavosAvulso("video") : 0) + (BUMPS[item].quadro ? centavosAvulso("quadro") : 0)
      : 0;
    return {
      plano,
      item,
      porCentavos: valorComItem(baseCentavos, item),
      deCentavos: item ? baseCentavos + avulsos : null,
    };
  });
}

export type TextoPlano = { titulo: string; detalhe: string; selo?: string };

export const TEXTO_PLANO: Record<PlanoEscada, TextoPlano> = {
  musica: { titulo: "Só a música", detalhe: "MP3, página com fotos, karaokê e QR Code" },
  video: {
    titulo: "Música + vídeo com fotos",
    detalhe: "Tudo da música e o vídeo com a letra acendendo",
    selo: "Recomendado",
  },
  completo: { titulo: "Presente completo", detalhe: "Música, vídeo e quadro A4 pra imprimir" },
};

/** O que entra na lista da folha do pagamento, além da música. */
export function extrasDoItem(item: ItemBump | null): string[] {
  if (!item) return [];
  const out: string[] = [];
  if (BUMPS[item].video) out.push("O vídeo com as fotos de vocês, com a letra acendendo (você sobe as fotos depois)");
  if (BUMPS[item].quadro) out.push("O quadro A4 da letra, pronto pra imprimir");
  return out;
}

// ── BALLAD (15/12) ───────────────────────────────────────────────
//
// Ralph: "aplica todos esses testes ab novos na ballad tb", e escolheu DOIS
// planos (a Ballad não vende o quadro): só a música US$ 19 · música + vídeo
// US$ 27, riscado US$ 31 (19 + o vídeo avulso de US$ 12), já marcado. O vídeo
// sai a US$ 8 dentro do combo, a mesma proporção da Serenata (R$ 16,90 sobre
// R$ 24,90).
//
// Em cada país, na moeda dele: a música no braço do teste de preço do país
// (`preco_co`, `preco_mx`) + o item pela chave `800` da tabela (`mercados.ts`).
// A tela e os três caixas (Stripe, ficha e cartão da dLocal) usam esta conta.
// O pedido grava `bump_video` e o pagamento libera o vídeo esperando as fotos
// (`liberarVideoDoBump`), como o bump da Serenata.

/** O vídeo dentro do combo, em centavos de dólar: a CHAVE da tabela de cada país. */
export const ITEM_ESCADA_BALLAD_USD = 800;
/** O vídeo avulso da Ballad (`creditos.ts`, `precoUsd` 12): o riscado. */
const VIDEO_AVULSO_BALLAD_USD = 1200;

export const PLANOS_ESCADA_BALLAD: readonly PlanoEscada[] = ["musica", "video"];

/** O único item que os caixas da Ballad aceitam. Qualquer outro vira nada. */
export function itemDaEscadaBallad(item: unknown): "video_escada" | null {
  return item === "video_escada" ? "video_escada" : null;
}

/** O valor local que o caixa cobra: a música (já com braço e roleta) + o item. */
export function comItemDaEscada(m: Mercado, musicaLocal: number, item: unknown): number {
  return itemDaEscadaBallad(item) ? musicaLocal + valorNaMoeda(m, ITEM_ESCADA_BALLAD_USD) : musicaLocal;
}

export type DegrauBallad = {
  plano: PlanoEscada;
  item: "video_escada" | null;
  /** Na unidade menor da moeda do país. */
  porLocal: number;
  deLocal: number | null;
};

/**
 * Os dois degraus no país, sobre a música no braço do teste de preço do país.
 * `porcento`: o desconto da roleta, só na música (o caixa faz a mesma conta).
 */
export function degrausDaEscadaBallad(
  m: Mercado,
  musicaUsd: number,
  braco: string | null | undefined,
  porcento?: number | null,
): DegrauBallad[] {
  const musica = comPorcento(m, valorNaMoeda(m, musicaUsd, braco), porcento);
  return [
    { plano: "musica", item: null, porLocal: musica, deLocal: null },
    {
      plano: "video",
      item: "video_escada",
      porLocal: comItemDaEscada(m, musica, "video_escada"),
      deLocal: musica + valorNaMoeda(m, VIDEO_AVULSO_BALLAD_USD),
    },
  ];
}

export const TEXTO_PLANO_BALLAD: Record<"en" | "es", Record<"musica" | "video", TextoPlano>> = {
  en: {
    musica: { titulo: "Just the song", detalhe: "MP3, gift page with photos, karaoke and QR code" },
    video: {
      titulo: "Song + video with photos",
      detalhe: "Everything in the song, plus the video with the lyrics lighting up",
      selo: "Recommended",
    },
  },
  es: {
    musica: { titulo: "Solo la canción", detalhe: "MP3, página regalo con fotos, karaoke y código QR" },
    video: {
      titulo: "Canción + video con fotos",
      detalhe: "Todo lo de la canción y el video con la letra iluminándose",
      selo: "Recomendado",
    },
  },
};

/** O que entra na lista da folha do pagamento da Ballad, além da música. */
export function extrasDoItemBallad(item: unknown, locale: string): string[] {
  if (!itemDaEscadaBallad(item)) return [];
  return [
    locale === "es"
      ? "El video con sus fotos y la letra iluminándose (subes las fotos después)"
      : "The video with your photos and the lyrics lighting up (you add the photos later)",
  ];
}
