import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { texto, numero, umDe } from "@/lib/busca-url";
import {
  carregarPainel,
  carregarComparativo,
  carregarEmails,
  carregarSaldoKie,
  lancarGasto,
  type Painel,
  type Comparativo,
  type ResumoEmails,
  type SaldoKie,
  type FunilFiltro,
} from "@/lib/admin-dados";
import { decidirEstado } from "@/lib/admin-estado";
import { supabase } from "@/lib/supabase-client";
import { trackEvent } from "@/lib/track";
import { AbaFinanceiro } from "@/components/admin/AbaFinanceiro";
import { AbaAutomacoes } from "@/components/admin/AbaAutomacoes";
import { AbaIndicacoes } from "@/components/admin/AbaIndicacoes";
import { entrarAdmin, sairAdmin } from "@/lib/admin-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { TEMA_CLARO, FONTES, MARCA } from "@/lib/marca";
import { Logo } from "@/components/marca/Logo";
import { AbaTestes } from "@/components/admin/AbaTestes";
import { AbaCriativos } from "@/components/admin/AbaCriativos";
import { BaixarLeads } from "@/components/admin/BaixarLeads";
import { GraficoVendas } from "@/components/admin/GraficoVendas";
import { ImportarRelatorioAds } from "@/components/admin/ImportarRelatorioAds";
import { carregarTeto, salvarTeto, type EstadoDoTeto } from "@/lib/admin-teto";
import {
  RefreshCw,
  LogOut,
  TrendingDown,
  AlertTriangle,
  ExternalLink,
  Calendar,
} from "lucide-react";

// PAINEL DA OPERAÇÃO.
//
// Responde, em ordem: está entrando dinheiro? de onde vem? onde a pessoa
// desiste? Todo dado vem de server function autenticada — nada sensível no
// bundle do cliente (erro herdado dos repos antigos: rota admin exposta).

type BuscaAdmin = {
  dias?: number;
  de?: string;
  ate?: string;
  funil?: "todos" | "pt" | "es";
  vivo?: number;
  aba?: "operacao" | "origem" | "criativos" | "vendas" | "email" | "automacoes" | "testes" | "financeiro" | "indicacoes";
};

export const Route = createFileRoute("/admin")({
  validateSearch: (b: BuscaAdmin): BuscaAdmin => ({
    dias: numero(b.dias),
    de: texto(b.de),
    ate: texto(b.ate),
    funil: umDe(b.funil, ["todos", "pt", "es"] as const),
    // Auditoria do resumo diário: `?vivo=1` calcula o funil inteiro no banco,
    // ignorando `painel_eventos_dia`. Só pra janela curta: em 30 dias ao vivo
    // volta a estourar.
    vivo: numero(b.vivo),
    // A ABA na URL, como os campos acima: reload e botão voltar funcionam, e
    // dá pra mandar o link direto pra alguém já na aba certa.
    aba: umDe(b.aba, [
      "operacao",
      "origem",
      "criativos",
      "vendas",
      "email",
      "automacoes",
      "testes",
      "financeiro",
      "indicacoes",
    ] as const),
  }),
  head: () => ({
    meta: [{ title: `Painel · ${MARCA.nome}` }, { name: "robots", content: "noindex, nofollow" }],
  }),
  component: Admin,
});

const brl = (n: number) =>
  n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2 });
// O dólar do funil espanhol. Formatado com o símbolo à vista, pra ninguém
// ler 9 como nove reais.
const usd = (n: number) =>
  n.toLocaleString("pt-BR", { style: "currency", currency: "USD", minimumFractionDigits: 2 });
const pc = (n: number) => `${n.toFixed(1)}%`;
/**
 * Como a legenda do gráfico nomeia uma janela.
 *
 * Num recorte de um dia o que importa é QUAL dia ("20/08"); num recorte maior,
 * o intervalo. A legenda do comparativo usa a mesma função, então "hoje contra
 * ontem" sai escrito com as duas datas em vez de um "período anterior" que não
 * diz qual.
 */
function rotuloDaJanela(de: string, ate: string, granularidade: "hora" | "dia"): string {
  const dia = (iso: string) =>
    new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
  if (granularidade === "hora") return dia(de);
  // O fim da janela é EXCLUSIVO (o dia seguinte às 00:00): mostrar ele cru
  // faria um recorte de 7 dias parecer de 8.
  const fim = new Date(new Date(ate).getTime() - 1);
  return `${dia(de)} – ${dia(fim.toISOString())}`;
}
const seg = (n: number | null) =>
  n == null ? "—" : n < 90 ? `${Math.round(n)}s` : `${(n / 60).toFixed(1)}min`;
const quando = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });

// ── blocos visuais ──────────────────────────────────────────────
/**
 * O TAMANHO DA FONTE SEGUE O COMPRIMENTO DO NÚMERO.
 *
 * `--t-2xl` chega a 32px, e num cartão de ~160px isso cabe pra "93" e não cabe
 * pra "R$ 2.406,10 + US$ 8,74" — foi exatamente o que vazou a borda no painel
 * de 20/08. Tamanho fixo obriga a escolher entre um número pequeno demais pra
 * o que ele é (a venda do dia) e um número que não cabe na caixa.
 *
 * Os degraus são grossos de propósito: quase todo cartão cai no primeiro ou no
 * segundo, então a linha continua parecendo uma linha, e só o cartão
 * genuinamente comprido desce de tamanho.
 */
function tamanhoDoValor(valor: string): string {
  const n = valor.length;
  if (n <= 6) return "var(--t-2xl)"; // 93 · 2829 · 542
  if (n <= 11) return "var(--t-xl)"; // R$ 264,75 · R$ 2.188,55
  if (n <= 18) return "var(--t-lg)";
  return "var(--t-base)"; // R$ 2.406,10 + US$ 8,74
}

// ── OS PLACEHOLDERS ─────────────────────────────────────────────
//
// O painel mostrava um "Carregando…" centralizado e nada mais, do primeiro ao
// último byte — e o último byte demorava porque a resposta trazia junto o
// resumo de e-mail (13,6s) e o saldo do provedor (5s). A tela ficava vazia
// esperando por números que quem abriu o painel nem estava olhando.
//
// Agora o layout nasce inteiro e cada região espera pela SUA consulta. O
// esqueleto existe pra que essa espera tenha a forma do que vem: bloco da
// altura certa, no lugar certo, pra a tela não pular quando o número chegar.

/** Bloco cinza que pulsa, com a altura de quem vai ocupar o lugar. */
function Esqueleto({ className }: { className?: string }) {
  return (
    <div
      className={cn("animate-pulse rounded-md bg-[var(--tinta-fraca)]/30", className)}
      // A espera é anunciada UMA vez, pela região (`aria-busy`), não por cada
      // bloco: um leitor de tela lendo "carregando" trinta vezes seguidas é
      // pior que não avisar.
      aria-hidden
    />
  );
}

/**
 * O esqueleto de um cartão do topo.
 *
 * Copia a moldura do `Cartao` de verdade — mesma borda, mesmo `rounded-2xl`,
 * mesmo `p-4` — porque o que incomoda não é a espera, é a linha inteira mudando
 * de altura quando os números entram.
 */
function CartaoEsqueleto() {
  return (
    <div className="min-w-0 rounded-2xl border border-[var(--tinta-fraca)]/40 bg-[var(--papel-fundo)] p-4">
      <Esqueleto className="h-[11px] w-20" />
      <Esqueleto className="mt-2.5 h-8 w-28" />
      <Esqueleto className="mt-2 h-3 w-16" />
    </div>
  );
}

/** Uma fileira de cartões esqueleto, no mesmo grid da fileira de verdade. */
function FileiraEsqueleto({ n, className }: { n: number; className?: string }) {
  return (
    <div className={className} aria-busy>
      {Array.from({ length: n }, (_, i) => (
        <CartaoEsqueleto key={i} />
      ))}
    </div>
  );
}

/** Linhas fantasma pra uma tabela que ainda não chegou. */
function TabelaEsqueleto({ linhas = 5, colunas = 4 }: { linhas?: number; colunas?: number }) {
  return (
    <div className="space-y-2" aria-busy>
      {Array.from({ length: linhas }, (_, i) => (
        <div key={i} className="flex items-center gap-3">
          <Esqueleto className="h-4 flex-1" />
          {Array.from({ length: colunas - 1 }, (_, c) => (
            <Esqueleto key={c} className="h-4 w-14 shrink-0" />
          ))}
        </div>
      ))}
    </div>
  );
}

function Cartao({
  rotulo,
  valor,
  apoio,
  destaque,
  alerta,
  atual,
  anterior,
  unidade,
}: {
  rotulo: string;
  valor: string;
  apoio?: string;
  destaque?: boolean;
  alerta?: boolean;
  /** O par que alimenta a setinha de variação. Sem os dois, ela não aparece. */
  atual?: number;
  anterior?: number;
  unidade?: "relativa" | "pontos";
}) {
  return (
    <div
      className={cn(
        // `min-w-0`: item de grid tem `min-width:auto` por padrão, e isso o
        // impede de encolher abaixo do próprio conteúdo — é a razão de fundo
        // de o número vazar a borda em vez de quebrar linha.
        "min-w-0 rounded-2xl border p-4",
        destaque
          ? "border-[var(--acento)]/40 bg-[var(--acento)]/5"
          : alerta
            ? "border-amber-500/40 bg-amber-500/5"
            : "border-[var(--tinta-fraca)]/40 bg-[var(--papel-fundo)]",
      )}
    >
      <p className="text-[11px] uppercase tracking-wider text-[var(--tinta-suave)]">{rotulo}</p>
      {/* `flex items-baseline`: a variação assenta na linha de base do número
          em vez de centralizar na altura dele, que é o que a deixa parecendo
          nota de rodapé e não um segundo valor competindo com o primeiro.

          `flex-wrap` porque a variação é a primeira coisa que deve descer uma
          linha quando o número é comprido — antes ela empurrava o número pra
          fora do cartão e os dois vazavam a borda juntos. */}
      <div className="mt-1 flex flex-wrap items-baseline gap-x-1">
        <p
          className={cn(
            "min-w-0 break-words tabular-nums leading-none",
            destaque && "text-[var(--acento)]",
          )}
          style={{ fontFamily: FONTES.display, fontWeight: 600, fontSize: tamanhoDoValor(valor) }}
        >
          {valor}
        </p>
        {atual !== undefined && <Variacao atual={atual} anterior={anterior} unidade={unidade} />}
      </div>
      {apoio && <p className="mt-1.5 text-xs text-[var(--tinta-suave)]">{apoio}</p>}
    </div>
  );
}

/**
 * A VARIAÇÃO CONTRA O MESMO RECORTE DE UM PERÍODO ATRÁS.
 *
 * "Hoje até agora" é comparado com "ontem até esta mesma hora", nunca com o
 * dia de ontem inteiro (a janela é cortada no servidor, em `janelaAnterior`).
 *
 * SEM VERDE E SEM VERMELHO, de propósito. Subir é boa notícia em Vendas e má
 * notícia em Custo de produção, e o mesmo componente serve os dois. Cor daria
 * um veredito errado em metade dos cartões; a seta diz a direção e quem lê
 * sabe o que quer de cada número. É também o que a Shopify faz.
 *
 * DUAS UNIDADES, porque comparar porcentagem com porcentagem tem armadilha:
 *   - `relativa` (padrão): quanto o número cresceu. 15 vendas contra 12 = +25%.
 *   - `pontos`: para métricas que JÁ SÃO porcentagem. De 21,5% pra 14,4% é uma
 *     queda de 7,1 PONTOS; dizer "-33%" ali é tecnicamente certo e péssimo de
 *     ler, porque some com a escala do número que se está olhando.
 *
 * Não desenha nada quando não há base (os dois períodos em zero): 0 -> 0 não é
 * estabilidade, é ausência de dado, e "0%" pareceria medido.
 */
function Variacao({
  atual,
  anterior,
  unidade = "relativa",
}: {
  atual: number;
  anterior: number | undefined;
  unidade?: "relativa" | "pontos";
}) {
  if (anterior === undefined) return null;
  if (!anterior && !atual) return null;

  // Saiu do zero: não existe porcentagem de aumento sobre nada. "novo" é a
  // única leitura honesta, e some quando a base aparecer.
  if (!anterior) {
    return (
      <span className="ml-2 whitespace-nowrap text-[11px] text-[var(--tinta-suave)]">novo</span>
    );
  }

  const delta = unidade === "pontos" ? atual - anterior : ((atual - anterior) / anterior) * 100;
  const arredondado = Math.abs(delta) >= 10 ? Math.round(delta) : Math.round(delta * 10) / 10;
  if (arredondado === 0) {
    return <span className="ml-2 whitespace-nowrap text-[11px] text-[var(--tinta-suave)]">=</span>;
  }
  const sobe = arredondado > 0;
  return (
    <span className="ml-2 whitespace-nowrap text-[11px] tabular-nums text-[var(--tinta-suave)]">
      {sobe ? "↗" : "↘"} {Math.abs(arredondado).toLocaleString("pt-BR")}
      {unidade === "pontos" ? " pts" : "%"}
    </span>
  );
}

/** "34%" ou "-" quando nao ha base. Evita 0% que parece medido e nao e. */
function pctTxt(parte: number, total: number): string {
  if (!total) return "-";
  return `${Math.round((parte / total) * 100)}%`;
}

function Secao({
  titulo,
  sub,
  children,
}: {
  titulo: string;
  sub?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-3">
      <div>
        <h2 style={{ fontFamily: FONTES.display, fontWeight: 500, fontSize: "var(--t-xl)" }}>
          {titulo}
        </h2>
        {sub && <p className="text-xs text-[var(--tinta-suave)]">{sub}</p>}
      </div>
      {children}
    </section>
  );
}

function Tabela({ cabecalho, children }: { cabecalho: string[]; children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-[var(--tinta-fraca)]/40">
      <table className="w-full min-w-[560px] text-sm">
        <thead className="bg-[var(--papel-fundo)] text-[var(--tinta-suave)]">
          <tr>
            {cabecalho.map((c, i) => (
              <th
                key={c}
                className={cn(
                  "px-3 py-2.5 text-[11px] font-medium uppercase tracking-wider",
                  i === 0 ? "text-left" : "text-right",
                )}
              >
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--tinta-fraca)]/25">{children}</tbody>
      </table>
    </div>
  );
}

// Data de hoje em "YYYY-MM-DD" no fuso do Brasil (não em UTC, senão de
// madrugada o painel abriria no dia errado).
function hojeBr(deslocaDias = 0): string {
  const d = new Date(Date.now() - 3 * 3600000 + deslocaDias * 86400000);
  return d.toISOString().slice(0, 10);
}

function Admin() {
  const { dias, de, ate, funil, aba, vivo } = Route.useSearch();
  // Qual aba é usada. Só no `funnel_events`: `/admin` é rota sensível, então
  // o gtag nem carrega e `encaminharGa4` também não manda (decisão de 01/10).
  useEffect(() => {
    void trackEvent("admin_aba", { aba: aba ?? null });
  }, [aba]);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  // Só o botão Sair liga isto. Ver o comentário na tela de senha, mais abaixo.
  const [deslogado, setDeslogado] = useState(false);
  // Rascunho do seletor de datas (só aplica quando clica em "ver").
  const [rDe, setRDe] = useState(de ?? hojeBr(-6));
  const [rAte, setRAte] = useState(ate ?? hojeBr());

  // ── ESTE PADRÃO TEM QUE BATER COM O DO SERVIDOR ──────────────
  //
  // Aqui mora um erro que custou uma hora em 28/08. O servidor também tem um
  // padrão (`admin-dados.ts`), e eu baixei ele de 30 pra 3 pra o painel parar
  // de estourar o tempo do banco. Não adiantou nada: a TELA manda `dias`
  // sempre preenchido, então o padrão do servidor é código morto e o painel
  // continuou pedindo 30 dias.
  //
  // Dois padrões pra mesma coisa, em arquivos diferentes, e só um manda. Quem
  // mexer num tem que mexer no outro — ou, melhor, parar de mandar o
  // parâmetro quando ele não foi escolhido.
  const periodo = dias ?? 3;
  const filtro: FunilFiltro = funil ?? "todos";
  const usandoDatas = Boolean(de);

  // ── QUATRO CONSULTAS, CADA UMA NO SEU TEMPO ──────────────────
  //
  // Era uma só, num `useState` + `useEffect`, e a tela ficava em "Carregando…"
  // até a última linha chegar. O `@tanstack/react-query` já estava instalado e
  // com provider montado no `__root`, sem nenhuma tela usando — é ele que dá,
  // de graça, as três coisas que essa quebra precisa: cache por chave, os
  // números antigos no lugar enquanto os novos vêm, e uma consulta que só
  // dispara quando alguém olha.
  const aoVivo = vivo === 1 ? { vivo: true } : {};
  const args = usandoDatas
    ? { de, ate, funil: filtro, ...aoVivo }
    : { dias: periodo, funil: filtro, ...aoVivo };
  // A chave é o recorte. Voltar pra uma janela já vista pinta na hora, com o
  // que está em cache, e revalida em segundo plano — com o `useEffect` a tela
  // esvaziava e esperava tudo de novo, mesmo pra um recorte visto há dez
  // segundos. O `staleTime` fica no padrão (zero) de propósito: é um painel de
  // faturamento, e servir número velho sem ir conferir é o erro caro aqui.
  const janelaKey = [periodo, de ?? null, ate ?? null, filtro, vivo === 1] as const;

  // `keepPreviousData` é o "mantém e esmaece": ao trocar o período os números
  // do recorte anterior continuam na tela até os novos chegarem, e o cabeçalho
  // avisa que aquilo ali está velho. Sem isso a tela pisca inteira a cada
  // clique num filtro, que é o que o carregamento progressivo existe pra
  // evitar.
  //
  // `retry: false` porque a falha mais comum aqui é `nao-autorizado`: tentar
  // três vezes um cookie expirado só atrasa a tela de senha em alguns
  // segundos.
  const comum = { placeholderData: keepPreviousData, retry: false } as const;

  const nucleo = useQuery({
    queryKey: ["painel", "nucleo", ...janelaKey],
    queryFn: () => carregarPainel({ data: args }),
    ...comum,
  });

  // DEPOIS DO NÚCLEO, nunca junto. O comparativo é um painel inteiro da
  // janela anterior; disparado ao mesmo tempo, pedir 30 dias fazia o banco
  // processar 60 de uma vez (02/10/2026). O `!isPlaceholderData` é o que
  // segura a troca de período: com `keepPreviousData` o núcleo continua
  // `isSuccess` enquanto busca o recorte novo.
  const comparativo = useQuery({
    queryKey: ["painel", "comparativo", ...janelaKey],
    queryFn: () => carregarComparativo({ data: args }),
    // `!isFetching` e o foco desligado fecham as outras duas portas por onde os
    // dois voltavam a correr juntos: voltar pra aba e o botão de atualizar
    // (`carregar`, que só marca o comparativo como velho).
    enabled: nucleo.isSuccess && !nucleo.isPlaceholderData && !nucleo.isFetching,
    refetchOnWindowFocus: false,
    ...comum,
  });

  // SEM JANELA NA CHAVE: o saldo é estado de AGORA, não do período. Trocar o
  // recorte não muda quanto crédito existe no kie.ai, então trocar de filtro
  // não refaz esta chamada externa de 5s.
  const saldoKie = useQuery({
    queryKey: ["painel", "kie"],
    queryFn: () => carregarSaldoKie(),
    ...comum,
  });

  // SÓ COM A ABA ABERTA. São 13,6s medidos, e é o único bloco que os usa.
  // Quem abre o painel pra ver faturamento não paga por eles; quem abre a aba
  // espera uma vez por recorte, porque o resultado fica em cache.
  const emails = useQuery({
    queryKey: ["painel", "emails", ...janelaKey],
    queryFn: () => carregarEmails({ data: args }),
    enabled: aba === "email",
    ...comum,
  });

  /**
   * Refaz as quatro. É o botão de atualizar e o pós-login.
   *
   * TODA chave começa com "painel" pra este invalidar sozinho alcançar as
   * quatro. O react-query casa chave por PREFIXO DE ARRAY, elemento a elemento
   * — `["painel"]` não alcançaria `["painel-comparativo", ...]`, porque as duas
   * primeiras strings são diferentes. Nomes com hífen dariam um botão de
   * atualizar que atualiza um quarto do painel.
   */
  const carregar = () => {
    // O comparativo só fica marcado como velho: ele refaz sozinho quando o
    // núcleo terminar (o `enabled` dele volta a valer), nunca ao mesmo tempo.
    void qc.invalidateQueries({ queryKey: ["painel", "comparativo"], refetchType: "none" });
    return qc.invalidateQueries({
      queryKey: ["painel"],
      predicate: (q) => q.queryKey[1] !== "comparativo",
    });
  };

  // FALHAR NÃO É O MESMO QUE NÃO ESTAR LOGADO — e agora são quatro falhas
  // possíveis, com pesos diferentes. A regra saiu daqui pra `admin-estado.ts`,
  // com teste: `nao-autorizado` de qualquer uma pede senha, e só o NÚCLEO pode
  // pintar a tela de erro. E-mail ou saldo do provedor caídos mostram a
  // própria ausência e deixam o painel de pé.
  const estado = decidirEstado({
    nucleo: nucleo.error,
    acessorios: [comparativo.error, saldoKie.error, emails.error],
  });

  // ── A TELA DE SENHA ──────────────────────────────────────────
  //
  // `deslogado` existe pra o botão Sair ser instantâneo. Sem ele, sair
  // dependeria de as quatro consultas refazerem e falharem com
  // `nao-autorizado` pra a tela mudar — e nesse intervalo o painel ficaria na
  // tela com os números de quem acabou de sair.
  if (estado.tela === "login" || deslogado) {
    return (
      <div
        className="grid min-h-screen place-items-center bg-[var(--papel)] px-4"
        style={TEMA_CLARO}
      >
        <div className="w-full max-w-sm space-y-4">
          <div className="flex justify-center">
            <Logo tamanho="md" />
          </div>
          <p className="text-center text-sm text-[var(--tinta-suave)]">Painel da operação</p>

          {/* GOOGLE PRIMEIRO, porque é o caminho normal. A senha fica embaixo
              como para-quedas: se o Google ou o Supabase Auth cair, o painel é
              justamente a tela que se quer abrir pra entender o que caiu. */}
          <Button
            type="button"
            variant="outline"
            className="w-full rounded-full"
            onClick={async () => {
              setErro(null);
              // `window.location.origin`, e não uma env nem cabeçalho: é a
              // origem real do navegador, então preview e produção voltam cada
              // um pra si sem configuração. E não repete o buraco do
              // `x-forwarded-host` decidindo `redirectTo` (CLAUDE.md), porque
              // aqui quem decide não é nada que o servidor receba de fora.
              const { error } = await supabase.auth.signInWithOAuth({
                provider: "google",
                options: { redirectTo: `${window.location.origin}/auth/callback?destino=admin` },
              });
              if (error) setErro("Não consegui abrir o Google agora.");
            }}
          >
            Entrar com Google
          </Button>

          <div className="flex items-center gap-3 text-[11px] uppercase tracking-wider text-[var(--tinta-suave)]">
            <span className="h-px flex-1 bg-[var(--tinta-fraca)]/40" />
            ou
            <span className="h-px flex-1 bg-[var(--tinta-fraca)]/40" />
          </div>

          <form
            className="space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              setErro(null);
              const r = await entrarAdmin({ data: { senha } });
              if (r.ok) {
                setSenha("");
                setDeslogado(false);
                carregar();
              } else setErro("Senha inválida.");
            }}
          >
            <Input
              type="password"
              value={senha}
              onChange={(e) => setSenha(e.target.value)}
              placeholder="Senha"
            />
            {erro && <p className="text-sm text-destructive">{erro}</p>}
            <Button type="submit" className="cta w-full rounded-full border-0">
              Entrar
            </Button>
          </form>
        </div>
      </div>
    );
  }

  // Logado, mas o NÚCLEO falhou. Antes isso caía na tela de login e parecia
  // senha errada; agora diz o que houve e oferece a saída que resolve na hora,
  // que é encurtar o período (o custo da consulta é proporcional a ele).
  //
  // Só o núcleo chega aqui. E-mail e saldo do provedor falhando mostram a
  // própria ausência, dentro de um painel que continua servindo — a regra mora
  // em `decidirEstado`, com teste.
  if (estado.tela === "falha") {
    return (
      <div
        className="grid min-h-screen place-items-center bg-[var(--papel)] px-4"
        style={TEMA_CLARO}
      >
        <div className="w-full max-w-sm space-y-4 text-center">
          <div className="flex justify-center">
            <Logo tamanho="md" />
          </div>
          <p className="text-[var(--tinta)]">Não consegui carregar o painel.</p>
          <p className="break-words text-xs text-[var(--tinta-suave)]">{estado.mensagem}</p>
          <Button onClick={() => carregar()} className="cta w-full rounded-full border-0">
            Tentar de novo
          </Button>
          <button
            type="button"
            onClick={() => navigate({ to: "/admin", search: { dias: 7 } })}
            className="w-full text-sm text-[var(--tinta-suave)] underline"
          >
            Ver só os últimos 7 dias
          </button>
        </div>
      </div>
    );
  }

  // ── DAQUI PRA BAIXO NÃO HÁ MAIS RETURN ANTECIPADO ────────────
  //
  // Havia um `if (carregando || !dados) return <p>Carregando…</p>`, e ele era o
  // problema: engolia a tela INTEIRA — cabeçalho, seletor de período, abas —
  // por causa de uma consulta. Não dava nem pra trocar de aba enquanto
  // esperava.
  //
  // Agora o chrome nasce sempre e só o miolo espera. Duas consequências que
  // valem por si: dá pra clicar em "30d" antes de o painel de 7d ter chegado, e
  // as abas Automações e Financeiro, que nunca usaram `dados`, deixam de
  // esperar por ele.
  const dados = nucleo.data;
  const precisaDoNucleo =
    aba !== "automacoes" && aba !== "financeiro" && aba !== "indicacoes" && aba !== "criativos";

  // ── O "MANTÉM E ESMAECE" ─────────────────────────────────────
  //
  // `isPlaceholderData` é verdade quando o que está na tela é o recorte
  // ANTERIOR, servido pelo `keepPreviousData` enquanto o novo vem. Sem marcar
  // isso, trocar de 7d pra 30d deixaria por dois segundos números de 7 dias sob
  // um cabeçalho escrito "30d" — e num painel de faturamento, ler o número
  // errado achando que é o certo é pior que esperar.
  //
  // Esmaecer resolve os dois lados: nada pisca, e o que está velho parece
  // velho. `pointer-events-none` junto, porque clicar numa linha da tabela que
  // está prestes a ser substituída abre a coisa errada.
  const velho = nucleo.isPlaceholderData;
  const atualizando = nucleo.isFetching || comparativo.isFetching;

  return (
    <div className="min-h-screen bg-[var(--papel)] text-[var(--tinta)]" style={TEMA_CLARO}>
      <header className="sticky top-0 z-20 border-b border-[var(--tinta-fraca)]/30 bg-[var(--papel)]/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <Logo tamanho="sm" />
            <span className="hidden text-xs text-[var(--tinta-suave)] sm:inline">painel</span>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-1.5">
            {/* Atalhos. "Hoje" e "Ontem" usam data exata, o resto é janela. */}
            {[
              { r: "Hoje", de: hojeBr(), ate: hojeBr() },
              { r: "Ontem", de: hojeBr(-1), ate: hojeBr(-1) },
            ].map((a) => (
              <Link
                key={a.r}
                to="/admin"
                // FUNÇÃO, não objeto literal. `search={{ de, ate }}` SUBSTITUI
                // o objeto de busca inteiro, e junto vão embora o `funil` e o
                // `aba` — o efeito era trocar a data estando em Testes A/B e
                // ser jogado de volta pra Operação, com o filtro de funil
                // zerado no caminho. Os botões de 7/30/90 dias e o de funil já
                // usavam a forma de função; estes dois tinham ficado pra trás.
                search={(s) => ({ ...s, de: a.de, ate: a.ate, dias: undefined })}
                className={cn(
                  "rounded-full px-3 py-1.5 text-xs transition-colors",
                  de === a.de && ate === a.ate
                    ? "bg-[var(--acento)] font-medium text-white"
                    : "border border-[var(--tinta-fraca)] text-[var(--tinta-suave)] hover:border-[var(--acento)]/50",
                )}
              >
                {a.r}
              </Link>
            ))}
            {/* QUAL FUNIL. Sem isto o painel soma R$ com US$ e mostra um
                  faturamento que não existe em lugar nenhum. */}
            <div className="mr-1 flex items-center gap-1 rounded-full border border-[var(--tinta-fraca)] p-0.5">
              {(
                [
                  { v: "todos", r: "os dois" },
                  { v: "pt", r: "🇧🇷 BR" },
                  { v: "es", r: "🇲🇽 MX" },
                ] as const
              ).map((f) => (
                <Link
                  key={f.v}
                  to="/admin"
                  search={(s) => ({ ...s, funil: f.v })}
                  className={cn(
                    "rounded-full px-2.5 py-1 text-xs transition-colors",
                    filtro === f.v
                      ? "bg-[var(--acento)] font-medium text-white"
                      : "text-[var(--tinta-suave)] hover:text-[var(--tinta)]",
                  )}
                >
                  {f.r}
                </Link>
              ))}
            </div>

            {[7, 30, 90].map((d) => (
              <Link
                key={d}
                to="/admin"
                search={(s) => ({ ...s, dias: d, de: undefined, ate: undefined })}
                className={cn(
                  "rounded-full px-3 py-1.5 text-xs transition-colors",
                  !usandoDatas && periodo === d
                    ? "bg-[var(--acento)] font-medium text-white"
                    : "border border-[var(--tinta-fraca)] text-[var(--tinta-suave)] hover:border-[var(--acento)]/50",
                )}
              >
                {d}d
              </Link>
            ))}

            {/* Período livre: qualquer intervalo. */}
            <div className="flex items-center gap-1 rounded-full border border-[var(--tinta-fraca)] px-2 py-1">
              <Calendar className="h-3.5 w-3.5 text-[var(--tinta-suave)]" />
              <input
                type="date"
                value={rDe}
                max={rAte}
                onChange={(e) => setRDe(e.target.value)}
                className="w-[110px] bg-transparent text-xs outline-none"
              />
              <span className="text-xs text-[var(--tinta-suave)]">até</span>
              <input
                type="date"
                value={rAte}
                min={rDe}
                max={hojeBr()}
                onChange={(e) => setRAte(e.target.value)}
                className="w-[110px] bg-transparent text-xs outline-none"
              />
              <button
                // Mesma correção do Hoje/Ontem: preserva `aba` e `funil`.
                onClick={() =>
                  navigate({
                    to: "/admin",
                    search: (s) => ({ ...s, de: rDe, ate: rAte, dias: undefined }),
                  })
                }
                className="rounded-full bg-[var(--acento)] px-2.5 py-0.5 text-[11px] font-medium text-white"
              >
                ver
              </button>
            </div>

            <button
              onClick={() => carregar()}
              className="rounded-full border border-[var(--tinta-fraca)] p-1.5 hover:border-[var(--acento)]/50"
              title="Atualizar"
            >
              {/* GIRA ENQUANTO BUSCA. Com o painel inteiro sob esqueleto era
                    óbvio que algo estava vindo; com os números antigos na tela,
                    esmaecidos, o giro é o que diz que a espera é temporária. */}
              <RefreshCw className={cn("h-3.5 w-3.5", atualizando && "animate-spin")} />
            </button>
            <button
              onClick={async () => {
                await sairAdmin();
                setDeslogado(true);
                // Limpa o cache junto: sem isto, entrar de novo pintaria por
                // um instante os números guardados da sessão anterior, antes
                // de as consultas refazerem.
                qc.removeQueries({ queryKey: ["painel"] });
              }}
              className="rounded-full border border-[var(--tinta-fraca)] p-1.5 hover:border-[var(--acento)]/50"
              title="Sair"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      <main
        className={cn(
          "mx-auto max-w-7xl space-y-10 px-4 py-8 transition-opacity",
          velho && "pointer-events-none opacity-50",
        )}
      >
        {/* AS ABAS na URL, como `dias` e `funil` já estão: reload e botão
            voltar funcionam, e dá pra mandar o link direto pra alguém. */}
        {/* ROLA NO CELULAR. Com duas abas cabia em qualquer tela; com cinco,
            "De onde vem" e "Testes A/B" saíam pela borda num 375px — e o
            celular é justamente onde este painel é aberto quando chega alerta.
            `w-fit` mantém a pílula colada no conteúdo no desktop. */}
        <div className="flex w-fit max-w-full gap-1 overflow-x-auto rounded-full border border-[var(--tinta-fraca)]/40 p-1 text-sm">
          {(
            [
              ["operacao", "Operação"],
              ["origem", "De onde vem"],
              ["criativos", "Criativos"],
              ["vendas", "Vendas"],
              ["email", "E-mail"],
              ["automacoes", "Automações"],
              ["testes", "Testes A/B"],
              ["financeiro", "Financeiro"],
              ["indicacoes", "Indicações"],
            ] as const
          ).map(([id, rotulo]) => (
            <button
              key={id}
              onClick={() => navigate({ search: (s) => ({ ...s, aba: id }) as never })}
              className={cn(
                "shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 transition-colors sm:px-4",
                (aba ?? "operacao") === id
                  ? "bg-[var(--acento)] text-white"
                  : "text-[var(--tinta-suave)] hover:text-[var(--tinta)]",
              )}
            >
              {rotulo}
            </button>
          ))}
        </div>

        {/* ESTAS DUAS NÃO ESPERAM O NÚCLEO. Nunca usaram `dados` — cada uma
            carrega a própria apuração — e antes esperavam por ele à toa, porque
            o `return` antecipado ficava acima de tudo. */}
        {/* Como a financeira, NÃO usa `dados`: carrega a própria apuração,
            no mesmo período do seletor. Ver `AbaAutomacoes.tsx`. */}
        {aba === "automacoes" && (
          <AbaAutomacoes args={usandoDatas ? { de, ate } : { dias: periodo }} />
        )}

        {/* A aba financeira NÃO usa `dados`: ela carrega a própria apuração.
            É de propósito — `carregarPainel` já é a consulta mais pesada do
            sistema (estourou o tempo do banco em 27/08), e pendurar nela a
            leitura de `pedidos`, `custos`, `metricas_campanha` e
            `custos_fixos` inteiros derrubaria as cinco outras abas junto. */}
        {/* Como Automações: carrega a própria consulta, no período do seletor. */}
        {aba === "criativos" && (
          <AbaCriativos args={usandoDatas ? { de, ate } : { dias: periodo }} />
        )}

        {/* Não usa `dados` nem o período: baixa a base inteira (`BaixarLeads.tsx`). */}
        {aba === "email" && <BaixarLeads />}

        {aba === "financeiro" && <AbaFinanceiro />}

        {/* Também não usa `dados`: a fila de saques não depende do período. */}
        {aba === "indicacoes" && <AbaIndicacoes />}

        {precisaDoNucleo &&
          (dados ? (
            <Corpo
              dados={dados}
              comparativo={comparativo.isPlaceholderData ? null : (comparativo.data ?? null)}
              saldoKie={saldoKie.data}
              emails={emails.data}
              emailsCarregando={emails.isPending && aba === "email"}
              aba={aba}
              carregar={carregar}
            />
          ) : (
            <CorpoEsqueleto aba={aba} />
          ))}

        {/* FORA das abas: "atualizado às" e o link pro site valem em qualquer
          uma. Enquanto o painel era uma aba só, isto vivia junto do último
          bloco e ninguém notava a diferença. */}
        <footer className="flex items-center justify-between border-t border-[var(--tinta-fraca)]/30 pt-4 text-xs text-[var(--tinta-suave)]">
          {/* Fora do portão do núcleo, então precisa aguentar a ausência: nos
              primeiros segundos não há hora de geração pra mostrar. */}
          <span>{dados ? `Atualizado ${quando(dados.geradoEm)}` : "Carregando…"}</span>
          <a href="/" className="inline-flex items-center gap-1 hover:text-[var(--tinta)]">
            ver o site <ExternalLink className="h-3 w-3" />
          </a>
        </footer>
      </main>
    </div>
  );
}

/**
 * O MIOLO ENQUANTO O NÚCLEO NÃO CHEGA.
 *
 * Tem a FORMA da aba que está aberta, e isso é o ponto: um esqueleto genérico
 * no lugar de sete telas diferentes faria o conteúdo pular quando chegasse, que
 * é justamente o defeito que o placeholder existe pra não ter. A aba Operação
 * abre com duas fileiras de cartões e um gráfico; a de Vendas, com uma tabela.
 *
 * As alturas são as de verdade — `h-[300px]` é a do `GraficoVendas` — pra o
 * salto na hora da troca ser zero.
 */
function CorpoEsqueleto({ aba }: { aba: string | undefined }) {
  const linha = "grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6";

  // Vendas e Testes A/B são tabela; as outras abram com cartões.
  if (aba === "vendas" || aba === "testes") {
    return (
      <div className="space-y-6">
        <Esqueleto className="h-6 w-40" />
        <TabelaEsqueleto linhas={8} colunas={6} />
      </div>
    );
  }

  if (aba === "origem") {
    return (
      <div className="space-y-6">
        <Esqueleto className="h-6 w-40" />
        <TabelaEsqueleto linhas={6} colunas={5} />
        <Esqueleto className="h-6 w-40" />
        <TabelaEsqueleto linhas={5} colunas={5} />
      </div>
    );
  }

  // Operação e E-mail: a fileira de dinheiro, a de conversão e o gráfico.
  return (
    <div className="space-y-10">
      <div className="space-y-3">
        <Esqueleto className="h-6 w-48" />
        <FileiraEsqueleto n={6} className={linha} />
      </div>
      <FileiraEsqueleto n={6} className={linha} />
      <div className="rounded-2xl border border-[var(--tinta-fraca)]/40 p-4" aria-busy>
        <Esqueleto className="h-[300px] w-full" />
      </div>
    </div>
  );
}

/**
 * O MIOLO DO PAINEL — tudo o que depende do núcleo.
 *
 * Saiu de dentro de `Admin` pra o cabeçalho e as abas poderem renderizar sem
 * ele. A fronteira é exatamente essa: o que precisa de `dados` mora aqui, o que
 * não precisa ficou lá.
 *
 * `comparativo`, `saldoKie` e `emails` chegam possivelmente `undefined`, e cada
 * bloco trata a ausência por conta própria. Não é defensividade: é o estado
 * normal nos primeiros segundos, e é o mesmo estado de quando aquela consulta
 * falha — o que faz um caminho só servir aos dois.
 */
function Corpo({
  dados,
  comparativo,
  saldoKie,
  emails,
  emailsCarregando,
  aba,
  carregar,
}: {
  dados: Painel;
  comparativo: Comparativo | null;
  saldoKie: SaldoKie | undefined;
  emails: ResumoEmails | undefined;
  emailsCarregando: boolean;
  aba: string | undefined;
  carregar: () => void;
}) {
  const t = dados.topo;
  // O topo do período anterior. `undefined` enquanto a consulta do comparativo
  // não chegou E quando ela falhou — e aí toda `Variacao` se cala sozinha,
  // porque `Cartao` só desenha a setinha com o PAR de valores em mãos.
  //
  // É o que torna esta fatia barata de separar: o caminho de "ainda não veio"
  // já existia, escrito pra "falhou". Nenhum cartão precisou saber da mudança.
  const a = comparativo?.topo;
  const antesDoFunil = comparativo?.funil;
  // O topo do funil e' o primeiro degrau que sobrou, e nao mais o total de
  // sessoes do site. E' a escala das barras.
  const topoDoFunil = dados.funil[0]?.alcancaram ?? 0;
  // O aviso dizia "maior perda" e mostrava a SEGUNDA: o índice era `[1]`.
  // Medido no painel de 17/08 — a maior perda era "Nome" (881 pessoas, 41,5%)
  // e o aviso apontava "Começou o quiz" (565). Justamente o degrau que a
  // pessoa é mandada olhar primeiro, apontando pro lugar errado.
  // `[0]` é seguro: o primeiro degrau tem `perdidos` 0 por construção (não há
  // degrau anterior de onde perder), então ele nunca ganha essa ordenação.
  const maiorQueda = [...dados.funil]
    .filter((f) => f.alcancaram > 0)
    .sort((a, b) => b.perdidos - a.perdidos)[0];

  return (
    <>
      {/* ── O QUE NÃO CARREGOU ───────────────────────────────────
            Fica ACIMA de tudo e em qualquer aba. O painel pendurou por horas
            em 27/08 sem dizer nada, porque a agregação do funil estourava o
            tempo no banco e o código estourava junto. Agora ele abre com o
            que tem e diz em português o que falta — número ausente e mudo é
            o que faz alguém decidir com meia informação achando que tem a
            informação inteira. */}
      {dados.aviso && (
        <div className="mb-5 rounded-[var(--raio)] border border-amber-500/40 bg-amber-50 px-4 py-3 text-[13px] leading-snug text-amber-900">
          {dados.aviso}
        </div>
      )}

      {(aba ?? "operacao") === "operacao" && (
        <>
          {/* ── DINHEIRO ─────────────────────────────────────────── */}
          <Secao
            titulo="O dinheiro"
            sub={`Últimos ${dados.periodoDias} dias · ${
              dados.filtro === "es"
                ? "funil espanhol"
                : dados.filtro === "pt"
                  ? "funil português"
                  : "os dois funis"
            }${
              // Dizer CONTRA O QUE a setinha compara, com a hora à vista. Sem
              // isso "↘ 24%" é um número sem régua, e a régua aqui não é óbvia:
              // "hoje" é comparado com ontem até esta MESMA hora, não com o dia
              // de ontem fechado.
              comparativo
                ? ` · ↗↘ contra ${quando(comparativo.de)} – ${quando(comparativo.ate)}`
                : ""
            }`}
          >
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
              <Cartao
                rotulo="Vendas"
                valor={String(t.vendas)}
                destaque
                apoio={`${pc(t.taxaGeral)} de quem abriu o quiz`}
                atual={t.vendas}
                anterior={a?.vendas}
              />
              {/* RECEITA: nunca um número só quando há duas moedas.
                O funil brasileiro cobra em real, o espanhol cobra em dólar na
                Perfect Pay. Somar os dois produz um total que não existe no
                extrato de lugar nenhum. */}
              {t.receitaUsd > 0 && t.receitaBrl > 0 ? (
                <Cartao
                  rotulo="Receita"
                  valor={`${brl(t.receitaBrl)} + ${usd(t.receitaUsd)}`}
                  destaque
                  apoio="duas moedas, não somadas"
                />
              ) : t.receitaUsd > 0 ? (
                // Só dólar (a Ballad inteira, ou o filtro espanhol): em REAL,
                // pela cotação do dia, pra conversar com o gasto do Google, que
                // sai em real. O dólar de verdade fica embaixo, à vista.
                <Cartao
                  rotulo="Receita"
                  valor={brl(t.receitaConvertidaBrl)}
                  destaque
                  atual={t.receitaConvertidaBrl}
                  anterior={a?.receitaConvertidaBrl}
                  apoio={`${usd(t.receitaUsd)} · US$ 1 = ${brl(t.cambioUsdBrl)}`}
                />
              ) : (
                <Cartao
                  rotulo="Receita"
                  valor={brl(t.receitaBrl)}
                  destaque
                  apoio={`ticket ${brl(t.ticketMedioBrl)}`}
                  atual={t.receitaBrl}
                  anterior={a?.receitaBrl}
                />
              )}
              <Cartao
                rotulo="Custo de produção"
                valor={brl(t.custoTotalBrl)}
                apoio={`${brl(t.custoPorVendaBrl)} por venda`}
                atual={t.custoTotalBrl}
                anterior={a?.custoTotalBrl}
              />
              <Cartao
                rotulo="Margem bruta"
                valor={brl(t.margemBrl)}
                alerta={t.margemBrl < 0}
                atual={t.margemBrl}
                anterior={a?.margemBrl}
                apoio={
                  t.receitaConvertidaBrl > 0
                    ? `${pc((t.margemBrl / t.receitaConvertidaBrl) * 100)} da receita`
                    : "sem receita ainda"
                }
              />
              <Cartao
                rotulo="Visitantes"
                valor={String(t.visitantes)}
                apoio={
                  dados.periodoDias > 1
                    ? `${t.quizIniciados} começaram o quiz · somados dia a dia`
                    : `${t.quizIniciados} começaram o quiz`
                }
                atual={t.visitantes}
                anterior={a?.visitantes}
              />
              <Cartao
                rotulo="Letras entregues"
                valor={String(t.letrasGeradas)}
                apoio={`${t.leads} deixaram e-mail`}
                atual={t.letrasGeradas}
                anterior={a?.letrasGeradas}
              />
            </div>

            {/* O GRÁFICO PRINCIPAL, logo abaixo da linha de cartões.
                  Os cartões dizem COMO ESTÁ; nenhum deles diz pra ONDE ESTÁ
                  INDO, e "R$ 2.406" tem forma de rampa e forma de queda.

                  A granularidade segue o recorte, decidida no servidor: um dia
                  vira baldes de hora, mais que isso vira baldes de dia. */}
            <GraficoVendas
              serie={dados.serie.pontos}
              anterior={comparativo?.serie ?? []}
              granularidade={dados.serie.granularidade}
              rotuloPeriodo={rotuloDaJanela(dados.de, dados.ate, dados.serie.granularidade)}
              rotuloAnterior={
                comparativo
                  ? rotuloDaJanela(comparativo.de, comparativo.ate, dados.serie.granularidade)
                  : "período anterior"
              }
            />
            {/* ── MÍDIA: a conta que decide se a operação vive ──────
              Margem bruta sem CPA não diz nada: R$ 209 pode ser lucro ou
              prejuízo, depende do que se gastou pra trazer as vendas. */}
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Cartao
                rotulo="Gasto em anúncio"
                valor={t.gastoAdsBrl > 0 ? brl(t.gastoAdsBrl) : "—"}
                apoio={
                  // De onde veio o número: o Google chega sozinho pela API
                  // (`metricas_campanha`); o resto é o que foi lançado abaixo.
                  t.gastoGoogleApiBrl > 0 && t.gastoManualBrl > 0
                    ? "Google (API) + lançado à mão"
                    : t.gastoGoogleApiBrl > 0
                      ? "Google, puxado da API"
                      : t.gastoManualBrl > 0
                        ? "lançado à mão"
                        : "lance abaixo pra ver o CPA"
                }
                atual={t.gastoAdsBrl > 0 ? t.gastoAdsBrl : undefined}
                anterior={a?.gastoAdsBrl}
              />
              <Cartao
                rotulo="CPA Google Ads"
                valor={t.cpaBrl > 0 ? brl(t.cpaBrl) : "—"}
                destaque={t.cpaBrl > 0}
                atual={t.cpaBrl > 0 ? t.cpaBrl : undefined}
                anterior={a?.cpaBrl}
                alerta={t.cpaBrl > 0 && t.cpaBrl > t.ticketMedioBrl}
                // Só o Google (18/10): gasto do Google ÷ vendas do canal Google (`cpaDoCanal`).
                apoio={
                  t.cpaBrl > 0
                    ? `${brl(t.gastoGoogleBrl)} ÷ ${t.vendasPorCanal.google} vendas do Google`
                    : t.gastoGoogleBrl > 0
                      ? "nenhuma venda do Google ainda"
                      : "precisa do gasto do Google"
                }
              />
              {/* Só com gasto do TikTok lançado no período (18/10). */}
              {t.gastoTiktokBrl > 0 && (
                <Cartao
                  rotulo="CPA TikTok"
                  valor={t.cpaTiktokBrl > 0 ? brl(t.cpaTiktokBrl) : "—"}
                  atual={t.cpaTiktokBrl > 0 ? t.cpaTiktokBrl : undefined}
                  anterior={a?.cpaTiktokBrl || undefined}
                  alerta={t.cpaTiktokBrl > 0 && t.cpaTiktokBrl > t.ticketMedioBrl}
                  apoio={
                    t.cpaTiktokBrl > 0
                      ? `${brl(t.gastoTiktokBrl)} ÷ ${t.vendasPorCanal.tiktok} vendas do TikTok`
                      : "nenhuma venda do TikTok ainda"
                  }
                />
              )}
              <Cartao
                rotulo="ROAS"
                valor={t.roas > 0 ? `${t.roas.toFixed(2)}x` : "—"}
                alerta={t.roas > 0 && t.roas < 1}
                atual={t.roas > 0 ? t.roas : undefined}
                anterior={a?.roas}
                apoio={
                  t.roas > 0
                    ? t.roas < 1
                      ? "abaixo de 1 é prejuízo"
                      : "receita ÷ gasto"
                    : "precisa do gasto"
                }
              />
              <Cartao
                rotulo="Lucro"
                valor={t.gastoAdsBrl > 0 ? brl(t.lucroBrl) : "—"}
                alerta={t.gastoAdsBrl > 0 && t.lucroBrl < 0}
                atual={t.gastoAdsBrl > 0 ? t.lucroBrl : undefined}
                anterior={a?.lucroBrl}
                apoio={`receita − taxa (${brl(t.taxaGatewayBrl)}) − produção − mídia`}
              />
            </div>

            {/* ── DE ONDE VIERAM AS VENDAS ──────────────────────────
              Os cinco somam o cartão "Vendas". Venda com cupom conta pro
              e-mail mesmo se a pessoa chegou por anúncio (`canal-venda.ts`). */}
            <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
              {(
                [
                  ["google", "Vendas Google", "primeiro toque no anúncio"],
                  ["tiktok", "Vendas TikTok", "primeiro toque no anúncio"],
                  ["email", "Vendas e-mail", "com cupom ou link de e-mail"],
                  ["influencer", "Vendas influenciador", "link de influenciador"],
                  ["organico", "Vendas orgânico", "direto, blog, indicação"],
                ] as const
              ).map(([canal, rotulo, regra]) => {
                const n = t.vendasPorCanal[canal];
                return (
                  <Cartao
                    key={canal}
                    rotulo={rotulo}
                    valor={String(n)}
                    apoio={t.vendas > 0 ? `${pc((n / t.vendas) * 100)} · ${regra}` : regra}
                    atual={n}
                    anterior={a?.vendasPorCanal?.[canal]}
                  />
                );
              })}
            </div>

            {/* ── O VÍDEO DA TV (10/11) ─────────────────────────────
              Quem chegou pelo QR code do comercial (`?utm_source=tv`), pelo
              primeiro toque (`admin-tv.ts`). Também entra em "orgânico" acima. */}
            {dados.tv && (
              <div>
                <p className="mb-2 text-[11px] uppercase tracking-wider text-[var(--tinta-suave)]">
                  Vídeo da TV · QR code
                </p>
                <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                  <Cartao
                    rotulo="Visitas pelo QR"
                    valor={dados.tv.visitas === null ? "—" : String(dados.tv.visitas)}
                    apoio={dados.tv.visitas === null ? "não carregou agora" : "sessões que entraram pelo QR"}
                    atual={dados.tv.visitas ?? undefined}
                    anterior={comparativo?.tv?.visitas ?? undefined}
                  />
                  <Cartao
                    rotulo="Letras geradas"
                    valor={String(dados.tv.letras)}
                    apoio={`${dados.tv.leads} começaram o quiz`}
                    atual={dados.tv.letras}
                    anterior={comparativo?.tv?.letras}
                  />
                  <Cartao
                    rotulo="Vendas pela TV"
                    valor={String(dados.tv.vendas)}
                    apoio={
                      dados.tv.conversaoPct !== null
                        ? `${pc(dados.tv.conversaoPct)} das visitas`
                        : "primeiro toque no QR"
                    }
                    atual={dados.tv.vendas}
                    anterior={comparativo?.tv?.vendas}
                  />
                  <Cartao
                    rotulo="Receita pela TV"
                    valor={dados.tv.receitaBrl > 0 ? brl(dados.tv.receitaBrl) : "—"}
                    apoio="pedidos pagos de quem veio da TV"
                    atual={dados.tv.receitaBrl}
                    anterior={comparativo?.tv?.receitaBrl}
                  />
                </div>
              </div>
            )}

            {/* ── AS LANDINGS DE ANÚNCIO (11/11) ────────────────────
              `/presente` e `/tendencia`, uma linha cada (`admin-lps.ts`).
              Visitas e cliques por sessão; letras, vendas e receita pelo
              carimbo `attribution.lp` do lead, que existe desde 11/11 à noite. */}
            {(dados.lps ?? []).map((lp) => {
              const antes = comparativo?.lps?.find((x) => x.id === lp.id);
              return (
                <div key={lp.id}>
                  <p className="mb-2 text-[11px] uppercase tracking-wider text-[var(--tinta-suave)]">
                    {lp.nome}
                  </p>
                  <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
                    <Cartao
                      rotulo="Visitas"
                      valor={lp.visitas === null ? "—" : String(lp.visitas)}
                      apoio={lp.visitas === null ? "não carregou agora" : "sessões que abriram a página"}
                      atual={lp.visitas ?? undefined}
                      anterior={antes?.visitas ?? undefined}
                    />
                    <Cartao
                      rotulo="Cliques no botão"
                      valor={lp.cliques === null ? "—" : String(lp.cliques)}
                      apoio={
                        lp.cliques === null
                          ? "não carregou agora"
                          : lp.cliquePct !== null
                            ? `${pc(lp.cliquePct)} das visitas`
                            : "sessões que foram pro quiz"
                      }
                      atual={lp.cliques ?? undefined}
                      anterior={antes?.cliques ?? undefined}
                    />
                    <Cartao
                      rotulo="Letras geradas"
                      valor={String(lp.letras)}
                      apoio={`${lp.leads} começaram o quiz`}
                      atual={lp.letras}
                      anterior={antes?.letras}
                    />
                    <Cartao
                      rotulo="Vendas"
                      valor={String(lp.vendas)}
                      apoio={lp.conversaoPct !== null ? `${pc(lp.conversaoPct)} das visitas` : "de quem passou pela página"}
                      atual={lp.vendas}
                      anterior={antes?.vendas}
                    />
                    <Cartao
                      rotulo="Receita"
                      valor={lp.receitaBrl > 0 ? brl(lp.receitaBrl) : "—"}
                      apoio="pedidos pagos de quem passou pela página"
                      atual={lp.receitaBrl}
                      anterior={antes?.receitaBrl}
                    />
                  </div>
                </div>
              );
            })}

            {/* ── POR PAÍS (só a Ballad, 13/11) ────────────────────
              Vendas, taxa de conversão e CPA de cada mercado
              (`admin-paises.ts`). `null` na Serenata e quando a leitura do
              país falhou: aí a tabela não aparece. */}
            {dados.paises && dados.paises.length > 0 && (
              <div>
                <p className="mb-2 text-[11px] uppercase tracking-wider text-[var(--tinta-suave)]">
                  Por país
                </p>
                <Tabela cabecalho={["País", "Leads", "Vendas", "Conversão", "Upsells", "Receita", "Gasto Google", "CPA Google", "ROAS Google"]}>
                  {dados.paises.map((l) => (
                    <tr key={l.pais} className={cn(l.vendas > 0 && "bg-[var(--acento)]/5")}>
                      <td className="px-3 py-2.5 font-medium">
                        {l.nome}
                        {l.pais === "sem" && (
                          <span className="block text-[10px] font-normal text-[var(--tinta-suave)]">
                            largaram o quiz antes da letra
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{l.leads}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        {l.vendas}
                        {l.vendas > 0 && l.vendasGoogle !== l.vendas && (
                          <span className="block text-[10px] text-[var(--tinta-suave)]">
                            {l.vendasGoogle} do Google
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        {l.conversaoPct !== null ? pc(l.conversaoPct) : "—"}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        {l.upsells}
                        {l.upsells > 0 && (
                          <span className="block text-[10px] text-[var(--tinta-suave)]">{brl(l.upsellBrl)}</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        {l.receitaBrl > 0 ? brl(l.receitaBrl) : "—"}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        {l.gastoBrl > 0 ? brl(l.gastoBrl) : "—"}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        {l.cpaBrl !== null ? brl(l.cpaBrl) : "—"}
                      </td>
                      <td
                        className={cn(
                          "px-3 py-2.5 text-right font-medium tabular-nums",
                          l.roas !== null && l.roas < 1 && "text-[var(--acento)]",
                        )}
                      >
                        {l.roas !== null ? `${l.roas.toFixed(2)}x` : "—"}
                      </td>
                    </tr>
                  ))}
                </Tabela>
                <p className="mt-2 text-xs text-[var(--tinta-suave)]">
                  O país é gravado quando a pessoa chega na letra, então a conversão aqui é de quem
                  chegou lá (vendas ÷ leads do país) e fica acima da do cartão geral. Upsell é vídeo e
                  música extra, pelo país de quem comprou: entra na receita e no ROAS, mas não em vendas,
                  conversão e CPA. CPA e ROAS contam só quem veio do Google, por isso o ROAS é menor que
                  Receita ÷ Gasto.{" "}
                  {dados.paisesGastoReal
                    ? "O gasto é o que o Google gastou de verdade em cada país."
                    : "O Google não respondeu agora: o gasto desta tabela é uma ESTIMATIVA (cada campanha inteira no país de onde veio a maioria dos leads dela). Recarregue pra ver o real."}
                </p>
              </div>
            )}

            <LancarGasto aoSalvar={carregar} gastos={dados.gastos} />

            <p className="text-xs text-[var(--tinta-suave)]">
              Custo de produção é o que a gente gasta pra fazer (Claude + Suno). O gasto de anúncio
              é digitado por você (o Google Ads exige OAuth aprovado, que leva dias). A taxa do
              gateway continua fora, no painel deles.
              {t.receitaUsd > 0 && (
                <>
                  {" "}
                  O dólar vira real pela cotação do dia (US$ 1 = R$ {t.cambioUsdBrl.toFixed(2)}) na
                  margem, no ROAS e nas campanhas.
                </>
              )}
            </p>
          </Secao>

          {/* ── TAXAS DE PASSAGEM ────────────────────────────────── */}
          <Secao
            titulo="Onde converte"
            sub="A passagem de cada etapa pra próxima. A base é quem ABRIU O QUIZ, não quem abriu qualquer página do site — presenteado abrindo o presente é entrega, não visita."
          >
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
              <Cartao
                rotulo="Abriu → começou"
                valor={pc(t.taxaAbriuComecou)}
                atual={t.taxaAbriuComecou}
                anterior={a?.taxaAbriuComecou}
                unidade="pontos"
              />
              <Cartao
                rotulo="Quiz → letra"
                valor={pc(t.taxaQuizLetra)}
                atual={t.taxaQuizLetra}
                anterior={a?.taxaQuizLetra}
                unidade="pontos"
              />
              <Cartao
                rotulo="Letra → checkout"
                valor={pc(t.taxaLetraCheckout)}
                atual={t.taxaLetraCheckout}
                anterior={a?.taxaLetraCheckout}
                unidade="pontos"
              />
              <Cartao
                rotulo="Checkout → pagou"
                valor={pc(t.taxaCheckoutVenda)}
                destaque
                atual={t.taxaCheckoutVenda}
                anterior={a?.taxaCheckoutVenda}
                unidade="pontos"
              />
              <Cartao
                rotulo="Abriu → venda"
                valor={pc(t.taxaGeral)}
                apoio="conversão geral"
                atual={t.taxaGeral}
                anterior={a?.taxaGeral}
                unidade="pontos"
              />
            </div>
          </Secao>

          {/* ── FUNIL COMPLETO ───────────────────────────────────── */}
          <Secao
            titulo="O funil, passo a passo"
            sub="Onde as pessoas desistem. Começa em quem abriu /criar — quem só abriu a página presente ou o editor não é topo de funil, é entrega. A barra é sobre o primeiro degrau."
          >
            {maiorQueda && maiorQueda.perdidos > 0 && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-500/40 bg-amber-500/5 p-3 text-sm">
                <TrendingDown className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <span>
                  Maior perda em <strong>{maiorQueda.rotulo}</strong>: {maiorQueda.perdidos} pessoas
                  ({pc(maiorQueda.quedaPct)} de quem chegou lá).
                </span>
              </div>
            )}
            <div className="space-y-1.5">
              {dados.funil.map((f) => {
                // A barra e' sobre o PRIMEIRO DEGRAU, nao sobre os visitantes do
                // site. Desde 18/08 o funil comeca em "Abriu o quiz"; manter a
                // escala no total de sessoes deixaria a barra cheia sempre
                // faltando, medindo contra um numero que saiu da tela.
                const largura =
                  topoDoFunil > 0 ? Math.max(1.5, (f.alcancaram / topoDoFunil) * 100) : 0;
                const cor =
                  f.etapa === "venda"
                    ? "bg-[var(--acento)]"
                    : f.etapa === "entrega"
                      ? "bg-[oklch(0.72_0.12_82)]"
                      : f.etapa === "quiz"
                        ? "bg-[oklch(0.62_0.06_60)]"
                        : "bg-[var(--tinta-fraca)]";
                return (
                  <div key={f.id} className="flex items-center gap-3">
                    <span className="w-36 shrink-0 truncate text-xs text-[var(--tinta-suave)] sm:w-44">
                      {f.rotulo}
                    </span>
                    <div className="h-7 flex-1 overflow-hidden rounded-md bg-[var(--tinta-fraca)]/15">
                      <div
                        className={cn(
                          "flex h-full items-center rounded-md px-2 transition-all",
                          cor,
                        )}
                        style={{ width: `${largura}%` }}
                      >
                        <span className="whitespace-nowrap text-[11px] font-medium tabular-nums text-white/95">
                          {f.alcancaram}
                        </span>
                      </div>
                    </div>
                    <span className="w-24 shrink-0 text-right text-[11px] tabular-nums text-[var(--tinta-suave)]">
                      {f.conversao < 100 && <>{pc(f.conversao)}</>}
                      {f.perdidos > 0 && (
                        <span className="ml-1 text-red-600/70">-{f.perdidos}</span>
                      )}
                    </span>
                    {/* A variação de QUANTA GENTE chegou neste degrau, contra o
                      mesmo recorte de um período atrás. Coluna própria, e não
                      espremida na de cima, porque ali já convivem a taxa de
                      passagem e os perdidos — três números disputando 24px
                      viram tarja, não informação. */}
                    <span className="hidden w-16 shrink-0 text-right sm:block">
                      <Variacao atual={f.alcancaram} anterior={antesDoFunil?.[f.id]} />
                    </span>
                  </div>
                );
              })}
            </div>
          </Secao>

          {/* ── PRODUÇÃO ─────────────────────────────────────────── */}
          <Secao titulo="A máquina" sub="Se isto quebrar, a venda vira reembolso">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-6">
              <Cartao
                rotulo="Tempo médio"
                valor={seg(dados.producao.tempoMedioS)}
                apoio="da letra à música"
              />
              <Cartao rotulo="Pior caso (p95)" valor={seg(dados.producao.tempoP95S)} />
              <Cartao rotulo="Prontas" valor={String(dados.producao.porStatus["pronta"] ?? 0)} />
              <Cartao
                rotulo="Falharam"
                valor={String(dados.producao.falhas)}
                alerta={dados.producao.falhas > 0}
              />
              {/* O SALDO DO PROVEDOR. Em 08/08 ele zerou e o pipeline parou 13h em
                silêncio — 38 músicas presas, 7 já pagas. O painel mostrava
                "gerando" como se fosse normal. Agora o número que causa isso
                fica na mesma tela do sintoma.

                É O ÚNICO CARTÃO COM ESQUELETO PRÓPRIO, porque é o único que vem
                de fora do banco: um `fetch` no kie.ai com 5s de timeout, que
                antes era esperado em série no fim de `carregarPainel`. Os
                outros três desta fileira já chegaram junto com `dados`.

                TRÊS estados, não dois: esperando (esqueleto), não respondeu
                ("não li"), e respondeu. Colapsar os dois primeiros mostraria
                "não li" por 5s toda vez que o painel abre, o que é um alarme
                falso num cartão cuja função é justamente alarmar. */}
              {saldoKie ? (
                <Cartao
                  rotulo="Crédito kie.ai"
                  valor={
                    saldoKie.creditoKie === null ? "não li" : `${saldoKie.musicasQueCabem} músicas`
                  }
                  alerta={(saldoKie.musicasQueCabem ?? 99) < 20}
                  apoio={
                    saldoKie.creditoKie === null
                      ? "provedor não respondeu"
                      : `${saldoKie.creditoKie} créditos · recarregue abaixo de 20 músicas`
                  }
                />
              ) : (
                <CartaoEsqueleto />
              )}
              <Cartao
                rotulo="Travadas"
                valor={String(dados.producao.travadas)}
                alerta={dados.producao.travadas > 0}
                apoio="gerando há +15min"
              />
              <Cartao
                rotulo="Presentes montados"
                valor={String(dados.qualidade.presentesMontados)}
                apoio="usaram o editor"
              />
            </div>
            {(dados.producao.falhas > 0 || dados.producao.travadas > 0) && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-500/40 bg-amber-500/5 p-3 text-sm">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <span>
                  Tem música que não chegou ao cliente. Verifique antes que vire pedido de
                  reembolso.
                </span>
              </div>
            )}
            <TetoDiario />
          </Secao>

          {/* ── PREFERÊNCIAS ─────────────────────────────────────── */}
          <Secao
            titulo="O que o público escolhe"
            sub="Serve pra mirar anúncio e criar exemplo novo"
          >
            <div className="grid gap-3 md:grid-cols-3">
              {[
                { titulo: "Pra quem", itens: dados.preferencias.porRelacao },
                { titulo: "Estilo", itens: dados.preferencias.porEstilo },
                { titulo: "Ocasião", itens: dados.preferencias.porOcasiao },
              ].map((g) => {
                const total = g.itens.reduce((s, i) => s + i.n, 0);
                return (
                  <div
                    key={g.titulo}
                    className="rounded-2xl border border-[var(--tinta-fraca)]/40 p-4"
                  >
                    <p className="text-[11px] uppercase tracking-wider text-[var(--tinta-suave)]">
                      {g.titulo}
                    </p>
                    <ul className="mt-3 space-y-1.5">
                      {g.itens.slice(0, 6).map((i) => (
                        <li key={i.valor} className="flex items-center gap-2 text-sm">
                          <span className="w-24 shrink-0 truncate">{i.valor}</span>
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--tinta-fraca)]/20">
                            <div
                              className="h-full rounded-full bg-[var(--acento)]/60"
                              style={{ width: `${pct(i.n, total)}%` }}
                            />
                          </div>
                          <span className="w-8 text-right text-xs tabular-nums text-[var(--tinta-suave)]">
                            {i.n}
                          </span>
                        </li>
                      ))}
                      {g.itens.length === 0 && (
                        <li className="text-sm text-[var(--tinta-suave)]">sem dados</li>
                      )}
                    </ul>
                  </div>
                );
              })}
            </div>
          </Secao>

          {/* ── CUSTOS ───────────────────────────────────────────── */}
          <Secao titulo="Custo x receita por dia">
            <Tabela cabecalho={["Dia", "Custo", "Vendas", "Receita", "Margem"]}>
              {dados.custos.porDia
                .slice(-14)
                .reverse()
                .map((d) => (
                  <tr key={d.dia}>
                    <td className="px-3 py-2 text-[var(--tinta-suave)]">{d.dia.slice(5)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{brl(d.brl)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{d.vendas || "—"}</td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {d.receitaBrl ? brl(d.receitaBrl) : "—"}
                    </td>
                    <td
                      className={cn(
                        "px-3 py-2 text-right font-medium tabular-nums",
                        d.receitaBrl - d.brl < 0 ? "text-red-600" : "text-[var(--acento)]",
                      )}
                    >
                      {brl(d.receitaBrl - d.brl)}
                    </td>
                  </tr>
                ))}
              {dados.custos.porDia.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-3 py-6 text-center text-[var(--tinta-suave)]">
                    Sem movimento no período.
                  </td>
                </tr>
              )}
            </Tabela>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {dados.custos.porTipo.map((c) => (
                <Cartao key={c.tipo} rotulo={c.tipo} valor={brl(c.brl)} apoio={`${c.n} chamadas`} />
              ))}
            </div>
          </Secao>
        </>
      )}

      {aba === "origem" && (
        <>
          {/* ── ATRIBUIÇÃO ───────────────────────────────────────── */}
          {/* ── QUAL PORTA CONVERTE ──────────────────────────────
            Agrupa pela PRIMEIRA página da sessão. Hoje o tráfego entra por
            duas portas diferentes (a home e o quiz direto), e sem isto não dá
            pra saber qual das duas paga melhor. */}
          <Secao
            titulo="Qual página converte"
            sub="Pela primeira página que a sessão abriu. Visitantes somados dia a dia; venda conta quando é no mesmo dia da visita."
          >
            <Tabela
              cabecalho={["Página de entrada", "Visitantes", "Quiz", "Letras", "Vendas", "Conv."]}
            >
              {dados.porEntrada.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3 py-6 text-center text-[var(--tinta-suave)]">
                    Nenhuma visita no período.
                  </td>
                </tr>
              ) : (
                dados.porEntrada.map((e) => (
                  <tr key={e.caminho} className="border-t border-[var(--tinta-fraca)]/25">
                    <td className="px-3 py-2.5 font-medium">{e.caminho}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{e.visitantes}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{e.quiz}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{e.letras}</td>
                    <td className="px-3 py-2.5 text-right font-medium tabular-nums">{e.vendas}</td>
                    <td
                      className={cn(
                        "px-3 py-2.5 text-right tabular-nums",
                        e.vendas > 0 ? "text-[var(--acento)]" : "text-[var(--tinta-suave)]",
                      )}
                    >
                      {pc(e.conversaoPct)}
                    </td>
                  </tr>
                ))
              )}
            </Tabela>
          </Secao>

          <Secao
            titulo="De onde vêm as vendas"
            sub="Atribuição pela captura first-touch (utm, gclid, fbclid ou referência)"
          >
            <Tabela
              cabecalho={[
                "Origem",
                "Campanha",
                "Leads",
                "Letras",
                "Vendas",
                "Receita",
                "Custo",
                "ROAS",
                "CPA",
                "Conv.",
              ]}
            >
              {dados.porOrigem.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-3 py-6 text-center text-[var(--tinta-suave)]">
                    Nenhum lead no período.
                  </td>
                </tr>
              ) : (
                dados.porOrigem.map((o) => (
                  <tr
                    key={`${o.origem}|${o.campanha}`}
                    className={cn(o.vendas > 0 && "bg-[var(--acento)]/5")}
                  >
                    <td className="px-3 py-2.5 font-medium">{o.origem}</td>
                    {/* O NOME NA FRENTE, o ID em letra pequena.
                          `utm_campaign` guarda o ID (`24116713654`) porque o
                          Google não oferece `{campaignname}` em ValueTrack. O
                          nome vem da tabela `campanhas`. Sem nome, mostra o ID
                          com aviso: é campanha que entrou depois da última
                          carga do relatório. */}
                    <td className="px-3 py-2.5 text-right text-[var(--tinta-suave)]">
                      {o.campanha ? (
                        o.campanhaNome ? (
                          <>
                            <span className="text-[var(--tinta)]">{o.campanhaNome}</span>
                            {o.campanhaStatus === "Pausada" && (
                              <span className="ml-1.5 text-[10px] uppercase tracking-wide opacity-60">
                                pausada
                              </span>
                            )}
                            <span className="block text-[10px] tabular-nums opacity-50">
                              {o.campanha}
                            </span>
                          </>
                        ) : (
                          <>
                            <span className="tabular-nums">{o.campanha}</span>
                            <span className="block text-[10px] uppercase tracking-wide text-amber-600">
                              sem nome
                            </span>
                          </>
                        )
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{o.leads}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{o.letras}</td>
                    <td className="px-3 py-2.5 text-right font-medium tabular-nums">{o.vendas}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {o.receitaBrl > 0 ? brl(o.receitaBrl) : "—"}
                    </td>
                    {/* CUSTO, ROAS e CPA vêm do relatório do Google, carregado
                          logo abaixo. Traço quando não há relatório do período:
                          "não sei o que gastou" e "gastou zero" são coisas
                          diferentes, e mostrar zero faria toda campanha parecer
                          lucro puro. */}
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {o.custoBrl != null ? brl(o.custoBrl) : "—"}
                    </td>
                    <td
                      className={cn(
                        "px-3 py-2.5 text-right font-medium tabular-nums",
                        o.roas == null
                          ? "text-[var(--tinta-suave)]"
                          : o.roas >= 1
                            ? "text-emerald-600"
                            : "text-red-600",
                      )}
                    >
                      {o.roas != null ? `${o.roas.toFixed(2)}x` : "—"}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-[var(--tinta-suave)]">
                      {o.cpaBrl != null ? brl(o.cpaBrl) : "—"}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-[var(--tinta-suave)]">
                      {pc(o.conversaoPct)}
                    </td>
                  </tr>
                ))
              )}
            </Tabela>
          </Secao>
          {/* O GOSPEL (02/10): só aparece com lead de `/criar?t=gospel` no
              período. Receita por lead é a coluna que decide se a porta
              gospel vale o anúncio. */}
          {dados.porTema?.length > 0 && (
            <Secao titulo="Gospel" sub="Quem entrou por /criar?t=gospel, contra o resto do funil">
              <Tabela cabecalho={["Tema", "Leads", "Letras", "Vendas", "Receita", "Conv.", "Receita/lead"]}>
                {dados.porTema.map((l) => (
                  <tr key={l.tema} className={cn(l.tema !== "resto" && "bg-[var(--acento)]/5")}>
                    <td className="px-3 py-2.5 font-medium">{l.tema}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{l.leads}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{l.letras}</td>
                    <td className="px-3 py-2.5 text-right font-medium tabular-nums">{l.vendas}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {l.receitaBrl > 0 ? brl(l.receitaBrl) : "—"}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{pc(l.conversaoPct)}</td>
                    <td className="px-3 py-2.5 text-right font-medium tabular-nums">
                      {l.leads > 0 ? brl(l.receitaPorLeadBrl) : "—"}
                    </td>
                  </tr>
                ))}
              </Tabela>
            </Secao>
          )}

          <ImportarRelatorioAds />
        </>
      )}

      {aba === "vendas" && (
        <>
          {/* ── VENDAS ───────────────────────────────────────────── */}
          <Secao titulo="Vendas" sub="As mais recentes">
            <Tabela cabecalho={["Quando", "E-mail", "Música", "Origem", "Valor"]}>
              {dados.vendas.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-3 py-6 text-center text-[var(--tinta-suave)]">
                    Nenhuma venda ainda no período.
                  </td>
                </tr>
              ) : (
                dados.vendas.map((v, i) => (
                  <tr key={i}>
                    <td className="whitespace-nowrap px-3 py-2.5 text-[var(--tinta-suave)]">
                      {quando(v.quando)}
                    </td>
                    <td className="max-w-[200px] truncate px-3 py-2.5 text-right">
                      {v.email ?? "—"}
                    </td>
                    <td className="max-w-[180px] truncate px-3 py-2.5 text-right">
                      {v.musica ?? "—"}
                    </td>
                    <td className="px-3 py-2.5 text-right text-[var(--tinta-suave)]">
                      {v.origem ?? "—"}
                    </td>
                    <td className="px-3 py-2.5 text-right font-medium tabular-nums text-[var(--acento)]">
                      {brl(v.valorBrl)}
                    </td>
                  </tr>
                ))
              )}
            </Tabela>
          </Secao>

          {/* ── QUEM PASSOU ──────────────────────────────────────── */}
          <Secao titulo="Quem passou por aqui" sub="Os últimos, e até onde cada um foi">
            <Tabela cabecalho={["Quando", "Pra quem", "Parou em", "Origem", "Música", "Comprou"]}>
              {dados.recentes.map((r, i) => (
                <tr key={i} className={cn(r.comprou && "bg-[var(--acento)]/5")}>
                  <td className="whitespace-nowrap px-3 py-2 text-[var(--tinta-suave)]">
                    {quando(r.quando)}
                  </td>
                  <td className="px-3 py-2 text-right">
                    {r.nome ?? "—"}
                    {r.relacao && (
                      <span className="ml-1 text-xs text-[var(--tinta-suave)]">({r.relacao})</span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-right text-[var(--tinta-suave)]">
                    {r.passoRotulo}
                  </td>
                  <td className="px-3 py-2 text-right text-xs text-[var(--tinta-suave)]">
                    {r.origem}
                  </td>
                  <td className="max-w-[160px] truncate px-3 py-2 text-right">{r.musica ?? "—"}</td>
                  <td className="px-3 py-2 text-right">{r.comprou ? "✅" : ""}</td>
                </tr>
              ))}
            </Tabela>
          </Secao>
        </>
      )}

      {aba === "email" && (
        <>
          {/* ── E-MAIL ────────────────────────────────────────────────
            O funil media ate a venda e parava ali. O e-mail, que e o que traz
            de volta quem abandonou, era invisivel: dava pra contar envio e
            nada mais.

            Conta PESSOA, nao evento: o Resend dispara opened/clicked a cada
            reabertura, e taxa por evento cru passa de 100%. E agrupa por
            MODELO, nao por assunto, porque o assunto carrega o nome do
            presenteado ("pra Maria") e quebraria o dado em centenas de baldes
            de seis pessoas. */}
          <Secao
            titulo="E-mail"
            sub="Por pessoa, não por evento. Clique pode passar a abertura: quem bloqueia imagem não registra abertura, mas o clique conta."
          >
            {/* A ÚNICA ESPERA QUE O PAINEL AINDA ANUNCIA COM PALAVRA.
                  São 13,6s medidos, e um esqueleto mudo por esse tempo parece
                  tela quebrada — o aviso é o que separa "está vindo" de
                  "travou". Nos outros blocos, que chegam em segundos, a forma
                  cinza basta e a frase seria ruído.

                  A consulta só dispara com esta aba aberta (`enabled`), e o
                  resultado fica em cache: a espera acontece uma vez por
                  recorte, não a cada visita à aba. */}
            {emails ? (
              <>
                <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                  <Cartao
                    rotulo="Entregues"
                    valor={String(emails.entregues)}
                    apoio={`${emails.enviadosLetra + emails.enviadosSequencia} disparados`}
                  />
                  <Cartao
                    rotulo="Abriram"
                    valor={`${pctTxt(emails.abriram, emails.entregues)}`}
                    apoio={`${emails.abriram} pessoas`}
                  />
                  <Cartao
                    rotulo="Clicaram"
                    valor={`${pctTxt(emails.clicaram, emails.entregues)}`}
                    apoio={`${emails.clicaram} pessoas`}
                  />
                  <Cartao
                    rotulo="Voltaram"
                    valor={`${pctTxt(emails.voltaram, emails.entregues + emails.voltaram)}`}
                    // Acima de 2% o provedor comeca a punir o dominio inteiro, e o
                    // proximo e-mail bom cai no spam de quem nunca deu problema.
                    alerta={emails.voltaram > (emails.entregues + emails.voltaram) * 0.02}
                    apoio={`${emails.voltaram} endereços ruins`}
                  />
                </div>

                <Tabela cabecalho={["Modelo", "Entregues", "Abriram", "Clicaram", "Voltaram"]}>
                  {emails.porModelo.map((m) => (
                    <tr key={m.modelo} className="border-t border-[var(--tinta-fraca)]/30">
                      <td className="p-3">{m.modelo}</td>
                      <td className="p-3 tabular-nums">{m.entregues}</td>
                      <td className="p-3 tabular-nums">
                        {m.abriram}{" "}
                        <span className="text-[var(--tinta-suave)]">
                          {pctTxt(m.abriram, m.entregues)}
                        </span>
                      </td>
                      <td className="p-3 tabular-nums">
                        {m.clicaram}{" "}
                        <span className="text-[var(--tinta-suave)]">
                          {pctTxt(m.clicaram, m.entregues)}
                        </span>
                      </td>
                      <td
                        className={`p-3 tabular-nums ${m.voltaram > m.entregues * 0.02 ? "text-amber-600" : ""}`}
                      >
                        {m.voltaram}
                      </td>
                    </tr>
                  ))}
                  {emails.porModelo.length === 0 && (
                    <tr>
                      <td colSpan={5} className="p-3 text-[var(--tinta-suave)]">
                        Nenhum e-mail no período.
                      </td>
                    </tr>
                  )}
                </Tabela>
              </>
            ) : (
              <div className="space-y-6" aria-busy>
                <p className="text-sm text-[var(--tinta-suave)]">
                  Somando por destinatário… esta conta leva uns 15 segundos.
                </p>
                <FileiraEsqueleto n={4} className="grid grid-cols-2 gap-3 md:grid-cols-4" />
                <TabelaEsqueleto linhas={6} colunas={5} />
              </div>
            )}
          </Secao>
        </>
      )}

      {aba === "testes" && <AbaTestes resultados={dados.porExperimento} />}
    </>
  );
}

/**
 * O TETO DIÁRIO DE GERAÇÃO — o botão que desliga a torneira do Suno.
 *
 * Mora dentro de "A máquina" porque é a mesma pergunta dos cartões ao lado:
 * a produção está de pé? O disjuntor (`inngest/lib/disjuntor.ts`) para de
 * gerar pra quem ainda NÃO pagou quando o dia estoura este número — quem
 * pagou nunca é barrado.
 *
 * O CONSUMO DO DIA fica colado no campo de propósito. "300" sozinho não
 * responde a única pergunta que importa na hora em que o e-mail do disjuntor
 * chega: foi pico de tráfego de verdade ou foi robô? Com "hoje: 47 / 300" ao
 * lado, o número vira decisão.
 *
 * Sem autosave, como o painel de testes A/B: baixar este número por acidente
 * desliga a geração pré-venda, que é o funil inteiro.
 */
function TetoDiario() {
  const [estado, setEstado] = useState<EstadoDoTeto | null>(null);
  const [rascunho, setRascunho] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);

  useEffect(() => {
    carregarTeto()
      .then((e) => {
        setEstado(e);
        setRascunho(String(e.teto));
      })
      .catch(() => setAviso("não consegui ler o teto"));
  }, []);

  async function salvar() {
    setSalvando(true);
    setAviso(null);
    const r = await salvarTeto({ data: { teto: Number(rascunho) } });
    setSalvando(false);
    if (!r.ok || !r.estado) {
      setAviso(r.erro ?? "não deu pra salvar");
      return;
    }
    // O que foi GRAVADO, não o que foi digitado — o servidor arredonda e
    // valida. Mesmo cuidado do painel de testes A/B.
    setEstado(r.estado);
    setRascunho(String(r.estado.teto));
    setAviso("salvo — vale na próxima música gerada");
  }

  if (!estado) {
    return <p className="text-xs text-[var(--tinta-suave)]">{aviso ?? "lendo o teto do dia…"}</p>;
  }

  const sobrando = estado.teto - estado.usadoHoje;
  const apertado = sobrando <= 0;
  // Amarelo antes de estourar: o aviso só serve se chegar ANTES do funil parar.
  const perto = !apertado && sobrando < estado.teto * 0.2;

  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border p-3 text-sm",
        apertado
          ? "border-amber-500/40 bg-amber-500/5"
          : "border-[var(--tinta-fraca)]/40 bg-[var(--papel-fundo)]",
      )}
    >
      <label className="flex items-center gap-2">
        <span className="text-xs text-[var(--tinta-suave)]">Teto de músicas por dia</span>
        <Input
          className="h-8 w-24"
          type="number"
          min={1}
          value={rascunho}
          onChange={(e) => {
            setAviso(null);
            setRascunho(e.target.value);
          }}
        />
      </label>

      <span className={cn("tabular-nums", (apertado || perto) && "font-medium text-amber-700")}>
        hoje: {estado.usadoHoje} / {estado.teto}
        {apertado
          ? " · estourou, só quem pagou está gerando"
          : perto
            ? ` · faltam ${sobrando}`
            : ""}
      </span>

      <Button size="sm" disabled={salvando} onClick={salvar}>
        {salvando ? "salvando…" : "Salvar"}
      </Button>

      {aviso && <span className="text-xs text-[var(--tinta-suave)]">{aviso}</span>}

      <span className="w-full text-[11px] text-[var(--tinta-suave)]">
        Conta só geração de quem ainda NÃO pagou — comprador nunca é barrado e não gasta este
        orçamento.{" "}
        {estado.origem === "banco"
          ? "Valor definido aqui no painel."
          : estado.origem === "env"
            ? "Ainda vindo da variável TETO_MUSICAS_DIA; salvar aqui passa a mandar."
            : "Ainda no padrão do código; salvar aqui passa a mandar."}
      </span>
    </div>
  );
}

const pct = (parte: number, total: number) => (total > 0 ? (parte / total) * 100 : 0);

// Lançamento do gasto de mídia. Um campo por dia e canal, sobrescrevendo o
// que já existe — o Google ajusta o gasto retroativamente, e o certo é sempre
// o último número.
function LancarGasto({ aoSalvar, gastos }: { aoSalvar: () => void; gastos: Painel["gastos"] }) {
  const hoje = new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
  const [dia, setDia] = useState(hoje);
  const [origem, setOrigem] = useState("google");
  const [valor, setValor] = useState("");
  const [salvando, setSalvando] = useState(false);

  async function salvar() {
    const brl = Number(valor.replace(",", "."));
    if (!Number.isFinite(brl)) return;
    setSalvando(true);
    await lancarGasto({ data: { dia, origem, brl } });
    setValor("");
    setSalvando(false);
    aoSalvar();
  }

  return (
    <div className="rounded-[var(--raio)] border border-[var(--tinta-fraca)]/40 bg-[var(--papel-fundo)] p-4">
      <p className="text-xs font-medium">Lançar gasto de anúncio</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input
          type="date"
          value={dia}
          onChange={(e) => setDia(e.target.value)}
          className="rounded-full border border-[var(--tinta-fraca)] bg-[var(--papel)] px-3 py-1.5 text-xs"
        />
        <select
          value={origem}
          onChange={(e) => setOrigem(e.target.value)}
          className="rounded-full border border-[var(--tinta-fraca)] bg-[var(--papel)] px-3 py-1.5 text-xs"
        >
          <option value="google">google</option>
          <option value="tiktok">tiktok</option>
          <option value="meta">meta</option>
          <option value="outro">outro</option>
        </select>
        <input
          value={valor}
          onChange={(e) => setValor(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && salvar()}
          placeholder="R$ do dia"
          inputMode="decimal"
          className="w-28 rounded-full border border-[var(--tinta-fraca)] bg-[var(--papel)] px-3 py-1.5 text-xs"
        />
        <button
          onClick={salvar}
          disabled={salvando || !valor}
          className="rounded-full bg-[var(--acento)] px-4 py-1.5 text-xs font-medium text-white disabled:opacity-50"
        >
          {salvando ? "salvando…" : "salvar"}
        </button>
        <span className="text-[10px] text-[var(--tinta-suave)]">zero apaga o lançamento</span>
      </div>

      {gastos.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {gastos.map((g) => (
            <span
              key={`${g.dia}-${g.origem}`}
              className="rounded-full border border-[var(--tinta-fraca)]/60 px-2.5 py-1 text-[10px] text-[var(--tinta-suave)]"
            >
              {g.dia.slice(8, 10)}/{g.dia.slice(5, 7)} · {g.origem} · {brl(g.brl)}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
