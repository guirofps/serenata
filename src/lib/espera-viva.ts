// TESTE `espera_viva` (Serenata, funil pt): a espera pelos refrões.
//
// ── O QUE O NÚMERO MOSTROU ───────────────────────────────────────
//
// Entre pedir os refrões (`coautoria_pedida`) e vê-los (`coautoria_refroes`)
// somem 23% das pessoas, com ~127s de espera média. O `letra_na_revisao`
// tentou encurtar a espera adiantando a chamada e não mexeu no número: a
// espera não encolhe, então este teste muda o que a pessoa VÊ enquanto espera.
//
// ── OS BRAÇOS ────────────────────────────────────────────────────
//
//   A = a tela de espera de hoje (o presente de exemplo e uma frase).
//   B = o vídeo de reações (`/video/reacoes.mp4`, mudo, em loop) + uma barra
//       que anda pelo TEMPO decorrido + frases que mudam com o tempo.
//
// ── A BARRA NÃO MENTE ────────────────────────────────────────────
//
// A Cantoria leva a barra a 99% em 70s e fica girando frase falsa. Aqui:
// a barra é só função do tempo, nunca passa de `TETO_DA_BARRA` sem a
// resposta (quando ela chega a tela troca, não precisa encher), não mostra
// porcentagem e, passado o tempo típico, a frase diz que está demorando.
// As frases narram o que o modelo faz numa chamada só; nenhuma promete prazo,
// número ou depoimento.
//
// ── POR QUE NÃO HÁ REFRÃO APARECENDO AO VIVO ─────────────────────
//
// `gerarRefroes` é uma chamada sem streaming ao modelo barato, com a
// insistência em caso de recusa (`pedirInsistindo`), que precisa da resposta
// inteira pra saber se o modelo recusou. Mostrar o refrão nascendo exigiria
// outra chamada (com `stream`), outro contrato de saída (linhas parciais em vez
// de `RefroesGerados`) e ler um array JSON pela metade. Fica fora do teste.
//
// ── QUEM ENTRA NA CONTA ──────────────────────────────────────────
//
// `espera_viva_exposto` (braco) sai nos DOIS braços, uma vez por sessão, quando
// a espera dos refrões começa. Ler por quem CHEGOU NOS REFRÕES
// (`coautoria_refroes` ÷ `coautoria_pedida`) e, pra decidir, RECEITA POR LEAD
// (`attribution.exp.espera_viva`). Age antes da oferta: NÃO entra no
// `POS_COMPRA` do `vigiaExperimento`.

export const EXP_ESPERA_VIVA = "espera_viva";

/** Só o funil pt da Serenata: o `/es` divide o banco, e a Ballad é outra marca. */
export function entraNaEsperaViva(locale: string, ballad: boolean): boolean {
  return !ballad && locale === "pt";
}

/** Pela inicial: renomear B -> B2 pra desgrudar sorteados não desliga em silêncio. */
export function esperaVivaLigada(variante: string | null | undefined, locale: string, ballad: boolean): boolean {
  if (!entraNaEsperaViva(locale, ballad)) return false;
  return String(variante ?? "").trim().toUpperCase().startsWith("B");
}

/**
 * O tempo em que a barra está pela metade do caminho. Não é promessa: é a
 * escala da curva. Os refrões saem do modelo barato em segundos na maioria das
 * vezes; sobrecarga e insistência por recusa esticam.
 */
export const ESPERA_TIPICA_S = 20;

/** A barra nunca passa disso sem a resposta. Longe de 99%, de propósito. */
export const TETO_DA_BARRA = 0.9;

/** Fração da barra (0 a `TETO_DA_BARRA`) pelos segundos decorridos. Só sobe. */
export function progressoDaEspera(segundos: number): number {
  if (!Number.isFinite(segundos) || segundos <= 0) return 0;
  return TETO_DA_BARRA * (1 - Math.exp(-segundos / ESPERA_TIPICA_S));
}

/**
 * As frases, a partir de quantos segundos cada uma aparece. Narram o que o
 * modelo faz na chamada; a última só aparece depois do tempo típico e diz
 * a verdade: demorou mais que o normal, e a chamada segue de pé (se ela
 * falhar, a tela de erro aparece no lugar desta).
 */
export const ETAPAS: readonly { desde: number; texto: string }[] = [
  { desde: 0, texto: "Lendo a sua história…" },
  { desde: 4, texto: "Separando os detalhes que só vocês têm…" },
  { desde: 9, texto: "Escrevendo dois caminhos pro refrão…" },
  { desde: 16, texto: "Cuidando da rima e do ritmo de cada verso…" },
  {
    desde: 35,
    texto: "Está demorando mais que o normal, mas a letra continua sendo escrita. Não feche esta página.",
  },
];

/** Índice da frase de agora. Só anda pra frente. */
export function etapaDaEspera(segundos: number): number {
  if (!Number.isFinite(segundos) || segundos <= 0) return 0;
  let i = 0;
  for (let k = 0; k < ETAPAS.length; k++) if (segundos >= ETAPAS[k].desde) i = k;
  return i;
}

/** "pra" e não "da/do": o nome não diz o gênero. */
export function tituloDaEspera(nome: string | null | undefined): string {
  const quem = String(nome ?? "").trim();
  return quem ? `Enquanto a letra pra ${quem} é escrita` : "Enquanto a sua letra é escrita";
}

/** O vídeo é de reações a músicas de presente. Sem afirmar mais que isso. */
export function legendaDoVideo(): string {
  return "Reações de quem recebeu uma música de presente";
}
