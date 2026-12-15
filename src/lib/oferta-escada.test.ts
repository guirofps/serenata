import { describe, expect, it } from "vitest";
import {
  PLANOS_ESCADA,
  escadaLigada,
  itemDoPlano,
  planosDaEscada,
  podeVerEscada,
} from "./oferta-escada";
import { BUMPS, itemDaReferencia, oQueLeva, referenciaComItem, valorComItem } from "./bump";

describe("oferta_escada", () => {
  it("só o B vê a escada: pt na Serenata, en e es na Ballad (15/12)", () => {
    expect(escadaLigada("B", "pt", false)).toBe(true);
    expect(escadaLigada("B2", "pt", false)).toBe(true); // renomear não desliga em silêncio
    expect(escadaLigada("A", "pt", false)).toBe(false);
    expect(escadaLigada("fora", "pt", false)).toBe(false);
    expect(escadaLigada(null, "pt", false)).toBe(false);
    expect(escadaLigada("B", "es", false)).toBe(false);
    expect(escadaLigada("B", "en", true)).toBe(true);
    expect(escadaLigada("B", "pt", true)).toBe(false);
  });

  it("cupom, convite e crédito ficam de fora: já pagam outro valor", () => {
    expect(podeVerEscada({ temCupom: false, temConvite: false, temCredito: false })).toBe(true);
    expect(podeVerEscada({ temCupom: true, temConvite: false, temCredito: false })).toBe(false);
    expect(podeVerEscada({ temCupom: false, temConvite: true, temCredito: false })).toBe(false);
    expect(podeVerEscada({ temCupom: false, temConvite: false, temCredito: true })).toBe(false);
  });

  it("com a música a R$ 38, os três degraus aprovados: 38, 54,90 e 69,90", () => {
    const p = planosDaEscada(3800);
    expect(p.map((x) => x.porCentavos)).toEqual([3800, 5490, 6990]);
    expect(PLANOS_ESCADA[1]).toBe("video");
  });

  it("o riscado é a soma real dos avulsos (vídeo R$ 24,90 e quadro R$ 24,90)", () => {
    const p = planosDaEscada(3800);
    expect(p[0].deCentavos).toBeNull();
    expect(p[1].deCentavos).toBe(6290);
    expect(p[2].deCentavos).toBe(8780);
    // O riscado nunca fica abaixo do preço: o selo de desconto tem que ser verdade.
    for (const x of p) if (x.deCentavos) expect(x.deCentavos).toBeGreaterThan(x.porCentavos);
  });

  it("o preço da tela é o mesmo que o servidor cobra (base + item do catálogo)", () => {
    for (const base of [3800, 2900, 5490]) {
      for (const x of planosDaEscada(base)) {
        expect(valorComItem(base, itemDoPlano(x.plano))).toBe(x.porCentavos);
      }
    }
  });

  it("os itens da escada liberam o que prometem e voltam pela referência", () => {
    expect(itemDoPlano("musica")).toBeNull();
    const v = itemDoPlano("video")!;
    const c = itemDoPlano("completo")!;
    expect(BUMPS[v]).toMatchObject({ video: true, quadro: false });
    expect(BUMPS[c]).toMatchObject({ video: true, quadro: true });
    for (const item of [v, c]) {
      const ref = referenciaComItem("abc-123", item, false, true);
      expect(itemDaReferencia(ref)).toBe(item);
      expect(itemDaReferencia(`${ref}:r2`)).toBe(item);
      expect(oQueLeva({ referencia: ref })).toEqual({ video: true, quadro: BUMPS[item].quadro });
    }
    // Referência diferente dos bumps antigos: a Woovi recusa reaproveitar com outro valor.
    expect(referenciaComItem("x", v)).not.toBe(referenciaComItem("x", "video"));
    expect(referenciaComItem("x", c)).not.toBe(referenciaComItem("x", "completo"));
  });
});
