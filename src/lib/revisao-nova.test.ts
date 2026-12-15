import { describe, expect, it, beforeEach } from "vitest";
import { quizFlow } from "@/lib/quiz-flow";
import {
  CAMPOS_CURTOS,
  CAMPOS_LONGOS,
  indiceDoCampo,
  limparVoltaRevisao,
  marcarVoltaRevisao,
  revisaoNovaLigada,
  textosDaRevisao,
  voltaPraRevisao,
} from "@/lib/revisao-nova";

describe("revisao_nova", () => {
  it("só o B mostra a revisão nova", () => {
    expect(revisaoNovaLigada("B")).toBe(true);
    expect(revisaoNovaLigada("B2")).toBe(true);
    expect(revisaoNovaLigada("A")).toBe(false);
    expect(revisaoNovaLigada("fora")).toBe(false);
    expect(revisaoNovaLigada(null)).toBe(false);
  });

  it("todo campo da revisão tem um passo pra editar, nos três idiomas", () => {
    for (const locale of ["pt", "es", "en"] as const) {
      const fluxo = quizFlow(locale, null);
      for (const campo of [...CAMPOS_CURTOS, ...CAMPOS_LONGOS]) {
        if (campo === "tipo") continue; // só existe na porta gospel
        expect(indiceDoCampo(fluxo, campo), `${locale}:${campo}`).toBeGreaterThan(-1);
      }
      // O tom mora no passo da voz.
      expect(indiceDoCampo(fluxo, "tom")).toBe(indiceDoCampo(fluxo, "voz"));
    }
    expect(indiceDoCampo(quizFlow("pt", "gospel"), "tipo")).toBeGreaterThan(-1);
    expect(indiceDoCampo(quizFlow("pt", null), "nao_existe")).toBe(-1);
  });

  describe("volta pra revisão", () => {
    beforeEach(() => {
      const mapa = new Map<string, string>();
      (globalThis as { sessionStorage?: unknown }).sessionStorage = {
        getItem: (k: string) => mapa.get(k) ?? null,
        setItem: (k: string, v: string) => void mapa.set(k, v),
        removeItem: (k: string) => void mapa.delete(k),
      };
    });
    it("só o passo marcado volta, e a marca some ao limpar", () => {
      marcarVoltaRevisao("nome");
      expect(voltaPraRevisao("nome")).toBe(true);
      expect(voltaPraRevisao("ocasiao")).toBe(false);
      limparVoltaRevisao();
      expect(voltaPraRevisao("nome")).toBe(false);
    });
  });

  it("os textos usam o nome e existem nos três idiomas", () => {
    expect(textosDaRevisao("pt").subtitulo("Ana")).toContain("Ana");
    expect(textosDaRevisao("es").sobre("Ana")).toBe("Sobre Ana");
    expect(textosDaRevisao("en").subtitulo("Ana")).toBe("Take a look before we write Ana's lyrics.");
  });
});
