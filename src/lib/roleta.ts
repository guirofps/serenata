// TESTE `roleta_checkout` (Serenata em 11/12, Ballad em 11/12; Ralph): ao abrir a folha
// do pagamento, uma roleta de 4 giros que termina em 10% de desconto.
//
//   A = a folha de sempre.
//   B = a roleta por cima da folha. No 4º giro a pessoa aplica o cupom
//       ROLETA10 e a folha passa a mostrar (e o servidor a cobrar) 10% a menos.
//
// ── O RESULTADO É FIXO, E A TELA NÃO AFIRMA SORTE ────────────────
//
// Todo mundo passa por 3%, 5%, 7% e 10%. A 1ª versão dizia "a cada giro o seu
// desconto sobe"; o Ralph tirou no mesmo dia ("senão fica óbvio") e pôs "Gire a
// roleta e desbloqueie um benefício exclusivo". O que a copy NÃO pode dizer:
// "boa sorte", "você foi sorteado", chance ou prêmio que não sai. Anunciar como
// sorte um resultado combinado é propaganda enganosa (CDC, art. 37), e prêmio
// por sorteio de verdade pede autorização (Lei 5.768/71), o motivo de o sorteio
// da JBL ter saído do ar em 27/09. Pelo mesmo motivo a roda só tem fatias que
// saem (`FATIAS`): nada de "R$ 200 OFF" que ninguém ganha. Sem relógio falso.
//
// ── NA BALLAD ────────────────────────────────────────────────────
//
// Inglês e espanhol, o mesmo cupom, o desconto na moeda do país (`comPorcento`,
// `mercados.ts`). A roleta vem ANTES da folha, não por cima: a folha do Stripe e
// o cartão da dLocal criam a cobrança ao montar, e ela nasceria no preço cheio.
// O `/es` da Serenata (Perfect Pay, em dólar) fica de fora.
//
// ── QUEM ENTRA NA CONTA ──────────────────────────────────────────
//
// `roleta_exposto` (braco) sai nos DOIS braços, na primeira abertura da folha de
// quem poderia ver a roleta. Cupom, convite e crédito ficam de fora: já pagam
// outro preço.
//
// Ler por RECEITA POR EXPOSTO, não por conversão: a R$ 34,20 o B precisa
// converter 11% a mais só pra empatar. Age depois do clique: no `POS_COMPRA` do
// `vigiaExperimento`.

export const EXP_ROLETA = "roleta_checkout";

/** O desconto de cada giro, em %. O último é o do cupom ROLETA10 (o teste cobra). */
export const GIROS = [3, 5, 7, 10] as const;
export const MAX_GIROS = GIROS.length;
export const PORCENTO_FINAL = GIROS[MAX_GIROS - 1];

/** As fatias da roda, no sentido do relógio a partir do topo. */
export const FATIAS: readonly number[] = [10, 3, 7, 5, 10, 3, 7, 5];
export const GRAUS_POR_FATIA = 360 / FATIAS.length;

/** Pela inicial: renomear B -> B2 pra desgrudar sorteados não desliga em silêncio. */
export function roletaLigada(variante: string | null | undefined, locale: string, ballad: boolean): boolean {
  if (ballad ? locale !== "en" && locale !== "es" : locale !== "pt") return false;
  return String(variante ?? "").trim().toUpperCase().startsWith("B");
}

// ── OS TEXTOS ────────────────────────────────────────────────────
//
// Redação por país, não tradução. Em nenhum deles entra sorte, sorteio ou chance
// (ver o topo). A Espanha chama giro de "tirada"; a Argentina fala de vos.
export type TextosRoleta = {
  titulo: string;
  sub: string;
  tituloFim: string;
  subFim: string;
  girando: string;
  deu: (porcento: number) => string;
  restam: (n: number) => string;
  girar: string;
  deNovo: string;
  aplicar: string;
  semDesconto: string;
};

const ES: TextosRoleta = {
  titulo: `¡Ganaste ${MAX_GIROS} giros gratis!`,
  sub: "Gira la ruleta y desbloquea un beneficio exclusivo",
  tituloFim: `Desbloqueaste un ${PORCENTO_FINAL}% de descuento 🎉`,
  subFim: "Solo aplícalo y tu pedido queda con el nuevo precio.",
  girando: "Girando…",
  deu: (p) => `Salió ${p}%. ¡Gira otra vez!`,
  restam: (n) => `Giros restantes: ${n}`,
  girar: "Girar",
  deNovo: "Girar otra vez",
  aplicar: `Aplicar mi ${PORCENTO_FINAL}% de descuento`,
  semDesconto: "Continuar sin descuento",
};

const TEXTOS: Record<"pt" | "en" | "es" | "espanha" | "argentina", TextosRoleta> = {
  pt: {
    titulo: `Você ganhou ${MAX_GIROS} giros grátis!`,
    sub: "Gire a roleta e desbloqueie um benefício exclusivo",
    tituloFim: `Você desbloqueou ${PORCENTO_FINAL}% de desconto 🎉`,
    subFim: "É só aplicar, o valor já cai no seu pedido.",
    girando: "Girando…",
    deu: (p) => `Deu ${p}%. Gire de novo!`,
    restam: (n) => `Giros restantes: ${n}`,
    girar: "Girar",
    deNovo: "Girar de novo",
    aplicar: `Aplicar ${PORCENTO_FINAL}% de desconto`,
    semDesconto: "Continuar sem desconto",
  },
  en: {
    titulo: `You've got ${MAX_GIROS} free spins!`,
    sub: "Spin the wheel and unlock an exclusive perk",
    tituloFim: `You unlocked ${PORCENTO_FINAL}% off 🎉`,
    subFim: "Apply it and your order updates to the new price.",
    girando: "Spinning…",
    deu: (p) => `${p}% off. Spin again!`,
    restam: (n) => `Spins left: ${n}`,
    girar: "Spin",
    deNovo: "Spin again",
    aplicar: `Apply my ${PORCENTO_FINAL}% off`,
    semDesconto: "Continue without the discount",
  },
  es: ES,
  espanha: {
    ...ES,
    titulo: `¡Tienes ${MAX_GIROS} tiradas gratis!`,
    tituloFim: `Has desbloqueado un ${PORCENTO_FINAL}% de descuento 🎉`,
    deu: (p) => `Ha salido un ${p}%. ¡Gira otra vez!`,
    restam: (n) => `Tiradas restantes: ${n}`,
  },
  argentina: {
    ...ES,
    sub: "Girá la ruleta y desbloqueá un beneficio exclusivo",
    subFim: "Aplicalo y tu pedido queda con el nuevo precio.",
    deu: (p) => `Salió ${p}%. ¡Girá otra vez!`,
  },
};

/** `conteudo` é o espanhol do país (`Mercado.conteudo`); fora dos dois com redação própria, o neutro. */
export function textosDaRoleta(locale: string, conteudo?: string | null): TextosRoleta {
  if (locale === "es") return conteudo === "espanha" || conteudo === "argentina" ? TEXTOS[conteudo] : TEXTOS.es;
  return locale === "en" ? TEXTOS.en : TEXTOS.pt;
}

export function podeVerRoleta(q: {
  temCupom: boolean;
  temConvite: boolean;
  temCredito: boolean;
  pixAberto: boolean;
}): boolean {
  return !q.temCupom && !q.temConvite && !q.temCredito && !q.pixAberto;
}

/** A fatia que está sob o ponteiro (no topo) com a roda girada `rotacao` graus. */
export function fatiaNoPonteiro(rotacao: number): number {
  const noTopo = (((-rotacao % 360) + 360) % 360) + GRAUS_POR_FATIA / 2;
  return FATIAS[Math.floor(noTopo / GRAUS_POR_FATIA) % FATIAS.length];
}

/**
 * A rotação final do giro (0 a 3), saindo da atual: 4 voltas pra frente e o meio
 * da fatia certa no ponteiro. Cada giro usa uma fatia de índice fixo.
 */
export function rotacaoDoGiro(giro: number, atual: number): number {
  const alvo = FATIAS.indexOf(GIROS[Math.min(Math.max(giro, 0), MAX_GIROS - 1)]);
  const angulo = (360 - alvo * GRAUS_POR_FATIA) % 360;
  return (Math.floor(atual / 360) + 5) * 360 + angulo;
}

// ── O QUE FICA NA ABA ────────────────────────────────────────────
//
// Quantos giros já foram e se ela dispensou: recarregar ou fechar e abrir a
// folha não dá giro novo nem insiste com quem disse "agora não".
export type EstadoRoleta = { giros: number; fechou: boolean };
const CHAVE = "mp_roleta";
const NOVA: EstadoRoleta = { giros: 0, fechou: false };

export function lerRoleta(bruto: string | null | undefined, sessao: string): EstadoRoleta {
  try {
    const r = JSON.parse(String(bruto ?? "")) as { s?: unknown; giros?: unknown; fechou?: unknown } | null;
    const giros = Number(r?.giros);
    if (!r || r.s !== sessao || !Number.isInteger(giros) || giros < 0 || giros > MAX_GIROS) return { ...NOVA };
    return { giros, fechou: r.fechou === true };
  } catch {
    return { ...NOVA };
  }
}

export function roletaGuardada(sessao: string): EstadoRoleta {
  try {
    return lerRoleta(window.sessionStorage.getItem(CHAVE), sessao);
  } catch {
    return { ...NOVA };
  }
}

export function guardarRoleta(sessao: string, e: EstadoRoleta): void {
  try {
    window.sessionStorage.setItem(CHAVE, JSON.stringify({ s: sessao, ...e }));
  } catch {
    // Navegação privada: a roleta recomeça se a aba recarregar. Nada quebra.
  }
}
