import { describe, expect, it } from "vitest";
import { curpDepoisLigado, documentoVisivel, faltaNoToque } from "./curp-depois";

describe("curp_depois", () => {
  it("só liga no B e só no México", () => {
    expect(curpDepoisLigado("B", "MX")).toBe(true);
    expect(curpDepoisLigado("b", " mx ")).toBe(true);
    expect(curpDepoisLigado("A", "MX")).toBe(false);
    expect(curpDepoisLigado("B", "PE")).toBe(false);
    expect(curpDepoisLigado(null, "MX")).toBe(false);
    expect(curpDepoisLigado("B", null)).toBe(false);
  });

  it("no A o documento aparece de cara; no B só depois de revelado", () => {
    expect(documentoVisivel(true, false, false)).toBe(true);
    expect(documentoVisivel(true, true, false)).toBe(false);
    expect(documentoVisivel(true, true, true)).toBe(true);
    expect(documentoVisivel(false, false, true)).toBe(false);
  });

  it("diz o que faltou no toque, nome primeiro", () => {
    expect(faltaNoToque(false, true, false)).toBe("nome");
    expect(faltaNoToque(true, true, false)).toBe("documento");
    expect(faltaNoToque(true, false, false)).toBe(null);
    expect(faltaNoToque(true, true, true)).toBe(null);
  });
});
