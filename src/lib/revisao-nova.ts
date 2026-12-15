import { isQuestion, type FlowStep } from "@/lib/flow-engine";
import type { Locale } from "@/lib/i18n";

// TESTE `revisao_nova` (15/12, Ralph: "essa tela tá feia, melhore ela, mais
// amigável, ícones… os 5 primeiros itens podem ficar em 2 colunas").
//
//   A = a revisão de hoje: um cartão com a lista de rótulo + valor.
//   B = a revisão redesenhada (`RevisaoNova.tsx`):
//       - as escolhas curtas (pra quem, nome, ocasião, estilo, voz, e o tipo e
//         os filhos quando existem) em cartões de duas colunas, cada um com
//         ícone; o tom entra junto da voz;
//       - a história, a memória e a frase em cartões próprios, a história
//         longa recolhida em 4 linhas com "ver tudo";
//       - TOCAR num item leva ao passo dele, e o "Continuar" desse passo
//         devolve pra revisão (antes só existia a seta de voltar, passo a
//         passo, e a lista NÃO era editável apesar do comentário dizer).
//
// Vale nas duas marcas e nos três idiomas: a tela é a mesma em todos. A
// linha mora no banco de cada marca. Sem linha, desligado ou sem JavaScript:
// A. A revisão monta só no cliente (é um passo do meio do quiz, depois de
// várias telas), então `varianteDe` na montagem não pisca.
//
// ── COMO LER ─────────────────────────────────────────────────────
//
// `revisao_nova_exposto` {braco} sai uma vez por sessão quando a revisão
// monta, nos dois braços, só com o teste rodando. Por braço
// (`attribution.exp.revisao_nova`): quem passou da revisão pra letra
// (`quiz_step` reveal ÷ exposto) como saúde, e RECEITA POR LEAD pra decidir.
// `revisao_editou` {campo} diz quanto o toque pra editar é usado.

export const EXP_REVISAO_NOVA = "revisao_nova";

export function revisaoNovaLigada(variante: string | null | undefined): boolean {
  return typeof variante === "string" && variante.startsWith("B");
}

/**
 * O passo onde a pessoa responde `campo`: o `field` do passo, a segunda fileira
 * de chips (o tom) ou o segundo campo de texto (os filhos). -1 se não achar.
 */
export function indiceDoCampo(fluxo: FlowStep[], campo: string): number {
  return fluxo.findIndex((passo) => {
    if (!isQuestion(passo)) return false;
    const p = passo as { field?: string; extraChips?: { field: string }; extra?: { field: string } };
    return p.field === campo || p.extraChips?.field === campo || p.extra?.field === campo;
  });
}

/**
 * Quem tocou pra editar um item: o id do passo editado, guardado na aba. O
 * "Continuar" DESSE passo volta pra revisão em vez de seguir o quiz. Só vale
 * pro passo marcado: se a pessoa voltar pela seta e mexer em outro, o fluxo
 * segue normal. A revisão limpa a marca ao montar.
 */
export const CHAVE_VOLTA_REVISAO = "mp_volta_revisao";

export function marcarVoltaRevisao(passoId: string): void {
  try {
    sessionStorage.setItem(CHAVE_VOLTA_REVISAO, passoId);
  } catch {
    /* aba sem storage: o fluxo segue normal, só sem o atalho de volta */
  }
}

export function voltaPraRevisao(passoId: string): boolean {
  try {
    return sessionStorage.getItem(CHAVE_VOLTA_REVISAO) === passoId;
  } catch {
    return false;
  }
}

export function limparVoltaRevisao(): void {
  try {
    sessionStorage.removeItem(CHAVE_VOLTA_REVISAO);
  } catch {
    /* nada a limpar */
  }
}

/** As escolhas curtas, que vão nos cartões de duas colunas. */
export const CAMPOS_CURTOS = ["tipo", "relacao", "nome", "filhos", "ocasiao", "estilo", "voz"] as const;
/** Os textos longos, cada um no seu cartão. */
export const CAMPOS_LONGOS = ["historia1", "historia2", "recado"] as const;

/** Acima disto a história recolhe em 4 linhas com "ver tudo". */
export const RECOLHER_ACIMA = 170;

type TextosRevisao = {
  titulo: string;
  subtitulo: (nome: string) => string;
  subtituloSemNome: string;
  sobre: (nome: string) => string;
  verTudo: string;
  verMenos: string;
  editar: string;
  dica: string;
  gratis: string;
};

const PT: TextosRevisao = {
  titulo: "Tudo certo?",
  subtitulo: (nome) => `Confira antes da gente escrever a letra pra ${nome}.`,
  subtituloSemNome: "Confira antes da gente escrever a letra.",
  sobre: (nome) => `Sobre ${nome}`,
  verTudo: "Ver tudo",
  verMenos: "Ver menos",
  editar: "Editar",
  dica: "Toque em qualquer item pra mudar",
  gratis: "A letra é grátis",
};

const ES: TextosRevisao = {
  titulo: "¿Todo bien?",
  subtitulo: (nome) => `Revisa antes de que escribamos la letra para ${nome}.`,
  subtituloSemNome: "Revisa antes de que escribamos la letra.",
  sobre: (nome) => `Sobre ${nome}`,
  verTudo: "Ver todo",
  verMenos: "Ver menos",
  editar: "Editar",
  dica: "Toca cualquier dato para cambiarlo",
  gratis: "La letra es gratis",
};

const EN: TextosRevisao = {
  titulo: "All good?",
  subtitulo: (nome) => `Take a look before we write ${nome}'s lyrics.`,
  subtituloSemNome: "Take a look before we write the lyrics.",
  sobre: (nome) => `About ${nome}`,
  verTudo: "Show all",
  verMenos: "Show less",
  editar: "Edit",
  dica: "Tap anything to change it",
  gratis: "The lyrics are free",
};

export function textosDaRevisao(locale: Locale): TextosRevisao {
  return locale === "en" ? EN : locale === "pt" ? PT : ES;
}
