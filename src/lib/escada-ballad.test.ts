import { describe, expect, it } from "vitest";
import { MERCADOS, usdDe, valorNaMoeda, valorPagoConfere } from "./mercados";
import {
  ITEM_ESCADA_BALLAD_USD,
  TEXTO_PLANO_BALLAD,
  comItemDaEscada,
  degrausDaEscadaBallad,
  escadaLigada,
  itemDaEscadaBallad,
} from "./oferta-escada";

describe("escada na Ballad: quem entra", () => {
  it("en e es da Ballad, pt da Serenata", () => {
    expect(escadaLigada("B", "en", true)).toBe(true);
    expect(escadaLigada("B", "es", true)).toBe(true);
    expect(escadaLigada("A", "en", true)).toBe(false);
    expect(escadaLigada("B", "pt", true)).toBe(false);
    expect(escadaLigada("B", "pt", false)).toBe(true);
    expect(escadaLigada("B", "en", false)).toBe(false);
  });
});

describe("escada na Ballad: dois planos, combo US$ 27 riscado US$ 31", () => {
  it("nos EUA", () => {
    const d = degrausDaEscadaBallad(MERCADOS.US, 1900, null);
    expect(d.map((x) => x.plano)).toEqual(["musica", "video"]);
    expect(d[0]).toMatchObject({ porLocal: 1900, deLocal: null, item: null });
    expect(d[1]).toMatchObject({ porLocal: 2700, deLocal: 3100, item: "video_escada" });
    expect(ITEM_ESCADA_BALLAD_USD).toBe(800);
  });

  it("na moeda de cada país, no braço do teste de preço do país", () => {
    const mx = degrausDaEscadaBallad(MERCADOS.MX, 1900, null);
    expect(mx[1]).toMatchObject({ porLocal: 19900 + 8900, deLocal: 19900 + 12900 });
    const mxB = degrausDaEscadaBallad(MERCADOS.MX, 1900, "B");
    expect(mxB[1].porLocal).toBe(14900 + 8900);
    const co = degrausDaEscadaBallad(MERCADOS.CO, 1900, null);
    expect(co[1].porLocal).toBe(3990000 + 1790000);
    expect(valorNaMoeda(MERCADOS.ES, 800)).toBe(800);
    expect(valorNaMoeda(MERCADOS.CL, 800)).toBe(4490);
    expect(valorNaMoeda(MERCADOS.PE, 800)).toBe(1700);
    expect(valorNaMoeda(MERCADOS.AR, 800)).toBe(699000);
  });

  it("o item fica sempre abaixo do vídeo avulso, em todo país", () => {
    for (const m of Object.values(MERCADOS)) {
      expect(valorNaMoeda(m, ITEM_ESCADA_BALLAD_USD), m.pais).toBeLessThan(valorNaMoeda(m, 1200));
    }
  });

  it("o caixa soma o item por cima da música (com a roleta só na música) e o webhook aceita", () => {
    for (const m of Object.values(MERCADOS)) {
      const musica = valorNaMoeda(m, 1900);
      const total = comItemDaEscada(m, musica, "video_escada");
      expect(total, m.pais).toBe(musica + valorNaMoeda(m, 800));
      expect(comItemDaEscada(m, musica, null), m.pais).toBe(musica);
      expect(valorPagoConfere(m.moeda, total, usdDe(m, total)), m.pais).toBe(true);
    }
  });

  it("só o item da escada passa; o resto vira nada", () => {
    expect(itemDaEscadaBallad("video_escada")).toBe("video_escada");
    expect(itemDaEscadaBallad("completo_escada")).toBeNull();
    expect(itemDaEscadaBallad("quadro")).toBeNull();
    expect(itemDaEscadaBallad(undefined)).toBeNull();
  });

  it("textos em inglês e espanhol, com 'Recommended' e nunca 'mais vendido'", () => {
    expect(TEXTO_PLANO_BALLAD.en.video.selo).toBe("Recommended");
    expect(TEXTO_PLANO_BALLAD.es.video.selo).toBe("Recomendado");
    for (const l of ["en", "es"] as const) {
      for (const t of Object.values(TEXTO_PLANO_BALLAD[l])) {
        expect(JSON.stringify(t)).not.toMatch(/best.?sell|popular|más vendid|mais vendid/i);
      }
    }
  });
});
