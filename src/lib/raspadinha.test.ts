import { describe, expect, it } from "vitest";
import { lerRaspadinha, podeVerRaspadinha, raspadinhaLigada, TEXTOS_RASPADINHA } from "./raspadinha";

const base = { locale: "pt", ballad: false, temCupom: false, temConvite: false, temCredito: false, naEscada: false };

describe("raspadinha_oferta", () => {
  it("liga só no B (e renomeados B2...), só no pt da Serenata", () => {
    expect(raspadinhaLigada("B", "pt", false)).toBe(true);
    expect(raspadinhaLigada("b2", "pt", false)).toBe(true);
    expect(raspadinhaLigada("A", "pt", false)).toBe(false);
    expect(raspadinhaLigada(null, "pt", false)).toBe(false);
    expect(raspadinhaLigada("B", "es", false)).toBe(false);
    expect(raspadinhaLigada("B", "en", true)).toBe(false);
  });

  it("fica de fora quem paga outro preço ou vê outra caixa", () => {
    expect(podeVerRaspadinha(base)).toBe(true);
    expect(podeVerRaspadinha({ ...base, temCupom: true })).toBe(false);
    expect(podeVerRaspadinha({ ...base, temConvite: true })).toBe(false);
    expect(podeVerRaspadinha({ ...base, temCredito: true })).toBe(false);
    expect(podeVerRaspadinha({ ...base, naEscada: true })).toBe(false);
    expect(podeVerRaspadinha({ ...base, ballad: true })).toBe(false);
    expect(podeVerRaspadinha({ ...base, locale: "es" })).toBe(false);
  });

  it("o que fica na aba vale só pra mesma sessão", () => {
    expect(lerRaspadinha(JSON.stringify({ s: "x", viu: true }), "x")).toBe(true);
    expect(lerRaspadinha(JSON.stringify({ s: "x", viu: true }), "y")).toBe(false);
    expect(lerRaspadinha("lixo", "x")).toBe(false);
    expect(lerRaspadinha(null, "x")).toBe(false);
  });

  it("a copy não promete prêmio, sorte nem desconto (CDC art. 37, Lei 5.768/71)", () => {
    const tudo = Object.values(TEXTOS_RASPADINHA)
      .map((v) => (typeof v === "function" ? v("Ana") : v))
      .join(" ")
      .toLowerCase();
    for (const proibida of ["ganhou", "prêmio", "premio", "sorte", "sorteio", "desconto", "sorteado"]) {
      expect(tudo).not.toContain(proibida);
    }
  });
});
