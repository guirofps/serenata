import { describe, expect, it } from "vitest";
import { cartoesDaJanela, contarCartoes, somarCartoes, type Cartoes } from "./painel-cartoes";
import { lpsDaMarca } from "./lp-origem";
import type { Faixa } from "./painel-resumo";

const linha = (session_id: string) => ({ id: "i", created_at: "c", session_id });
const um = (n: number): Cartoes => ({ tv: n, lps: { presente: { visitas: n, cliques: n } } });

describe("contarCartoes", () => {
  it("conta sessão distinta por página e por botão", () => {
    const r = contarCartoes(
      {
        tv: [linha("s1"), linha("s1"), linha("s2")],
        visitas: [
          { ...linha("s1"), path: "/presente" },
          { ...linha("s1"), path: "/presente" },
          { ...linha("s2"), path: "/presente" },
          { ...linha("s3"), path: "/tendencia" },
        ],
        cliques: [
          { ...linha("s1"), event_name: "lp_presente_cta" },
          { ...linha("s1"), event_name: "lp_presente_cta" },
          { ...linha("s3"), event_name: "materia_cta" },
        ],
      },
      lpsDaMarca("serenata"),
    );
    expect(r).toEqual({
      tv: 2,
      lps: { presente: { visitas: 2, cliques: 1 }, tendencia: { visitas: 1, cliques: 1 } },
    });
  });
});

describe("somarCartoes", () => {
  it("soma os dias, inclusive landing que só existe num deles", () => {
    expect(somarCartoes([um(2), { tv: 1, lps: { tendencia: { visitas: 5, cliques: 1 } } }])).toEqual({
      tv: 3,
      lps: { presente: { visitas: 2, cliques: 2 }, tendencia: { visitas: 5, cliques: 1 } },
    });
  });
});

describe("cartoesDaJanela", () => {
  // 11/12 às 14h de Brasília.
  const agora = Date.parse("2026-12-11T17:00:00.000Z");
  const montar = (guardados: Record<string, Cartoes>) => {
    const vivas: Faixa[] = [];
    return {
      vivas,
      deps: {
        agora: () => agora,
        prontos: async (dias: string[]) => new Map(Object.entries(guardados).filter(([d]) => dias.includes(d))),
        contar: async (f: Faixa) => {
          vivas.push(f);
          return um(1);
        },
      },
    };
  };
  const doDia9 = { inicio: new Date("2026-12-09T03:00:00.000Z"), fim: new Date(agora) };

  it("dias fechados vêm da tabela e só hoje vai ao vivo", async () => {
    const { deps, vivas } = montar({ "2026-12-09": um(10), "2026-12-10": um(20) });
    expect((await cartoesDaJanela(deps, doDia9)).tv).toBe(31);
    expect(vivas).toEqual([{ inicio: new Date("2026-12-11T03:00:00.000Z"), fim: new Date(agora) }]);
  });

  it("dia que o cron ainda não contou vai ao vivo, sem sumir da soma", async () => {
    const { deps, vivas } = montar({ "2026-12-09": um(10) });
    await cartoesDaJanela(deps, doDia9);
    expect(vivas[0].inicio.toISOString()).toBe("2026-12-10T03:00:00.000Z");
  });

  it("vivo ignora a tabela", async () => {
    const { deps, vivas } = montar({ "2026-12-09": um(10), "2026-12-10": um(20) });
    expect((await cartoesDaJanela(deps, doDia9, true)).tv).toBe(1);
    expect(vivas[0].inicio).toEqual(doDia9.inicio);
  });

  it("antes de as páginas existirem é zero, sem ler o banco", async () => {
    const { deps, vivas } = montar({});
    const r = await cartoesDaJanela(deps, {
      inicio: new Date("2026-10-01T03:00:00.000Z"),
      fim: new Date("2026-11-01T03:00:00.000Z"),
    });
    expect(r).toEqual({ tv: 0, lps: {} });
    expect(vivas).toEqual([]);
  });
});
