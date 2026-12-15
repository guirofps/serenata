import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  EXP_VIDEO_AGORA,
  JANELA_VIDEO_AGORA_MS,
  ORIGEM_VIDEO_AGORA,
  VIDEO_AGORA_CENTAVOS,
  VIDEO_AGORA_USD_CENTAVOS,
  bracoVideoAgora,
  decidirVideoAgora,
  statusDoVideoNovo,
  valorDoVideoNoUpsell,
  type FatosVideoAgora,
} from "@/lib/video-agora";
import { VIDEO_A_CENTAVOS } from "@/lib/preco-video";
import { valorAceitoNoUpsell } from "@/lib/cupom";

const AGORA = new Date("2026-12-14T15:00:00-03:00");
const MEIA_HORA_ANTES = new Date(AGORA.getTime() - 30 * 60_000).toISOString();

const BASE: FatosVideoAgora = {
  ballad: false,
  locale: "pt",
  ativo: true,
  braco: "B",
  pagoEm: MEIA_HORA_ANTES,
  agora: AGORA,
  dinheiroEntrou: true,
  temVideo: false,
  bumpVideo: false,
  cupons: [],
};

describe("bracoVideoAgora", () => {
  it("lê pela INICIAL, como a roleta", () => {
    expect(bracoVideoAgora("B")).toBe("B");
    expect(bracoVideoAgora("B2")).toBe("B");
    expect(bracoVideoAgora("b")).toBe("B");
    expect(bracoVideoAgora("A")).toBe("A");
    expect(bracoVideoAgora("A1")).toBe("A");
  });
  it("sem braço ou braço estranho: fora do teste", () => {
    expect(bracoVideoAgora(null)).toBeNull();
    expect(bracoVideoAgora(undefined)).toBeNull();
    expect(bracoVideoAgora("")).toBeNull();
    expect(bracoVideoAgora("C")).toBeNull();
  });
});

describe("decidirVideoAgora", () => {
  it("B elegível: R$ 19,90", () => {
    expect(EXP_VIDEO_AGORA).toBe("video_agora");
    expect(VIDEO_AGORA_CENTAVOS).toBe(1990);
    expect(decidirVideoAgora(BASE)).toEqual({ elegivel: true, braco: "B", centavos: 1990 });
  });

  it("A elegível: exposto, mas sem preço especial", () => {
    expect(decidirVideoAgora({ ...BASE, braco: "A" })).toEqual({
      elegivel: true,
      braco: "A",
      centavos: null,
    });
  });

  it("a janela é de 2 horas a partir do pagamento da música", () => {
    expect(JANELA_VIDEO_AGORA_MS).toBe(2 * 3600_000);
    const quase = new Date(AGORA.getTime() - JANELA_VIDEO_AGORA_MS + 60_000).toISOString();
    expect(decidirVideoAgora({ ...BASE, pagoEm: quase }).centavos).toBe(1990);
    const passou = new Date(AGORA.getTime() - JANELA_VIDEO_AGORA_MS - 1).toISOString();
    expect(decidirVideoAgora({ ...BASE, pagoEm: passou })).toEqual({
      elegivel: false,
      braco: "B",
      centavos: null,
    });
  });

  it("pagamento no futuro (relógio torto) ou sem data: fora", () => {
    const futuro = new Date(AGORA.getTime() + 10 * 60_000).toISOString();
    expect(decidirVideoAgora({ ...BASE, pagoEm: futuro }).elegivel).toBe(false);
    expect(decidirVideoAgora({ ...BASE, pagoEm: null }).elegivel).toBe(false);
    expect(decidirVideoAgora({ ...BASE, pagoEm: "lixo" }).elegivel).toBe(false);
  });

  it("cada condição de fora derruba os DOIS braços", () => {
    const fora: Partial<FatosVideoAgora>[] = [
      { ballad: true, locale: "pt" },
      { locale: "es" },
      { locale: "en" },
      { locale: null },
      { ativo: false },
      { braco: null },
      { dinheiroEntrou: false },
      { temVideo: true },
      { bumpVideo: true },
    ];
    for (const f of fora) {
      for (const braco of ["A", "B"]) {
        const d = decidirVideoAgora({ ...BASE, braco, ...f });
        expect(d.elegivel, JSON.stringify(f)).toBe(false);
        expect(d.centavos, JSON.stringify(f)).toBeNull();
      }
    }
  });

  it("cupom que desconta o vídeo tira do teste (o editor já sairia mais barato)", () => {
    // METADE vale até 26/11: dentro da validade desconta o vídeo.
    const novembro = new Date("2026-11-20T12:00:00-03:00");
    const pago = new Date(novembro.getTime() - 10 * 60_000).toISOString();
    expect(
      decidirVideoAgora({ ...BASE, agora: novembro, pagoEm: pago, cupons: ["METADE"] }).elegivel,
    ).toBe(false);
    // ROLETA10 só desconta a música: segue no teste.
    expect(decidirVideoAgora({ ...BASE, cupons: ["ROLETA10"] }).centavos).toBe(1990);
    // Cupom vencido ou desconhecido não muda nada.
    expect(decidirVideoAgora({ ...BASE, cupons: ["METADE", null, ""] }).centavos).toBe(1990);
  });
});

describe("statusDoVideoNovo", () => {
  it("na Ballad (en e es), o B paga US$ 9 e o A só é exposto", () => {
    for (const locale of ["en", "es"]) {
      const b = decidirVideoAgora({ ...BASE, ballad: true, locale, braco: "B" });
      expect(b).toEqual({ elegivel: true, braco: "B", centavos: VIDEO_AGORA_USD_CENTAVOS });
      const a = decidirVideoAgora({ ...BASE, ballad: true, locale, braco: "A" });
      expect(a).toEqual({ elegivel: true, braco: "A", centavos: null });
    }
    expect(VIDEO_AGORA_USD_CENTAVOS).toBe(900);
  });

  it("sem foto nasce esperando as fotos, sem render", () => {
    expect(statusDoVideoNovo(0)).toBe("aguardando_fotos");
  });
  it("com foto segue o caminho de sempre (render na hora)", () => {
    expect(statusDoVideoNovo(1)).toBeNull();
    expect(statusDoVideoNovo(4)).toBeNull();
  });
});

// ── O SERVIDOR ESCOLHENDO O PREÇO ────────────────────────────────
//
// Um banco de mentira que responde por TABELA e ignora os filtros. Basta pra
// conferir a decisão, porque cada consulta aqui devolve no máximo uma linha.
type Tabelas = Record<string, Record<string, unknown> | null>;
function bancoFalso(t: Tabelas): SupabaseClient {
  const construtor = (tabela: string) => {
    const b: Record<string, unknown> = {};
    for (const m of ["select", "eq", "order", "limit", "is", "gte", "not", "in"]) b[m] = () => b;
    b.maybeSingle = async () => ({ data: t[tabela] ?? null, error: null });
    return b;
  };
  return { from: (tabela: string) => construtor(tabela) } as unknown as SupabaseClient;
}

function banco(sobre: Partial<Tabelas> = {}): SupabaseClient {
  return bancoFalso({
    musicas: { id: "m1", quiz_response_id: "q1", token_edicao: "aaaa" },
    quiz_responses: { locale: "pt", attribution: { exp: { video_agora: "B" } } },
    pedidos: {
      paid_at: MEIA_HORA_ANTES,
      dinheiro_entrou: true,
      valor_centavos: 3800,
      bump_video: false,
      cupom: null,
    },
    videos: null,
    experimentos: { ativo: true },
    ...sobre,
  });
}

describe("valorDoVideoNoUpsell (o preço que o servidor cobra)", () => {
  const arg = {
    musicaId: "m1",
    origem: ORIGEM_VIDEO_AGORA,
    cupom: undefined,
    agora: AGORA,
    ballad: false,
  };

  it("vindo da /obrigado, braço B, pago há 30 min: R$ 19,90", async () => {
    const r = await valorDoVideoNoUpsell(banco(), arg);
    expect(r).toEqual({ valorCentavos: 1990, cupomAplicado: null, videoAgora: true });
  });

  it("cupom mandado junto NÃO empilha nos R$ 19,90", async () => {
    const novembro = new Date("2026-11-20T12:00:00-03:00");
    const pago = new Date(novembro.getTime() - 10 * 60_000).toISOString();
    const db = banco({
      pedidos: {
        paid_at: pago,
        dinheiro_entrou: true,
        valor_centavos: 3800,
        bump_video: false,
        cupom: null,
      },
    });
    const r = await valorDoVideoNoUpsell(db, { ...arg, agora: novembro, cupom: "METADE" });
    // METADE desconta o vídeo: a pessoa sai do teste e paga o preço do editor com cupom.
    expect(r).toEqual({ valorCentavos: 1245, cupomAplicado: "METADE", videoAgora: false });
    // ROLETA10 (só música) não tira do teste, e também não desconta os R$ 19,90.
    const r2 = await valorDoVideoNoUpsell(banco(), { ...arg, cupom: "ROLETA10" });
    expect(r2).toEqual({ valorCentavos: 1990, cupomAplicado: null, videoAgora: true });
  });

  it("sem a origem da /obrigado: preço normal, mesmo no B", async () => {
    const r = await valorDoVideoNoUpsell(banco(), { ...arg, origem: undefined });
    expect(r).toEqual({ valorCentavos: VIDEO_A_CENTAVOS, cupomAplicado: null, videoAgora: false });
    const r2 = await valorDoVideoNoUpsell(banco(), { ...arg, origem: "outra" });
    expect(r2.valorCentavos).toBe(VIDEO_A_CENTAVOS);
  });

  it("qualquer condição do servidor falhando: preço normal", async () => {
    const tresHoras = new Date(AGORA.getTime() - 3 * 3600_000).toISOString();
    const casos: Partial<Tabelas>[] = [
      { quiz_responses: { locale: "pt", attribution: { exp: { video_agora: "A" } } } },
      { quiz_responses: { locale: "pt", attribution: {} } },
      { quiz_responses: { locale: "es", attribution: { exp: { video_agora: "B" } } } },
      {
        pedidos: {
          paid_at: tresHoras,
          dinheiro_entrou: true,
          valor_centavos: 3800,
          bump_video: false,
        },
      },
      {
        pedidos: {
          paid_at: MEIA_HORA_ANTES,
          dinheiro_entrou: false,
          valor_centavos: 0,
          bump_video: false,
        },
      },
      {
        pedidos: {
          paid_at: MEIA_HORA_ANTES,
          dinheiro_entrou: true,
          valor_centavos: 3800,
          bump_video: true,
        },
      },
      { pedidos: null },
      { videos: { id: "v1" } },
      { experimentos: { ativo: false } },
      { experimentos: null },
      { musicas: null },
    ];
    for (const c of casos) {
      const r = await valorDoVideoNoUpsell(banco(c), arg);
      expect(r.valorCentavos, JSON.stringify(c)).toBe(VIDEO_A_CENTAVOS);
      expect(r.videoAgora, JSON.stringify(c)).toBe(false);
    }
  });

  it("na Ballad nunca", async () => {
    const r = await valorDoVideoNoUpsell(banco(), { ...arg, ballad: true });
    expect(r.valorCentavos).toBe(VIDEO_A_CENTAVOS);
  });

  it("sem música no pedido: preço normal", async () => {
    const r = await valorDoVideoNoUpsell(banco(), { ...arg, musicaId: null });
    expect(r.valorCentavos).toBe(VIDEO_A_CENTAVOS);
  });
});

describe("o webhook aceita e libera o vídeo a R$ 19,90", () => {
  it("vale o valor que o PRÓPRIO pedido gravou, não o catálogo de agora", async () => {
    // O pedido que `criar-pix-upsell` grava no caminho da /obrigado.
    const pendente = {
      valor_centavos: 1990,
      musica_id: "m1",
      cupom: null,
      created_at: MEIA_HORA_ANTES,
    };
    let leuCatalogo = false;
    const esperado = await valorAceitoNoUpsell(pendente, "video", async () => {
      leuCatalogo = true;
      return VIDEO_A_CENTAVOS;
    });
    expect(esperado).toBe(1990);
    expect(leuCatalogo).toBe(false);
    // O pagamento de R$ 19,90 bate; um de R$ 1 não.
    expect(1990 === esperado).toBe(true);
    expect(100 === esperado).toBe(false);
  });

  it("pedido antigo sem valor gravado: catálogo (com o cupom do pedido)", async () => {
    expect(
      await valorAceitoNoUpsell({ valor_centavos: null }, "video", () => VIDEO_A_CENTAVOS),
    ).toBe(VIDEO_A_CENTAVOS);
    expect(await valorAceitoNoUpsell(null, "extra", () => 2800)).toBe(2800);
  });
});
