import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { EXP_LP_DIRETO, PASSO_DIRETO, buscaDoBotao, temLetraGuardada, vaiDireto } from "./lp-direto";
import { EXPERIMENTOS } from "./experimentos";
import { QUIZ_FLOW } from "./quiz-flow";

describe("lp_direto: o botão da landing abre a primeira pergunta", () => {
  it("só o braço B vai direto; A, fora do teste e braço desconhecido ficam como era", () => {
    expect(vaiDireto({ braco: "B", temLetra: false })).toBe(true);
    expect(vaiDireto({ braco: "A", temLetra: false })).toBe(false);
    expect(vaiDireto({ braco: null, temLetra: false })).toBe(false);
    expect(vaiDireto({ braco: "fora", temLetra: false })).toBe(false);
    expect(vaiDireto({ braco: "C", temLetra: false })).toBe(false);
  });

  it("quem já tem letra pronta no navegador passa pela abertura, mesmo no B", () => {
    // É o "começar" da abertura que abre sessão nova pra música nova (04/10).
    // Pular a abertura com letra pronta sobrescreveria a música anterior.
    expect(vaiDireto({ braco: "B", temLetra: true })).toBe(false);
  });

  it("lê a letra guardada do cru da store persistida, sem quebrar com lixo", () => {
    expect(temLetraGuardada(null)).toBe(false);
    expect(temLetraGuardada("")).toBe(false);
    expect(temLetraGuardada("não é json")).toBe(false);
    expect(temLetraGuardada("null")).toBe(false);
    expect(temLetraGuardada(JSON.stringify({ state: { respostas: { nome: "Ana" }, letraFinal: null }, version: 0 }))).toBe(false);
    expect(temLetraGuardada(JSON.stringify({ state: { letraFinal: { titulo: "x", letra: "y" } }, version: 0 }))).toBe(true);
  });

  it("a busca do botão leva o passo só quando vai direto", () => {
    expect(buscaDoBotao(true)).toEqual({ step: PASSO_DIRETO });
    expect(buscaDoBotao(false)).toEqual({});
  });

  it("o passo direto é a PRIMEIRA pergunta do quiz, logo depois da abertura", () => {
    expect(QUIZ_FLOW[0]?.id).toBe("abertura");
    expect(QUIZ_FLOW[1]?.id).toBe(PASSO_DIRETO);
  });

  it("o experimento existe no código, desligado, com A e B", () => {
    const e = EXPERIMENTOS.find((x) => x.id === EXP_LP_DIRETO);
    expect(e).toBeDefined();
    expect(e!.ativo).toBe(false);
    expect(e!.variantes).toEqual(["A", "B"]);
  });

  it("a migration cria a linha com A e B, nascendo desligada", () => {
    const sql = readFileSync(new URL("../../supabase/migrations/20261208000000_experimento_lp_direto.sql", import.meta.url), "utf8");
    expect(sql).toContain(`'${EXP_LP_DIRETO}'`);
    expect(sql).toMatch(/false,\s*100/);
    for (const b of ["A", "B"]) expect(sql).toContain(`"nome":"${b}"`);
  });
});

// O teste só vale se TODO botão que leva ao /criar, nas duas landings, obedecer
// ao braço: os do corpo pela `search` do Link, o da barra de baixo pela `busca`.
describe("as duas landings levam o braço em todo botão do /criar", () => {
  for (const arq of ["presente.tsx", "tendencia.tsx"]) {
    it(arq, () => {
      const tsx = readFileSync(new URL(`../routes/${arq}`, import.meta.url), "utf8");
      expect(tsx).toContain("botaoVaiDireto()");
      const links = tsx.split('to="/criar"').length - 1;
      const comBusca = tsx.split("search={buscaDoBotao(direto)}").length - 1;
      expect(links).toBeGreaterThan(0);
      expect(comBusca).toBe(links);
      expect(tsx).toContain("busca={buscaDoBotao(direto)}");
      // o evento do clique diz se aquele clique foi direto
      expect(tsx).toMatch(/_cta", \{ posicao, lp: "\w+", direto \}/);
    });
  }

  it("a barra de baixo repassa a busca pro link", () => {
    const tsx = readFileSync(new URL("../components/landing/BarraCTA.tsx", import.meta.url), "utf8");
    expect(tsx).toContain("search={busca");
  });
});
