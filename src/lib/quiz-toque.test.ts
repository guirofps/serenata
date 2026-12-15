import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { isQuestion, type FlowStep } from "@/lib/flow-engine";
import { quizFlow } from "@/lib/quiz-flow";
import { EXPERIMENTOS } from "@/lib/experimentos";
import {
  EXP_QUIZ_TOQUE,
  PASSO_ENXUTO,
  VISIVEIS_NA_RELACAO,
  avancaNoToque,
  bracoExposto,
  opcoesDaRelacao,
  quizToqueLigado,
  quizToqueVale,
  rotuloVerMais,
} from "@/lib/quiz-toque";

const fluxo = quizFlow("pt", null, new Date("2026-08-01T12:00:00-03:00"));
const passo = (id: string): FlowStep => fluxo.find((s) => s.id === id)!;

describe("teste quiz_toque: quem entra", () => {
  it("o funil pt da Serenata e os funis en e es da Ballad, sempre sem tema", () => {
    expect(quizToqueVale("pt", null, false)).toBe(true);
    expect(quizToqueVale("pt", "gospel", false)).toBe(false);
    expect(quizToqueVale("es", null, false)).toBe(false);
    expect(quizToqueVale("en", null, false)).toBe(false);
    expect(quizToqueVale("pt", null, true)).toBe(false);
    expect(quizToqueVale("en", null, true)).toBe(true);
    expect(quizToqueVale("es", null, true)).toBe(true);
    expect(quizToqueVale("en", "gospel", true)).toBe(false);
  });

  it("o chip de abrir a lista no idioma do funil", () => {
    expect(rotuloVerMais("pt")).toBe("Ver mais");
    expect(rotuloVerMais("en")).toBe("See more");
    expect(rotuloVerMais("es")).toBe("Ver más");
  });

  it("o braço liga pela INICIAL: B2 continua ligado, A, fora e vazio não", () => {
    expect(quizToqueLigado("B", "pt", null, false)).toBe(true);
    expect(quizToqueLigado("B2", "pt", null, false)).toBe(true);
    expect(quizToqueLigado(" b ", "pt", null, false)).toBe(true);
    expect(quizToqueLigado("A", "pt", null, false)).toBe(false);
    expect(quizToqueLigado("fora", "pt", null, false)).toBe(false);
    expect(quizToqueLigado(null, "pt", null, false)).toBe(false);
    expect(quizToqueLigado(undefined, "pt", null, false)).toBe(false);
    expect(quizToqueLigado("B", "pt", "gospel", false)).toBe(false);
    expect(quizToqueLigado("B", "es", null, false)).toBe(false);
    expect(quizToqueLigado("B", "pt", null, true)).toBe(false);
    expect(quizToqueLigado("B", "en", null, true)).toBe(true);
    expect(quizToqueLigado("A", "es", null, true)).toBe(false);
  });

  it("a exposição só sai com o teste rodando (carimbo no <html>), nos dois braços", () => {
    expect(bracoExposto("A")).toBe("A");
    expect(bracoExposto("B")).toBe("B");
    expect(bracoExposto(null)).toBeNull();
    expect(bracoExposto("")).toBeNull();
    expect(bracoExposto("fora")).toBeNull();
  });
});

describe("teste quiz_toque: quais passos avançam no toque", () => {
  it("relação, ocasião e estilo avançam sozinhos", () => {
    for (const id of ["relacao", "ocasiao", "estilo"]) expect(avancaNoToque(passo(id)), id).toBe(true);
  });

  it("a voz NÃO avança: tem a segunda pergunta (o tom) na mesma tela", () => {
    expect(avancaNoToque(passo("voz"))).toBe(false);
  });

  it("texto, história, contato e telas sem pergunta continuam no Continuar", () => {
    for (const id of ["abertura", "nome", "prova1", "historia1", "historia2", "recado", "contato", "revisao"])
      expect(avancaNoToque(passo(id)), id).toBe(false);
  });

  it("escolha múltipla não avança: o primeiro toque não é a resposta final", () => {
    const multi = { ...(passo("ocasiao") as object), multi: true } as FlowStep;
    expect(avancaNoToque(multi)).toBe(false);
  });

  it("todo passo de chips do quiz pt de escolha única e sem 2ª fileira avança (Natal incluso)", () => {
    const natal = quizFlow("pt", null, new Date("2026-12-14T12:00:00-03:00"));
    for (const s of natal) {
      if (!isQuestion(s) || s.input !== "chips") continue;
      expect(avancaNoToque(s), s.id).toBe(!s.multi && !s.extraChips);
    }
  });
});

describe("teste quiz_toque: a lista enxuta do 'pra quem'", () => {
  const relacao = passo("relacao");
  const opcoes = isQuestion(relacao) && relacao.input === "chips" ? relacao.options : [];

  it("o passo enxuto é a relação, e os 6 primeiros são os mais escolhidos", () => {
    expect(PASSO_ENXUTO).toBe("relacao");
    expect(VISIVEIS_NA_RELACAO).toBe(6);
    expect(opcoes.slice(0, 6).map((o) => o.value)).toEqual(["esposa", "namorada", "filha", "filho", "marido", "mae"]);
  });

  it("sem resposta, mostra 6 e esconde o resto atrás do 'Ver mais'", () => {
    const r = opcoesDaRelacao(opcoes, undefined, false);
    expect(r.visiveis.map((o) => o.value)).toEqual(["esposa", "namorada", "filha", "filho", "marido", "mae"]);
    expect(r.escondidas.length).toBe(opcoes.length - 6);
    expect(r.escondidas.map((o) => o.value)).toContain("pai");
  });

  it("resposta entre as 6 continua enxuta", () => {
    expect(opcoesDaRelacao(opcoes, "marido", false).escondidas.length).toBe(opcoes.length - 6);
  });

  it("quem volta com uma resposta escondida vê todas", () => {
    const r = opcoesDaRelacao(opcoes, "pai", false);
    expect(r.visiveis.length).toBe(opcoes.length);
    expect(r.escondidas).toEqual([]);
  });

  it("depois do 'Ver mais', todas", () => {
    const r = opcoesDaRelacao(opcoes, undefined, true);
    expect(r.visiveis.length).toBe(opcoes.length);
    expect(r.escondidas).toEqual([]);
  });

  it("lista curta não ganha 'Ver mais'", () => {
    const r = opcoesDaRelacao(opcoes.slice(0, 6), undefined, false);
    expect(r.escondidas).toEqual([]);
  });
});

describe("teste quiz_toque: linha e CSS", () => {
  it("está no array, desligado e 1:1", () => {
    const e = EXPERIMENTOS.find((x) => x.id === EXP_QUIZ_TOQUE);
    expect(e).toBeDefined();
    expect(e!.ativo).toBe(false);
    expect(e!.variantes).toEqual(["A", "B"]);
    expect(e!.peso).toEqual([1, 1]);
  });

  it("a migration cria a linha desligada", () => {
    const sql = readFileSync("supabase/migrations/20261215000001_experimento_quiz_toque.sql", "utf8");
    expect(sql).toContain("'quiz_toque'");
    expect(sql).toMatch(/'quiz_toque',\s*false/);
    expect(sql).toContain('[{"nome":"A","peso":1},{"nome":"B","peso":1}]');
  });

  it("o CSS só esconde com o carimbo do B, pela inicial", () => {
    const css = readFileSync("src/styles.css", "utf8");
    expect(css).toContain('html[data-exp-quiz_toque^="B"] .qt-mais');
    expect(css).toContain('html[data-exp-quiz_toque^="B"] .qt-ver-mais');
    expect(css).toContain('html[data-exp-quiz_toque^="B"] .qt-numero');
    expect(css).toContain('html[data-exp-quiz_toque^="B"] .qt-sem-barra');
  });
});
