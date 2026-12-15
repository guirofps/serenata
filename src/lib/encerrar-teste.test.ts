import { describe, expect, it } from "vitest";
import { controlePromovido, decidirEncerramento } from "./encerrar-teste";

const v = (
  nome: string,
  peso = 1,
  plano?: { texto: string; valor: number; ancora: string; checkout: string },
) => (plano ? { nome, peso, plano } : { nome, peso });

describe("decidirEncerramento", () => {
  it("campeã que não é o controle: fica no ar, 100% das visitas, peso só nela", () => {
    const r = decidirEncerramento(
      "quiz_toque",
      { ativo: true, exposicaoPct: 50, variantes: [v("A"), v("B"), v("C")] },
      "B",
    );
    expect(r).toEqual({
      ok: true,
      ativo: true,
      exposicaoPct: 100,
      variantes: [v("A", 0), v("B", 1), v("C", 0)],
    });
  });

  it("campeã que não é o controle liga o teste mesmo se ele estava desligado", () => {
    const r = decidirEncerramento(
      "x",
      { ativo: false, exposicaoPct: 0, variantes: [v("A"), v("B", 0)] },
      "B",
    );
    expect(r).toMatchObject({ ok: true, ativo: true, exposicaoPct: 100 });
  });

  it("campeã é o controle: desliga pelo ativo (vale até pra quem já tinha sido sorteado) e não mexe no resto", () => {
    const r = decidirEncerramento(
      "x",
      { ativo: true, exposicaoPct: 80, variantes: [v("A"), v("B")] },
      "A",
    );
    expect(r).toEqual({ ok: true, ativo: false, exposicaoPct: 80, variantes: [v("A"), v("B")] });
  });

  it("recusa versão que não existe e teste que não existe", () => {
    expect(
      decidirEncerramento("x", { ativo: true, exposicaoPct: 100, variantes: [v("A")] }, "Z").ok,
    ).toBe(false);
    expect(decidirEncerramento("x", null, "A").ok).toBe(false);
  });

  it("no teste de preço, a campeã precisa ter preço e link pra ser cobrada", () => {
    const plano = { texto: "R$ 38", valor: 38, ancora: "R$ 97", checkout: "https://pay/a" };
    expect(
      decidirEncerramento(
        "preco",
        { ativo: true, exposicaoPct: 100, variantes: [v("A", 1, plano), v("B")] },
        "B",
      ).ok,
    ).toBe(false);
    expect(
      decidirEncerramento(
        "preco",
        {
          ativo: true,
          exposicaoPct: 100,
          variantes: [v("A", 1, plano), v("B", 1, { ...plano, checkout: "https://pay/b" })],
        },
        "B",
      ).ok,
    ).toBe(true);
  });
});

describe("controlePromovido", () => {
  it("é verdade quando o controle está zerado e alguma outra versão tem peso", () => {
    expect(controlePromovido([v("A", 0), v("B", 1)])).toBe(true);
    expect(controlePromovido([v("A", 1), v("B", 1)])).toBe(false);
    expect(controlePromovido([v("A", 0), v("B", 0)])).toBe(false);
    expect(controlePromovido([])).toBe(false);
  });
});
