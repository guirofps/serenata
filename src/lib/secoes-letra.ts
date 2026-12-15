// AS SEÇÕES DA LETRA, NA LÍNGUA DE QUEM LÊ (15/12).
//
// A letra sai do modelo com as seções em inglês, `[Verse 1]`, `[Chorus]`,
// `[Short Intro - máx 8s]`: são instruções pro GERADOR DE MÚSICA, que entende
// melhor assim, e é assim que elas precisam chegar nele. Pra pessoa, na tela,
// "Chorus" e "Short Intro - máx 8s" não querem dizer nada (o dono, 15/12).
//
// Então a tela mostra traduzido (`letraParaPessoa`) e, antes de mandar pro
// gerador ou pro "Melhorar com IA", volta pro inglês (`letraParaIA`). A volta
// usa o rótulo ORIGINAL da letra quando existe: é o que preserva a instrução
// depois do hífen ("- máx 8s"), que a tela não mostra.

import type { Locale } from "./i18n";

type Nomes = {
  intro: string;
  verso: string;
  preRefrao: string;
  refrao: string;
  refraoFinal: string;
  ponte: string;
  fim: string;
};

const NOMES: Record<Locale, Nomes> = {
  pt: {
    intro: "Introdução",
    verso: "Estrofe",
    preRefrao: "Pré-refrão",
    refrao: "Refrão",
    refraoFinal: "Refrão final",
    ponte: "Ponte",
    fim: "Final",
  },
  es: {
    intro: "Introducción",
    verso: "Estrofa",
    preRefrao: "Precoro",
    refrao: "Coro",
    refraoFinal: "Coro final",
    ponte: "Puente",
    fim: "Final",
  },
  en: {
    intro: "Intro",
    verso: "Verse",
    preRefrao: "Pre-Chorus",
    refrao: "Chorus",
    refraoFinal: "Final Chorus",
    ponte: "Bridge",
    fim: "Outro",
  },
};

// O nome em inglês de cada chave, pra seção que a pessoa acrescentou (sem
// rótulo original pra copiar).
const EM_INGLES = NOMES.en;

/** "[Short Intro - máx 8s]" → "Short Intro". O hífen separa instrução de nome. */
function nomeCru(marcador: string): string {
  return marcador.replace(/[[\]]/g, "").split(/\s+-\s+/)[0].trim();
}

/** A chave da seção e o número dela (Verse 2 → verso, "2"), ou null. */
function chaveDe(nome: string): { chave: keyof Nomes; numero: string } | null {
  const m = nome.match(/^(.*?)\s*(\d+)?$/);
  const base = (m?.[1] ?? nome).trim().toLowerCase();
  const numero = m?.[2] ?? "";
  const tabela: Array<[RegExp, keyof Nomes]> = [
    [/^(short\s+)?intro$/, "intro"],
    [/^verse$/, "verso"],
    [/^pre-?chorus$/, "preRefrao"],
    [/^(chorus|hook)$/, "refrao"],
    [/^final\s+chorus$/, "refraoFinal"],
    [/^bridge$/, "ponte"],
    [/^outro$/, "fim"],
  ];
  for (const [re, chave] of tabela) if (re.test(base)) return { chave, numero };
  return null;
}

/** O nome da seção pra pessoa ler, sem colchetes. */
export function rotuloSecao(marcador: string, locale: Locale): string {
  const nome = nomeCru(marcador);
  const k = chaveDe(nome);
  if (!k) return nome;
  const traduzido = NOMES[locale][k.chave];
  return k.numero ? `${traduzido} ${k.numero}` : traduzido;
}

const LINHA_SECAO = /^\s*\[[^\]\n]+\]\s*$/;

/** A letra com as seções traduzidas, linha de seção por linha de seção. */
export function letraParaPessoa(letra: string, locale: Locale): string {
  return letra
    .split("\n")
    .map((l) => (LINHA_SECAO.test(l) ? `[${rotuloSecao(l.trim(), locale)}]` : l))
    .join("\n");
}

/**
 * Volta as seções pro inglês do gerador. Rótulo que a letra original tinha
 * volta IGUAL a ele; seção nova vira o nome em inglês; colchete que não é seção
 * conhecida fica como a pessoa escreveu.
 */
export function letraParaIA(letraDaTela: string, letraOriginal: string, locale: Locale): string {
  const originais = new Map<string, string>();
  for (const l of letraOriginal.split("\n")) {
    if (!LINHA_SECAO.test(l)) continue;
    const tela = rotuloSecao(l.trim(), locale).toLowerCase();
    if (!originais.has(tela)) originais.set(tela, l.trim());
  }

  // Do nome traduzido de volta pra chave (Refrão → refrao).
  const nomes = NOMES[locale];
  const porNome = new Map<string, keyof Nomes>();
  for (const chave of Object.keys(nomes) as Array<keyof Nomes>) porNome.set(nomes[chave].toLowerCase(), chave);

  return letraDaTela
    .split("\n")
    .map((l) => {
      if (!LINHA_SECAO.test(l)) return l;
      const nome = nomeCru(l.trim());
      const igual = originais.get(nome.toLowerCase());
      if (igual) return igual;
      const m = nome.match(/^(.*?)\s*(\d+)?$/);
      const chave = porNome.get((m?.[1] ?? nome).trim().toLowerCase());
      if (!chave) return l;
      const numero = m?.[2];
      return `[${EM_INGLES[chave]}${numero ? ` ${numero}` : ""}]`;
    })
    .join("\n");
}
