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

/** Pela inicial: renomear B -> B2 pra desgrudar sorteados não desliga em silêncio. */
export function escadaLigada(variante: string | null | undefined, locale: string, ballad: boolean): boolean {
  if (ballad || locale !== "pt") return false;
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
