import { describe, expect, it } from "vitest";
import { ROLETA10, centavosComCupom, codigoAplicado, descontoNaTela } from "./cupom";
import { canalDaVenda } from "./canal-venda";
import { EXPERIMENTOS } from "./experimentos";
import { FATIAS, GIROS, MAX_GIROS, PORCENTO_FINAL, fatiaNoPonteiro, lerRoleta, podeVerRoleta, roletaLigada, rotacaoDoGiro } from "./roleta";

describe("a roleta do pagamento", () => {
  it("só o B liga: funil pt na Serenata, inglês e espanhol na Ballad", () => {
    expect(roletaLigada("B", "pt", false)).toBe(true);
    expect(roletaLigada("B2", "pt", false)).toBe(true);
    expect(roletaLigada("A", "pt", false)).toBe(false);
    expect(roletaLigada("fora", "pt", false)).toBe(false);
    expect(roletaLigada(null, "pt", false)).toBe(false);
    expect(roletaLigada("B", "es", false)).toBe(false);
    expect(roletaLigada("B", "pt", true)).toBe(false);
    expect(roletaLigada("B", "en", true)).toBe(true);
    expect(roletaLigada("B", "es", true)).toBe(true);
    expect(roletaLigada("A", "es", true)).toBe(false);
  });

  it("quem já tem outro preço (cupom, convite, crédito) ou um PIX aberto não entra no teste", () => {
    const livre = { temCupom: false, temConvite: false, temCredito: false, pixAberto: false };
    expect(podeVerRoleta(livre)).toBe(true);
    for (const k of Object.keys(livre)) expect(podeVerRoleta({ ...livre, [k]: true }), k).toBe(false);
  });

  it("são 4 giros, o desconto sobe a cada um e o último é o do cupom", () => {
    expect(GIROS).toHaveLength(4);
    expect([...GIROS]).toEqual([...GIROS].sort((a, b) => a - b));
    expect(GIROS[MAX_GIROS - 1]).toBe(PORCENTO_FINAL);
    expect(centavosComCupom(10_000, ROLETA10)).toBe(10_000 - PORCENTO_FINAL * 100);
  });

  it("o ponteiro para na fatia que a tela anuncia, e a roda sempre anda pra frente", () => {
    let rotacao = 0;
    for (let g = 0; g < MAX_GIROS; g++) {
      const nova = rotacaoDoGiro(g, rotacao);
      expect(nova - rotacao).toBeGreaterThanOrEqual(3 * 360);
      expect(fatiaNoPonteiro(nova)).toBe(GIROS[g]);
      rotacao = nova;
    }
  });

  it("a roda não mostra prêmio que ninguém ganha", () => {
    expect(new Set(FATIAS)).toEqual(new Set(GIROS));
  });

  it("registro guardado: de outra sessão, torto ou fora da faixa vira roleta nova", () => {
    const s = "sessao-1";
    expect(lerRoleta(JSON.stringify({ s, giros: 2, fechou: false }), s)).toEqual({ giros: 2, fechou: false });
    expect(lerRoleta(JSON.stringify({ s, giros: 4, fechou: true }), s)).toEqual({ giros: 4, fechou: true });
    for (const torto of [null, "", "{", JSON.stringify({ s: "outra", giros: 3 }), JSON.stringify({ s, giros: 9 }), JSON.stringify({ s, giros: -1 })])
      expect(lerRoleta(torto, s)).toEqual({ giros: 0, fechou: false });
  });
});

describe("o cupom ROLETA10", () => {
  it("R$ 38 vira R$ 34,20 na tela e na cobrança, pela mesma conta", () => {
    expect(centavosComCupom(3800, ROLETA10)).toBe(3420);
    expect(codigoAplicado(3800, ROLETA10)).toBe(ROLETA10);
    expect(descontoNaTela(ROLETA10, "pt", 3800)).toMatchObject({ de: "R$ 38", por: "R$ 34,20", texto: "10%", porCentavos: 3420 });
  });

  it("vale só na música: upsell não ganha desconto da roleta", () => {
    for (const alvo of ["extra", "tres", "quadro", "video"] as const) {
      expect(centavosComCupom(2490, ROLETA10, new Date(), alvo), alvo).toBe(2490);
      expect(codigoAplicado(2490, ROLETA10, new Date(), alvo), alvo).toBeNull();
    }
  });

  it("não tira a venda do anúncio: os outros cupons são de e-mail, este nasce no site", () => {
    expect(canalDaVenda({ gclid: "x" }, ROLETA10)).toBe("google");
    expect(canalDaVenda({ gclid: "x" }, "MUSICA10")).toBe("email");
    expect(canalDaVenda({ gclid: "x" }, ROLETA10, "email")).toBe("email");
  });
});

it("o teste nasce desligado, com o A em primeiro", () => {
  const e = EXPERIMENTOS.find((x) => x.id === "roleta_checkout");
  expect(e).toMatchObject({ variantes: ["A", "B"], ativo: false });
});
