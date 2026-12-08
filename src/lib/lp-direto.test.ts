import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { PASSO_DIRETO, buscaDoBotao, temLetraGuardada, vaiDireto } from "./lp-direto";
import { EXPERIMENTOS } from "./experimentos";
import { QUIZ_FLOW } from "./quiz-flow";

describe("o botão da landing abre a primeira pergunta", () => {
  it("vai direto pra todo mundo que não tem letra guardada", () => {
    expect(vaiDireto({ temLetra: false })).toBe(true);
  });

  it("quem já tem letra pronta no navegador passa pela abertura", () => {
    // É o "começar" da abertura que abre sessão nova pra música nova (04/10).
    // Pular a abertura com letra pronta sobrescreveria a música anterior.
    expect(vaiDireto({ temLetra: true })).toBe(false);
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

  it("não é teste A/B: sem experimento no código e sem linha pra criar no banco", () => {
    // Decisão do Ralph (08/12): "não precisa de teste ab pra isso, pode fazer direto".
    expect(EXPERIMENTOS.find((x) => x.id === "lp_direto")).toBeUndefined();
    expect(existsSync(new URL("../../supabase/migrations/20261208000000_experimento_lp_direto.sql", import.meta.url))).toBe(false);
    const vigia = readFileSync(new URL("../../inngest/functions/vigiaExperimento.ts", import.meta.url), "utf8");
    expect(vigia).not.toContain("lp_direto");
  });
});

// Só vale se TODO botão que leva ao /criar, nas duas landings, for direto: os
// do corpo pela `search` do Link, o da barra de baixo pela `busca`.
describe("as duas landings vão direto em todo botão do /criar", () => {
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
