import { scriptPularAbertura } from "@/lib/abertura-en";
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  redirect,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { Analytics } from "@vercel/analytics/react";
import {
  scriptExperimentos,
  cssExperimentos,
  scriptConfigGlobal,
  configAtual,
} from "@/lib/experimentos";

import appCss from "../styles.css?url";
import {
  getOrCreateSessionId,
  captureFirstTouchAttribution,
  getDevice,
  getOrAssignVariant,
  stampVariantIntoAttribution,
  carimbarIndicacao,
  capturarUltimoClique,
  sessaoTemLetra,
} from "@/lib/session-context";
import { captureLeadProgress } from "@/lib/lead-capture";
import { trackEvent } from "@/lib/track";
import { PREFIXOS, rotaSensivel } from "@/lib/rotas-sensiveis";
import { GA4_ID, scriptGuardaGa4 } from "@/lib/ga4";
import { TIKTOK_PIXEL_ID, scriptTiktok } from "@/lib/tiktok-pixel";
import { CLARITY_ID, scriptClarity } from "@/lib/clarity";
import { OMNISEND_ID, scriptOmnisend } from "@/lib/omnisend";
import { GOOGLE_ADS_ID, GOOGLE_ADS_ID_BR, scriptConfigGtag } from "@/lib/google-ads";
import { scriptConsentimento } from "@/lib/consentimento-cookies";
import { AvisoCookies } from "@/components/AvisoCookies";
import { LOCALE_PADRAO, localeDaRota, tagIdioma } from "@/lib/i18n";
import { FONTES, MARCA } from "@/lib/marca";
import { ehBallad } from "@/lib/marca-identidade";
import { descobrirPais, scriptCarimbarPais } from "@/lib/pais-acesso";
import { paisAtual } from "@/lib/mercado-es";
import { cssPrecoPorPais } from "@/lib/mercados";
import {
  rotaDeConversao,
  scriptCarregaGtag,
  scriptDepoisDaPagina,
  scriptFontes,
} from "@/lib/carregar-depois";
import { guardarCupomDaUrl } from "@/lib/cupom-url";
import { guardarToqueEmail } from "@/lib/toque-email";
import { useQuizStore } from "@/lib/quiz-store";
import { recarregarSeArquivoVelho } from "@/lib/arquivo-velho";

// ── O QUE NÃO EXISTE NA BALLAD GIFT ───────────────────────────────
//
// O mesmo código serve os dois sites, então as rotas da Serenata também
// existem no domínio da Ballad: a landing de SEO em português, o link de influencer, o quadro e o PIX. Abertas lá, mostrariam
// português (ou espanhol) com a marca americana. Na Ballad elas voltam pra
// home; na Serenata esta lista não faz nada.
//
// O `/es` SAIU desta lista em 09/10: na Ballad ele é o funil dos hispanos dos
// EUA (Stripe em dólar, `tú`), não a home argentina da Serenata. O que decide
// qual espanhol sai é `mercadoEs()`, pela marca.
const SO_DA_SERENATA =
  /^\/(gleysi|presente$|tendencia$|musica-personalizada-para-esposa|indique|meu-quadro|quadro\/|pix\/|oferta\/|credito\/|demo-musica|marca)/;

const NAO_ACHEI_EN = {
  titulo: "Page not found",
  texto: "The page you're looking for doesn't exist or has moved.",
  voltar: "Back to home",
  erroTitulo: "This page didn't load",
  erroTexto: "Something went wrong on our end. Try again or go back home.",
  tentar: "Try again",
};

function NotFoundComponent() {
  const en = LOCALE_PADRAO === "en";
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">
          {en ? NAO_ACHEI_EN.titulo : "Página não encontrada"}
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {en ? NAO_ACHEI_EN.texto : "A página que você procura não existe ou foi movida."}
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            {en ? NAO_ACHEI_EN.voltar : "Voltar ao início"}
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: unknown; reset: () => void }) {
  console.error(error);
  const router = useRouter();
  const en = LOCALE_PADRAO === "en";

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          {en ? NAO_ACHEI_EN.erroTitulo : "Essa página não carregou"}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {en
            ? NAO_ACHEI_EN.erroTexto
            : "Algo deu errado do nosso lado. Tente de novo ou volte para o início."}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            {en ? NAO_ACHEI_EN.tentar : "Tentar de novo"}
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            {en ? NAO_ACHEI_EN.voltar : "Voltar ao início"}
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  beforeLoad: ({ location }) => {
    if (LOCALE_PADRAO === "en" && SO_DA_SERENATA.test(location.pathname)) {
      throw redirect({ to: "/" });
    }
  },
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      // `interactive-widget=resizes-content` EXISTE POR CAUSA DO BOTÃO CONTINUAR.
      //
      // O rodapé do quiz é `sticky bottom-0`, e sticky se ancora no viewport de
      // LAYOUT. O teclado do celular, por padrão (`resizes-visual`), encolhe só
      // o viewport VISUAL — o de layout continua com a altura inteira. Resultado
      // nos passos de digitar (nome, historia1, historia2, recado, contato): a
      // barra fica grudada num rodapé que está ATRÁS do teclado.
      //
      // O sintoma que isso produz é o relatado: "às vezes clico e vai, às vezes
      // preciso clicar 2 ou 3 vezes". O primeiro toque fecha o teclado, o layout
      // se refaz, e só o segundo alcança o botão. É aleatório porque depende de
      // o teclado estar aberto, ou seja, do passo e de onde a pessoa tocou.
      //
      // O que descartou as outras hipóteses: `continuar_bloqueado` (disparado
      // quando o toque CHEGA num botão sem resposta) marcou ZERO numa hora com
      // 18 pessoas finalizando. Toque que chega registra; o que não registra é
      // toque que não chega. E localmente, com clique sintético, os passos
      // avançaram sempre de primeira, inclusive sem espera nenhuma — o que
      // elimina estado atrasado e elimina o `disabled`.
      //
      // Com `resizes-content` o viewport de layout encolhe junto com o teclado
      // e a barra passa a parar em cima dele. Vale no Chrome Android (a maior
      // parte do tráfego BR); o iOS ignora e é medido pelo evento
      // `botao_atras_do_teclado`, no Quiz.
      {
        name: "viewport",
        content: "width=device-width, initial-scale=1, interactive-widget=resizes-content",
      },
      // O título e a descrição de quem não define os seus. Por marca: na Ballad
      // Gift (EUA) a aba do navegador dizia português em toda página sem head.
      ...(LOCALE_PADRAO === "en"
        ? [
            { title: `${MARCA.nome} · A song made from your story` },
            {
              name: "description",
              content:
                "Tell the story of someone you love and get the lyrics to a personalized song in seconds, free.",
            },
          ]
        : [
            { title: "Uma música feita da sua história" },
            {
              name: "description",
              content:
                "Conte a história de alguém querido e receba a letra de uma música personalizada na hora, de graça.",
            },
          ]),
      { property: "og:type", content: "website" },
    ],
    links: [
      // Favicon da marca (coração-ouro na noite, onda sonora vinho). SVG pros
      // navegadores modernos; PNG 32 e apple-touch pro resto e pra tela inicial.
      // A Ballad Gift (EUA) tem os dela em `public/ballad/`.
      ...(MARCA.chave === "ballad"
        ? [
            { rel: "icon", href: "/ballad/favicon-32.png", type: "image/png", sizes: "32x32" },
            { rel: "apple-touch-icon", href: "/ballad/apple-touch-icon.png" },
          ]
        : [
            { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
            { rel: "icon", href: "/favicon-32.png", type: "image/png", sizes: "32x32" },
            { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
          ]),
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "" },
      // A folha da Google Fonts NÃO entra aqui: `<link rel=stylesheet>` no HTML
      // trava a pintura (~0,8s no celular). Ela vem por script no <head>
      // (`scriptFontes`, logo abaixo), que não trava.
      { rel: "stylesheet", href: appCss },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: React.ReactNode }) {
  // ONDE ESTAMOS, pra decidir se o script do Google entra. Ver
  // `rotas-sensiveis.ts`: a URL de `/editar/<token_edicao>` É a autorização, e
  // o gtag manda a URL inteira pro Google em `page_location`.
  //
  // Lido aqui, no servidor, e não num efeito do cliente: quem abre o editor
  // chega DIRETO pelo link do e-mail, então é o primeiro HTML que importa —
  // gating só no cliente chegaria tarde.
  const caminho = useRouterState({ select: (s) => s.location.pathname });
  const podeMedir = !rotaSensivel(caminho);
  // Na página da venda, os pixels carregam na hora (ver `carregar-depois.ts`).
  const imediato = rotaDeConversao(caminho);
  // A config isomórfica: no servidor vem do snapshot em memória (mantido
  // fresco pelo middleware, ver `src/start.ts`); no cliente, do
  // `window.__SRN_CFG__` que o <script> logo abaixo planta — ver o comentário
  // grande em cima de `configAtual()` em `experimentos.ts` pra entender por
  // que os dois lados TÊM que enxergar o mesmo valor aqui. Uma leitura só,
  // reaproveitada nos três lugares abaixo: ler duas vezes arriscaria pegar um
  // `configAtual()` diferente no meio (o snapshot pode trocar entre chamadas,
  // já que o middleware recarrega por trás) e aí o <script> de sorteio e o
  // <style> descreveriam experimentos diferentes.
  const cfgExperimentos = configAtual();
  // O `<html lang>` da Ballad segue a ROTA: `/es` declara `es-US`, o resto
  // `en-US`. É o que o Google usa pra saber em que língua indexar a página e o
  // que o tradutor do Chrome lê antes de oferecer "traduzir". Na Serenata fica
  // como sempre esteve (o padrão do deploy em toda rota), pra nada mudar lá.
  const idiomaDaPagina = ehBallad() ? localeDaRota(caminho) : LOCALE_PADRAO;
  // O PAÍS DO ACESSO NO HTML (Ballad, 29/10). No servidor vem do cabeçalho
  // (`pais-requisicao.server.ts`, ligado em `start.ts`); no navegador, do
  // próprio `<html>` que o servidor mandou, então a hidratação desenha o MESMO
  // espanhol e o mesmo preço que o HTML já mostrava. `data-pais-fonte` diz ao
  // `descobrirPais` que não precisa perguntar de novo. Ver `pais-acesso.ts`.
  const pais = ehBallad() ? paisAtual() : null;
  const paisDoServidor =
    typeof document === "undefined"
      ? !!pais
      : document.documentElement.getAttribute("data-pais-fonte") === "servidor";
  return (
    // `suppressHydrationWarning` é a declaração de que o `<html>` é do
    // CLIENTE, não do servidor.
    //
    // O script de experimentos roda bloqueando, antes da pintura, e carimba
    // `data-exp-preco` e `data-exp-fluxo` na raiz. O servidor não pode
    // carimbá-los (a variante é sorteio por visitante mais localStorage), então
    // toda visita gerava um "tree hydrated but some attributes... didn't
    // match" — seis vezes na mesma página.
    //
    // O aviso sempre foi inofensivo AQUI (o atributo é intencionalmente do
    // cliente, e o CSS tem o `:not([data-exp-...])` como rede). O que não é
    // inofensivo é o console cheio: erro de verdade some no meio do barulho, e
    // foi assim que a queda de 4 horas do `/api/inngest` passou despercebida.
    <html
      lang={tagIdioma(idiomaDaPagina)}
      data-pais={pais ?? undefined}
      data-pais-fonte={paisDoServidor ? "servidor" : undefined}
      suppressHydrationWarning
    >
      <head>
        <HeadContent />
        {/* TESTE A/B — os três <script>/<style> abaixo precisam ser a
            PRIMEIRA coisa do <head>, NESTA ordem. Síncronos e antes de tudo
            porque, se rodassem depois do primeiro pixel, a pessoa veria a
            tela trocar na frente dela. É por isso que estão escritos à mão e
            não importados: um <script src> seria uma ida à rede antes de
            qualquer pintura.
              1. planta `window.__SRN_CFG__` — sem isto, o script de sorteio
                 no cliente não sabe a config viva (e no servidor nem faz
                 falta, mas escrever sempre os três mantém HTML e hidratação
                 no mesmo formato).
              2. sorteia a variante e carimba no <html>.
              3. o CSS que esconde a variante que não saiu. */}
        <script dangerouslySetInnerHTML={{ __html: scriptConfigGlobal(cfgExperimentos) }} />
        <script dangerouslySetInnerHTML={{ __html: scriptExperimentos(cfgExperimentos) }} />
        <style dangerouslySetInnerHTML={{ __html: cssExperimentos(cfgExperimentos) }} />
        {/* O braço B do `abertura_en` (Ballad) pula a abertura ANTES de pintar.
            Precisa vir depois do sorteio, que é quem carimba o <html>. Na
            Serenata o carimbo não existe e ele não faz nada. Ver `abertura-en.ts`. */}
        <script dangerouslySetInnerHTML={{ __html: scriptPularAbertura() }} />
        {/* O preço na moeda do país (`mercados.ts`): o CSS que escolhe a
            moeda pelo `data-pais`, e a rede do carimbo pra quando o servidor
            não soube o país (`pais-acesso.ts`). Só na Ballad. */}
        {ehBallad() && <style dangerouslySetInnerHTML={{ __html: cssPrecoPorPais() }} />}
        {ehBallad() && <script dangerouslySetInnerHTML={{ __html: scriptCarimbarPais() }} />}
        {/* Na Espanha, Google e TikTok esperam o "sim" do aviso de cookies. Depois
            do carimbo do país e antes de qualquer pixel. Ver `consentimento-cookies.ts`. */}
        {ehBallad() && <script dangerouslySetInnerHTML={{ __html: scriptConsentimento() }} />}
        {/* Depois dos três do teste A/B: a porta dos scripts que esperam a
            página carregar (gtag e TikTok, mais abaixo) e a fonte sem travar a
            pintura. Ver `carregar-depois.ts`. */}
        <script dangerouslySetInnerHTML={{ __html: scriptDepoisDaPagina() }} />
        <script dangerouslySetInnerHTML={{ __html: scriptFontes(FONTES.googleFonts) }} />
        {/* Em rota sensível o referrer sai SÓ com a origem. Sem isto, a
            navegação de `/p/<token>` ou `/pix/<ref>` pra uma página medida
            entregaria o token ao gtag em `page_referrer` — o vazamento que já
            foi medido em produção no `/credito`. Política padrão do site:
            `strict-origin-when-cross-origin` (vercel.json). */}
        {!podeMedir && <meta name="referrer" content="strict-origin" />}
      </head>
      <body className="bg-background text-foreground">
        {children}
        {/* Google Ads: sem esta tag o algoritmo não sabe quais cliques viraram
            venda e não consegue otimizar a campanha. A conversão em si dispara
            na /obrigado (src/lib/google-ads.ts).

            FORA das rotas sensíveis (`rotas-sensiveis.ts`). A /obrigado, que é
            onde a conversão acontece, não está na lista — o funil de medição
            continua inteiro. */}
        {/* O id é da MARCA (`google-ads.ts`): a Ballad Gift nunca carrega a
            conta da Serenata, e sem o id dela não carrega tag nenhuma. */}
        {podeMedir && GOOGLE_ADS_ID && (
          <>
            {/* A trava do GA4 em rota sensível. O script inline executa
                durante o parse do HTML, ANTES da hidratação: quando o SPA faz a
                primeira navegação, a trava já envolve o pushState e liga
                `ga-disable-<id>` antes de a URL mudar. A ordem em relação ao
                gtag não importa e nem é controlável (o React 19 iça o
                `<script async>` pro <head>). Ver `scriptGuardaGa4` em `ga4.ts`. */}
            {GA4_ID && (
              <script dangerouslySetInnerHTML={{ __html: scriptGuardaGa4(GA4_ID, PREFIXOS) }} />
            )}
            {/* O arquivo de googletagmanager.com/gtag/js espera a página
                (exceto na /obrigado); a fila `gtag()` logo abaixo nasce na hora. */}
            <script
              dangerouslySetInnerHTML={{
                __html: scriptCarregaGtag(GOOGLE_ADS_ID, imediato, GOOGLE_ADS_ID_BR),
              }}
            />
            <script
              dangerouslySetInnerHTML={{
                __html: scriptConfigGtag(GOOGLE_ADS_ID, GA4_ID, GOOGLE_ADS_ID_BR),
              }}
            />
          </>
        )}
        {/* TikTok Ads, mesma régua do gtag: fora das rotas sensíveis, e a
            /obrigado de fora da lista pra a conversão poder disparar lá.

            Só entra quando `VITE_TIKTOK_PIXEL_ID` existe. A conta foi comprada
            pra testar, e sem o id o módulo inteiro é no-op: nada carrega, nada
            quebra, e no dia em que o id for configurado começa a medir sem
            precisar de deploy de código. Ver `tiktok-pixel.ts`. */}
        {podeMedir && TIKTOK_PIXEL_ID && (
          <script dangerouslySetInnerHTML={{ __html: scriptTiktok(TIKTOK_PIXEL_ID, imediato) }} />
        )}
        {/* Microsoft Clarity (mapa de calor e gravação), só na Serenata e
            fora das rotas sensíveis. Ele grava a TELA, então o próprio script
            para de gravar quando o SPA navega pra uma rota sensível. Ver
            `clarity.ts`. */}
        {podeMedir && CLARITY_ID && (
          <script
            dangerouslySetInnerHTML={{ __html: scriptClarity(CLARITY_ID, PREFIXOS, imediato) }}
          />
        )}
        {/* Omnisend: só campanha de marketing (as réguas seguem no Resend), só
            na Serenata e fora das rotas sensíveis. Ver `omnisend.ts`. */}
        {podeMedir && OMNISEND_ID && (
          <script dangerouslySetInnerHTML={{ __html: scriptOmnisend(OMNISEND_ID, imediato) }} />
        )}
        <Scripts />
      </body>
    </html>
  );
}

// A UTMIFY SAIU (16/10, dono: "não usamos mais utmify"). Desde 12/09 ela não
// recebia nenhuma venda brasileira (só a Woovi e a Perfect Pay avisavam) e o
// script seguia carregando em toda página. O `checkout.ts` ainda lê as chaves
// que ela deixava no navegador, como fonte extra de UTM: sem ela, fica a URL e
// o `mp_attribution`, que sempre foram as primeiras.

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    // Inicializa o contexto de sessão: sessionId, atribuição first-touch,
    // bucket de device. Capturado uma vez no primeiro mount, persiste entre rotas.
    getOrCreateSessionId();
    captureFirstTouchAttribution();
    // O último clique de anúncio, fora da trava do first-touch (16/10). Quem
    // volta por um anúncio novo com a letra já escrita normalmente vai direto
    // pra oferta, sem passar por nenhum passo que grave o lead: o clique novo
    // ficaria só no navegador e o checkout (que lê a atribuição do BANCO)
    // nunca o veria. Então leva pro banco agora, pela mesma RPC do quiz.
    // `respostas: {}` e passos nulos não mexem em nada da linha (a RPC mantém
    // o que existe); só a atribuição é trocada, como em toda captura.
    if (capturarUltimoClique() && sessaoTemLetra()) {
      void captureLeadProgress({ respostas: {} });
    }
    // Depois da atribuição (que lê as UTMs da mesma URL), antes do page_view.
    guardarCupomDaUrl((c) => useQuizStore.getState().setCupom(c));
    // Voltou por link de e-mail: o checkout marca o pedido (`toque-email.ts`).
    guardarToqueEmail();
    getDevice();
    // A/B: resolve a variante sticky e carimba em mp_attribution ANTES do
    // primeiro page_view, para todo funnel_event carregar attribution.variant.
    const variant = getOrAssignVariant();
    stampVariantIntoAttribution(variant);
    // O `?ref=` do link de indicação. Antes do page_view, pelo mesmo motivo
    // da variante: todo evento já sai sabendo que ela veio por convite.
    const convite = carimbarIndicacao();
    trackEvent("page_view", { is_landing: true });
    // O CLIQUE NO CONVITE, contado uma vez por chegada com `?ref=` na URL.
    //
    // Sem dedupe de propósito: `trackEventOnce` guardaria a marca no mesmo
    // navegador que já ignora o segundo clique, e o painel voltaria a medir
    // "pessoas" achando que mede cliques. Quem deduplica é a consulta.
    //
    // Nome novo, fora dos doze que `admin_eventos_resumo` filtra: não entra em
    // nenhuma conta do painel de funil, só na aba de indicações.
    if (convite) trackEvent("convite_clique", { ref: convite });
    // O preço em peso no México (`pais-acesso.ts`): o caixa decide pelo país do
    // acesso, a tela pergunta a mesma coisa ao servidor.
    if (ehBallad()) void descobrirPais();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Página aberta antes de uma publicação pedindo arquivo que já não existe
  // (o caixa do Stripe, a oferta): recarrega uma vez (`arquivo-velho.ts`).
  React.useEffect(() => recarregarSeArquivoVelho(), []);

  const router = useRouter();
  React.useEffect(() => {
    const unsubscribe = router.subscribe("onResolved", ({ toLocation }) => {
      trackEvent("page_view", { path: toLocation.pathname });
    });
    return () => unsubscribe();
  }, [router]);

  return (
    <QueryClientProvider client={queryClient}>
      <Outlet />
      {ehBallad() && <AvisoCookies />}
      <Analytics />
    </QueryClientProvider>
  );
}
