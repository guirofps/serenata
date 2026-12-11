// DE QUAL CANAL VEIO A VENDA, nos quatro baldes do cartão do painel (08/10):
// Google, TikTok, e-mail e orgânico. Os quatro somam o cartão "Vendas".
//
// ── POR QUE O CUPOM VENCE O PRIMEIRO TOQUE ───────────────────────
//
// A atribuição da casa é first-touch (`canalDe`): quem chegou por anúncio e
// comprou dias depois pelo e-mail continua contando pro anúncio. Lido assim,
// o e-mail daria quase zero, porque quase toda a base chegou por anúncio.
// Decisão do dono: venda com cupom conta pro e-mail, porque todo código de
// `cupom.ts` só existe dentro de e-mail (SRN27/SRN7 da recuperação, MUSICA10
// da campanha). `pedidos.cupom` só existe desde 07/10; o SRN27 de antes disso
// segue no canal de origem.
//
// A EXCEÇÃO é o ROLETA10 (11/12), que a pessoa ganha na folha do pagamento
// (`roleta.ts`): contado como e-mail, o braço B do teste tiraria vendas do
// Google no painel e estragaria o CPA das campanhas.
//
// Pelo mesmo motivo vence o `pedidos.veio_de = 'email'` (desde 08/10): todo
// link de e-mail leva `utm_source=email` (`utm-email.ts`), e quem chega por
// ele e compra em até 3 dias tem o pedido marcado (`toque-email.ts`).

import { canalPrimeiroToque, type Atribuicao } from "./resumo-diario";
import { canalDoUltimoClique } from "./clique-recente";
import { ROLETA10 } from "./cupom";

export type CanalVenda = "google" | "tiktok" | "email" | "influencer" | "organico";

const FONTES_DE_EMAIL = new Set(["email", "lembrete_data"]);

/**
 * INFLUENCIADOR (09/10): `utm_source` ou `utm_medium` com "influenc"
 * (influencer, influenciador), ou o link que sai só com `utm_campaign`, sem
 * fonte nem clique de anúncio, que foi como o da Gleysi saiu. Anúncio e e-mail
 * vencem: quem tem gclid ou cupom já é contado lá.
 */
function ehInfluencer(a: Atribuicao): boolean {
  if (!a) return false;
  const fonte = String(a.utm_source ?? "").toLowerCase();
  const meio = String(a.utm_medium ?? "").toLowerCase();
  if (fonte.includes("influenc") || meio.includes("influenc")) return true;
  return !fonte && !!a.utm_campaign && !a.gclid && !a.gbraid && !a.wbraid && !a.ttclid && !a.fbclid;
}

export function canalDaVenda(
  atribuicao: Atribuicao,
  cupom: string | null | undefined,
  veioDe: string | null | undefined = null,
): CanalVenda {
  const codigo = String(cupom ?? "").trim().toUpperCase();
  if (veioDe === "email" || (codigo && codigo !== ROLETA10)) return "email";
  const canal = canalPrimeiroToque(atribuicao);
  if (canal === "Google") return "google";
  if (canal === "TikTok") return "tiktok";
  if (FONTES_DE_EMAIL.has(String(atribuicao?.utm_source ?? "").toLowerCase())) return "email";
  if (ehInfluencer(atribuicao)) return "influencer";
  // O ÚLTIMO CLIQUE (16/10), só quando o primeiro toque não deu canal nenhum
  // (o "Direto" do `canalDe`). Depois do e-mail e do influenciador de
  // propósito: primeiro toque com canal continua mandando, como no `canalDe`.
  if (canal === "Direto") {
    const ultimo = canalDoUltimoClique(atribuicao);
    if (ultimo === "Google") return "google";
    if (ultimo === "TikTok") return "tiktok";
  }
  return "organico";
}

export function contarPorCanal(
  vendas: { atribuicao: Atribuicao; cupom: string | null | undefined; veioDe?: string | null }[],
): Record<CanalVenda, number> {
  const n: Record<CanalVenda, number> = { google: 0, tiktok: 0, email: 0, influencer: 0, organico: 0 };
  for (const v of vendas) n[canalDaVenda(v.atribuicao, v.cupom, v.veioDe)]++;
  return n;
}
