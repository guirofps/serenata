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
// ── OS REFRÕES APARECEM AO VIVO (15/12) ──────────────────────────
//
// No B a chamada dos refrões é transmitida (`gerarRefroesStream`): assim que o
// primeiro verso chega, os dois refrões tomam o lugar do vídeo e vão sendo
// escritos na frente da pessoa. Recusa, sobrecarga ou fluxo parado caem no
// `gerarRefroes` de sempre (que insiste na recusa), com o evento
// `refroes_stream_falhou`. O A segue sem streaming.
//
// ── QUEM ENTRA NA CONTA ──────────────────────────────────────────
//
// `espera_viva_exposto` (braco) sai nos DOIS braços, uma vez por sessão, quando
// a espera dos refrões começa. Ler por quem CHEGOU NOS REFRÕES
// (`coautoria_refroes` ÷ `coautoria_pedida`) e, pra decidir, RECEITA POR LEAD
// (`attribution.exp.espera_viva`). Age antes da oferta: NÃO entra no
// `POS_COMPRA` do `vigiaExperimento`.

export const EXP_ESPERA_VIVA = "espera_viva";

/**
 * O funil pt da Serenata e, desde 15/12 (Ralph: "aplica todos esses testes ab
 * novos na ballad tb"), os dois funis da Ballad, inglês e espanhol. O `/es` da
 * Serenata (Argentina) fica fora: divide o banco com o pt e não tem o teste.
 */
export function entraNaEsperaViva(locale: string, ballad: boolean): boolean {
  return ballad ? locale === "en" || locale === "es" : locale === "pt";
}

type IdiomaEspera = "pt" | "en" | "es";
const idioma = (locale: string | undefined): IdiomaEspera =>
  locale === "en" || locale === "es" ? locale : "pt";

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

// Mesmos segundos em todo idioma. O espanhol é neutro (vale pro voseo da
// Argentina na Ballad: nenhuma frase manda a pessoa fazer nada).
const ETAPAS_EN: readonly { desde: number; texto: string }[] = [
  { desde: 0, texto: "Reading your story…" },
  { desde: 4, texto: "Picking out the details only the two of you have…" },
  { desde: 9, texto: "Writing two options for the chorus…" },
  { desde: 16, texto: "Taking care of the rhyme and rhythm of every line…" },
  { desde: 35, texto: "This is taking longer than usual, but your lyrics are still being written. Please keep this page open." },
];
const ETAPAS_ES: readonly { desde: number; texto: string }[] = [
  { desde: 0, texto: "Leyendo su historia…" },
  { desde: 4, texto: "Separando los detalles que solo ustedes tienen…" },
  { desde: 9, texto: "Escribiendo dos caminos para el coro…" },
  { desde: 16, texto: "Cuidando la rima y el ritmo de cada verso…" },
  { desde: 35, texto: "Está tardando más de lo normal, pero la letra se sigue escribiendo. Esta página tiene que quedar abierta." },
];

/** As frases no idioma do funil. */
export function etapasDa(locale?: string): readonly { desde: number; texto: string }[] {
  const i = idioma(locale);
  return i === "en" ? ETAPAS_EN : i === "es" ? ETAPAS_ES : ETAPAS;
}

/** Índice da frase de agora. Só anda pra frente. */
export function etapaDaEspera(segundos: number): number {
  if (!Number.isFinite(segundos) || segundos <= 0) return 0;
  let i = 0;
  for (let k = 0; k < ETAPAS.length; k++) if (segundos >= ETAPAS[k].desde) i = k;
  return i;
}

/** "pra" e não "da/do": o nome não diz o gênero. */
export function tituloDaEspera(nome: string | null | undefined, locale?: string): string {
  const quem = String(nome ?? "").trim();
  const i = idioma(locale);
  if (i === "en") return quem ? `While ${quem}'s lyrics are being written` : "While your lyrics are being written";
  if (i === "es") return quem ? `Mientras se escribe la letra para ${quem}` : "Mientras se escribe su letra";
  return quem ? `Enquanto a letra pra ${quem} é escrita` : "Enquanto a sua letra é escrita";
}

/** O vídeo é de reações a músicas de presente. Sem afirmar mais que isso. */
export function legendaDoVideo(locale?: string): string {
  const i = idioma(locale);
  if (i === "en") return "Reactions from people who got a song as a gift";
  if (i === "es") return "Reacciones de quien recibió una canción de regalo";
  return "Reações de quem recebeu uma música de presente";
}

/** Os rótulos da tela: os dois refrões chegando e o botão do vídeo. */
export function rotulosDaEspera(locale?: string): { caminhos: [string, string]; pausar: string; tocar: string } {
  const i = idioma(locale);
  if (i === "en") return { caminhos: ["First option", "Second option"], pausar: "Pause the video", tocar: "Play the video" };
  if (i === "es") return { caminhos: ["Primer camino", "Segundo camino"], pausar: "Pausar el video", tocar: "Reproducir el video" };
  return { caminhos: ["Primeiro caminho", "Segundo caminho"], pausar: "Pausar o vídeo", tocar: "Tocar o vídeo" };
}
