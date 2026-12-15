import { isQuestion, type ChipOption, type FlowStep } from "@/lib/flow-engine";
import type { Locale } from "@/lib/i18n";
import type { Tema } from "@/lib/tema";

// TESTE `quiz_toque` (Serenata, 14/12; aprovado pelo Ralph): menos toques nas
// perguntas de escolha do /criar.
//
//   A = o quiz de hoje.
//   B = três mudanças juntas:
//       1. Pergunta de escolha ÚNICA, sem outra pergunta na mesma tela
//          (relação, ocasião, estilo), avança sozinha no toque do chip, sem o
//          "Continuar" (a barra some nesses passos: o chip é o botão). O chip
//          acende por 250ms antes de a tela trocar. Tocar de novo no chip já
//          escolhido (quem voltou) também avança.
//       2. "Pra quem" mostra só os 6 primeiros (a lista já vem ordenada por
//          demanda: esposa, namorada, filha, filho, marido, mãe) e um chip
//          "Ver mais" que abre o resto no lugar. Quem volta com uma resposta
//          escondida vê a lista inteira.
//       3. A barra de progresso perde o "1/8". O número mente: são ~11 telas
//          até a letra, e o 8 promete um fim que não chega. A barra fica.
//
// ── O QUE CONTINUA COM "CONTINUAR" ───────────────────────────────
//
// A voz tem o tom ("E o tom?") embaixo, opcional: avançar no toque pularia uma
// pergunta que a pessoa nem viu. Texto, história e contato também. Escolha
// múltipla idem: o primeiro toque não é a resposta final.
//
// ── SÓ PT, SÓ SEM TEMA, SÓ SERENATA ──────────────────────────────
//
// O espanhol, a Ballad e a porta gospel (`?t=gospel`, camada própria em
// `quiz-flow-gospel.ts`) ficam exatamente como estão. O sorteio carimba o
// <html> de todo visitante; a LEITURA filtra `locale = pt` sem `tema`.
//
// ── POR QUE CSS E NÃO `varianteDe` NA TELA ───────────────────────
//
// O /criar é renderizado no servidor (as landings linkam direto pra
// `?step=relacao`), e `varianteDe` no servidor devolve o controle: a lista de 6
// e a barra sem número só entrariam depois da hidratação, piscando. Aqui o HTML
// sai igual pra todos e o carimbo do braço no <html> decide (`styles.css`,
// classes `qt-*`), pela INICIAL (`^="B"`), como o `oxxo_mx`. Sem linha no banco,
// desligado, `fora` ou sem JavaScript: controle. O avanço no toque é clique,
// então lê o braço na hora (`quizToqueLigado`).
//
// ── COMO LER ─────────────────────────────────────────────────────
//
// `quiz_toque_exposto` {braco} sai uma vez por sessão quando o passo `relacao`
// monta, nos dois braços, só com o teste rodando. Por braço
// (`attribution.exp.quiz_toque`): LEAD POR SESSÃO que respondeu a 1ª pergunta
// e RECEITA POR SESSÃO. O `abertura_pergunta` subiu "respondeu a 1ª pergunta"
// em 18% e empatou em venda: toque é só sinal de saúde. `quiz_toque_ver_mais`
// diz quantos abriram a lista inteira.

export const EXP_QUIZ_TOQUE = "quiz_toque";

/** O único passo com a lista enxuta. */
export const PASSO_ENXUTO = "relacao";

/** Quantos chips o "pra quem" mostra antes do "Ver mais". */
export const VISIVEIS_NA_RELACAO = 6;

/** Quanto o chip fica aceso antes de a tela trocar. */
export const ESPERA_DO_TOQUE_MS = 250;

/**
 * Funil pt da Serenata e, desde 15/12 (Ralph: "aplica todos esses testes ab
 * novos na ballad tb"), os funis en e es da Ballad. Sempre sem tema (a porta
 * cristã tem camada própria). O `/es` da Serenata fica fora.
 */
export function quizToqueVale(locale: Locale | string, tema: Tema | null | undefined, ballad: boolean): boolean {
  if (tema) return false;
  return ballad ? locale === "en" || locale === "es" : locale === "pt";
}

/** O chip que abre o resto da lista do "pra quem". */
export function rotuloVerMais(locale: Locale | string): string {
  return locale === "en" ? "See more" : locale === "es" ? "Ver más" : "Ver mais";
}

/** Pela inicial: renomear B -> B2 pra desgrudar sorteados não desliga em silêncio. */
export function quizToqueLigado(
  variante: string | null | undefined,
  locale: Locale | string,
  tema: Tema | null | undefined,
  ballad: boolean,
): boolean {
  if (!quizToqueVale(locale, tema, ballad)) return false;
  return String(variante ?? "").trim().toUpperCase().startsWith("B");
}

/**
 * O braço que vai no `quiz_toque_exposto`, a partir do carimbo CRU do <html>
 * (não do `varianteDe`, que devolve o controle com o teste desligado e
 * encheria a leitura de "A" que nunca foi sorteado). Sem carimbo ou `fora`:
 * nada a registrar.
 */
export function bracoExposto(carimbo: string | null | undefined): string | null {
  const v = String(carimbo ?? "").trim();
  if (!v || v.toLowerCase() === "fora") return null;
  return v;
}

/** Escolha única de chips, sem segunda pergunta na tela. */
export function avancaNoToque(step: FlowStep): boolean {
  return isQuestion(step) && step.input === "chips" && !step.multi && !step.extraChips;
}

/**
 * Quais chips do "pra quem" aparecem de cara no B. Lista inteira depois do
 * "Ver mais" ou quando a resposta guardada está entre as escondidas (a pessoa
 * voltou e precisa ver o que escolheu).
 */
export function opcoesDaRelacao(
  opcoes: ChipOption[],
  valor: unknown,
  verMais: boolean,
): { visiveis: ChipOption[]; escondidas: ChipOption[] } {
  const escondidas = opcoes.slice(VISIVEIS_NA_RELACAO);
  const escolhida = typeof valor === "string" && escondidas.some((o) => o.value === valor);
  if (verMais || escolhida || !escondidas.length) return { visiveis: opcoes, escondidas: [] };
  return { visiveis: opcoes.slice(0, VISIVEIS_NA_RELACAO), escondidas };
}
