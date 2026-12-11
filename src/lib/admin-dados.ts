import { createServerFn } from "@tanstack/react-start";
import { FORA } from "@/lib/experimentos";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { QUIZ_FLOW } from "@/lib/quiz-flow";
import { isQuestion } from "@/lib/flow-engine";
import { cambioDoDia } from "@/lib/cambio";
import { filtroCursor, lerJanela } from "@/lib/ler-janela";
import { porTemaDe, type LinhaTema } from "@/lib/admin-tema";
import { resumoTv, type ResumoTv } from "@/lib/admin-tv";
import { resumoLps, type ResumoLp } from "@/lib/admin-lps";
import { lpsDaMarca } from "@/lib/lp-origem";
import { resumoPaises, somarGastoPorPais, type GastoPorPais, type ResumoPais } from "@/lib/admin-paises";
import { ehBallad } from "@/lib/marca-identidade";
import { cortarDiaDoGasto, cpaDoCanal, diasDaJanela, gastoAteOMinuto, somarGasto, type CorteDoGasto } from "@/lib/gasto-midia";
import { taxaDoPedido } from "@/lib/taxa-gateway";
import { canalDaVenda, contarPorCanal, type CanalVenda } from "@/lib/canal-venda";
import { chaveOrigem } from "@/lib/origem";
import {
  diaBr,
  ehVenda,
  faixasVivas,
  fatiarJanela,
  sessoesQueCompraram,
  somarResumos,
  type EventosResumo,
} from "@/lib/painel-resumo";

// 12 créditos por geração (2 versões). Da tabela pública do kie.ai.
const CREDITO_POR_MUSICA = 12;

// Agregações do painel. TODAS exigem admin antes de tocar no banco — nenhuma
// consulta roda para quem não está autenticado.
//
// O painel responde três perguntas de negócio, nessa ordem:
//   1. Está entrando dinheiro? (vendas, receita, margem, CAC)
//   2. De ONDE vem? (atribuição por campanha/origem)
//   3. Onde a pessoa DESISTE? (o funil passo a passo, do clique à venda)

/** Qual funil o painel está olhando. */
export type FunilFiltro = "todos" | "pt" | "es";

/** Um balde da série do gráfico. `rotulo` já vem pronto pro eixo. */
export type PontoSerie = {
  /** Instante de início do balde, ISO. Serve de chave estável. */
  inicio: string;
  /** "14" (hora) ou "20/08" (dia). */
  rotulo: string;
  /** Receita do balde, com o dólar convertido — é o que o gráfico desenha. */
  receitaBrl: number;
  /** Quantas vendas. Vai pro balão do hover, não pro eixo. */
  vendas: number;
};

export type Painel = {
  /** Qual funil este recorte está olhando. */
  filtro: FunilFiltro;
  periodoDias: number;
  /**
   * O que NÃO carregou, em português, pra tela mostrar.
   *
   * Existe porque o painel pendurou por horas em 27/08 sem dizer nada: a
   * agregação do funil estourava o tempo no banco e o código fazia `throw`
   * numa chamada que a tela não trata. Número ausente tem que ser VISÍVEL —
   * ausente e mudo é o que faz alguém tomar decisão com meia informação
   * achando que tem a informação inteira.
   */
  aviso: string | null;
  /** Início e fim reais do recorte (ISO), pra o painel exibir. */
  de: string;
  ate: string;
  geradoEm: string;

  topo: {
    visitantes: number;
    quizIniciados: number;
    leads: number; // deixou e-mail
    letrasGeradas: number;
    cliquesCheckout: number;
    vendas: number;
    // As duas receitas NUNCA são somadas. O funil brasileiro cobra em real,
    // o espanhol cobra em dólar na Perfect Pay, e juntar os dois num total
    // só produz um número que não existe em lugar nenhum.
    receitaBrl: number;
    receitaUsd: number;
    /** Receita convertida pra real ao câmbio de `cambioUsdBrl`, pra margem. */
    receitaConvertidaBrl: number;
    /** A cotação usada na conversão acima (a do dia; a fixa se a fonte falhar). */
    cambioUsdBrl: number;
    ticketMedioBrl: number;
    custoTotalBrl: number;
    margemBrl: number;
    // ── mídia (Google pela API + o que foi digitado em `gastos_ads`) ──
    /** Gasto de anúncio no período (`somarGasto`). 0 quando não há nenhum. */
    gastoAdsBrl: number;
    /** A parte do Google que veio da API (`metricas_campanha`). */
    gastoGoogleApiBrl: number;
    /** A parte lançada à mão que entrou na conta. */
    gastoManualBrl: number;
    /** O Google inteiro: API + manual de "google" em dia sem API. */
    gastoGoogleBrl: number;
    /**
     * Quanto custa UMA venda do GOOGLE ADS (dono, 18/10): gasto do Google ÷
     * vendas do canal Google (`vendasPorCanal.google`). Não mistura e-mail,
     * orgânico nem TikTok, que baixavam o número.
     */
    cpaBrl: number;
    /** O TikTok lançado à mão (`gastos_ads`, origem "tiktok"). 0 = sem cartão de CPA TikTok. */
    gastoTiktokBrl: number;
    /** Gasto do TikTok ÷ vendas do canal TikTok. */
    cpaTiktokBrl: number;
    /** Receita dividida pelo gasto. Abaixo de 1 é prejuízo. */
    roas: number;
    /** Taxa do gateway das vendas do período (`taxaDoPedido`). */
    taxaGatewayBrl: number;
    /** A parte da taxa que é estimativa pela alíquota, não extrato. */
    taxaEstimadaBrl: number;
    /** Receita menos taxa, produção e mídia. Custo fixo fica no Financeiro (mês). */
    lucroBrl: number;
    // conversões-chave
    // A CONVERSÃO É MEDIDA SOBRE QUEM ABRIU O QUIZ (18/08), não sobre quem
    // abriu qualquer página do site.
    //
    // `page_view` dispara no `__root`, então "visitante" incluía as quinze
    // rotas que não são funil: a página presente que o presenteado abre, o
    // editor, o quadro, o /obrigado, o /dashboard, o próprio /admin. Medido:
    // 1.071 sessões contra 370 que abriram /criar. Os 701 do vão nunca
    // puderam comprar.
    //
    // E a base ANDAVA SOZINHA: cada música entregue vira uma página presente
    // circulando, então a conversão caía quanto mais se vendia. Denominador
    // que cresce com o sucesso transforma boa notícia em número vermelho.
    //
    // `visitantes` continua no painel, no cartão que leva esse nome e na
    // tabela de páginas de entrada — lá ele significa o que diz.
    taxaAbriuComecou: number; // abriu /criar -> começou a responder
    taxaQuizLetra: number; // começou -> recebeu a letra
    taxaLetraCheckout: number; // letra -> clicou em comprar
    taxaCheckoutVenda: number; // clicou -> pagou
    taxaGeral: number; // abriu /criar -> venda
    custoPorVendaBrl: number;
    /** As vendas por canal (`canalDaVenda`). Os quatro somam `vendas`. */
    vendasPorCanal: Record<CanalVenda, number>;
  };

  /** O funil inteiro, do clique à venda. É o mapa de onde fura. */
  funil: Array<{
    id: string;
    rotulo: string;
    alcancaram: number;
    // % de quem chegou aqui em relação ao passo ANTERIOR
    conversao: number;
    // quantos desistiram neste passo
    perdidos: number;
    quedaPct: number;
    etapa: "topo" | "quiz" | "entrega" | "venda";
  }>;

  /**
   * OS TESTES A/B, lado a lado.
   *
   * Sem isto o experimento roda e não dá pra ler — foi exatamente o que
   * aconteceu com o `abertura`, que ficou no ar dias e foi desligado sem
   * ninguém ter chegado a comparar A com B. A variante sempre esteve no banco
   * (`quiz_responses.attribution.exp`), só não havia nada que agrupasse por
   * ela.
   *
   * Vazio quando nenhum experimento tem lead no período.
   */
  // `nota` e `ativo` NÃO viajam aqui de propósito: a aba de testes lê os dois
  // da server function de config (`carregarExperimentos`), que é onde eles são
  // EDITADOS. Mandá-los junto do resultado criaria uma segunda cópia, sempre
  // um render atrás da que a tela edita, dentro da consulta que a spec faz
  // questão de não engordar.
  porExperimento: Array<{
    id: string;
    variantes: Array<{
      variante: string;
      /** Controle é a primeira variante do catálogo. É contra ela que se compara. */
      controle: boolean;
      /** A linha de quem NÃO entrou no teste. Referência, não concorrente. */
      ehFora: boolean;
      /**
       * Nome que já carimbou gente e saiu da config. A Trava 2 do painel
       * (`admin-experimentos.ts`) faz de aposentar nome uma ROTINA — é assim
       * que se troca o preço de um braço sem misturar as duas médias —, então
       * o histórico dele precisa continuar visível depois de sair da lista.
       */
      aposentada: boolean;
      leads: number;
      letras: number;
      vendas: number;
      receitaBrl: number;
      conversaoPct: number;
      /**
       * RECEITA POR LEAD. É O NÚMERO QUE DECIDE UM TESTE DE PREÇO.
       *
       * Taxa de conversão sozinha MENTE aqui, e mente do jeito mais caro: um
       * preço mais alto converte pior por definição, e ainda assim pode ser o
       * que traz mais dinheiro. Ler `conversaoPct` e desligar a variante cara
       * é o erro clássico — quem faz isso escolhe o preço que vende mais
       * unidades, não o que fatura mais.
       *
       * Em real e convertido: comparar variantes exige unidade única.
       */
      receitaPorLeadBrl: number;
      /**
       * Quanto a receita por lead desta versão está acima ou abaixo do
       * controle, em %. É a leitura do teste em um número.
       *
       * `null` no próprio controle e quando o controle não tem lead — dividir
       * por zero produziria "∞% melhor", que é o tipo de número que faz
       * alguém trocar o preço do site inteiro por causa de uma venda.
       */
      variacaoVsControlePct: number | null;
    }>;
  }>;

  /** Atribuição: de onde vêm os leads e as VENDAS. */
  porOrigem: Array<{
    origem: string;
    /** O ID cru que veio em `utm_campaign`. É a chave, e continua à vista. */
    campanha: string | null;
    /**
     * O NOME da campanha, quando conhecido.
     *
     * O Google só manda o ID no `utm_campaign` (não existe `{campaignname}`),
     * e comparar `24116713654` com `24109054263` não é otimizar, é adivinhar.
     * O nome vem da tabela `campanhas`, carregada do relatório do Google.
     *
     * Nulo quando é campanha nova que ainda não foi carregada. A tela mostra
     * o ID nesse caso, sinalizando que falta nomear.
     */
    campanhaNome: string | null;
    /** Ativada / Pausada na última carga. Separa o que gasta do histórico. */
    campanhaStatus: string | null;
    leads: number;
    letras: number;
    vendas: number;
    receitaBrl: number;
    conversaoPct: number;
    /**
     * O que a campanha CUSTOU no período, do relatório do Google.
     *
     * NULO quando não há relatório carregado, e não zero. A diferença é o
     * que separa "esta campanha não gastou nada" de "eu não sei o que ela
     * gastou" — e zero faria toda campanha parecer lucro puro.
     */
    custoBrl: number | null;
    cliquesAds: number | null;
    impressoesAds: number | null;
    /** Receita dividida pelo custo. Nulo sem custo conhecido. */
    roas: number | null;
    /** Custo por venda NOSSA, não pela conversão que o Google conta. */
    cpaBrl: number | null;
  }>;

  /** Quem entrou por `/criar?t=gospel` contra o resto (`admin-tema.ts`). Vazio sem lead gospel. */
  porTema: LinhaTema[];

  /** Quem chegou pelo QR code do vídeo da TV (`admin-tv.ts`), pelo primeiro toque. */
  tv: ResumoTv;

  /** As landings de anúncio `/presente` e `/tendencia`, uma linha cada (`admin-lps.ts`). */
  lps: ResumoLp[];

  /**
   * Vendas, conversão e CPA por país (`admin-paises.ts`). Só na Ballad;
   * `null` na Serenata e quando a leitura do país falhou.
   */
  paises: ResumoPais[] | null;
  /** O gasto por país veio do Google (real)? `false` = ele não respondeu e valeu a estimativa. */
  paisesGastoReal: boolean;

  /**
   * POR PÁGINA DE ENTRADA. Qual porta converte melhor.
   *
   * Agrupa pela primeira página da sessão (`is_landing`), não por qualquer
   * page_view: quem entra pela home e depois abre o quiz tem que contar UMA
   * vez, na home. Sem isso toda sessão apareceria em todas as páginas que
   * visitou e a comparação não significaria nada.
   */
  porEntrada: Array<{
    caminho: string;
    visitantes: number;
    quiz: number;
    letras: number;
    vendas: number;
    conversaoPct: number;
  }>;

  /** O que já foi lançado de gasto, pro painel listar e deixar editar. */
  gastos: Array<{ dia: string; origem: string; brl: number }>;

  producao: {
    porStatus: Record<string, number>;
    tempoMedioS: number | null;
    tempoP95S: number | null;
    falhas: number;
    travadas: number; // gerando há mais de 15 min
  };

  /**
   * A SÉRIE DO GRÁFICO PRINCIPAL.
   *
   * Balde por HORA quando o recorte é de um dia, por DIA quando é maior — a
   * mesma régua da Shopify, e pela mesma razão: "hoje" num gráfico de barras
   * diárias é uma barra só, que não é gráfico nenhum.
   *
   * Traz RECEITA, não contagem. A operação faz poucas vendas por dia, então a
   * contagem por hora é uma linha de zeros e uns sem forma; a receita desenha
   * a curva. A contagem viaja junto pra o balão do hover.
   *
   * `pontos` cobre só até AGORA. O que vem depois não é zero, é futuro — e a
   * linha tem que parar, não descer.
   */
  serie: {
    granularidade: "hora" | "dia";
    pontos: PontoSerie[];
  };

  custos: {
    porTipo: Array<{ tipo: string; brl: number; n: number }>;
    porDia: Array<{ dia: string; brl: number; receitaBrl: number; vendas: number }>;
  };

  qualidade: {
    refacoes: number;
    aprimorou: number;
    usouAudio: number;
    karaokePlay: number;
    previewFim: number;
    presentesMontados: number;
  };

  /** Preferências: o que o público escolhe (ajuda a mirar anúncio). */
  preferencias: {
    porRelacao: Array<{ valor: string; n: number }>;
    porEstilo: Array<{ valor: string; n: number }>;
    porOcasiao: Array<{ valor: string; n: number }>;
  };

  vendas: Array<{
    quando: string;
    email: string | null;
    valorBrl: number;
    gateway: string | null;
    musica: string | null;
    origem: string | null;
    status: string;
  }>;

  recentes: Array<{
    nome: string | null;
    relacao: string | null;
    estilo: string | null;
    passo: number | null;
    passoRotulo: string;
    email: string | null;
    musica: string | null;
    status: string | null;
    origem: string | null;
    comprou: boolean;
    quando: string;
  }>;
};

// ── AS TRÊS FATIAS QUE NÃO ESPERAM O PAINEL ─────────────────────
//
// Elas moravam dentro de `Painel` e vinham na mesma resposta. Saíram porque o
// painel só pintava quando a ÚLTIMA delas chegasse, e as três são justamente
// as mais lentas ou as mais dispensáveis:
//
//   - o resumo de e-mail custa 13,6s (medido em 28/08) e só a aba E-mail o lê;
//   - o saldo do provedor é um fetch externo com 5s de timeout, em série;
//   - o comparativo é um SEGUNDO painel inteiro, da janela anterior.
//
// Somadas, eram ~18s de espera pra ver o faturamento do dia. Cada uma agora é
// uma server function própria, e a tela mostra esqueleto no lugar de cada uma
// até ela chegar.

/**
 * O MESMO RECORTE, UM PERÍODO ATRÁS. É o que alimenta a variação ao lado de
 * cada número ("↓ 24%"), no espírito do painel da Shopify.
 *
 * Guarda VALORES, não porcentagens: a conta é feita na tela, onde se sabe
 * qual número é bom subir. Guardar a % aqui obrigaria a decidir o sinal de
 * cada métrica no servidor, e "custo caiu 20%" e "vendas caiu 20%" não são
 * a mesma notícia.
 *
 * `null` quando a janela anterior falhou. A tela some com as setinhas e o
 * resto do painel continua de pé — e é o mesmo desenho de quando ela apenas
 * ainda não chegou, o que é o que torna esta fatia barata de separar.
 */
export type Comparativo = {
  /** A janela comparada, pra tela poder dizer contra o que está comparando. */
  de: string;
  ate: string;
  topo: Painel["topo"];
  /** O card da TV no período anterior, pra setinha. */
  tv?: ResumoTv;
  /** As landings de anúncio no período anterior, pra setinha. */
  lps?: ResumoLp[];
  /** id do degrau -> quantos chegaram nele. */
  funil: Record<string, number>;
  /**
   * A série do período anterior INTEIRO — e é o único número deste bloco que
   * não é cortado na hora de agora.
   *
   * Todo o resto do `comparativo` compara "hoje até agora" com "ontem até
   * esta mesma hora", que é o que faz a setinha ser honesta. No gráfico a
   * régua é outra: a linha tracejada cheia mostra ONDE ONTEM FECHOU, e é isso
   * que transforma o desenho em meta em vez de só placar. A sólida para em
   * agora e a diferença fica à vista, que é o desenho da Shopify.
   */
  serie: PontoSerie[];
};

/**
 * O ECOSSISTEMA DE E-MAIL. Conta PESSOA, não evento: o Resend dispara
 * `opened`/`clicked` a cada reabertura, e taxa por evento cru passa de 100%.
 *
 * Clique PODE ser maior que abertura, e não é bug: quem bloqueia imagem não
 * registra abertura (o pixel não carrega), mas o clique no link registra.
 */
export type ResumoEmails = {
  enviadosLetra: number;
  enviadosSequencia: number;
  entregues: number;
  abriram: number;
  clicaram: number;
  voltaram: number;
  porModelo: Array<{
    modelo: string;
    entregues: number;
    abriram: number;
    clicaram: number;
    voltaram: number;
  }>;
};

/**
 * Crédito restante no kie.ai, e quantas músicas ainda cabem.
 *
 * Em 08/08 o saldo zerou e o pipeline parou por 13 HORAS em silêncio: 38
 * músicas presas em "gerando", 7 delas já pagas, a mais antiga esperando
 * 4h20. Nada falhou de forma visível — o job simplesmente não produzia, e o
 * painel mostrava "gerando" como se fosse normal.
 *
 * NÃO leva janela na chave: é estado de AGORA, não do período. Trocar o
 * recorte de 7 pra 30 dias não muda o saldo, e por isso a tela não refaz esta
 * consulta quando o filtro muda.
 */
export type SaldoKie = {
  creditoKie: number | null;
  musicasQueCabem: number | null;
};

const ROTULOS: Record<string, string> = {
  relacao: "Pra quem é",
  nome: "Nome",
  ocasiao: "Ocasião",
  prova1: "Prova social",
  estilo: "Estilo musical",
  voz: "Voz",
  historia1: "Sobre a pessoa",
  historia2: "Uma memória",
  recado: "Recado",
  contato: "E-mail",
  revisao: "Revisão",
  reveal: "Letra revelada",
};

const pct = (parte: number, total: number) => (total > 0 ? (parte / total) * 100 : 0);

// Os dois nomes de evento que significam "quis pagar" (`checkout_click` e
// `desbloquear_click`) são nomes diferentes porque o botão mudou de lugar no
// funil ao longo do tempo. A pessoa é a mesma, então a contagem é a UNIÃO das
// sessões, nunca a soma. Essa regra mudou de casa: hoje vive dentro de
// `admin_eventos_resumo`, onde os eventos são somados.

// O PostgREST devolve no MÁXIMO 1000 linhas por requisição, em silêncio: sem
// erro, sem aviso, e a fatia que volta nem é previsível. Uma consulta sem
// paginação, num painel, não fica "um pouco desatualizada" — ela MENTE.
//
// Foi exatamente o que aconteceu: com 2.526 eventos no recorte, o painel lia
// 1.000 e mostrava 204 visitantes onde havia 513. E o erro CRESCE com o
// tráfego, ou seja, quanto mais a operação escala, mais errado fica o número
// usado pra decidir.
//
// Toda leitura de série do painel passa por aqui.
type Lead = {
  id: string;
  session_id: string | null;
  /**
   * REMONTADO a partir de quatro campos extraídos no banco, e não o jsonb
   * inteiro. Só tem `nome`, `relacao`, `estilo`, `ocasiao`, `tipo` e `tema` — que é tudo o
   * que o painel lê. A história que a pessoa escreveu NÃO vem, e é ela que
   * fazia esta consulta custar 5 segundos.
   */
  respostas: Record<string, unknown> | null;
  furthest_step: number | null;
  email: string | null;
  attribution: Record<string, unknown> | null;
  created_at: string;
  locale: string | null;
};
type Musica = {
  id: string;
  quiz_response_id: string | null;
  titulo: string | null;
  status: string;
  created_at: string;
  gerada_em: string | null;
  personalizada_em: string | null;
};
type Custo = {
  id: string;
  tipo: string;
  custo_brl: number | null;
  quiz_response_id: string | null;
  created_at: string;
};
type Pedido = {
  id: string;
  quiz_response_id: string | null;
  musica_id: string | null;
  gateway: string | null;
  status: string;
  valor_centavos: number | null;
  /** A taxa do gateway, quando o webhook gravou. Senão, estimada (`taxaDoPedido`). */
  taxa_centavos: number | null;
  email: string | null;
  paid_at: string | null;
  created_at: string;
  /** Só em liberação manual: se entrou grana mesmo. null na venda do gateway. */
  dinheiro_entrou?: boolean | null;
  /** O cupom que baixou o preço (desde 07/10). Todo cupom vem de e-mail, menos o ROLETA10. */
  cupom?: string | null;
  /** 'email' quando a pessoa voltou por link de e-mail (`toque-email.ts`, desde 08/10). */
  veio_de?: string | null;
};

type ArgsPainel = {
  dias?: number;
  de?: string;
  ate?: string;
  funil?: FunilFiltro;
  /** `?vivo=1`: ignora o resumo diário e calcula tudo no banco. Auditoria. */
  vivo?: boolean;
};
type Janela = { inicio: Date; fim: Date; dias: number };

/**
 * O recorte pedido, em instantes.
 *
 * Saiu de dentro do handler porque o COMPARATIVO precisa deslocar a mesma
 * janela sem repetir a regra do fuso — e regra de fuso duplicada é regra que
 * diverge.
 */
function janelaDo(data: ArgsPainel): Janela {
  // O Brasil é UTC-3: um dia "31/07" local vai de 03:00Z de 31/07 até
  // 03:00Z de 01/08. Sem esse deslocamento, o filtro de um dia pegaria as
  // horas erradas e o número não bateria com o que se vê no gateway.
  const OFFSET_BR = 3 * 3600000;
  const inicioDoDiaBr = (yyyymmdd: string) =>
    new Date(new Date(`${yyyymmdd}T00:00:00.000Z`).getTime() + OFFSET_BR);

  if (data.de) {
    const inicio = inicioDoDiaBr(data.de);
    // `ate` é inclusivo: somamos 1 dia pra pegar o dia inteiro.
    const fim = data.ate ? new Date(inicioDoDiaBr(data.ate).getTime() + 86400000) : new Date();
    return {
      inicio,
      fim,
      dias: Math.max(1, Math.round((fim.getTime() - inicio.getTime()) / 86400000)),
    };
  }
  // ── SETE DIAS, E NÃO TRINTA ──────────────────────────────────
  //
  // Era 30. Com `funnel_events` em 883 mil linhas (era 183 mil quando o 30 foi
  // escolhido), a agregação do funil em 30 dias é cancelada pelo banco e o
  // painel inteiro pendurava. Medido em 28/08: 3,3s em 1 dia, 4,7s em 3,
  // 22s em 7, e cancelado em 14.
  //
  // TRÊS, e não sete. Sete foi a primeira tentativa desta noite e estava
  // errada: medi 22s e achei que passava, mas era cache — repetido, dá 34s e
  // o banco cancela. Três dias dá 5,7s com folga.
  //
  // Três dias é curto pra tendência e é o que HÁ. Sete e trinta continuam no
  // seletor, e agora avisam em vez de travar. O que devolve as janelas
  // grandes é a tabela de resumo por dia, que ainda não existe.
  const dias = data.dias && data.dias > 0 ? data.dias : 3;
  return { inicio: new Date(Date.now() - dias * 86400000), fim: new Date(), dias };
}

// ── A SÉRIE DO GRÁFICO ──────────────────────────────────────────
//
// Mora fora de `montarPainel` porque tem DOIS chamadores com necessidades
// opostas: o período pedido (cortado em agora) e o período anterior INTEIRO.

const OFFSET_BR_MS = 3 * 3600000;

/** O instante, deslocado pro fuso do Brasil. Só pra fatiar dia e hora. */
function emBr(t: number): Date {
  return new Date(t - OFFSET_BR_MS);
}

/**
 * Hora quando o recorte é de um dia; dia quando é maior.
 *
 * O corte é em `dias <= 1`, e não em "de === ate", porque o atalho "Hoje" e um
 * intervalo de um dia só escolhido à mão são a mesma pergunta.
 */
export function granularidadeDe(dias: number): "hora" | "dia" {
  return dias <= 1 ? "hora" : "dia";
}

/**
 * Monta os baldes de uma janela e distribui as vendas neles.
 *
 * `ate` corta a série: com ele, os baldes que ainda não aconteceram ficam de
 * fora, e a linha PARA em vez de descer até o chão. Sem ele (o período
 * anterior), a série vai até o fim da janela.
 *
 * Os baldes são fatiados no fuso do BRASIL. O `porDia` antigo fatiava a string
 * ISO em UTC, e por isso uma venda da madrugada caía no dia anterior — erro que
 * ninguém nota até olhar um dia de perto, que é exatamente o que este gráfico
 * passa a permitir.
 */
export function montarSerie(
  vendas: Array<{ quando: number; brl: number }>,
  janela: Janela,
  granularidade: "hora" | "dia",
  ate?: number,
): PontoSerie[] {
  const passo = granularidade === "hora" ? 3600000 : 86400000;
  const limite = Math.min(janela.fim.getTime(), ate ?? Infinity);

  const baldes: PontoSerie[] = [];
  // Teto de segurança: janela absurda não vira série de dez mil pontos.
  for (let t = janela.inicio.getTime(), i = 0; t < limite && i < 400; t += passo, i++) {
    const br = emBr(t);
    baldes.push({
      inicio: new Date(t).toISOString(),
      rotulo:
        granularidade === "hora"
          ? String(br.getUTCHours()).padStart(2, "0")
          : `${String(br.getUTCDate()).padStart(2, "0")}/${String(br.getUTCMonth() + 1).padStart(2, "0")}`,
      receitaBrl: 0,
      vendas: 0,
    });
  }
  if (!baldes.length) return [];

  const inicio = janela.inicio.getTime();
  for (const v of vendas) {
    const i = Math.floor((v.quando - inicio) / passo);
    if (i < 0 || i >= baldes.length) continue;
    baldes[i].receitaBrl += v.brl;
    baldes[i].vendas++;
  }
  return baldes;
}

/**
 * A MESMA JANELA, UM PERÍODO ATRÁS — e cortada na mesma hora do dia.
 *
 * O deslocamento é de DIAS INTEIROS (`dias * 24h`), nunca da duração medida.
 * É o que preserva a hora: "hoje das 00:00 às 14:32" tem que ser comparado com
 * "ontem das 00:00 às 14:32", e não com as 14h32m que antecedem a meia-noite.
 *
 * O CORTE EM `agora` é o que faz a comparação ser honesta. "Hoje" é pedido ao
 * banco como o dia inteiro (o `fim` é amanhã 00:00, no futuro) — dá no mesmo
 * pra contar, porque não existe linha no futuro. Mas se esse `fim` nominal
 * fosse deslocado, o dia de hoje pela metade apareceria comparado com o dia de
 * ontem INTEIRO, e o painel mostraria queda toda manhã, todo dia, por
 * construção. É o erro clássico deste tipo de cartão.
 *
 * Sempre devolve uma janela, inclusive anterior à existência do site: ali ela
 * dá zero, e zero vira "sem base" na tela em vez de uma alta de 100%.
 */
function janelaAnterior(j: Janela): Janela {
  const fimReal = Math.min(j.fim.getTime(), Date.now());
  const deslocamento = j.dias * 86400000;
  return {
    inicio: new Date(j.inicio.getTime() - deslocamento),
    fim: new Date(fimReal - deslocamento),
    dias: j.dias,
  };
}

/**
 * O RESUMO DE EVENTOS DA JANELA, sem agregar `funnel_events` inteiro.
 *
 * Dia fechado vem de `painel_eventos_dia` (o cron `api/painel-resumo.ts`
 * preenche). As pontas da janela, e qualquer dia que ainda não esteja lá,
 * vão ao vivo para `admin_eventos_resumo`, a MESMA função que o cron usa.
 *
 * Tabela inexistente ou ilegível cai no caminho de antes: tudo ao vivo.
 */
async function lerResumoEventos(
  db: ReturnType<typeof supabaseAdmin>,
  { inicio, fim }: { inicio: Date; fim: Date },
  filtro: FunilFiltro,
  sessoesVenda: string[],
  vivo: boolean,
): Promise<{
  resumo: EventosResumo | null;
  erro: string | null;
  doResumo: number;
  faixas: number;
  faltando: number;
}> {
  const plano = fatiarJanela(inicio, fim, Date.now());
  const prontos = new Map<string, EventosResumo>();

  if (!vivo && plano.dias.length) {
    const { data, error } = await db
      .from("painel_eventos_dia")
      .select("dia, resumo")
      .eq("filtro", filtro)
      .in("dia", plano.dias);
    if (error) console.error("[admin] resumo diário ilegível, indo ao vivo:", error.message);
    for (const linha of data ?? []) prontos.set(String(linha.dia), linha.resumo as EventosResumo);
  }

  const { faixas, faltando } = faixasVivas(plano, new Set(prontos.keys()));
  const vivas = await Promise.all(
    faixas.map((f) =>
      db.rpc("admin_eventos_resumo", {
        p_desde: f.inicio.toISOString(),
        p_ate: f.fim.toISOString(),
        p_filtro: filtro,
        p_sessoes_venda: sessoesVenda,
      }),
    ),
  );
  const falha = vivas.find((v) => v.error);
  const contagem = {
    doResumo: prontos.size,
    faixas: faixas.length,
    faltando: vivo ? 0 : faltando.length,
  };
  if (falha?.error) return { resumo: null, erro: falha.error.message, ...contagem };

  return {
    resumo: somarResumos([...prontos.values(), ...vivas.map((v) => v.data as EventosResumo)]),
    erro: null,
    ...contagem,
  };
}

/**
 * O painel de UMA janela.
 *
 * Havia aqui um `opts.enxuto`, que cortava o saldo do kie.ai e o resumo de
 * e-mail pra janela do comparativo não pagar duas vezes por eles. O parâmetro
 * morreu porque os DOIS chamadores passaram a querer o corte: as duas coisas
 * viraram server function própria (`carregarSaldoKie`, `carregarEmails`) e a
 * tela busca cada uma no seu tempo. Um `if` que só tem um lado não é opção,
 * é o comportamento.
 */
async function montarPainel(
  data: ArgsPainel,
  { inicio, fim, dias }: Janela,
  /** Só no comparativo: o dia que a janela anterior corta no meio (ver `corteDoGasto`). */
  corteGasto?: CorteDoGasto,
): Promise<Painel> {
  const t0 = Date.now();
  const db = supabaseAdmin();
  const desde = inicio.toISOString();
  const ateISO = fim.toISOString();
  // As tabelas guardadas por DATA (gasto, métricas do Google) usam o dia de
  // Brasília, nunca o ISO cortado em UTC (`diasDaJanela`).
  const diasData = diasDaJanela(inicio, fim);

  // Cada janela é lida em fatias de um dia, por cursor `(created_at, id)`
  // (`ler-janela.ts`). A ordem de exibição continua reconstruída em JS depois.
  const janela = <T extends { id: string; created_at: string }>(tabela: string, colunas: string) =>
    lerJanela<T>(
      ({ desde: d, ate: a, cursor, limite }) => {
        const base = db.from(tabela).select(colunas).gte("created_at", d).lt("created_at", a);
        const comCursor = cursor ? base.or(filtroCursor(cursor)) : base;
        return comCursor.order("created_at").order("id").limit(limite) as never;
      },
      inicio,
      fim,
    );

  // FUNNEL_EVENTS NÃO ENTRA AQUI, e essa ausência é o conserto.
  //
  // Até 17/08 esta lista tinha uma sexta entrada puxando funnel_events
  // inteiro: 180 mil linhas numa janela de 30 dias, contra 24 mil das
  // outras quatro somadas. Vinham pro Node só pra virar meia dúzia de
  // contadores, e o tempo disso crescia junto com o tráfego até estourar o
  // limite da função na Vercel.
  //
  // Agora essa conta é feita no banco, por `admin_eventos_resumo`, e volta
  // como ~30 linhas de resumo. Chamada mais abaixo, porque ela precisa
  // saber quais sessões compraram, e isso sai de `pedidos`.
  //
  // O RESUMO DE E-MAIL TAMBÉM NÃO ENTRA MAIS AQUI. Ele era disparado neste
  // ponto sem `await`, justamente pra correr junto das leituras abaixo — e
  // ainda assim custava 13,6s, o que fazia dele o mais lento do lote e,
  // portanto, o tempo de parede do painel inteiro. Agora é `carregarEmails`,
  // e a tela só pede quando a aba E-mail está aberta: quem olha faturamento
  // não paga mais por uma taxa de abertura que não pediu.
  const [leadsCru, musicas, custos, pedidos] = await Promise.all([
    // ── SÓ OS QUATRO CAMPOS QUE O PAINEL LÊ ────────────────────
    //
    // Puxava `respostas` INTEIRO, e ali dentro mora a HISTÓRIA que a pessoa
    // escreveu: dois campos de texto livre que são de longe o maior dado do
    // sistema. Vinham por cima do fio a cada abertura do painel, pra alimentar
    // três contadores e uma lista de 40 linhas.
    //
    // Medido em 28/08: 4,9 SEGUNDOS pra 2.143 linhas numa janela de 3 dias.
    // Não é o banco, é o tamanho do que trafega — 2ms por linha só de carregar
    // texto que ninguém lê.
    //
    // O painel usa `relacao`, `estilo`, `ocasiao` (contadores) e `nome` (a
    // lista dos recentes). Mais nada. Então extrai os quatro no banco e
    // remonta o objeto aqui, com a mesma forma de antes.
    janela<Lead>(
      "quiz_responses",
      "id, session_id, furthest_step, email, attribution, locale, created_at," +
        "r_nome:respostas->>nome, r_relacao:respostas->>relacao," +
        "r_estilo:respostas->>estilo, r_ocasiao:respostas->>ocasiao," +
        "r_tipo:respostas->>tipo, r_tema:respostas->>tema",
    ),
    janela<Musica>(
      "musicas",
      "id, quiz_response_id, titulo, status, created_at, gerada_em, personalizada_em",
    ),
    janela<Custo>("custos", "id, tipo, custo_brl, quiz_response_id, created_at"),
    janela<Pedido>(
      "pedidos",
      "id, quiz_response_id, musica_id, gateway, status, valor_centavos, taxa_centavos, email, paid_at, created_at, dinheiro_entrou, cupom, veio_de",
    ),
  ]);
  const msLeituras = Date.now() - t0;

  // ── SEPARAÇÃO DOS DOIS FUNIS ──────────────────────────────────
  //
  // Sem isto o painel soma R$ com US$ e produz um faturamento que não
  // existe em lugar nenhum.
  //
  // De onde sai o idioma de cada linha, em ordem de confiança:
  //
  //   1. `quiz_responses.locale` — gravado no passo 1 do quiz. É a
  //      verdade pra lead, música, custo e pedido (todos referenciam o
  //      quiz_response).
  //   2. O CAMINHO do page_view, pra quem visitou e nunca começou o quiz.
  //      Essa gente não tem linha em quiz_responses, e é justamente o topo
  //      do funil — sem isto, "visitantes" seria sempre o total dos dois.
  //
  // Sessão sem nenhum dos dois (evento antigo, sem path gravado) cai em
  // "pt": todo o histórico é brasileiro, então errar pro lado do português
  // é errar pro lado certo.
  const filtro: FunilFiltro = data.funil ?? "todos";

  const localeDoQuiz = new Map<string, string>();
  for (const l of leadsCru) localeDoQuiz.set(l.id, l.locale === "es" ? "es" : "pt");
  // QUEM PAGOU EM DÓLAR: o funil espanhol (Perfect Pay) e a Ballad inteira
  // (Stripe, `locale = en`). Separado do mapa acima, que decide o FILTRO de
  // funil: a Ballad tem banco próprio, então lá todo lead cai em "pt" no
  // filtro e mesmo assim precisa ser somado como dólar.
  const pagouEmDolar = new Set(
    leadsCru.filter((l) => l.locale === "es" || l.locale === "en").map((l) => l.id),
  );
  const cambio = await cambioDoDia();

  // A regra 2 (idioma pelo caminho do page_view) agora vive dentro de
  // `admin_eventos_resumo`, junto dos eventos que ela filtra. O mapa que
  // existia aqui só servia pra isso.
  const bate = (locale: string | undefined) => filtro === "todos" || (locale ?? "pt") === filtro;
  const quizBate = (qid: string | null) => bate(qid ? localeDoQuiz.get(qid) : undefined);

  // Mais recente primeiro, como a listagem do painel espera.
  //
  // `respostas` é REMONTADO aqui: o banco devolve os quatro campos soltos
  // (`r_nome`, `r_relacao`...) e o resto do arquivo continua lendo
  // `l.respostas.nome` como sempre leu. A troca fica contida nestas linhas.
  const leads = leadsCru
    .filter((l) => bate(l.locale === "es" ? "es" : "pt"))
    .map((l) => {
      const c = l as unknown as Record<string, string | null>;
      return {
        ...l,
        respostas: {
          nome: c.r_nome ?? undefined,
          relacao: c.r_relacao ?? undefined,
          estilo: c.r_estilo ?? undefined,
          ocasiao: c.r_ocasiao ?? undefined,
          tipo: c.r_tipo ?? undefined,
          tema: c.r_tema ?? undefined,
        } as Record<string, unknown>,
      };
    })
    .sort((a, b) => (a.created_at < b.created_at ? 1 : -1));

  const musicasF = musicas.filter((m) => quizBate(m.quiz_response_id));
  const custosF = custos.filter((c) => quizBate(c.quiz_response_id));
  const pedidosF = pedidos.filter((p) => quizBate(p.quiz_response_id));

  // GASTO DE MÍDIA do período, digitado no painel. O recorte é por DIA
  // (a tabela guarda data, não timestamp), então usa o intervalo em datas.
  const { data: gastosCru } = await db
    .from("gastos_ads")
    .select("dia, origem, valor_brl")
    .gte("dia", diasData.de)
    .lte("dia", diasData.ate)
    .order("dia", { ascending: false });
  const gastos = (gastosCru ?? []).map((g) => ({
    dia: String(g.dia),
    origem: String(g.origem),
    brl: Number(g.valor_brl ?? 0),
  }));
  // O gasto NÃO é filtrado por funil: o painel do Google não separa por
  // idioma, e inventar um rateio daria um CPA que parece preciso e não é.
  // Com o filtro em BR ou MX o número fica igual, e isso é honesto.
  //
  // O GOOGLE VEM DA API (02/10): `metricas_campanha`, carregada de hora em
  // hora pelo `puxarMetricasAds`. O manual vale pras outras origens e, pro
  // Google, só no dia sem dado da API (`somarGasto`). Uma linha por campanha
  // por dia passa de mil em 90 dias, então pagina — por CURSOR em
  // (dia, campanha_id), nunca por OFFSET (ver `ler-janela.ts`).
  const googleApi: { dia: string; brl: number }[] = [];
  // O mesmo gasto, somado por CAMPANHA: o cartão por país (`admin-paises.ts`)
  // precisa do de todas, inclusive das que gastaram sem trazer lead.
  const custoPorCampanhaGoogle = new Map<string, number>();
  let cursorMet: { dia: string; campanha_id: string } | null = null;
  for (;;) {
    const baseMet = db
      .from("metricas_campanha")
      .select("dia, campanha_id, custo_brl")
      .gte("dia", diasData.de)
      .lte("dia", diasData.ate);
    type LinhaMet = { dia: string; campanha_id: string; custo_brl: number | null };
    const { data: mets, error: erroMets }: { data: LinhaMet[] | null; error: { message: string } | null } = await (cursorMet
      ? baseMet.or(
          `dia.gt."${cursorMet.dia}",and(dia.eq."${cursorMet.dia}",campanha_id.gt."${cursorMet.campanha_id}")`,
        )
      : baseMet
    )
      .order("dia")
      .order("campanha_id")
      .limit(1000);
    // Falha aqui não derruba o painel: sem a API, fica o que foi lançado.
    if (erroMets) {
      console.error("[admin] metricas_campanha não lida:", erroMets.message);
      break;
    }
    const pagina: LinhaMet[] = mets ?? [];
    for (const m of pagina) {
      const brl = Number(m.custo_brl ?? 0);
      googleApi.push({ dia: String(m.dia), brl });
      const campanha = String(m.campanha_id);
      custoPorCampanhaGoogle.set(campanha, (custoPorCampanhaGoogle.get(campanha) ?? 0) + brl);
    }
    if (pagina.length < 1000) break;
    const ultima: LinhaMet = pagina[pagina.length - 1];
    cursorMet = { dia: String(ultima.dia), campanha_id: String(ultima.campanha_id) };
  }
  // No comparativo, o dia cortado entra só até a mesma hora (`cortarDiaDoGasto`).
  const paraSomar = corteGasto ? cortarDiaDoGasto(gastos, googleApi, corteGasto) : { manuais: gastos, google: googleApi };
  const gasto = somarGasto(paraSomar.manuais, paraSomar.google);
  const gastoAds = gasto.totalBrl;

  // Liberação manual sem dinheiro (cortesia, acesso interno, teste) NÃO é
  // venda. O pedido precisa ficar `pago` pra música chegar no cliente, mas
  // contar isso como faturamento infla o painel: em 12/08 foram R$ 111 de
  // receita que nunca entraram em conta nenhuma. `dinheiro_entrou` é null
  // na venda normal do gateway, e só é `false` quando alguém disse que foi
  // cortesia — por isso a comparação é explícita contra `false`.
  const pagos = pedidosF.filter(ehVenda);
  // Cobrança gerada e não paga: o Pix que a pessoa mandou criar e abandonou.
  // Passou a existir em 10/08, quando o webhook parou de descartar o aviso de
  // "aguardando pagamento" — antes disso esta lista é vazia por falta de
  // registro, não por não ter acontecido.
  const pendentes = pedidosF.filter((p) => p.status === "pendente");
  const gerouCobranca = pagos.length + pendentes.length;

  // ── VENDAS POR CANAL ─────────────────────────────────────────
  // A atribuição mora no quiz, e o quiz de muita venda é de ANTES da janela:
  // quem comprou pela recuperação dias depois, e todo upsell do editor. Sem
  // ler esses quizzes à parte, elas cairiam em "orgânico" por falta de dado.
  const atribuicaoDoQuiz = new Map<string, unknown>(leadsCru.map((l) => [l.id, l.attribution]));
  const faltando = [
    ...new Set(
      pagos
        .map((p) => p.quiz_response_id)
        .filter((q): q is string => !!q && !atribuicaoDoQuiz.has(q)),
    ),
  ];
  for (let i = 0; i < faltando.length; i += 200) {
    const { data: quizzes, error: erroQuizzes } = await db
      .from("quiz_responses")
      .select("id, attribution, locale")
      .in("id", faltando.slice(i, i + 200));
    if (erroQuizzes) {
      console.error("[admin] atribuição das vendas não lida:", erroQuizzes.message);
      break;
    }
    for (const q of quizzes ?? []) {
      atribuicaoDoQuiz.set(String(q.id), q.attribution);
      // A moeda também: o quiz de venda fora da janela (recuperação, compra
      // dias depois) não está em leadsCru, e sem isto o dólar dele era somado
      // como real (01/12: a Ballad de 29/11 mostrava "R$ 157 + US$ 436").
      if (q.locale === "es" || q.locale === "en") pagouEmDolar.add(String(q.id));
    }
  }
  const vendasPorCanal = contarPorCanal(
    pagos.map((p) => ({
      atribuicao: (p.quiz_response_id ? atribuicaoDoQuiz.get(p.quiz_response_id) : null) as
        | Record<string, unknown>
        | null,
      cupom: p.cupom,
      veioDe: p.veio_de,
    })),
  );

  // A MOEDA de cada pedido vem do idioma da venda: o produto brasileiro da
  // Perfect Pay cobra em real, o internacional em dólar. Não há coluna de
  // moeda em `pedidos`, e não precisa haver — o vínculo já existe.
  const valorDe = (p: Pedido) => (p.valor_centavos ?? 0) / 100;
  // Na Ballad TODO pedido é em dólar, até o upsell sem quiz casado.
  const tudoEmDolar = ehBallad();
  const ehEs = (p: Pedido) => tudoEmDolar || pagouEmDolar.has(p.quiz_response_id ?? "");
  /** O valor em real, convertendo dólar pela cotação do dia (`cambio.ts`). */
  const valorEmBrl = (p: Pedido) => valorDe(p) * (ehEs(p) ? cambio : 1);
  const receitaBrl = pagos.filter((p) => !ehEs(p)).reduce((s, p) => s + valorDe(p), 0);
  const receitaUsd = pagos.filter(ehEs).reduce((s, p) => s + valorDe(p), 0);
  // Só pra margem, e com o câmbio na tela: os nossos custos são todos em
  // real (Claude e kie.ai cobram em dólar mas já entram convertidos).
  const receita = receitaBrl + receitaUsd * cambio;
  const custoTotal = custosF.reduce((s, c) => s + Number(c.custo_brl ?? 0), 0);
  // A TAXA DO GATEWAY (02/10), pela mesma regra do Financeiro: a gravada
  // quando existe, a alíquota medida quando não. Na moeda do pedido, então
  // converte junto com o valor.
  let taxaGateway = 0;
  let taxaEstimada = 0;
  for (const p of pagos) {
    const t = taxaDoPedido(p);
    const brl = t.valor * (ehEs(p) ? cambio : 1);
    taxaGateway += brl;
    if (t.estimada) taxaEstimada += brl;
  }

  // "Começou o quiz" vem da LINHA em quiz_responses, não do evento
  // `quiz_started`. Medido: 76 sessões tinham linha e só 52 tinham evento —
  // 27 pessoas somem quando se confia no evento.
  //
  // A razão é estrutural: o evento é best-effort (bloqueador de anúncio,
  // aba fechada antes do envio, rede caindo), enquanto a linha é escrita
  // pela RPC no mesmo caminho que já grava as respostas. Num funil, a fonte
  // tem que ser a mais confiável das duas, senão o primeiro degrau inventa
  // uma desistência que não existiu.
  const quizIniciados = new Set(leads.map((l) => l.session_id ?? l.id)).size;
  const comEmail = leads.filter((l) => l.email).length;

  // ── OS EVENTOS, SOMADOS NO BANCO ─────────────────────────────
  //
  // Uma chamada, ~30 linhas de volta, no lugar das 180 mil que vinham antes.
  // As sessões que compraram vão JUNTO no pedido, porque a regra de o que
  // conta como venda (cortesia não conta) mora aqui em cima e duplicá-la no
  // SQL criaria uma segunda verdade sobre faturamento.
  const sessoesVenda = sessoesQueCompraram(pedidos, leadsCru, filtro);

  const lido = await lerResumoEventos(
    db,
    { inicio, fim },
    filtro,
    sessoesVenda,
    Boolean(data.vivo),
  );
  const msEventos = Date.now() - t0 - msLeituras;

  // ── QUANDO O RESUMO NÃO VEM ──────────────────────────────────
  //
  // (O porquê de não lançar continua o de 27/08: tela pendurada é pior que
  // zeros E pior que erro. O painel abre com o que tem e diz o que falta.)
  const avisos: string[] = [];
  if (lido.erro) {
    console.error("[admin] resumo de eventos falhou:", lido.erro);
    avisos.push(
      `Os números de FUNIL (visitantes, passos, taxas) não carregaram nesta janela ` +
        `de ${dias} dias: a consulta passou do tempo no banco. Faturamento, vendas e ` +
        `campanhas abaixo estão corretos. Escolha um período menor para ver o funil.`,
    );
  } else if (lido.faltando > 0) {
    avisos.push(
      `${lido.faltando} ${lido.faltando === 1 ? "dia" : "dias"} deste período ainda sem ` +
        `resumo diário: o funil desses dias foi calculado ao vivo.`,
    );
  }
  const avisoResumo = avisos.length ? avisos.join(" ") : null;
  const resumo = (lido.resumo ?? {}) as EventosResumo;

  // Visitante único: sessões distintas com page_view. É o denominador honesto
  // do funil (o total de page_view contaria a mesma pessoa várias vezes).
  const visitantes = resumo.visitantes ?? 0;
  const conta = (nome: string) => resumo.contagens?.[nome] ?? 0;

  // QUEM ABRIU O QUIZ, que desde 17/08 não é mais quem começou a responder.
  //
  // A tela de ABERTURA entrou antes da primeira pergunta. Quem cai do
  // anúncio em /criar vê ela primeiro e só vira linha em `quiz_responses`
  // quando clica no botão — de propósito, pra não mexer na numeração de
  // `furthest_step` (ver o comentário no `Quiz.tsx`). O efeito colateral é
  // no PAINEL: sem este degrau, quem desiste na abertura some dentro de
  // "Visitou o site → Começou o quiz" e vira queda do site, não da tela.
  //
  // O `Math.max` é o piso, e cobre o buraco que a união do SQL não alcança:
  // lead SEM session_id entra em `quizIniciados` pelo `?? l.id`, mas não
  // existe pro resumo, que só enxerga sessão. Os dois números são pisos do
  // mesmo conjunto, então o maior é o mais próximo da verdade — e garante
  // que o degrau nunca fique abaixo do de baixo.
  const abriramQuiz = Math.max(resumo.sessoes_abertura ?? 0, quizIniciados);

  // PESSOAS que clicaram em comprar, não CLIQUES.
  //
  // Antes isto era `conta("checkout_click") + conta("desbloquear_click")`, e
  // dava dois erros ao mesmo tempo:
  //   1. Somava evento bruto: quem clicou 41 vezes (aconteceu) virava 41.
  //   2. Somava os dois nomes: a mesma pessoa que clica em desbloquear e
  //      depois em comprar era contada duas vezes.
  // Resultado medido: 86 no painel para 13 pessoas reais — um degrau MAIOR
  // que o de visitantes, num funil onde ele só pode encolher.
  //
  // Todo passo do funil conta gente distinta; este passou a contar também.
  // (Este degrau NÃO é separado por idioma, e nunca foi. Ver o comentário na
  //  migration: manter idêntico foi decisão, não descuido.)
  const cliquesCheckout = resumo.sessoes_checkout ?? 0;

  // Quem chegou na TELA DE OFERTA (existe desde 02/08). Antes dela, o
  // clique em comprar levava direto pro gateway; por isso o degrau fica
  // vazio em qualquer recorte anterior, e não é bug.
  const sessoesOferta = resumo.sessoes_oferta ?? 0;

  // Músicas que realmente vieram do funil. As de EXEMPLO (as da landing, as
  // dos testes) nascem de um quiz_response criado por script, com
  // furthest_step 0 — ninguém respondeu nada. Contá-las fazia "Recebeu a
  // letra" ficar MAIOR que o passo anterior, e um funil que sobe não é
  // funil.
  //
  // A regra exclui só o que é comprovadamente interno: lead conhecido E
  // furthest_step 0. Música cujo lead está fora da janela (a pessoa
  // respondeu ontem, a letra saiu hoje) continua contando.
  const passoDoLead = new Map(leads.map((l) => [l.id, l.furthest_step ?? 0]));
  const doFunil = musicasF.filter((m) => {
    const passo = m.quiz_response_id ? passoDoLead.get(m.quiz_response_id) : undefined;
    return passo === undefined || passo > 0;
  });

  // ── FUNIL COMPLETO: do clique à venda ────────────────────────
  const passosQuiz = QUIZ_FLOW.filter((s) => isQuestion(s) || s.kind === "contact");
  const bruto: Array<{
    id: string;
    rotulo: string;
    alcancaram: number;
    etapa: Painel["funil"][0]["etapa"];
  }> = [
    // O FUNIL COMEÇA EM /criar, E NÃO NO SITE (18/08).
    //
    // O primeiro degrau era "Visitou o site": qualquer sessão com qualquer
    // `page_view`. Só que o `page_view` dispara no `__root`, ou seja, em
    // TODAS as rotas — inclusive as quinze que não são funil: a página
    // presente que o presenteado abre (`/p/<token>`), o editor do comprador,
    // o quadro, o /obrigado, o /dashboard e até o próprio /admin.
    //
    // Medido em 18/08: 1.071 "visitantes" contra 370 que abriram o quiz. Os
    // 701 do vão nunca puderam comprar — a maioria é presenteado abrindo o
    // presente, que é ENTREGA de produto, não topo de funil.
    //
    // E o número PIORAVA COM O SUCESSO: cada música entregue vira uma página
    // presente circulando, e cada abertura dela afundava a conversão geral.
    // Um degrau que se degrada quando a operação vai bem não mede nada.
    //
    // `visitantes` continua existindo pro cartão "Visitantes" e pra tabela
    // de páginas de entrada, que é onde ele significa alguma coisa.
    //
    // Abriu ≠ começou desde 17/08: entre os dois está a tela de abertura.
    // Em recorte anterior a ela os dois degraus dão igual, e isso é o certo
    // — a tela não existia, ninguém podia desistir nela.
    { id: "abertura", rotulo: "Abriu o quiz", alcancaram: abriramQuiz, etapa: "topo" },
    { id: "quiz_started", rotulo: "Começou o quiz", alcancaram: quizIniciados, etapa: "topo" },
    ...passosQuiz.map((s, i) => ({
      id: s.id,
      rotulo: ROTULOS[s.id] ?? s.id,
      alcancaram: leads.filter((l) => (l.furthest_step ?? 0) >= i + 1).length,
      etapa: "quiz" as const,
    })),
    { id: "letra", rotulo: "Recebeu a letra", alcancaram: doFunil.length, etapa: "entrega" },
    {
      id: "musica",
      rotulo: "Música ficou pronta",
      alcancaram: doFunil.filter((m) => m.status === "pronta").length,
      etapa: "entrega",
    },
    // Dois degraus onde antes havia um. "Viu a oferta" x "foi pro
    // checkout" separa quem desiste ao ver o preço de quem desiste no
    // formulário de cartão da Perfect Pay — problemas diferentes, e a
    // solução de um não serve pro outro.
    { id: "oferta", rotulo: "Viu a oferta", alcancaram: sessoesOferta, etapa: "venda" },
    { id: "checkout", rotulo: "Foi pro checkout", alcancaram: cliquesCheckout, etapa: "venda" },
    // O degrau que faltava, e que mudava o diagnóstico inteiro. "6 cliques e
    // 1 venda" parece atrito no formulário; "6 cliques, 3 cobranças geradas
    // e 1 paga" é abandono de Pix — a pessoa decidiu comprar, gerou o QR e
    // não terminou. São problemas diferentes com soluções diferentes, e a
    // gente ficou cego pra este até 10/08 porque o webhook descartava o
    // aviso de "aguardando pagamento".
    //
    // `gerouCobranca` conta pendentes MAIS pagos: quem pagou também gerou.
    // Sem somar, o degrau ficaria menor que o de baixo e o funil pareceria
    // crescer no fim.
    { id: "cobranca", rotulo: "Gerou cobrança", alcancaram: gerouCobranca, etapa: "venda" },
    { id: "venda", rotulo: "PAGOU", alcancaram: pagos.length, etapa: "venda" },
  ];

  const funil = bruto.map((p, i) => {
    const ant = i > 0 ? bruto[i - 1].alcancaram : p.alcancaram;
    const perdidos = Math.max(0, ant - p.alcancaram);
    return {
      ...p,
      conversao: i === 0 ? 100 : pct(p.alcancaram, ant),
      perdidos,
      quedaPct: i === 0 ? 0 : pct(perdidos, ant),
    };
  });

  // ── ATRIBUIÇÃO: de onde vem lead e venda ─────────────────────

  const origemMap = new Map<
    string,
    {
      origem: string;
      campanha: string | null;
      leads: number;
      letras: number;
      vendas: number;
      receitaBrl: number;
    }
  >();
  // QUEM RECEBEU LETRA, num Set montado uma vez. Era uma busca na lista
  // inteira de músicas por lead, aqui e de novo por experimento: leads ×
  // músicas × experimentos comparações, 8 a 38s medidos em 7 dias
  // (02/10/2026), crescendo com o quadrado do período. Mesma conta (lista
  // crua de músicas, sem filtro de funil), agora linear.
  const comMusica = new Set(musicas.map((m) => m.quiz_response_id));
  for (const l of leads) {
    const { origem, campanha } = chaveOrigem(l.attribution);
    const k = `${origem}|${campanha ?? ""}`;
    const v = origemMap.get(k) ?? {
      origem,
      campanha,
      leads: 0,
      letras: 0,
      vendas: 0,
      receitaBrl: 0,
    };
    v.leads++;
    if (comMusica.has(l.id)) v.letras++;
    origemMap.set(k, v);
  }
  const porQuiz = new Map(leads.map((l) => [l.id, l]));
  for (const p of pagos) {
    const l = p.quiz_response_id ? porQuiz.get(p.quiz_response_id) : null;
    const { origem, campanha } = chaveOrigem(l?.attribution);
    const k = `${origem}|${campanha ?? ""}`;
    const v = origemMap.get(k) ?? {
      origem,
      campanha,
      leads: 0,
      letras: 0,
      vendas: 0,
      receitaBrl: 0,
    };
    v.vendas++;
    // CONVERTIDO, ao contrário do cartão de receita: aqui o número serve
    // pra COMPARAR campanhas entre si, e comparar exige unidade única. Uma
    // venda em dólar contada como real faria a campanha mexicana parecer
    // 5x pior do que é.
    v.receitaBrl += valorEmBrl(p);
    origemMap.set(k, v);
  }
  // ── POR PÁGINA DE ENTRADA ────────────────────────────────────
  // Agrupado no banco (a sessão conta UMA vez, na primeira página que ela
  // abriu). A taxa fica aqui porque é divisão, não agregação.
  const porEntrada = (resumo.por_entrada ?? [])
    .map((e) => ({ ...e, conversaoPct: pct(e.vendas, e.visitantes) }))
    .sort((a, b) => b.visitantes - a.visitantes);

  // ── O NOME DA CAMPANHA, no lugar do número ───────────────────
  //
  // `utm_campaign` guarda o ID (`24116713654`), porque é só isso que o Google
  // sabe pôr na URL: não existe `{campaignname}` em ValueTrack. O painel
  // mostrava o número, e ninguém decide nada olhando pra ele.
  //
  // Uma consulta só, com os IDs que apareceram no período. A tabela tem 83
  // linhas hoje, mas o `in` deixa isso continuar barato se um dia forem mil.
  const idsCampanha = [
    ...new Set(
      [...origemMap.values()].map((v) => v.campanha).filter((c): c is string => Boolean(c)),
    ),
  ];
  const nomeCampanha = new Map<string, { nome: string; status: string | null }>();
  if (idsCampanha.length) {
    const { data: nomes } = await db
      .from("campanhas")
      .select("id, nome, status")
      .in("id", idsCampanha);
    for (const c of nomes ?? []) {
      nomeCampanha.set(String(c.id), { nome: String(c.nome), status: c.status ?? null });
    }
  }

  // ── O CUSTO DE CADA CAMPANHA, NO MESMO PERÍODO ────────────────
  //
  // Vem de `metricas_campanha`, carregada do relatório do Google. É o que
  // transforma esta tabela de "faturamento por campanha" em ROAS — e ROAS é o
  // que decide o que matar. R$ 437 de receita é ótimo ou péssimo dependendo
  // de ter custado R$ 200 ou R$ 900, e sem esta consulta a tela não sabia
  // dizer qual dos dois.
  const custoCampanha = new Map<string, { custo: number; cliques: number; impressoes: number }>();
  if (idsCampanha.length) {
    const { data: mets } = await db
      .from("metricas_campanha")
      .select("campanha_id, custo_brl, cliques, impressoes")
      .in("campanha_id", idsCampanha)
      .gte("dia", diasData.de)
      .lte("dia", diasData.ate);
    for (const m of mets ?? []) {
      const k = String(m.campanha_id);
      const a = custoCampanha.get(k) ?? { custo: 0, cliques: 0, impressoes: 0 };
      a.custo += Number(m.custo_brl ?? 0);
      a.cliques += Number(m.cliques ?? 0);
      a.impressoes += Number(m.impressoes ?? 0);
      custoCampanha.set(k, a);
    }
  }

  const porOrigem = [...origemMap.values()]
    .map((v) => {
      const c = v.campanha ? nomeCampanha.get(v.campanha) : undefined;
      const m = v.campanha ? custoCampanha.get(v.campanha) : undefined;
      const custo = m?.custo ?? null;
      return {
        ...v,
        // Nulo quando a campanha é nova e ainda não foi carregada. A tela
        // cai no ID, que é melhor que mostrar vazio.
        campanhaNome: c?.nome ?? null,
        campanhaStatus: c?.status ?? null,
        conversaoPct: pct(v.vendas, v.leads),
        // NULO quando não há relatório carregado pro período, e não zero:
        // custo zero e custo desconhecido são coisas MUITO diferentes numa
        // tela de ROAS, e zero faria toda campanha parecer lucro puro.
        custoBrl: custo,
        cliquesAds: m?.cliques ?? null,
        impressoesAds: m?.impressoes ?? null,
        /** Quanto voltou por real gasto. */
        roas: custo && custo > 0 ? Math.round((v.receitaBrl / custo) * 100) / 100 : null,
        /** Custo por venda NOSSA, não a conversão que o Google conta. */
        cpaBrl: custo && v.vendas > 0 ? Math.round((custo / v.vendas) * 100) / 100 : null,
      };
    })
    .sort((a, b) => b.receitaBrl - a.receitaBrl || b.leads - a.leads);

  // O GOSPEL (`/criar?t=gospel`): mesma leitura do porOrigem, por tema.
  const porTema = porTemaDe(
    leads,
    pagos.map((p) => ({ quiz_response_id: p.quiz_response_id, receitaBrl: valorEmBrl(p) })),
    comMusica,
  );

  // ── O VÍDEO DA TV (10/11) ────────────────────────────────────
  //
  // As VISITAS saem de `page_view` com primeiro toque `utm_source=tv`. Não é
  // o `funnel_events` inteiro vindo pro Node (o que derrubou o painel em
  // 17/08): o filtro roda no banco, fatia por fatia no índice
  // `(event_name, created_at)`, e só voltam as linhas da TV. Falhou, o card
  // mostra "—" nas visitas e o resto do painel segue.
  let sessoesTv: string[] | null = null;
  try {
    const linhas = await lerJanela<{ id: string; created_at: string; session_id: string }>(
      ({ desde: d, ate: a, cursor, limite }) => {
        const base = db
          .from("funnel_events")
          .select("id, created_at, session_id")
          .eq("event_name", "page_view")
          .eq("event_data->attribution->>utm_source", "tv")
          .gte("created_at", d)
          .lt("created_at", a);
        const comCursor = cursor ? base.or(filtroCursor(cursor)) : base;
        return comCursor.order("created_at").order("id").limit(limite) as never;
      },
      inicio,
      fim,
    );
    sessoesTv = linhas.map((l) => l.session_id);
  } catch (err) {
    console.error("[admin] visitas da TV nao lidas:", err);
  }
  const tv = resumoTv({
    sessoesVisita: sessoesTv,
    leads,
    comMusica,
    vendas: pagos.map((p) => ({ quiz_response_id: p.quiz_response_id, receitaBrl: valorEmBrl(p) })),
  });

  // ── AS LANDINGS DE ANÚNCIO (11/11) ───────────────────────────
  //
  // Visitas (`page_view` com o `path` da landing) e cliques no botão (o evento
  // de cada página), filtrados NO BANCO, fatia por fatia, como as visitas da
  // TV. Falhou uma leitura, o cartão dela mostra "—" e o resto segue.
  const vendasPorQuiz = pagos.map((p) => ({ quiz_response_id: p.quiz_response_id, receitaBrl: valorEmBrl(p) }));
  let visitasLp: { session_id: string; path: string | null }[] | null = null;
  try {
    visitasLp = await lerJanela<{ id: string; created_at: string; session_id: string; path: string | null }>(
      ({ desde: d, ate: a, cursor, limite }) => {
        const base = db
          .from("funnel_events")
          .select("id, created_at, session_id, path:event_data->>path")
          .eq("event_name", "page_view")
          .in("event_data->>path", lpsDaMarca().map((l) => l.caminho))
          .gte("created_at", d)
          .lt("created_at", a);
        const comCursor = cursor ? base.or(filtroCursor(cursor)) : base;
        return comCursor.order("created_at").order("id").limit(limite) as never;
      },
      inicio,
      fim,
    );
  } catch (err) {
    console.error("[admin] visitas das landings nao lidas:", err);
  }
  let cliquesLp: { session_id: string; event_name: string }[] | null = null;
  try {
    cliquesLp = await lerJanela<{ id: string; created_at: string; session_id: string; event_name: string }>(
      ({ desde: d, ate: a, cursor, limite }) => {
        const base = db
          .from("funnel_events")
          .select("id, created_at, session_id, event_name")
          .in("event_name", lpsDaMarca().map((l) => l.eventoCta))
          .gte("created_at", d)
          .lt("created_at", a);
        const comCursor = cursor ? base.or(filtroCursor(cursor)) : base;
        return comCursor.order("created_at").order("id").limit(limite) as never;
      },
      inicio,
      fim,
    );
  } catch (err) {
    console.error("[admin] cliques das landings nao lidos:", err);
  }
  const lps = resumoLps({ visitas: visitasLp, cliques: cliquesLp, leads, comMusica, vendas: vendasPorQuiz });

  // ── POR PAÍS (só a Ballad, 13/11) ────────────────────────────
  //
  // Vendas, taxa de conversão e CPA de cada mercado (`admin-paises.ts`).
  //
  // O PAÍS É LIDO À PARTE, e não na janela dos leads lá em cima: a coluna
  // `quiz_responses.pais` nasceu numa migration própria (29/10) e um `select`
  // com coluna que não existe derruba a consulta inteira, e o painel junto.
  // Aqui, se a leitura falhar, só este cartão some. Só as linhas COM país
  // trafegam: quem largou o quiz antes da letra não tem, e é a maioria.
  let paises: ResumoPais[] | null = null;
  let paisesGastoReal = false;
  if (ehBallad()) {
    try {
      // Dispara já, e corre junto das leituras do banco. Nunca lança.
      const lendoGasto = gastoPorPaisDoGoogle(diasData);
      const comPais = await lerJanela<{ id: string; created_at: string; pais: string | null }>(
        ({ desde: d, ate: a, cursor, limite }) => {
          const base = db
            .from("quiz_responses")
            .select("id, created_at, pais")
            .not("pais", "is", null)
            .gte("created_at", d)
            .lt("created_at", a);
          const comCursor = cursor ? base.or(filtroCursor(cursor)) : base;
          return comCursor.order("created_at").order("id").limit(limite) as never;
        },
        inicio,
        fim,
      );
      const paisDoQuiz = new Map<string, string | null>(comPais.map((q) => [q.id, q.pais]));
      // A venda de quiz mais antigo que a janela (recuperação): o país dele.
      const naJanela = new Set(leadsCru.map((l) => l.id));
      const deFora = [
        ...new Set(pagos.map((p) => p.quiz_response_id).filter((q): q is string => !!q && !naJanela.has(q))),
      ];
      for (let i = 0; i < deFora.length; i += 200) {
        const { data: antigos, error: erroAntigos } = await db
          .from("quiz_responses")
          .select("id, pais")
          .in("id", deFora.slice(i, i + 200));
        if (erroAntigos) throw new Error(erroAntigos.message);
        for (const q of antigos ?? []) paisDoQuiz.set(String(q.id), (q as { pais?: string | null }).pais ?? null);
      }
      // O nome das campanhas que gastaram: a reserva de `paisDaCampanha` pra
      // campanha sem lead. Falhou, segue sem nome (o gasto dela cai em "sem país").
      const nomeDaCampanha = new Map<string, string>();
      const comGasto = [...custoPorCampanhaGoogle.entries()].filter(([, c]) => c > 0).map(([id]) => id);
      for (let i = 0; i < comGasto.length; i += 200) {
        const { data: nomes, error: erroNomes } = await db
          .from("campanhas")
          .select("id, nome")
          .in("id", comGasto.slice(i, i + 200));
        if (erroNomes) {
          console.error("[admin] nome das campanhas (por país) não lido:", erroNomes.message);
          break;
        }
        for (const c of nomes ?? []) nomeDaCampanha.set(String(c.id), String(c.nome ?? ""));
      }
      // ── DE QUE PAÍS É CADA UPSELL ──────────────────────────
      //
      // Vídeo e música extra nascem SEM quiz no pedido (senão o webhook da
      // música os entregaria de novo). O dono sai da música, no vídeo, e do
      // e-mail, na extra (que também não leva `musica_id`). O e-mail do quiz
      // está como a pessoa digitou ("Ana@…", o iPhone põe maiúscula), e o do
      // upsell em minúscula: por isso primeiro o pedido da música da mesma
      // pessoa, e só depois o quiz, pelas duas grafias.
      const pagosUpsell = pagos.filter((p) => !p.quiz_response_id);
      const minusculo = (e: string | null | undefined) => String(e ?? "").trim().toLowerCase();
      const quizDaMusica = new Map(musicas.map((m) => [m.id, m.quiz_response_id]));
      const musicasDeFora = [
        ...new Set(pagosUpsell.map((p) => p.musica_id).filter((m): m is string => !!m && !quizDaMusica.has(m))),
      ];
      for (let i = 0; i < musicasDeFora.length; i += 200) {
        const { data: ms, error: erroMs } = await db
          .from("musicas")
          .select("id, quiz_response_id")
          .in("id", musicasDeFora.slice(i, i + 200));
        if (erroMs) throw new Error(erroMs.message);
        for (const m of ms ?? []) quizDaMusica.set(String(m.id), m.quiz_response_id as string | null);
      }
      const quizDoEmail = new Map<string, string>();
      for (const p of pagos) {
        const e = minusculo(p.email);
        if (p.quiz_response_id && e) quizDoEmail.set(e, p.quiz_response_id);
      }
      const emailsSemQuiz = [
        ...new Set(
          pagosUpsell
            .filter((p) => !(p.musica_id && quizDaMusica.get(p.musica_id)))
            .map((p) => minusculo(p.email))
            .filter((e) => e && !quizDoEmail.has(e)),
        ),
      ];
      for (let i = 0; i < emailsSemQuiz.length; i += 100) {
        const lote = emailsSemQuiz.slice(i, i + 100);
        const { data: qs, error: erroQs } = await db
          .from("quiz_responses")
          .select("id, email")
          .in("email", [...lote, ...lote.map((e) => e[0].toUpperCase() + e.slice(1))])
          .not("pais", "is", null)
          .order("created_at");
        if (erroQs) throw new Error(erroQs.message);
        // Em ordem de data: fica o quiz mais novo da pessoa.
        for (const q of qs ?? []) quizDoEmail.set(minusculo(q.email as string), String(q.id));
      }
      const quizDoUpsell = (p: Pedido) =>
        (p.musica_id ? quizDaMusica.get(p.musica_id) : null) ?? quizDoEmail.get(minusculo(p.email)) ?? null;
      // O país e a atribuição desses quizzes, que podem ser de antes da janela.
      const atribuicaoDoUpsell = new Map<string, unknown>(atribuicaoDoQuiz);
      const quizzesQueFaltam = [
        ...new Set(
          pagosUpsell
            .map(quizDoUpsell)
            .filter((q): q is string => !!q && !(paisDoQuiz.has(q) && atribuicaoDoUpsell.has(q))),
        ),
      ];
      for (let i = 0; i < quizzesQueFaltam.length; i += 200) {
        const { data: qs, error: erroQs } = await db
          .from("quiz_responses")
          .select("id, pais, attribution")
          .in("id", quizzesQueFaltam.slice(i, i + 200));
        if (erroQs) throw new Error(erroQs.message);
        for (const q of qs ?? []) {
          paisDoQuiz.set(String(q.id), (q as { pais?: string | null }).pais ?? null);
          atribuicaoDoUpsell.set(String(q.id), q.attribution);
        }
      }
      const gastoPorPais = await lendoGasto;
      paisesGastoReal = gastoPorPais !== null;
      paises = resumoPaises({
        gastoPorPais,
        upsells: pagosUpsell.map((p) => {
          const q = quizDoUpsell(p);
          return {
            pais: q ? (paisDoQuiz.get(q) ?? null) : null,
            receitaBrl: valorDe(p) * cambio,
            canal: canalDaVenda(
              (q ? atribuicaoDoUpsell.get(q) : null) as Record<string, unknown> | null,
              p.cupom,
              p.veio_de,
            ),
          };
        }),
        leads: leads.map((l) => ({ id: l.id, campanha: chaveOrigem(l.attribution).campanha })),
        paisDoQuiz,
        vendas: pagos.map((p) => ({
          quiz_response_id: p.quiz_response_id,
          // Na Ballad TODO pedido é em dólar (o equivalente do que se cobrou).
          // `valorEmBrl` só converte quando o quiz está na janela, e aqui
          // entram vendas de quiz mais antigo.
          receitaBrl: valorDe(p) * cambio,
          canal: canalDaVenda(
            (p.quiz_response_id ? atribuicaoDoQuiz.get(p.quiz_response_id) : null) as Record<string, unknown> | null,
            p.cupom,
            p.veio_de,
          ),
        })),
        custoPorCampanha: custoPorCampanhaGoogle,
        nomeDaCampanha,
      });
    } catch (err) {
      console.error("[admin] resumo por país não lido:", err);
    }
  }

  // ── OS TESTES A/B ────────────────────────────────────────────
  //
  // A variante viaja em `attribution.exp` desde que `carimbarExperimentos`
  // roda no início do quiz, então ela já está em toda linha de lead e em
  // todo pedido (pelo `quiz_response_id`). Só faltava juntar.
  //
  // Um lead SEM `exp` não entra em variante nenhuma, e é o certo: são as
  // pessoas que chegaram antes do experimento subir, ou com o localStorage
  // bloqueado. Contá-las no controle inflaria o controle com gente que
  // nunca foi sorteada.
  const varianteDoLead = (attribution: Record<string, unknown> | null, exp: string) => {
    const e = attribution?.exp;
    if (!e || typeof e !== "object") return null;
    const v = (e as Record<string, unknown>)[exp];
    return typeof v === "string" && v ? v : null;
  };

  // A CONFIGURAÇÃO VEM DO BANCO, não do array em código. Sem isto, uma
  // versão criada pelo painel de testes A/B não teria linha na tabela de
  // resultado — o painel deixaria criar algo que ele mesmo não sabe mostrar.
  // É leitura minúscula (poucas linhas, sem os 180 mil eventos que já
  // estouraram o tempo desta consulta uma vez), então falha não pode
  // derrubar o resto do painel: sem os testes A/B o dono ainda precisa ver
  // faturamento, e por isso o catch degrada pra lista vazia em vez de jogar.
  const { lerConfigFresca, TIMEOUT_PAINEL_MS } = await import("@/lib/experimentos-config.server");
  const configExp = await lerConfigFresca(TIMEOUT_PAINEL_MS).catch((err) => {
    console.error("[admin] config de experimentos nao lida:", err);
    return [] as Awaited<ReturnType<typeof lerConfigFresca>>;
  });

  const porExperimento = configExp
    .map((exp) => {
      type Linha = { leads: number; letras: number; vendas: number; receitaBrl: number };
      const porVariante = new Map<string, Linha>();
      const linha = (v: string) => {
        const atual = porVariante.get(v) ?? { leads: 0, letras: 0, vendas: 0, receitaBrl: 0 };
        porVariante.set(v, atual);
        return atual;
      };

      for (const l of leads) {
        const v = varianteDoLead(l.attribution, exp.id);
        if (!v) continue;
        const linhaV = linha(v);
        linhaV.leads++;
        if (comMusica.has(l.id)) linhaV.letras++;
      }
      for (const pedido of pagos) {
        const l = pedido.quiz_response_id ? porQuiz.get(pedido.quiz_response_id) : null;
        const v = l ? varianteDoLead(l.attribution, exp.id) : null;
        if (!v) continue;
        const linhaV = linha(v);
        linhaV.vendas++;
        linhaV.receitaBrl += valorEmBrl(pedido);
      }

      // A primeira variante da CONFIG é sempre o controle — é ela que decide
      // a leitura "B contra A" de toda a linha `variacaoVsControlePct` abaixo.
      const nomes = exp.variantes.map((v) => v.nome);
      const controleNome = nomes[0];
      const doControle = porVariante.get(controleNome);
      const rplControle = doControle?.leads ? doControle.receitaBrl / doControle.leads : 0;

      const montar = (v: string, ehFora: boolean, aposentada = false) => {
        const d = porVariante.get(v)!;
        const rpl = d.leads ? d.receitaBrl / d.leads : 0;
        return {
          variante: v,
          controle: !ehFora && v === controleNome,
          ehFora,
          aposentada,
          ...d,
          conversaoPct: pct(d.vendas, d.leads),
          receitaPorLeadBrl: rpl,
          // null no próprio controle (não se compara com ele mesmo) e quando
          // o controle não tem lead (rplControle === 0 dividiria por zero e
          // produziria "∞% melhor" — ver o comentário no tipo `Painel`).
          variacaoVsControlePct:
            ehFora || v === controleNome || !rplControle
              ? null
              : ((rpl - rplControle) / rplControle) * 100,
        };
      };

      // OS NOMES APOSENTADOS: carimbaram gente e não estão mais na config.
      // Antes eles eram simplesmente descartados (`nomes.filter(...)` só
      // enxerga o que a config declara hoje), e com isso o histórico do braço
      // sumia da tela no instante em que ele era aposentado — justamente o
      // movimento que a Trava 2 transforma em rotina.
      const aposentados = [...porVariante.keys()]
        .filter((v) => v !== FORA && !nomes.includes(v))
        .sort();

      return {
        id: exp.id,
        // A ORDEM É A DA CONFIGURAÇÃO, não a do resultado: o controle sempre
        // em cima, pra leitura ser sempre "B contra A" — ordenar por receita
        // faria a coluna de referência pular de lugar a cada dia. Depois vêm
        // os aposentados (histórico, não disputa) e, por último e separada,
        // `fora`, que também não é uma versão em disputa.
        variantes: [
          ...nomes.filter((v) => porVariante.has(v)).map((v) => montar(v, false)),
          ...aposentados.map((v) => montar(v, false, true)),
          ...(porVariante.has(FORA) ? [montar(FORA, true)] : []),
        ],
      };
    })
    .filter((e) => e.variantes.length > 0);

  // ── PRODUÇÃO ─────────────────────────────────────────────────
  const porStatus: Record<string, number> = {};
  const tempos: number[] = [];
  const agora = Date.now();
  // O SALDO DO PROVEDOR SAIU DAQUI, pra `carregarSaldoKie`. Era um `fetch`
  // externo com 5s de timeout, escrito no meio de uma função que já tinha
  // terminado de falar com o banco — 5s de tempo morto pendurados no fim do
  // painel, pra preencher um cartão. Fora, ele corre sozinho e o cartão mostra
  // esqueleto enquanto isso.
  let travadas = 0;
  for (const m of musicasF) {
    porStatus[m.status] = (porStatus[m.status] ?? 0) + 1;
    if (m.gerada_em && m.created_at) {
      const s = (new Date(m.gerada_em).getTime() - new Date(m.created_at).getTime()) / 1000;
      if (s > 0 && s < 3600) tempos.push(s);
    }
    // "gerando" há muito tempo = provavelmente travou e ninguém viu.
    if (m.status === "gerando" && agora - new Date(m.created_at).getTime() > 15 * 60000) travadas++;
  }
  tempos.sort((a, b) => a - b);
  const p95 = tempos.length
    ? tempos[Math.min(tempos.length - 1, Math.floor(tempos.length * 0.95))]
    : null;
  const medio = tempos.length ? tempos.reduce((a, b) => a + b, 0) / tempos.length : null;

  // ── CUSTOS x RECEITA por dia ─────────────────────────────────
  const porTipoMap = new Map<string, { brl: number; n: number }>();
  const porDiaMap = new Map<string, { brl: number; receitaBrl: number; vendas: number }>();
  for (const c of custosF) {
    const brl = Number(c.custo_brl ?? 0);
    const t = porTipoMap.get(c.tipo) ?? { brl: 0, n: 0 };
    porTipoMap.set(c.tipo, { brl: t.brl + brl, n: t.n + 1 });
    const dia = String(c.created_at).slice(0, 10);
    const d = porDiaMap.get(dia) ?? { brl: 0, receitaBrl: 0, vendas: 0 };
    d.brl += brl;
    porDiaMap.set(dia, d);
  }
  for (const p of pagos) {
    const dia = String(p.paid_at ?? p.created_at).slice(0, 10);
    const d = porDiaMap.get(dia) ?? { brl: 0, receitaBrl: 0, vendas: 0 };
    // Convertido: esta linha é comparada com o CUSTO do dia (que é sempre
    // em real) pra pintar a margem de vermelho ou verde.
    d.receitaBrl += valorEmBrl(p);
    d.vendas++;
    porDiaMap.set(dia, d);
  }

  // ── PREFERÊNCIAS (o que o público escolhe) ───────────────────
  const contarCampo = (campo: string) => {
    const m = new Map<string, number>();
    for (const l of leads) {
      const v = ((l.respostas ?? {}) as Record<string, string>)[campo];
      if (v) m.set(v, (m.get(v) ?? 0) + 1);
    }
    return [...m.entries()].map(([valor, n]) => ({ valor, n })).sort((a, b) => b.n - a.n);
  };

  const musicaPorId = new Map(musicasF.map((m) => [m.id, m]));
  const quizComprou = new Set(pagos.map((p) => p.quiz_response_id).filter(Boolean));

  // UMA linha por painel, legível nos logs da Vercel. Sem e-mail, sem id, sem
  // valor: só onde foi o tempo. É ela que diz se 90 dias pede o próximo passo.
  console.log(
    `[admin] painel ${dias}d ${filtro}: leituras ${msLeituras}ms · eventos ${msEventos}ms ` +
      `(${lido.doResumo} dias do resumo, ${lido.faixas} faixas ao vivo${data.vivo ? ", vivo=1" : ""}) · total ${Date.now() - t0}ms`,
  );

  return {
    filtro,
    periodoDias: dias,
    aviso: avisoResumo,
    de: inicio.toISOString(),
    ate: fim.toISOString(),
    geradoEm: new Date().toISOString(),

    topo: {
      visitantes,
      quizIniciados,
      leads: comEmail,
      // Mesma base do funil: sem as letras de exemplo/teste.
      letrasGeradas: doFunil.length,
      cliquesCheckout,
      vendas: pagos.length,
      receitaBrl,
      receitaUsd,
      receitaConvertidaBrl: receita,
      cambioUsdBrl: cambio,
      ticketMedioBrl: pagos.length ? receita / pagos.length : 0,
      custoTotalBrl: custoTotal,
      margemBrl: receita - custoTotal,
      taxaAbriuComecou: pct(quizIniciados, abriramQuiz),
      taxaQuizLetra: pct(doFunil.length, quizIniciados),
      taxaLetraCheckout: pct(cliquesCheckout, doFunil.length),
      taxaCheckoutVenda: pct(pagos.length, cliquesCheckout),
      taxaGeral: pct(pagos.length, abriramQuiz),
      custoPorVendaBrl: pagos.length ? custoTotal / pagos.length : 0,
      vendasPorCanal,
      gastoAdsBrl: gastoAds,
      gastoGoogleApiBrl: gasto.googleApiBrl,
      gastoManualBrl: gasto.manualBrl,
      gastoGoogleBrl: gasto.googleBrl,
      cpaBrl: cpaDoCanal(gasto.googleBrl, vendasPorCanal.google),
      gastoTiktokBrl: gasto.tiktokBrl,
      cpaTiktokBrl: cpaDoCanal(gasto.tiktokBrl, vendasPorCanal.tiktok),
      roas: gastoAds > 0 ? receita / gastoAds : 0,
      taxaGatewayBrl: taxaGateway,
      taxaEstimadaBrl: taxaEstimada,
      lucroBrl: receita - taxaGateway - custoTotal - gastoAds,
    },

    funil,
    porExperimento,
    porOrigem,
    porTema,
    tv,
    lps,
    paises,
    paisesGastoReal,
    porEntrada,
    gastos,

    producao: {
      porStatus,
      tempoMedioS: medio,
      tempoP95S: p95,
      falhas: porStatus["falhou"] ?? 0,
      travadas,
    },

    serie: {
      granularidade: granularidadeDe(dias),
      // `Date.now()` corta a série em AGORA: o balde que ainda não aconteceu
      // fica de fora, e a linha para em vez de despencar pro chão. Uma queda
      // desenhada é uma queda lida, mesmo que ela só signifique "ainda são
      // três da tarde".
      pontos: montarSerie(
        pagos
          .map((p) => ({ quando: Date.parse(p.paid_at ?? p.created_at), brl: valorEmBrl(p) }))
          .filter((v) => Number.isFinite(v.quando)),
        { inicio, fim, dias },
        granularidadeDe(dias),
        Date.now(),
      ),
    },

    custos: {
      porTipo: [...porTipoMap.entries()]
        .map(([tipo, v]) => ({ tipo, brl: v.brl, n: v.n }))
        .sort((a, b) => b.brl - a.brl),
      porDia: [...porDiaMap.entries()]
        .map(([dia, v]) => ({ dia, ...v }))
        .sort((a, b) => a.dia.localeCompare(b.dia)),
    },

    qualidade: {
      refacoes: conta("letra_refacao"),
      aprimorou: conta("letra_aprimorada"),
      usouAudio: conta("audio_usado"),
      karaokePlay: conta("karaoke_play") + conta("musica_play"),
      previewFim: conta("preview_limite"),
      presentesMontados: musicasF.filter((m) => m.personalizada_em).length,
    },

    preferencias: {
      porRelacao: contarCampo("relacao"),
      porEstilo: contarCampo("estilo"),
      porOcasiao: contarCampo("ocasiao"),
    },

    vendas: pagos
      .sort((a, b) =>
        String(b.paid_at ?? b.created_at).localeCompare(String(a.paid_at ?? a.created_at)),
      )
      .slice(0, 30)
      .map((p) => {
        const l = p.quiz_response_id ? porQuiz.get(p.quiz_response_id) : null;
        return {
          quando: String(p.paid_at ?? p.created_at),
          email: p.email,
          valorBrl: valorEmBrl(p),
          gateway: p.gateway,
          musica: p.musica_id ? (musicaPorId.get(p.musica_id)?.titulo ?? null) : null,
          origem: l ? chaveOrigem(l.attribution).origem : null,
          status: p.status,
        };
      }),

    recentes: leads.slice(0, 40).map((l) => {
      const r = (l.respostas ?? {}) as Record<string, string>;
      const m = musicas.find((x) => x.quiz_response_id === l.id);
      const idx = (l.furthest_step ?? 0) - 1;
      const passoStep = idx >= 0 && idx < passosQuiz.length ? passosQuiz[idx] : null;
      return {
        nome: r.nome ?? null,
        relacao: r.relacao ?? null,
        estilo: r.estilo ?? null,
        passo: l.furthest_step,
        passoRotulo: passoStep
          ? (ROTULOS[passoStep.id] ?? passoStep.id)
          : l.furthest_step
            ? "Concluiu"
            : "Só abriu",
        email: l.email,
        musica: m?.titulo ?? null,
        status: m?.status ?? null,
        origem: chaveOrigem(l.attribution).origem,
        comprou: quizComprou.has(l.id),
        quando: l.created_at,
      };
    }),
  };
}

/**
 * O PAINEL, COM O PERÍODO ANTERIOR JUNTO.
 *
 * As duas janelas rodam em PARALELO de propósito. O trabalho de banco dobra —
 * não tem como comparar sem ler o período comparado —, mas o tempo de parede
 * fica no mais lento dos dois, não na soma. O painel já morreu uma vez por
 * lentidão (`admin_eventos_resumo`, 17/08); dobrar em série seria pedir de
 * novo.
 *
 * A janela anterior NÃO derruba o painel: se ela falhar, `comparativo` vem
 * `null` e a tela some com as setinhas. Número de ontem é bom de ter; número
 * de hoje é o que não pode faltar.
 */
/**
 * O gasto REAL do Google por campanha e país, lido na hora (`geographic_view`).
 * `metricas_campanha` não guarda país. São poucas linhas (campanha × país, sem o
 * dia) e ~1s; passou de 6s ou falhou, devolve `null` e a tabela por país usa a
 * estimativa pela maioria dos leads. Nunca lança.
 */
async function gastoPorPaisDoGoogle(dias: { de: string; ate: string }): Promise<GastoPorPais | null> {
  try {
    const { consultarGoogleAds, tokenGoogleAds } = await import("../../inngest/lib/google-ads");
    return await Promise.race([
      (async () =>
        somarGastoPorPais(
          await consultarGoogleAds(
            `SELECT campaign.id, geographic_view.country_criterion_id, metrics.cost_micros FROM geographic_view WHERE segments.date BETWEEN '${dias.de}' AND '${dias.ate}' AND metrics.cost_micros > 0`,
            await tokenGoogleAds(),
          ),
        ))(),
      new Promise<null>((ok) => setTimeout(() => ok(null), 6000)),
    ]);
  } catch (err) {
    console.error("[admin] gasto por país não lido do Google:", err);
    return null;
  }
}

/**
 * O DIA QUE A JANELA ANTERIOR CORTA NO MEIO, com o Google gasto até o corte.
 *
 * `undefined` quando a janela anterior termina à meia-noite (intervalo do
 * passado, nada cortado). O gasto por hora vem da API, ao vivo, só desse dia;
 * se a API não responder em 6s, ou a conta não estiver no fuso de Brasília
 * (as tabelas são por dia de Brasília), volta `null` e o Google desse dia entra
 * na fração do dia (`cortarDiaDoGasto`).
 */
async function corteDoGasto(antes: Janela): Promise<CorteDoGasto | undefined> {
  const fimMs = antes.fim.getTime();
  const local = new Date(fimMs - 3 * 3600000); // Brasília, sem horário de verão desde 2019
  const minutoDoDia = local.getUTCHours() * 60 + local.getUTCMinutes();
  if (minutoDoDia === 0) return undefined;
  const dia = diaBr(fimMs - 1);
  let googleAteAgoraBrl: number | null = null;
  try {
    const { consultarGoogleAds, contasGoogleAds, fusoDaConta, tokenGoogleAds } = await import(
      "../../inngest/lib/google-ads"
    );
    const porHora = await Promise.race([
      (async () => {
        const acesso = await tokenGoogleAds();
        // TODAS as contas (a Serenata tem a nova e a suspensa desde 17/10): o dia
        // cortado pode ser de antes da troca. Uma que falhe derruba o corte inteiro
        // (vira a fração do dia), porque soma parcial seria gasto a menos.
        const [fuso, ...porConta] = await Promise.all([
          fusoDaConta(acesso),
          ...contasGoogleAds().map((conta) =>
            consultarGoogleAds(
              `SELECT segments.hour, metrics.cost_micros FROM campaign WHERE segments.date = '${dia}' AND metrics.cost_micros > 0`,
              acesso,
              conta,
            ),
          ),
        ]);
        const linhas = porConta.flat();
        if (fuso !== "America/Sao_Paulo") return null;
        const horas = new Map<number, number>();
        for (const l of linhas) {
          const h = Number((l.segments as { hour?: unknown } | undefined)?.hour);
          const custo = Number((l.metrics as { costMicros?: unknown } | undefined)?.costMicros ?? 0) / 1e6;
          if (Number.isFinite(h)) horas.set(h, (horas.get(h) ?? 0) + custo);
        }
        return [...horas].map(([hora, brl]) => ({ hora, brl }));
      })(),
      new Promise<null>((ok) => setTimeout(() => ok(null), 6000)),
    ]);
    if (porHora) googleAteAgoraBrl = gastoAteOMinuto(porHora, minutoDoDia);
  } catch (err) {
    console.error("[admin] gasto por hora do dia cortado nao lido:", err);
  }
  return { dia, minutoDoDia, googleAteAgoraBrl };
}

/**
 * A JANELA ANTERIOR INTEIRA — sem o corte em `agora`.
 *
 * `janelaAnterior` corta de propósito, e está certa: é o que faz "hoje até
 * agora" ser comparado com "ontem até esta hora" em todo cartão do painel. O
 * gráfico quer o oposto — a linha tracejada precisa mostrar onde ontem FECHOU.
 */
function janelaAnteriorCheia(j: Janela): Janela {
  const d = j.dias * 86400000;
  return {
    inicio: new Date(j.inicio.getTime() - d),
    fim: new Date(j.fim.getTime() - d),
    dias: j.dias,
  };
}

/**
 * A série do período anterior, por uma consulta PRÓPRIA e pequena.
 *
 * Não dá pra reaproveitar o `montarPainel` da janela anterior: ele lê uma
 * janela cortada em agora, e é justamente o corte que o gráfico não quer.
 * Rodar um terceiro painel inteiro só por causa disto sairia caro — a consulta
 * do painel já morreu de lentidão uma vez. Aqui só `pedidos` é lido (algumas
 * centenas de linhas), mais o idioma dos leads envolvidos, que é o que decide
 * a moeda.
 *
 * Nunca lança: gráfico sem comparativo é um gráfico; painel que não abre não é
 * nada.
 */
async function serieAnterior(j: Janela, filtro: FunilFiltro): Promise<PontoSerie[]> {
  try {
    const db = supabaseAdmin();
    const { data: pedidos } = await db
      .from("pedidos")
      .select("quiz_response_id, valor_centavos, paid_at, created_at, status, dinheiro_entrou")
      .gte("created_at", j.inicio.toISOString())
      .lt("created_at", j.fim.toISOString())
      .limit(5000);

    // A MESMA regra de venda do resto do painel: cortesia não é faturamento.
    const pagos = (pedidos ?? []).filter(ehVenda);
    if (!pagos.length) return montarSerie([], j, granularidadeDe(j.dias));

    // O idioma decide a moeda, e ele mora no lead — não em `pedidos`.
    const ids = [...new Set(pagos.map((p) => p.quiz_response_id).filter(Boolean))] as string[];
    const locales = new Map<string, string>();
    // Dólar: o funil espanhol e a Ballad (`en`). A mesma regra do resumo.
    const emDolar = new Set<string>();
    if (ids.length) {
      const { data: leads } = await db.from("quiz_responses").select("id, locale").in("id", ids);
      for (const l of leads ?? []) {
        locales.set(String(l.id), l.locale === "es" ? "es" : "pt");
        if (l.locale === "es" || l.locale === "en") emDolar.add(String(l.id));
      }
    }
    const cambio = await cambioDoDia();

    const vendas = pagos
      .filter(
        (p) => filtro === "todos" || (locales.get(p.quiz_response_id ?? "") ?? "pt") === filtro,
      )
      .map((p) => {
        const dolar = ehBallad() || emDolar.has(p.quiz_response_id ?? "");
        return {
          quando: Date.parse(String(p.paid_at ?? p.created_at)),
          brl: ((p.valor_centavos ?? 0) / 100) * (dolar ? cambio : 1),
        };
      })
      .filter((v) => Number.isFinite(v.quando));

    return montarSerie(vendas, j, granularidadeDe(j.dias));
  } catch (err) {
    console.error("[admin] serie do periodo anterior nao lida:", err);
    return [];
  }
}

/**
 * O NÚCLEO DO PAINEL: faturamento, funil, gráfico, campanhas, vendas.
 *
 * É a única consulta sem a qual não há painel, e por isso é a única que ainda
 * pode mandar a tela pra "não consegui carregar" (ver `decidirEstado` em
 * `admin-estado.ts`). O comparativo, o resumo de e-mail e o saldo do provedor
 * saíram daqui pra três server functions próprias, que a tela busca em
 * paralelo e desenha quando chegarem.
 *
 * O que essa separação vale, com os números medidos em 28/08: o resumo de
 * e-mail custava 13,6s e era o mais lento do lote, ou seja, ELE era o tempo
 * de parede; o saldo do kie.ai somava até 5s em série; e o comparativo é um
 * `montarPainel` inteiro, então o painel esperava pela mais lenta das duas
 * janelas. Nada disso é faturamento, e nada disso precisa chegar junto.
 */
export const carregarPainel = createServerFn({ method: "POST" })
  // `de`/`ate` em "YYYY-MM-DD" (hora local BR) têm prioridade sobre `dias`.
  // Com eles dá pra olhar UM dia específico ou qualquer intervalo.
  .validator((data: ArgsPainel) => data)
  .handler(async ({ data }): Promise<Painel> => {
    // Import dinâmico: mantém node:crypto fora do bundle do cliente.
    const { exigirAdmin } = await import("@/lib/admin-auth.server");
    exigirAdmin();

    return montarPainel(data, janelaDo(data));
  });

/**
 * O MESMO RECORTE, UM PERÍODO ATRÁS — as setinhas de variação e a linha
 * tracejada do gráfico.
 *
 * Continua devolvendo `null` em vez de lançar quando a janela anterior falha,
 * e isso agora é gratuito: a tela já desenha o painel sem comparativo enquanto
 * esta consulta não volta, então "falhou" e "ainda não chegou" caem no mesmo
 * lugar. `Cartao` se cala sem o par de valores e o gráfico recebe `[]`.
 */
export const carregarComparativo = createServerFn({ method: "POST" })
  .validator((data: ArgsPainel) => data)
  .handler(async ({ data }): Promise<Comparativo | null> => {
    const { exigirAdmin } = await import("@/lib/admin-auth.server");
    exigirAdmin();

    const janela = janelaDo(data);
    const antes = janelaAnterior(janela);

    const corte = await corteDoGasto(antes);
    const [anterior, serieDeAntes] = await Promise.all([
      montarPainel(data, antes, corte).catch((err) => {
        console.error("[admin] periodo anterior nao lido:", err);
        return null;
      }),
      // Em paralelo com a outra: o tempo de parede fica na mais lenta, não na
      // soma. As duas leem janelas diferentes e não dependem uma da outra.
      serieAnterior(janelaAnteriorCheia(janela), data.funil ?? "todos"),
    ]);
    if (!anterior) return null;

    return {
      de: antes.inicio.toISOString(),
      ate: antes.fim.toISOString(),
      topo: anterior.topo,
      tv: anterior.tv,
      lps: anterior.lps,
      // Só o alcance de cada degrau. As taxas do funil se recalculam sozinhas
      // a partir daí, e guardar as duas coisas abriria espaço pra elas
      // discordarem.
      funil: Object.fromEntries(anterior.funil.map((f) => [f.id, f.alcancaram])),
      serie: serieDeAntes,
    };
  });

/**
 * O RESUMO DE E-MAIL. 13,6s medidos em 28/08, e só a aba E-mail o lê.
 *
 * A tela pede esta consulta apenas com a aba aberta. Não é economia de
 * enfeite: enquanto ela morava dentro de `carregarPainel`, era a mais lenta do
 * lote — quem abria o painel pra ver quanto entrou no dia esperava por uma
 * taxa de abertura que não tinha pedido.
 *
 * Ela é agregada à parte porque não compartilha NADA com o funil: é por
 * DESTINATÁRIO, não por sessão, e mistura eventos do Resend com os nossos. Por
 * isso saiu inteira, sem deixar pedaço atrás.
 *
 * Falha aqui não derruba o painel — é uma consulta acessória em
 * `decidirEstado`, pela regra de sempre: não saber a taxa de abertura é ruim,
 * não ver o faturamento é pior.
 */
export const carregarEmails = createServerFn({ method: "POST" })
  .validator((data: ArgsPainel) => data)
  .handler(async ({ data }): Promise<ResumoEmails> => {
    const { exigirAdmin } = await import("@/lib/admin-auth.server");
    exigirAdmin();

    const { inicio, fim } = janelaDo(data);
    const db = supabaseAdmin();
    const { data: e, error } = await db.rpc("admin_emails_resumo", {
      p_desde: inicio.toISOString(),
      p_ate: fim.toISOString(),
    });
    if (error) throw new Error(error.message);

    return (
      (e as ResumoEmails | null) ?? {
        enviadosLetra: 0,
        enviadosSequencia: 0,
        entregues: 0,
        abriram: 0,
        clicaram: 0,
        voltaram: 0,
        porModelo: [],
      }
    );
  });

/**
 * O SALDO DO PROVEDOR, e quantas músicas ainda cabem nele.
 *
 * Não recebe janela, de propósito: é estado de AGORA. Trocar o recorte de 7
 * pra 30 dias não muda o saldo do kie.ai, então a tela guarda esta resposta
 * numa chave sem período e não a refaz quando o filtro muda.
 *
 * Era um `fetch` externo de 5s de timeout escrito no fim de `montarPainel`,
 * depois de o banco já ter respondido tudo: 5s de tempo morto pendurados no
 * caminho crítico, pra preencher um cartão. Fora, ele corre sozinho.
 */
export const carregarSaldoKie = createServerFn({ method: "POST" }).handler(
  async (): Promise<SaldoKie> => {
    const { exigirAdmin } = await import("@/lib/admin-auth.server");
    exigirAdmin();

    // Falha não derruba o painel: provedor fora do ar não pode impedir de ver
    // o resto da operação. Devolve `null`, que a tela mostra como ausência
    // explícita em vez de zero — "não sei o saldo" e "o saldo é zero" pedem
    // reações opostas, e zero é justamente o que dispara o alerta.
    let creditoKie: number | null = null;
    try {
      const rs = await fetch("https://api.kie.ai/api/v1/chat/credit", {
        headers: { Authorization: `Bearer ${process.env.KIE_API_KEY ?? ""}` },
        signal: AbortSignal.timeout(5000),
      });
      const j = await rs.json();
      if (typeof j?.data === "number") creditoKie = j.data;
    } catch (err) {
      console.error("[admin] saldo kie.ai não lido:", err);
    }

    return {
      creditoKie,
      musicasQueCabem: creditoKie === null ? null : Math.floor(creditoKie / CREDITO_POR_MUSICA),
    };
  },
);

/**
 * Lança (ou corrige) o gasto de mídia de um dia.
 *
 * Sobrescreve por (dia, origem) de propósito: o Google ajusta o gasto
 * retroativamente, e o número certo é sempre o último. Valor 0 apaga a linha,
 * que é como se desfaz um lançamento errado sem precisar de outra tela.
 */
export const lancarGasto = createServerFn({ method: "POST" })
  .validator((data: { dia: string; origem: string; brl: number }) => data)
  .handler(async ({ data }): Promise<{ ok: boolean }> => {
    const { exigirAdmin } = await import("@/lib/admin-auth.server");
    exigirAdmin();
    const db = supabaseAdmin();

    const dia = String(data.dia).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) return { ok: false };
    const origem = String(data.origem).trim().toLowerCase() || "google";
    const brl = Number(data.brl);
    if (!Number.isFinite(brl) || brl < 0) return { ok: false };

    if (brl === 0) {
      await db.from("gastos_ads").delete().eq("dia", dia).eq("origem", origem);
      return { ok: true };
    }

    const { error } = await db
      .from("gastos_ads")
      .upsert(
        { dia, origem, valor_brl: brl, updated_at: new Date().toISOString() },
        { onConflict: "dia,origem" },
      );
    if (error) {
      console.error("[admin] lancarGasto falhou:", error);
      return { ok: false };
    }
    return { ok: true };
  });

// ── O FINANCEIRO ─────────────────────────────────────────────────
//
// Receita, taxa, IA, mídia e custo fixo num lugar só, e o resultado dividido
// por dois — que é o acerto entre os sócios.
//
// A apuração mora em `financeiro.ts`, não aqui: ela é regra de negócio e
// precisa ser lida sem abrir o painel (o relatório da Woovi usou os mesmos
// números). Este arquivo só a expõe pra tela, com a mesma trava de admin do
// resto.
export const apurarFinanceiro = createServerFn({ method: "POST" }).handler(async () => {
  const { exigirAdmin } = await import("@/lib/admin-auth.server");
  exigirAdmin();
  const { apurar } = await import("@/lib/financeiro");
  return apurar();
});

/**
 * Lança (ou apaga) um custo que nenhuma API conta.
 *
 * Apagar é `valor` zero, igual ao `lancarGasto`: um lançamento errado se
 * desfaz sem precisar de segunda tela. E `id` vazio cria; `id` preenchido
 * substitui, porque corrigir o valor de uma assinatura é mais comum que
 * lançar uma nova.
 */
export const lancarCustoFixo = createServerFn({ method: "POST" })
  .validator(
    (data: {
      id?: string;
      dia: string;
      categoria: string;
      fornecedor: string;
      descricao?: string;
      valor: number;
      recorrente?: boolean;
    }) => data,
  )
  .handler(async ({ data }): Promise<{ ok: boolean; erro?: string }> => {
    const { exigirAdmin } = await import("@/lib/admin-auth.server");
    exigirAdmin();
    const db = supabaseAdmin();

    if (data.id && Number(data.valor) === 0) {
      await db.from("custos_fixos").delete().eq("id", data.id);
      return { ok: true };
    }

    const dia = String(data.dia).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) return { ok: false, erro: "data inválida" };
    const fornecedor = String(data.fornecedor).trim().slice(0, 60);
    if (!fornecedor) return { ok: false, erro: "falta o fornecedor" };
    const valor = Number(data.valor);
    if (!Number.isFinite(valor) || valor < 0) return { ok: false, erro: "valor inválido" };

    const linha = {
      dia,
      categoria: String(data.categoria || "avulso")
        .trim()
        .slice(0, 30),
      fornecedor,
      descricao:
        String(data.descricao ?? "")
          .trim()
          .slice(0, 200) || null,
      valor_brl: valor,
      recorrente: Boolean(data.recorrente),
    };

    const { error } = data.id
      ? await db.from("custos_fixos").update(linha).eq("id", data.id)
      : await db.from("custos_fixos").insert(linha);

    if (error) {
      console.error("[admin] lancarCustoFixo falhou:", error);
      return { ok: false, erro: error.message };
    }
    return { ok: true };
  });

// ── A ABA AUTOMAÇÕES ─────────────────────────────────────────────
//
// Como a financeira, ela NÃO usa `dados`: carrega a própria apuração. O
// `carregarPainel` já é a consulta mais pesada do sistema, e a coorte por
// envio (com last-touch de venda e descadastro) é outra varredura de
// `funnel_events` que não pode pendurar as outras abas.
//
// O período é o MESMO do seletor, pela mesma `janelaDo`: uma régua de 30 dias
// lida em 3 mostra só os primeiros degraus, e isso é o certo — é o que saiu.
export const carregarAutomacoes = createServerFn({ method: "POST" })
  .validator((data: ArgsPainel) => data)
  .handler(async ({ data }) => {
    const { exigirAdmin } = await import("@/lib/admin-auth.server");
    exigirAdmin();
    const { carregarAutomacoes: carregar } = await import("@/lib/automacoes.server");
    return carregar(janelaDo(data));
  });

/** A aba "Criativos": ranking do Google Ads por venda real e por conversão do Google. */
export const carregarAbaCriativos = createServerFn({ method: "POST" })
  .validator((data: ArgsPainel) => data)
  .handler(async ({ data }) => {
    const { exigirAdmin } = await import("@/lib/admin-auth.server");
    exigirAdmin();
    const { carregarCriativos } = await import("@/lib/admin-criativos.server");
    return carregarCriativos(janelaDo(data));
  });

/**
 * O HTML de um e-mail, renderizado no servidor com dados de exemplo.
 *
 * Sai daqui como string e vai pra um iframe `sandbox` no cliente. É o mesmo
 * template que o job chama — não uma cópia — então o preview envelhece junto
 * com a copy, e nunca por conta própria.
 */
export const previewEmail = createServerFn({ method: "POST" })
  .validator((data: { template: string; locale: "pt" | "es" }) => data)
  .handler(async ({ data }) => {
    const { exigirAdmin } = await import("@/lib/admin-auth.server");
    exigirAdmin();
    const { renderizarPreview } = await import("@/lib/automacoes.server");
    return renderizarPreview(
      String(data.template).slice(0, 64),
      data.locale === "es" ? "es" : "pt",
    );
  });
