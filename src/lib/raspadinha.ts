// TESTE `raspadinha_oferta` (Serenata, 19/12; ideia de um post de outra loja,
// "+16% de conversão com uma raspadinha antes da oferta").
//
//   A = a oferta de sempre.
//   B = no toque em "comprar", com a música já pronta e ouvida, um cartão de
//       raspar em tela inteira ANTES da folha do PIX. Raspou (ou tocou em "não
//       consigo raspar"), aparece o preço da página: o riscado (R$ 97) e o
//       preço do braço cobrável (R$ 38). "Continuar" abre a folha, com o MESMO
//       número. (A 1ª versão, de 19/12 3h às 13h40, abria na abertura da
//       prévia, antes de a pessoa ouvir: B 9,8% × A 16% pagos. Desligada.)
//
// ── NÃO DÁ DESCONTO, E A TELA NÃO FALA DE PRÊMIO ─────────────────
//
// A diferença pra `roleta_checkout` (Ralph) é o dinheiro. As duas vêm DEPOIS do
// clique em comprar, mas a roleta dá 10%: em 11-18/12 ela subiu a conversão ~5%
// e perdeu receita por exposto, porque precisava de 11% pra pagar o desconto. A
// raspadinha não tira nada do preço: mede só o efeito de descobrir o preço
// raspando, no momento em que a pessoa já decidiu olhar o preço.
//
// Por isso a copy NÃO pode dizer "você ganhou", "prêmio", "desconto", "sorte"
// ou "sorteio": o número revelado é o mesmo pra todo mundo e é o que a página
// já mostra. Anunciar como ganho um resultado fixo é propaganda enganosa (CDC,
// art. 37), e prêmio por sorte pede autorização (Lei 5.768/71), o motivo de o
// sorteio da JBL ter saído do ar em 27/09. O riscado é a âncora que a oferta já
// usa (`plano.ancora`), nunca um número escrito aqui.
//
// ── QUEM ENTRA NA CONTA ──────────────────────────────────────────
//
// `raspadinha_exposto` (braco, chave `v2`) sai nos DOIS braços, uma vez por
// sessão, no 1º toque em comprar (música pronta) de quem poderia ver: funil pt da Serenata,
// sem cupom, sem convite, sem crédito guardado e fora do braço B da escada.
// Ler por RECEITA POR EXPOSTO (pedido pago da música do quiz), conversão é
// sinal. Diagnóstico: `raspadinha_revelou` (como: raspou | botao),
// `raspadinha_continuou`. Age DEPOIS do clique em comprar: está no
// `POS_COMPRA` do `vigiaExperimento`. Ler a partir da religada (19/12 tarde).

export const EXP_RASPADINHA = "raspadinha_oferta";

/** Pela inicial: renomear B -> B2 pra desgrudar sorteados não desliga em silêncio. */
export function raspadinhaLigada(variante: string | null | undefined, locale: string, ballad: boolean): boolean {
  if (ballad || locale !== "pt") return false;
  return String(variante ?? "").trim().toUpperCase().startsWith("B");
}

export function podeVerRaspadinha(q: {
  locale: string;
  ballad: boolean;
  temCupom: boolean;
  temConvite: boolean;
  temCredito: boolean;
  naEscada: boolean;
}): boolean {
  return q.locale === "pt" && !q.ballad && !q.temCupom && !q.temConvite && !q.temCredito && !q.naEscada;
}

/** Quanto do cartão precisa sair pra revelar sozinho (o resto some de uma vez). */
export const LIMIAR_RASPADO = 0.45;

export const TEXTOS_RASPADINHA = {
  selo: "Antes de continuar 🎁",
  // O título em três partes: a do meio leva o marca-texto, como no bilhete.
  tituloAntes: "Raspe e veja o ",
  tituloDestaque: "valor",
  tituloDepois: (nome: string) => ` da música de ${nome}`,
  sub: "Passe o dedo sobre o cartão até aparecer o valor.",
  raspeAqui: "RASPE AQUI",
  raspeComDedo: "raspe com o dedo",
  barra: "Raspe o cartão pra revelar o valor",
  revelado: "A música completa sai por",
  detalhe: "Pagamento único. Você ouviu antes de pagar.",
  bloqueado: "Raspe pra continuar",
  continuar: "Continuar",
  naoConsigo: "Não consigo raspar, mostrar",
} as const;

// ── O QUE FICA NA ABA ────────────────────────────────────────────
//
// Quem já revelou não raspa de novo ao recarregar ou voltar pra oferta.
const CHAVE = "mp_raspadinha";

export function lerRaspadinha(bruto: string | null | undefined, sessao: string): boolean {
  try {
    const r = JSON.parse(String(bruto ?? "")) as { s?: unknown; viu?: unknown } | null;
    return !!r && r.s === sessao && r.viu === true;
  } catch {
    return false;
  }
}

export function raspadinhaVista(sessao: string): boolean {
  try {
    return lerRaspadinha(window.sessionStorage.getItem(CHAVE), sessao);
  } catch {
    return false;
  }
}

export function guardarRaspadinhaVista(sessao: string): void {
  try {
    window.sessionStorage.setItem(CHAVE, JSON.stringify({ s: sessao, viu: true }));
  } catch {
    // Navegação privada: a raspadinha volta se a aba recarregar. Nada quebra.
  }
}
