import { useEffect, useState } from "react";
import {
  carregarEncerramentos,
  carregarExperimentos,
  desarquivarExperimento,
  encerrarExperimento,
  salvarExperimento,
  type Encerramentos,
} from "@/lib/admin-experimentos";
import { EXPERIMENTOS, type ExperimentoConfig, type Variante } from "@/lib/experimentos";
import { listaDeTestes, type FiltroTestes } from "@/lib/admin-testes-lista";
import type { Painel } from "@/lib/admin-dados";
import { distribuirPercentuais } from "@/lib/percentuais";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

// A ABA DE TESTES A/B.
//
// Os RESULTADOS vêm de fora, do painel que já carregou (`porExperimento`):
// aquela consulta já estourou o tempo uma vez com 180 mil eventos e não vai
// ganhar trabalho novo por causa desta tela. A CONFIG é carregada aqui,
// sozinha e sem cache — quem está editando não pode ver estado velho.
//
// SEM AUTOSAVE. Um clique errado num campo de preço que está vendendo é caro
// demais pra salvar sozinho — cada experimento tem seu próprio botão de
// salvar, explícito.

const brl = (n: number) =>
  n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2 });

export function AbaTestes({ resultados }: { resultados: Painel["porExperimento"] }) {
  const [config, setConfig] = useState<ExperimentoConfig[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<FiltroTestes>("ativos");
  const [encerramentos, setEncerramentos] = useState<Encerramentos>({
    colunasExistem: true,
    porId: {},
  });

  useEffect(() => {
    carregarExperimentos()
      .then(setConfig)
      .catch((e) => setErro(e instanceof Error ? e.message : String(e)));
    // À parte: se falhar, só some a área de encerrados.
    carregarEncerramentos()
      .then(setEncerramentos)
      .catch(() => setEncerramentos({ colunasExistem: false, porId: {} }));
  }, []);

  if (erro) return <p className="text-sm text-amber-800">Config não carregou: {erro}</p>;
  if (!config) return <p className="text-sm text-[var(--tinta-suave)]">Carregando…</p>;
  if (config.length === 0) {
    return <p className="text-sm text-[var(--tinta-suave)]">Nenhum experimento cadastrado.</p>;
  }

  const catalogo = EXPERIMENTOS.map((e) => e.id);
  const idsEncerrados = new Set(Object.keys(encerramentos.porId));
  const lista = listaDeTestes(config, catalogo, filtro, idsEncerrados);
  const nAtivos = listaDeTestes(config, catalogo, "ativos", idsEncerrados).length;
  const nEncerrados = listaDeTestes(config, catalogo, "encerrados", idsEncerrados).length;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {(
          [
            ["ativos", `Só os ativos (${nAtivos})`],
            ["encerrados", `Encerrados (${nEncerrados})`],
            ["todos", `Todos (${config.length})`],
          ] as const
        ).map(([valor, rotulo]) => (
          <button
            key={valor}
            type="button"
            onClick={() => setFiltro(valor)}
            className={cn(
              "rounded-full px-3 py-1 transition-colors",
              filtro === valor
                ? "bg-[var(--acento)] text-white"
                : "text-[var(--tinta-suave)] hover:text-[var(--tinta)]",
            )}
          >
            {rotulo}
          </button>
        ))}
        <span className="text-[var(--tinta-suave)]">Mais recentes primeiro.</span>
      </div>
      {!encerramentos.colunasExistem && (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">
          A área de encerrados precisa de duas colunas novas no banco (migration
          20261215000004_experimentos_encerrado). Até rodar o SQL, o botão de encerrar não salva.
        </p>
      )}
      {lista.length === 0 && (
        <p className="text-sm text-[var(--tinta-suave)]">
          {filtro === "encerrados" ? "Nenhum teste encerrado ainda." : "Nenhum teste ativo agora."}
        </p>
      )}
      {lista.map((exp) => (
        <CartaoExperimento
          key={exp.id}
          exp={exp}
          resultado={resultados.find((r) => r.id === exp.id)}
          encerramento={encerramentos.porId[exp.id]}
          aoSalvar={(novo) => setConfig((c) => (c ?? []).map((e) => (e.id === novo.id ? novo : e)))}
          aoMudarEncerramento={(enc) =>
            setEncerramentos((atual) => {
              const porId = { ...atual.porId };
              if (enc) porId[exp.id] = enc;
              else delete porId[exp.id];
              return { ...atual, porId };
            })
          }
        />
      ))}
    </div>
  );
}

/** A versão nova nasce SEM plano: ela ganha um no primeiro campo digitado. */
const VERSAO_NOVA: Variante = { nome: "", peso: 1 };

function CartaoExperimento({
  exp,
  resultado,
  encerramento,
  aoSalvar,
  aoMudarEncerramento,
}: {
  exp: ExperimentoConfig;
  resultado?: Painel["porExperimento"][number];
  encerramento?: { encerradoEm: string; campea: string };
  aoSalvar: (e: ExperimentoConfig) => void;
  aoMudarEncerramento: (enc: { encerradoEm: string; campea: string } | null) => void;
}) {
  const [rascunho, setRascunho] = useState(exp);
  const [salvando, setSalvando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [pedidoEncerrar, setPedidoEncerrar] = useState<{ campea: string; ehControle: boolean } | null>(
    null,
  );
  // Travado enquanto NO AR. A tela repete a trava do servidor pra a pessoa
  // entender por que não consegue digitar, não pra impedir sozinha — quem
  // impede de verdade é o servidor (ver `decidirSalvamento`, Trava 1, em
  // `admin-experimentos.ts`). Sem essa trava no cliente também, o campo
  // pareceria editável e o "não deu pra salvar" só apareceria depois do
  // clique — um ciclo a mais de confusão pra quem só queria mudar um preço.
  //
  // Lê `exp` (o que o servidor devolveu), não `rascunho`: o toggle de ligado
  // só vale depois de salvo, e destravar os campos no clique do toggle daria
  // a impressão contrária.
  const travado = exp.ativo;

  // Qualquer edição apaga o aviso de "salvo" anterior: com o teste no ar e
  // sem autosave, um aviso de sucesso parado na tela enquanto a pessoa mexe
  // em outra coisa é fácil de ler como "isto aqui também já foi salvo".
  const mudar = (p: Partial<ExperimentoConfig>) => {
    setAviso(null);
    setRascunho({ ...rascunho, ...p });
  };

  // POR ÍNDICE, não por nome: o nome virou campo editável (é o que a Trava 2
  // exige — aposentar `B` e criar `B2` sem deploy), e casar a linha pelo nome
  // que está sendo digitado perde a linha na primeira letra apagada.
  const mudarVariante = (i: number, p: Partial<Variante>) => {
    setAviso(null);
    setRascunho({
      ...rascunho,
      variantes: rascunho.variantes.map((v, j) => (j === i ? { ...v, ...p } : v)),
    });
  };
  const mudarPlano = (
    i: number,
    campo: "texto" | "valor" | "ancora" | "checkout",
    valor: string,
  ) => {
    const atual = rascunho.variantes[i]?.plano ?? { texto: "", valor: 0, ancora: "", checkout: "" };
    mudarVariante(i, {
      plano: {
        ...atual,
        [campo]: campo === "valor" ? Number(valor.replace(",", ".")) || 0 : valor,
      },
    });
  };
  const acrescentarVersao = () => {
    setAviso(null);
    setRascunho({ ...rascunho, variantes: [...rascunho.variantes, { ...VERSAO_NOVA }] });
  };

  async function salvar() {
    setSalvando(true);
    setAviso(null);
    const r = await salvarExperimento({ data: rascunho });
    setSalvando(false);
    if (!r.ok) {
      // O texto que a server function mandou, sem trocar por nada genérico —
      // é ele que explica qual trava recusou (preço travado, nome já
      // carimbado, link duplicado, peso todo zerado etc.), não um "erro ao
      // salvar" que manda a pessoa adivinhar.
      setAviso(r.erro ?? "não deu pra salvar");
      return;
    }
    // O QUE FOI GRAVADO, não o que foi digitado. O servidor normaliza
    // (exposição clampada e arredondada, nomes e URLs trimados, peso negativo
    // virando 0) — ecoar o rascunho cru deixava a tela dizendo `150%` com o
    // banco em `100`, e o salvamento seguinte partia de um número que nunca
    // existiu.
    setRascunho(r.salvo);
    aoSalvar(r.salvo);
    setAviso("salvo — vale no site em até 1 minuto");
  }

  // ENCERRAR COM CAMPEÃ. O que cada desfecho faz no site está em
  // `encerrar-teste.ts`; a confirmação diz isso em português antes do clique.
  function encerrar(campea: string, ehControle: boolean) {
    if (JSON.stringify(rascunho) !== JSON.stringify(exp)) {
      setAviso("salve ou desfaça as mudanças antes de encerrar");
      return;
    }
    setPedidoEncerrar({ campea, ehControle });
  }

  async function confirmarEncerrar() {
    if (!pedidoEncerrar) return;
    const { campea } = pedidoEncerrar;
    setPedidoEncerrar(null);
    setSalvando(true);
    setAviso(null);
    const r = await encerrarExperimento({ data: { id: exp.id, campea } });
    setSalvando(false);
    if (!r.ok) {
      setAviso(r.erro ?? "não deu pra encerrar");
      return;
    }
    setRascunho(r.salvo);
    aoSalvar(r.salvo);
    aoMudarEncerramento({ encerradoEm: r.encerradoEm, campea: r.campea });
  }

  async function desarquivar() {
    setSalvando(true);
    const r = await desarquivarExperimento({ data: { id: exp.id } });
    setSalvando(false);
    if (!r.ok) {
      setAviso(r.erro ?? "não deu pra tirar dos encerrados");
      return;
    }
    aoMudarEncerramento(null);
  }

  // Método do maior resto, não `Math.round` linha a linha: arredondar cada
  // fatia isoladamente não garante soma 100 (ver o comentário em
  // `percentuais.ts`) — e uma coluna de "%" que não soma 100 numa tela que
  // edita preço é o tipo de detalhe que faz a pessoa desconfiar da tela
  // inteira.
  const percentuais = distribuirPercentuais(rascunho.variantes.map((v) => v.peso));

  return (
    <div className="space-y-5 rounded-2xl border border-[var(--tinta-fraca)]/40 p-5">
      {encerramento && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl bg-[var(--tinta-fraca)]/15 px-3 py-2 text-sm">
          <span>
            Encerrado em{" "}
            {new Date(encerramento.encerradoEm).toLocaleDateString("pt-BR", {
              timeZone: "America/Sao_Paulo",
            })}{" "}
            · campeã: <strong>{encerramento.campea}</strong>
          </span>
          <button
            type="button"
            disabled={salvando}
            onClick={desarquivar}
            className="text-xs text-[var(--tinta-suave)] underline"
          >
            tirar dos encerrados
          </button>
        </div>
      )}
      {/* faixa 1: os botões */}
      <div className="flex flex-wrap items-center gap-3">
        <span className="font-medium">{exp.id}</span>
        <button
          type="button"
          onClick={() => mudar({ ativo: !rascunho.ativo })}
          className={cn(
            "rounded-full px-3 py-1 text-xs",
            rascunho.ativo
              ? "bg-[var(--acento)] text-white"
              : "bg-[var(--tinta-fraca)]/20 text-[var(--tinta-suave)]",
          )}
        >
          {rascunho.ativo ? "no ar" : "desligado"}
        </button>
        <label className="flex items-center gap-2 text-xs text-[var(--tinta-suave)]">
          % das visitas no teste
          <Input
            className="h-8 w-20"
            type="number"
            min={0}
            max={100}
            value={rascunho.exposicaoPct}
            onChange={(e) => {
              // CAMPO VAZIO NÃO É ZERO. `Number("")` dá `0`, e exposição 0
              // joga 100% do tráfego pra `fora` — apagar o "100" pra digitar
              // "50" passa por esse estado, e um clique em Salvar no meio da
              // digitação desligaria o teste inteiro sem ninguém pedir.
              // Ignorar mantém o último número válido na tela.
              const bruto = e.target.value.trim();
              if (bruto === "") return;
              const n = Number(bruto);
              if (!Number.isFinite(n)) return;
              // Clampado aqui também pra a tela não prometer o que o servidor
              // não vai gravar (ele clampa e arredonda igual).
              mudar({ exposicaoPct: Math.max(0, Math.min(100, Math.round(n))) });
            }}
          />
        </label>
      </div>

      {/* A NOTA: o que este teste está testando, e por quê. Existia na seção
          antiga do painel e sumiu na primeira versão desta aba — perda real
          numa tela cujo propósito é operar teste, não só números soltos.
          NUNCA desabilitada por `travado`: `nota` não entra em
          `variantesIguaisParaTrava1` nem na checagem da Trava 1 (em
          `admin-experimentos.ts`) — só nome e plano travam com o teste no
          ar. */}
      <label className="block text-xs text-[var(--tinta-suave)]">
        O que este teste está testando, e por quê
        <Textarea
          className="mt-1 min-h-0 rounded-xl px-3 py-2 text-sm"
          rows={2}
          value={rascunho.nota}
          onChange={(e) => mudar({ nota: e.target.value })}
        />
      </label>

      {/* faixa 2: as versões */}
      {travado && (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">
          Nome, preço e link estão travados porque o teste está no ar: quem já foi sorteada pra uma
          versão tem o preço dela guardado no navegador, e mudar o número agora faria dois preços
          diferentes aparecerem debaixo do mesmo rótulo. Desligue o teste pra editar, e ligue de
          novo depois — trocando o preço de uma versão, troque o NOME dela junto (B vira B2), senão
          o servidor recusa: o nome antigo já tem lead carimbado com o preço antigo.
        </p>
      )}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[920px] text-sm">
          <thead className="text-[11px] uppercase tracking-wider text-[var(--tinta-suave)]">
            <tr>
              {["Versão", "Peso", "%", "Texto", "Valor", "Âncora", "Checkout", ""].map((c) => (
                <th key={c} className="px-2 py-2 text-left font-medium">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rascunho.variantes.map((v, i) => (
              // `key` pelo ÍNDICE porque o nome é editável: com `key={v.nome}`
              // cada letra digitada remontaria a linha e o campo perderia o
              // foco. A lista não reordena, então o índice é estável.
              <tr key={i}>
                <td className="px-2 py-1.5">
                  <Input
                    className="h-8 w-24"
                    disabled={travado}
                    value={v.nome}
                    onChange={(e) => mudarVariante(i, { nome: e.target.value })}
                  />
                  {i === 0 && (
                    <span className="ml-1 text-[10px] text-[var(--tinta-suave)]">controle</span>
                  )}
                </td>
                <td className="px-2 py-1.5">
                  <Input
                    className="h-8 w-16"
                    type="number"
                    min={0}
                    value={v.peso}
                    onChange={(e) => mudarVariante(i, { peso: Number(e.target.value) })}
                  />
                </td>
                <td className="px-2 py-1.5 tabular-nums text-[var(--tinta-suave)]">
                  {percentuais[i]}%
                </td>
                {(["texto", "valor", "ancora", "checkout"] as const).map((campo) => (
                  <td key={campo} className="px-2 py-1.5">
                    <Input
                      className={cn("h-8", campo === "checkout" ? "w-72" : "w-24")}
                      disabled={travado}
                      value={String(v.plano?.[campo] ?? "")}
                      onChange={(e) => mudarPlano(i, campo, e.target.value)}
                    />
                  </td>
                ))}
                <td className="px-2 py-1.5">
                  {!encerramento && v.nome && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={salvando}
                      className="whitespace-nowrap"
                      onClick={() => encerrar(v.nome, i === 0)}
                    >
                      Definir como campeã e encerrar
                    </Button>
                  )}
                  {encerramento?.campea === v.nome && (
                    <span className="text-xs font-medium text-[var(--acento)]">campeã</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex items-center gap-3">
        <Button size="sm" disabled={salvando} onClick={salvar}>
          {salvando ? "salvando…" : "Salvar"}
        </Button>
        {/* Acrescentar versão fecha o ciclo que a spec prescreve: desligar →
            aposentar o nome → criar o novo → religar. Sem este botão, a
            Trava 2 recusaria a edição e a tela não ofereceria saída nenhuma.
            Travado com o teste no ar pela mesma razão dos outros campos —
            entrar uma versão nova muda o comprimento da lista, e a Trava 1
            recusa isso no servidor. */}
        <Button size="sm" variant="ghost" disabled={travado} onClick={acrescentarVersao}>
          + versão
        </Button>
        {aviso && <span className="text-xs text-[var(--tinta-suave)]">{aviso}</span>}
      </div>

      {/* faixa 3: o resultado, se já existe algum lead pra este experimento */}
      {resultado && <TabelaResultado resultado={resultado} config={rascunho.variantes} />}

      {pedidoEncerrar && (
        <JanelaEncerrar
          id={exp.id}
          campea={pedidoEncerrar.campea}
          ehControle={pedidoEncerrar.ehControle}
          aoConfirmar={confirmarEncerrar}
          aoCancelar={() => setPedidoEncerrar(null)}
        />
      )}
    </div>
  );
}

// A confirmação de encerrar, no lugar do `window.confirm` (15/12): diz em
// português o que acontece no site antes do clique, com a campeã em destaque.
function JanelaEncerrar({
  id,
  campea,
  ehControle,
  aoConfirmar,
  aoCancelar,
}: {
  id: string;
  campea: string;
  ehControle: boolean;
  aoConfirmar: () => void;
  aoCancelar: () => void;
}) {
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") aoCancelar();
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [aoCancelar]);

  const efeitos = ehControle
    ? [
        "O teste é desligado.",
        `Todo mundo passa a ver a versão ${campea}, inclusive quem tinha caído nas outras.`,
      ]
    : [
        `O teste fica no ar com 100% das visitas e só a versão ${campea} recebe gente nova.`,
        "Quem já tinha caído em outra versão continua nela até trocar de aparelho.",
      ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="titulo-encerrar"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
      onClick={aoCancelar}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-2xl bg-[var(--papel)] text-[var(--tinta)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-col items-center gap-3 bg-[var(--acento)]/10 px-6 pb-5 pt-7 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[var(--acento)] text-3xl text-white shadow-md">
            🏆
          </div>
          <h2 id="titulo-encerrar" className="text-lg font-semibold leading-snug">
            Encerrar o teste com a versão <span className="text-[var(--acento)]">{campea}</span> como campeã?
          </h2>
          <span className="rounded-full bg-[var(--tinta-fraca)]/20 px-3 py-0.5 font-mono text-xs text-[var(--tinta-suave)]">
            {id}
          </span>
        </div>

        <ul className="space-y-2.5 px-6 py-5 text-sm leading-relaxed">
          {efeitos.map((t) => (
            <li key={t} className="flex gap-2.5">
              <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--acento)]" />
              <span>{t}</span>
            </li>
          ))}
          <li className="flex gap-2.5 text-[var(--tinta-suave)]">
            <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--tinta-fraca)]" />
            <span>O teste vai pra área de encerrados. Dá pra tirar de lá depois.</span>
          </li>
        </ul>

        <div className="flex justify-end gap-2 border-t border-[var(--tinta-fraca)]/30 px-6 py-4">
          <Button variant="ghost" onClick={aoCancelar}>
            Cancelar
          </Button>
          <Button autoFocus onClick={aoConfirmar}>
            Encerrar e definir campeã
          </Button>
        </div>
      </div>
    </div>
  );
}

function TabelaResultado({
  resultado,
  config,
}: {
  resultado: Painel["porExperimento"][number];
  /**
   * As variantes da CONFIG, só pra saber o preço de cada nome.
   *
   * O resultado vem de `admin-dados.ts`, que conta lead e venda e não sabe
   * nada de preço — e é bom que continue assim: engordar aquela consulta foi
   * o que já a fez estourar o tempo uma vez. O preço já está aqui na tela,
   * carregado pela config, então é só cruzar por nome.
   *
   * Um nome APOSENTADO não existe mais na config: aparece sem preço, com "—".
   * É o certo — o preço que ele teve não está guardado em lugar nenhum, e
   * inventar um seria pior que admitir que não se sabe.
   */
  config: Variante[];
}) {
  const precoDe = (nome: string) => config.find((v) => v.nome === nome)?.plano?.texto ?? "—";
  return (
    <div className="overflow-x-auto rounded-xl border border-[var(--tinta-fraca)]/40">
      <table className="w-full min-w-[760px] text-sm">
        <thead className="bg-[var(--papel-fundo)] text-[11px] uppercase tracking-wider text-[var(--tinta-suave)]">
          <tr>
            {/* LETRAS entre Leads e Vendas, como a spec pede. É a etapa do
                meio do funil: se um braço perde gente ANTES da letra ficar
                pronta, o problema não é o preço (que ela ainda nem viu) —
                é a tela quebrada embaixo. Sem esta coluna o número era
                calculado em `admin-dados.ts` e trafegava sem leitor. */}
            {[
              "Versão",
              "Preço",
              "Leads",
              "Letras",
              "Vendas",
              "Receita",
              "Conv.",
              "R$/lead",
              "vs controle",
            ].map((c, i) => (
              <th
                key={c}
                className={cn("px-3 py-2 font-medium", i === 0 ? "text-left" : "text-right")}
              >
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {resultado.variantes.map((v) => (
            <tr
              key={v.variante}
              className={cn(
                v.controle && "bg-[var(--tinta-fraca)]/10",
                // A linha `fora` é REFERÊNCIA, não concorrente: itálico e
                // apagada, pra não competir visualmente com as variantes que
                // estão de fato em disputa. Um nome APOSENTADO é histórico,
                // não disputa, e leva o mesmo tratamento. A ordem (as duas
                // depois das versões vivas) já vem pronta de `admin-dados.ts`.
                (v.ehFora || v.aposentada) && "italic text-[var(--tinta-suave)]",
              )}
            >
              <td className="px-3 py-2">
                {v.ehFora ? "fora do teste" : v.variante}
                {v.controle && <span className="ml-2 text-[10px]">controle</span>}
                {v.aposentada && <span className="ml-2 text-[10px]">aposentada</span>}
              </td>
              {/* O PREÇO em segundo lugar, colado no nome. "B" e "C" não
                  querem dizer nada sozinhos: quem lê esta tabela pra decidir
                  precisa ver R$ 19 e R$ 9 sem ter que subir até a tabela de
                  cima e cruzar na cabeça. `fora` não tem preço próprio — vê o
                  controle — então mostra o do controle. */}
              <td className="px-3 py-2 text-right tabular-nums">
                {v.ehFora
                  ? precoDe(resultado.variantes.find((x) => x.controle)?.variante ?? "")
                  : precoDe(v.variante)}
              </td>
              <td className="px-3 py-2 text-right tabular-nums">{v.leads}</td>
              <td className="px-3 py-2 text-right tabular-nums">{v.letras}</td>
              <td className="px-3 py-2 text-right tabular-nums">{v.vendas}</td>
              <td className="px-3 py-2 text-right tabular-nums">
                {v.receitaBrl > 0 ? brl(v.receitaBrl) : "—"}
              </td>
              <td className="px-3 py-2 text-right tabular-nums">{v.conversaoPct.toFixed(1)}%</td>
              {/* A COLUNA QUE DECIDE. Conversão sozinha mente em teste de
                  preço: o preço mais caro converte pior por definição e ainda
                  pode faturar mais — quem lê só `Conv.` e mata a variante cara
                  escolhe o preço que vende mais unidades, não o que fatura
                  mais. Cor de acento pra ficar visualmente em destaque, não
                  só mais uma coluna na tabela. */}
              <td className="px-3 py-2 text-right font-medium tabular-nums text-[var(--acento)]">
                {brl(v.receitaPorLeadBrl)}
              </td>
              <td className="px-3 py-2 text-right tabular-nums">
                {v.variacaoVsControlePct == null
                  ? "—"
                  : `${v.variacaoVsControlePct > 0 ? "+" : ""}${v.variacaoVsControlePct.toFixed(0)}%`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {resultado.variantes.some((v) => !v.ehFora && !v.aposentada && v.leads < 200) && (
        <p className="px-3 py-2 text-[11px] text-[var(--tinta-suave)]">
          Amostra pequena: com menos de ~200 leads por lado, a diferença ainda pode ser sorteio.
          Deixe rodar.
        </p>
      )}
    </div>
  );
}
