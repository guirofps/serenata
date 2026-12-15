import { describe, expect, it } from "vitest";
import {
  MUSICA_EXTRA,
  itemDaReferencia,
  musicaExtraDaReferencia,
  oQueLeva,
  referenciaComItem,
  valorComItem,
  valorComMusicaExtra,
} from "@/lib/bump";
import { aceitaMusicaExtra, natalPacoteNaFolha } from "@/lib/natal-pacote";

const ID = "3f1c2b9a-0000-4000-8000-000000000001";

describe("natal_pacote: valor", () => {
  it("soma R$ 24 por cima de tudo, e nada sem a caixinha", () => {
    expect(MUSICA_EXTRA.centavos).toBe(2400);
    expect(valorComMusicaExtra(3800, true)).toBe(6200);
    expect(valorComMusicaExtra(3800, false)).toBe(3800);
    // com o degrau da escada e com o cupom da roleta (R$ 34,20)
    expect(valorComMusicaExtra(valorComItem(3420, "video_escada"), true)).toBe(3420 + 1690 + 2400);
  });
});

describe("natal_pacote: referência", () => {
  it("sem a música a mais, a referência de sempre (não quebra o que existe)", () => {
    expect(referenciaComItem(ID, null)).toBe(`serenata:${ID}`);
    expect(referenciaComItem(ID, "quadro", true, true)).toBe(`serenata:${ID}:q:i:d`);
  });

  it("o :m vem depois do item e antes do convite e do cupom", () => {
    expect(referenciaComItem(ID, null, false, false, true)).toBe(`serenata:${ID}:m`);
    expect(referenciaComItem(ID, "completo_escada", false, true, true)).toBe(
      `serenata:${ID}:k:m:d`,
    );
  });

  it("a leitura do item continua certa com o :m junto", () => {
    expect(itemDaReferencia(`serenata:${ID}:m`)).toBeNull();
    expect(itemDaReferencia(`serenata:${ID}:e:m:d`)).toBe("video_escada");
    expect(oQueLeva({ referencia: `serenata:${ID}:m` })).toEqual({ quadro: false, video: false });
  });

  it("acha o :m em qualquer posição depois do id, e com o :r2 da recobrança", () => {
    expect(musicaExtraDaReferencia(`serenata:${ID}:m`)).toBe(true);
    expect(musicaExtraDaReferencia(`serenata:${ID}:k:m:d`)).toBe(true);
    expect(musicaExtraDaReferencia(`serenata:${ID}:m:r2`)).toBe(true);
    expect(musicaExtraDaReferencia(`serenata:${ID}`)).toBe(false);
    expect(musicaExtraDaReferencia(`serenata:${ID}:q:i:d`)).toBe(false);
    expect(musicaExtraDaReferencia("up:extra:abc")).toBe(false);
    expect(musicaExtraDaReferencia(null)).toBe(false);
  });
});

describe("natal_pacote: quem vê e quem o servidor aceita", () => {
  const att = (b?: string) => ({ exp: b ? { natal_pacote: b } : {} });

  it("a caixinha só no B do funil pt", () => {
    expect(natalPacoteNaFolha("B", "pt")).toBe(true);
    expect(natalPacoteNaFolha("A", "pt")).toBe(false);
    expect(natalPacoteNaFolha("B", "es")).toBe(false);
    expect(natalPacoteNaFolha(null, "pt")).toBe(false);
  });

  it("o servidor exige pedido, linha ativa e pt, e recusa o braço A explícito", () => {
    expect(
      aceitaMusicaExtra({ pediu: true, ativo: true, attribution: att("B"), locale: "pt" }),
    ).toBe(true);
    expect(
      aceitaMusicaExtra({ pediu: true, ativo: false, attribution: att("B"), locale: "pt" }),
    ).toBe(false);
    expect(
      aceitaMusicaExtra({ pediu: true, ativo: true, attribution: att("A"), locale: "pt" }),
    ).toBe(false);
    expect(aceitaMusicaExtra({ pediu: true, ativo: true, attribution: att(), locale: "pt" })).toBe(true);
    expect(
      aceitaMusicaExtra({ pediu: true, ativo: true, attribution: att("B"), locale: "es" }),
    ).toBe(false);
    expect(
      aceitaMusicaExtra({ pediu: "true", ativo: true, attribution: att("B"), locale: "pt" }),
    ).toBe(false);
    expect(
      aceitaMusicaExtra({ pediu: false, ativo: true, attribution: att("B"), locale: "pt" }),
    ).toBe(false);
    expect(aceitaMusicaExtra({ pediu: true, ativo: true, attribution: null, locale: "pt" })).toBe(true);
    // braço ausente = quiz começado antes de o teste ligar: passa (só o A explícito trava)
  });
});
