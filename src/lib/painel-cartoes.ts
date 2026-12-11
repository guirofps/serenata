// AS VISITAS DA TV E DAS LANDINGS, PELO RESUMO DIÁRIO (11/12/2026).
//
// Os cartões da TV (10/11) e das landings (11/11) liam 30 dias de `page_view`
// filtrando campo de JSON, que nenhum índice cobre. Com o tráfego de dezembro
// cada leitura passou a bater nos 8s de corte do banco, uma depois da outra: o
// painel de 30 dias levava ~27s e os cartões ainda saíam com "—".
//
// Agora o cron `api/painel-resumo.ts` conta UM dia por vez e guarda no mesmo
// jsonb do resumo do funil (`resumo.cartoes`, só na linha do filtro "todos").
// O painel soma os dias prontos e só lê ao vivo as pontas da janela.
//
// Como no funil, a sessão que atravessa a meia-noite conta uma vez em cada dia.
//
// Sem `@/`: o cron em `api/` importa daqui.
import type { SupabaseClient } from "@supabase/supabase-js";
import { filtroCursor, lerJanela } from "./ler-janela.js";
import { lpsDaMarca, type Lp } from "./lp-origem.js";
import { faixasVivas, fatiarJanela, limitesDoDia, type Faixa } from "./painel-resumo.js";

/** `lps` tem como chave o id da landing (`lp-origem.ts`). */
export type Cartoes = { tv: number; lps: Record<string, { visitas: number; cliques: number }> };

/** O link da TV nasceu em 10/11 e as landings em 11/11: antes disso é zero, sem ler nada. */
export const CARTOES_DESDE = "2026-11-10";

type Visita = { id: string; created_at: string; session_id: string; path?: string | null };
type Clique = { id: string; created_at: string; session_id: string; event_name: string };

/** Sessões distintas em cada lista. Pura. */
export function contarCartoes(
  l: { tv: { session_id: string }[]; visitas: Visita[]; cliques: Clique[] },
  lps: Lp[],
): Cartoes {
  const distintas = (linhas: { session_id: string }[]) => new Set(linhas.map((x) => x.session_id)).size;
  return {
    tv: distintas(l.tv),
    lps: Object.fromEntries(
      lps.map((lp) => [
        lp.id,
        {
          visitas: distintas(l.visitas.filter((v) => v.path === lp.caminho)),
          cliques: distintas(l.cliques.filter((c) => c.event_name === lp.eventoCta)),
        },
      ]),
    ),
  };
}

export function somarCartoes(partes: Cartoes[]): Cartoes {
  const total: Cartoes = { tv: 0, lps: {} };
  for (const p of partes) {
    total.tv += Number(p.tv ?? 0);
    for (const [id, n] of Object.entries(p.lps ?? {})) {
      const t = (total.lps[id] ??= { visitas: 0, cliques: 0 });
      t.visitas += Number(n.visitas ?? 0);
      t.cliques += Number(n.cliques ?? 0);
    }
  }
  return total;
}

/** Conta uma faixa direto em `funnel_events`. Lança se alguma leitura falhar. */
export async function lerCartoes(db: SupabaseClient, f: Faixa, lps: Lp[] = lpsDaMarca()): Promise<Cartoes> {
  const ler = <T extends { id: string; created_at: string }>(
    colunas: string,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    filtrar: (q: any) => any,
  ) =>
    lerJanela<T>(
      ({ desde, ate, cursor, limite }) => {
        const base = filtrar(db.from("funnel_events").select(colunas)).gte("created_at", desde).lt("created_at", ate);
        const comCursor = cursor ? base.or(filtroCursor(cursor)) : base;
        return comCursor.order("created_at").order("id").limit(limite) as never;
      },
      f.inicio,
      f.fim,
    );
  const [tv, visitas, cliques] = await Promise.all([
    ler<Visita>("id, created_at, session_id", (q) =>
      q.eq("event_name", "page_view").eq("event_data->attribution->>utm_source", "tv"),
    ),
    ler<Visita>("id, created_at, session_id, path:event_data->>path", (q) =>
      q.eq("event_name", "page_view").in("event_data->>path", lps.map((l) => l.caminho)),
    ),
    ler<Clique>("id, created_at, session_id, event_name", (q) => q.in("event_name", lps.map((l) => l.eventoCta))),
  ]);
  return contarCartoes({ tv, visitas, cliques }, lps);
}

/**
 * Os cartões de uma janela: dia fechado vem da tabela; as pontas, e dia que o
 * cron ainda não contou, vão ao vivo. `vivo` ignora a tabela, como no funil.
 */
export async function cartoesDaJanela(
  deps: {
    /** Dia → cartões já guardados. Só os que existem. */
    prontos(dias: string[]): Promise<Map<string, Cartoes>>;
    contar(f: Faixa): Promise<Cartoes>;
    agora(): number;
  },
  janela: Faixa,
  vivo = false,
): Promise<Cartoes> {
  const inicio = new Date(Math.max(janela.inicio.getTime(), limitesDoDia(CARTOES_DESDE).inicio.getTime()));
  if (inicio >= janela.fim) return somarCartoes([]);
  const plano = fatiarJanela(inicio, janela.fim, deps.agora());
  const prontos = !vivo && plano.dias.length ? await deps.prontos(plano.dias) : new Map<string, Cartoes>();
  const { faixas } = faixasVivas(plano, new Set(prontos.keys()));
  const vivas = await Promise.all(faixas.map((f) => deps.contar(f)));
  return somarCartoes([...prontos.values(), ...vivas]);
}

/** A leitura de verdade, pro painel. */
export function lerCartoesDaJanela(db: SupabaseClient, janela: Faixa, vivo = false): Promise<Cartoes> {
  return cartoesDaJanela(
    {
      agora: () => Date.now(),
      contar: (f) => lerCartoes(db, f),
      prontos: async (dias) => {
        const { data, error } = await db
          .from("painel_eventos_dia")
          .select("dia, cartoes:resumo->cartoes")
          .eq("filtro", "todos")
          .in("dia", dias);
        if (error) throw new Error(error.message);
        const linhas = (data ?? []) as unknown as Array<{ dia: string; cartoes: Cartoes | null }>;
        return new Map(linhas.filter((l) => l.cartoes).map((l) => [String(l.dia), l.cartoes as Cartoes]));
      },
    },
    janela,
    vivo,
  );
}
