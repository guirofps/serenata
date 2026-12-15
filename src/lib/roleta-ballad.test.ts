import { afterEach, describe, expect, it, vi } from "vitest";
import { METADE, MUSICA10, ROLETA10, porcentoDaRoleta } from "./cupom";
import { MERCADOS, comPorcento, formatarNaMoeda, textoNaMoeda, textoUsdComPorcento, valorNaMoeda, valorPagoConfere } from "./mercados";
import { textosPorBraco, valorLocalDoBraco } from "./preco-local";
import { textosDaRoleta } from "./roleta";

const AGORA = new Date("2026-12-12T12:00:00-03:00");
afterEach(() => vi.unstubAllEnvs());

describe("a roleta na Ballad", () => {
  it("só o ROLETA10 desconta; os cupons da Serenata não passam", () => {
    expect(porcentoDaRoleta(ROLETA10, AGORA)).toBe(10);
    expect(porcentoDaRoleta(" roleta10 ", AGORA)).toBe(10);
    for (const c of [MUSICA10, METADE, "SRN27", "SRN7", "", null, undefined, "constructor"]) expect(porcentoDaRoleta(c, AGORA), String(c)).toBe(0);
    expect(porcentoDaRoleta(ROLETA10, new Date("2030-01-01"))).toBe(0);
  });

  it("10% na música, com preço de loja em cada país", () => {
    const com = Object.fromEntries(
      Object.values(MERCADOS).map((m) => [m.pais, formatarNaMoeda(m, comPorcento(m, valorNaMoeda(m, 1900), 10))]),
    );
    expect(com).toEqual({
      US: "US$ 17.10",
      MX: "$179 MXN",
      ES: "17,10 €",
      CO: "$35.900 COP",
      CL: "$8.990 CLP",
      PE: "S/ 35",
      AR: "$14.390 ARS",
    });
  });

  it("em todo país e braço: desconto de verdade, tela igual ao caixa, e o webhook aceita só o valor certo", () => {
    for (const m of Object.values(MERCADOS)) {
      for (const braco of [null, ...Object.keys(m.teste?.bracos ?? {})]) {
        const rotulo = `${m.pais}:${braco}`;
        const cheio = valorLocalDoBraco(m, 1900, braco);
        const com = valorLocalDoBraco(m, 1900, braco, 10);
        // Nunca menos que os 10% anunciados, nem mais de 13% por arredondamento.
        expect(com.valorLocal / cheio.valorLocal, rotulo).toBeLessThanOrEqual(0.9);
        expect(com.valorLocal / cheio.valorLocal, rotulo).toBeGreaterThan(0.87);
        expect(textoNaMoeda(m, "US$ 19", braco, 10) ?? textoUsdComPorcento("US$ 19", 10), rotulo).toBe(formatarNaMoeda(m, com.valorLocal));
        expect(valorPagoConfere(m.moeda, com.valorLocal, com.valorDoPedido), rotulo).toBe(true);
        // Pagar MENOS que o pedido nunca passa. (Pagar a mais passa no México, pela
        // rede do preço de outubro em `valorPagoConfere`; não tira dinheiro de ninguém.)
        expect(valorPagoConfere(m.moeda, com.valorLocal, cheio.valorDoPedido), rotulo).toBe(false);
      }
    }
  });

  it("sem desconto nada muda", () => {
    for (const m of Object.values(MERCADOS)) {
      for (const p of [0, null, undefined, NaN, -5, 100]) expect(comPorcento(m, 19900, p)).toBe(19900);
      expect(valorLocalDoBraco(m, 1900, null, 0)).toEqual(valorLocalDoBraco(m, 1900, null));
    }
    expect(textoUsdComPorcento("$19", 0)).toBe("$19");
    expect(textoUsdComPorcento("$19", 10)).toBe("$17.10");
  });

  it("com teste de preço no país, cada braço mostra o SEU desconto", () => {
    const config = [{ id: "preco_mx", ativo: true, variantes: [{ nome: "A", peso: 1 }, { nome: "B", peso: 1 }, { nome: "C", peso: 1 }] }];
    expect(textosPorBraco(MERCADOS.MX, "$19", config, 10)?.bracos.map((b) => b.texto)).toEqual(["$179 MXN", "$134 MXN", "$224 MXN"]);
  });

  it("o valor que vai pros anúncios é o do preço com desconto", async () => {
    vi.stubEnv("VITE_MARCA", "ballad");
    vi.resetModules();
    const { valorDoCheckout } = await import("./valor-conversao");
    const base = { locale: "es" as const, valorDaTela: 19, valorCobravel: 19, porcento: 10 };
    expect(valorDoCheckout({ ...base, pais: "US" })).toBe(17.1);
    expect(valorDoCheckout({ ...base, pais: "MX" })).toBe(9.73);
    expect(valorDoCheckout({ ...base, porcento: 0, pais: "US" })).toBe(19);
  });

  it("os textos seguem o país e nunca falam em sorte", () => {
    expect(textosDaRoleta("en").girar).toBe("Spin");
    expect(textosDaRoleta("es", "mexico").sub).toMatch(/^Gira /);
    expect(textosDaRoleta("es", "argentina").sub).toMatch(/^Girá /);
    expect(textosDaRoleta("es", "espanha").titulo).toContain("tiradas");
    for (const t of [textosDaRoleta("pt"), textosDaRoleta("en"), ...["eua", "espanha", "argentina"].map((c) => textosDaRoleta("es", c))]) {
      const tudo = Object.values(t).map((x) => (typeof x === "function" ? x(3) : x)).join(" ");
      expect(tudo).not.toMatch(/sort|chance|luck|suerte|premi|prize|\bwin\b|\bwon\b|—/i);
    }
  });
});

describe("o caixa da Ballad com a roleta (`valorLocalDaSessao`)", () => {
  // Banco de mentira: sem linha de `preco` (cai no catálogo, US$ 19) e o teste
  // de preço do país ligado.
  const db = {
    from: () => ({
      select: () => ({
        eq: (_c: string, id: string) => ({
          maybeSingle: async () => ({
            data: id === "preco" ? null : { ativo: true, variantes: [{ nome: "A", peso: 1 }, { nome: "B", peso: 1 }, { nome: "C", peso: 1 }] },
            error: null,
          }),
        }),
      }),
    }),
  } as never;

  it("cobra o desconto no braço da folha, grava o código, e ignora cupom que não é o da roleta", async () => {
    const { valorLocalDaSessao } = await import("./stripe-checkout");
    expect(await valorLocalDaSessao(db, null, MERCADOS.US, undefined, "roleta10")).toMatchObject({ valorLocal: 1710, valorDoPedido: 1710, bracoPreco: null, cupom: ROLETA10 });
    expect(await valorLocalDaSessao(db, null, MERCADOS.MX, "B", ROLETA10)).toMatchObject({ valorLocal: 13400, valorDoPedido: 728, bracoPreco: "B", cupom: ROLETA10 });
    expect(await valorLocalDaSessao(db, null, MERCADOS.MX, "A", undefined)).toMatchObject({ valorLocal: 19900, valorDoPedido: 1082, bracoPreco: "A", cupom: null });
    // A escada (15/12): o vídeo do combo soma por cima da música com a roleta.
    expect(await valorLocalDaSessao(db, null, MERCADOS.US, undefined, ROLETA10, "video_escada")).toMatchObject({
      valorLocal: 1710 + 800,
      valorDoPedido: 2510,
      musicaLocal: 1710,
      itemLocal: 800,
      bumpVideo: true,
    });
    expect((await valorLocalDaSessao(db, null, MERCADOS.US, undefined, undefined, "quadro")).bumpVideo).toBe(false);
    for (const c of [MUSICA10, METADE, "SRN27", "x"]) {
      expect((await valorLocalDaSessao(db, null, MERCADOS.US, undefined, c)).valorLocal, c).toBe(1900);
    }
  });
});
