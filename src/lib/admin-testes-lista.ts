// A LISTA DA ABA "TESTES A/B" (15/12, pedido do Ralph): filtro de só os
// ativos e os mais recentes primeiro.
//
// A tabela `experimentos` não guarda quando o teste nasceu (só
// `atualizado_em`, que muda a cada salvar). A data de nascimento que existe é
// a ORDEM do catálogo `EXPERIMENTOS` no código: teste novo entra no fim.
// Linha do banco que não está no catálogo (teste antigo, aposentado do código)
// vai pro fim, pelo id.
//
// Encerrado (campeã escolhida no painel) sai dos "ativos" mesmo quando a
// campeã segue no ar pelo `ativo` (ver `encerrar-teste.ts`).

export type FiltroTestes = "ativos" | "encerrados" | "todos";

export function listaDeTestes<T extends { id: string; ativo: boolean }>(
  config: readonly T[],
  catalogo: readonly string[],
  filtro: FiltroTestes,
  encerrados: ReadonlySet<string>,
): T[] {
  const idade = (id: string) => {
    const i = catalogo.indexOf(id);
    return i === -1 ? -1 : i;
  };
  return config
    .filter((e) =>
      filtro === "todos"
        ? true
        : filtro === "encerrados"
          ? encerrados.has(e.id)
          : e.ativo && !encerrados.has(e.id),
    )
    .slice()
    .sort((a, b) => idade(b.id) - idade(a.id) || a.id.localeCompare(b.id));
}
