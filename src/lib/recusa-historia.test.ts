import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ERRO_HISTORIA, faltouHistoria } from "./erro-historia";
import { MODEL, MODEL_CURTO, modeloRecusou, pedirLetraInteira, pedirRefroes } from "./letra-claude";

// 11/12: o dono escreveu "dasdasd" e viu "Não consegui escrever agora. Tente
// de novo.", e o "de novo" falhava igual. Em 22h, 6 clientes de verdade
// pararam na mesma tela porque a história era curta ou cortada.

const RECUSA = "Preciso de mais informações para criar a letra. A história está incompleta.";
const REFROES = JSON.stringify({ titulo: "Le", estilo_suno: "pop", refroes: ["um", "dois"] });
const LETRA = JSON.stringify({ titulo: "Le", letra: "[Verse 1]\nLe", estilo_suno: "pop", verso_destaque: "Le" });

let pedidos: Array<{ model: string; messages: Array<{ content: string }> }>;

function modeloResponde(...textos: string[]) {
  let i = 0;
  vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
    pedidos.push(JSON.parse(init.body));
    const text = textos[Math.min(i++, textos.length - 1)];
    return new Response(JSON.stringify({ content: [{ type: "text", text }], usage: { input_tokens: 1, output_tokens: 1 } }));
  });
}

beforeEach(() => {
  pedidos = [];
  vi.stubEnv("ANTHROPIC_API_KEY", "teste");
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("faltouHistoria", () => {
  it("só reconhece a recusa; queda do provedor continua sendo \"tente de novo\"", () => {
    expect(faltouHistoria(new Error(ERRO_HISTORIA))).toBe(true);
    expect(faltouHistoria(new Error("Anthropic indisponível — 529"))).toBe(false);
    expect(faltouHistoria(undefined)).toBe(false);
  });
});

describe("modeloRecusou", () => {
  it("conversa em vez de JSON é recusa; JSON (até torto) e resposta vazia não são", () => {
    expect(modeloRecusou(RECUSA)).toBe(true);
    expect(modeloRecusou('{"titulo":"x","letra":"ela disse "sim""')).toBe(false);
    expect(modeloRecusou("")).toBe(false);
    expect(modeloRecusou("[Verse 1]\nVocê chegou\n[Chorus]\nFica")).toBe(false);
  });
});

describe("pedirRefroes", () => {
  it("resposta boa: uma chamada só, no modelo barato, com o pedido intacto", async () => {
    modeloResponde(REFROES);
    const r = await pedirRefroes("PEDIDO", "pt");
    expect(r.p.refroes).toEqual(["um", "dois"]);
    expect(pedidos).toHaveLength(1);
    expect(pedidos[0].model).toBe(MODEL_CURTO);
    expect(pedidos[0].messages[0].content).toBe("PEDIDO");
  });

  it("recusou: insiste uma vez no modelo bom e cobra o custo das duas", async () => {
    modeloResponde(RECUSA, REFROES);
    const r = await pedirRefroes("PEDIDO", "pt");
    expect(r.p.refroes).toEqual(["um", "dois"]);
    expect(pedidos.map((p) => p.model)).toEqual([MODEL_CURTO, MODEL]);
    expect(pedidos[1].messages[0].content).toMatch(/^PEDIDO/);
    expect(pedidos[1].messages[0].content).toContain("não invente");
    expect(r.usos.map((u) => u.modelo)).toEqual([MODEL_CURTO, MODEL]);
  });

  it("recusou duas vezes: o erro diz que o problema é a história", async () => {
    modeloResponde(RECUSA);
    await expect(pedirRefroes("PEDIDO", "pt")).rejects.toThrow(ERRO_HISTORIA);
    expect(pedidos).toHaveLength(2);
  });

  it("a insistência fala a língua do funil", async () => {
    modeloResponde(RECUSA, REFROES);
    await pedirRefroes("P", "es");
    expect(pedidos[1].messages[0].content).toContain("no inventes");
    pedidos = [];
    modeloResponde(RECUSA, REFROES);
    await pedirRefroes("P", "en");
    expect(pedidos[1].messages[0].content).toContain("do not invent");
  });
});

describe("pedirLetraInteira", () => {
  it("recusou a letra: insiste uma vez", async () => {
    modeloResponde(RECUSA, LETRA);
    const r = await pedirLetraInteira("PEDIDO", "pt");
    expect(r.texto).toBe(LETRA);
    expect(r.usos).toHaveLength(2);
  });
  it("recusou duas vezes: erro de história", async () => {
    modeloResponde(RECUSA);
    await expect(pedirLetraInteira("PEDIDO", "pt")).rejects.toThrow(ERRO_HISTORIA);
  });
});
