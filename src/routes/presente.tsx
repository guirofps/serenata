import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Pause, Play } from "lucide-react";
import { Logo } from "@/components/marca/Logo";
import { ProvaSocial } from "@/components/landing/ProvaSocial";
import { VitrineVideo } from "@/components/landing/VitrineVideo";
import { Entregavel } from "@/components/landing/Entregavel";
import { BarraCTA } from "@/components/landing/BarraCTA";
import { MARCA, FONTES, TEMA_CLARO } from "@/lib/marca";
import { useProfundidadeRolagem } from "@/lib/rolagem";
import { trackEvent } from "@/lib/track";
import { carimbarExperimentos } from "@/lib/experimentos";
import { AUDIO_EXEMPLOS, VERSAO_CAPAS, exemploPorSlug, type ExemploPt } from "@/lib/exemplos-pt";
import { BRACOS_LP, HEADLINES_LP, SLUGS_EXEMPLO_LP, cssLpHeadline } from "@/lib/lp-presente";
import { carimbarLp } from "@/lib/lp-origem";
import { botaoVaiDireto, buscaDoBotao } from "@/lib/lp-direto";

// A LANDING DE ANÚNCIO (11/11/2026). Desenho e teste da headline em
// `lp-presente.ts`. Pouco texto de propósito: quem chega do anúncio decide em
// segundos, e o que convence é ouvir uma música e ver gente se emocionando.
//
// REVISÃO DO SÓCIO (11/11, mesma tarde), quatro pontos:
//  1. O que sai de graça é a PRÉVIA cantada, não "a letra na hora". A página
//     não fala de cobrança nem de preço: a promessa é ouvir a prévia de graça.
//  2. A gente não vende a música, vende a EXPERIÊNCIA: a página-presente entra
//     na landing (o `Entregavel` da home, com o exemplo vivo pra abrir).
//  3. SEM BOTÃO NO TOPO NEM NO HERÓI. Com o botão ali a pessoa clica antes de
//     ver o que o presente é e chega fria ao quiz, que é o que o `/criar`
//     direto já faz. O primeiro botão é a barra de baixo, que só aparece
//     depois que a headline e o vídeo de reações saíram da tela.
//  4. Promessa na frente: cada bloco diz uma coisa só, na ordem
//     emoção (vídeo) → por que não flor → o que ela recebe → ouvir → como.

const URL = "https://www.serenatagift.com/presente";
const TITULO = "Uma música de presente, com o nome de quem você ama | Serenata";
const DESCRICAO =
  "Flores murcham, chocolate acaba. Uma música feita da história de vocês fica pra sempre, numa página só de quem você ama. Ouça a prévia de graça.";

const EXEMPLOS = SLUGS_EXEMPLO_LP.map((s) => exemploPorSlug(s)).filter((e): e is ExemploPt => Boolean(e));

// O presente de exemplo que a seção da página-presente abre (o do pai, o mesmo da home).
const TOKEN_EXEMPLO = exemploPorSlug("antonio")?.token;

/** A coluna de leitura. A seção da página-presente sai dela e vai de borda a borda. */
const COLUNA = "mx-auto max-w-3xl px-4 sm:px-5";

const COMUNS = [
  { emoji: "🌹", nome: "Flores", fim: "murcham em uma semana" },
  { emoji: "🍫", nome: "Chocolate", fim: "acaba em cinco minutos" },
  { emoji: "🎁", nome: "Presente de loja", fim: "vai parar na gaveta" },
];

const PASSOS = [
  { n: "1", texto: "Você conta a história de vocês, escrevendo ou por áudio." },
  { n: "2", texto: "Em poucos minutos ela vira música, com o nome de quem vai ganhar. Você ouve a prévia de graça." },
  { n: "3", texto: "Quem você ama recebe uma página só dela: a música, a letra acendendo e as fotos de vocês. Por link ou QR Code." },
];

export const Route = createFileRoute("/presente")({
  head: () => ({
    meta: [
      { title: TITULO },
      { name: "description", content: DESCRICAO },
      // Página de anúncio: o conteúdo de busca mora no blog e na home.
      { name: "robots", content: "noindex, follow" },
      { property: "og:title", content: TITULO },
      { property: "og:description", content: DESCRICAO },
      { property: "og:image", content: "https://www.serenatagift.com/og-presente.jpg" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      { rel: "canonical", href: URL },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "" },
      { rel: "stylesheet", href: FONTES.googleFonts },
    ],
  }),
  component: Pagina,
});

// Todo botão que leva ao /criar passa por aqui: carimba a landing e a posição
// do botão na atribuição (`lp-origem.ts`) ANTES do evento, pra o evento, o lead
// e a venda saberem de qual página e de qual botão vieram.
// `direto` (`lp-direto.ts`): este clique abre a primeira pergunta em vez da
// abertura do /criar. Vai no evento pra leitura saber o que o clique fez.
function irProCriar(posicao: string, direto: boolean) {
  carimbarLp("presente", posicao);
  void trackEvent("lp_presente_cta", { posicao, lp: "presente", direto });
}

function BotaoCriar({
  posicao,
  direto,
  texto = "Criar minha música",
}: {
  posicao: string;
  direto: boolean;
  texto?: string;
}) {
  return (
    <Link
      to="/criar"
      search={buscaDoBotao(direto)}
      onClick={() => irProCriar(posicao, direto)}
      className="cta cta-pulse inline-flex items-center gap-2 rounded-full px-8 py-4 text-base font-medium"
    >
      {texto} <ArrowRight className="h-4 w-4" />
    </Link>
  );
}

function Pagina() {
  useProfundidadeRolagem("lp-presente");
  const audioRef = useRef<HTMLAudioElement>(null);
  // A barra de baixo espera ESTE bloco sair da tela: headline + vídeo.
  const heroiRef = useRef<HTMLElement>(null);
  const [tocando, setTocando] = useState<string | null>(null);
  // O botão abre direto a primeira pergunta (`lp-direto.ts`). Nasce `false`
  // (o HTML do servidor) e só depois de montar lê se há letra guardada.
  const [direto, setDireto] = useState(false);

  // O braço da headline vai junto com o lead desde a landing, não só a partir
  // do quiz: quem clica e volta outro dia continua no braço que viu.
  useEffect(() => {
    carimbarExperimentos();
    carimbarLp("presente");
    setDireto(botaoVaiDireto());
  }, []);
  useEffect(() => () => audioRef.current?.pause(), []);

  // UM <audio> pros três: duas músicas tocando juntas é impossível por construção.
  async function alternar(slug: string) {
    const a = audioRef.current;
    if (!a) return;
    if (tocando === slug) {
      a.pause();
      setTocando(null);
      return;
    }
    a.src = `${AUDIO_EXEMPLOS}/${slug}.mp3`;
    try {
      await a.play();
      setTocando(slug);
      void trackEvent("lp_presente_play", { slug });
    } catch (err) {
      console.error("[lp-presente] play falhou:", err);
    }
  }

  return (
    <div className="min-h-screen bg-[var(--papel)] text-[var(--tinta)]" style={TEMA_CLARO}>
      <style dangerouslySetInnerHTML={{ __html: cssLpHeadline() }} />
      <div className="fio-marca fixed inset-x-0 top-0 z-40" aria-hidden />
      <audio ref={audioRef} onEnded={() => setTocando(null)} preload="none" />

      <header className="border-b border-[var(--tinta-fraca)]/30">
        <div className="mx-auto flex max-w-5xl items-center justify-center px-4 py-3 sm:px-5 sm:py-4">
          <Logo tamanho="sm" />
        </div>
      </header>

      <main>
        {/* ── HERÓI: a headline do teste + as reações. Sem botão. ── */}
        <section ref={heroiRef} className={`${COLUNA} pt-8 text-center sm:pt-14`}>
          <p className="uppercase tracking-[0.3em] text-[var(--acento)]" style={{ fontSize: "var(--t-xs)" }}>
            um presente que ninguém mais tem
          </p>
          <h1
            className="mx-auto mt-4 max-w-2xl text-balance"
            style={{ fontFamily: FONTES.display, fontWeight: 500, fontSize: "var(--t-hero)", lineHeight: 1.08 }}
          >
            {BRACOS_LP.map((b) => {
              const h = HEADLINES_LP[b];
              return (
                <span key={b} className={b === "A" ? "lph-A" : `lph-v lph-${b}`}>
                  {h.antes}
                  <span className="texto-ouro">{h.ouro}</span>
                  {h.depois}
                </span>
              );
            })}
          </h1>
          <p className="mx-auto mt-5 max-w-xl text-[var(--tinta-suave)]" style={{ fontSize: "var(--t-lg)", lineHeight: 1.55 }}>
            A história de vocês vira uma música original, entregue numa página só de quem você
            ama, com as fotos e a letra acendendo. A prévia você ouve de graça.
          </p>
          <div className="mt-8 sm:mt-10">
            <VitrineVideo caption="Gente de verdade ouvindo a própria música pela primeira vez" />
          </div>
          <div className="mt-7 flex justify-center">
            <ProvaSocial />
          </div>
        </section>

        {/* ── O PRESENTE COMUM DURA POUCO ─────────────────────── */}
        <section className={`${COLUNA} mt-16 sm:mt-24`}>
          <h2
            className="text-balance text-center"
            style={{ fontFamily: FONTES.display, fontWeight: 500, fontSize: "var(--t-2xl)", lineHeight: 1.15 }}
          >
            Presente comum dura pouco
          </h2>
          <div className="mt-7 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {COMUNS.map((c) => (
              <div
                key={c.nome}
                className="flex items-center gap-4 rounded-[var(--raio-lg)] border border-[var(--tinta-fraca)]/35 bg-white/60 p-4"
              >
                <span className="text-3xl grayscale" aria-hidden>{c.emoji}</span>
                <p style={{ fontSize: "var(--t-base)" }}>
                  <span className="font-medium">{c.nome}</span>{" "}
                  <span className="text-[var(--tinta-suave)]">{c.fim}</span>
                </p>
              </div>
            ))}
            <div className="flex items-center gap-4 rounded-[var(--raio-lg)] border border-[var(--acento)]/50 bg-[var(--acento)]/5 p-4">
              <span className="text-3xl" aria-hidden>🎵</span>
              <p style={{ fontSize: "var(--t-base)" }}>
                <span className="font-medium">Uma música</span>{" "}
                <span className="text-[var(--tinta-suave)]">com o nome dela toca pra sempre</span>
              </p>
            </div>
          </div>
        </section>

        {/* ── O QUE ELA RECEBE: a página-presente (a noite da home) ── */}
        <div className="mt-12 sm:mt-16">
          <Entregavel exemploToken={TOKEN_EXEMPLO} />
        </div>
        <section className={`${COLUNA} text-center`}>
          <BotaoCriar posicao="presente" direto={direto} />
          <p className="mt-3 text-sm text-[var(--tinta-suave)]">A prévia é grátis e fica pronta em poucos minutos.</p>
        </section>

        {/* ── OUÇA: três músicas de verdade ───────────────────── */}
        <section className={`${COLUNA} mt-16 sm:mt-24`}>
          <h2
            className="text-balance text-center"
            style={{ fontFamily: FONTES.display, fontWeight: 500, fontSize: "var(--t-2xl)", lineHeight: 1.15 }}
          >
            Aperte o play
          </h2>
          <p className="mx-auto mt-3 max-w-md text-center text-[var(--tinta-suave)]" style={{ fontSize: "var(--t-base)" }}>
            Músicas feitas a partir da história que alguém contou.
          </p>
          <div className="mt-7 space-y-3">
            {EXEMPLOS.map((ex) => {
              const ativa = tocando === ex.slug;
              return (
                <button
                  key={ex.slug}
                  onClick={() => alternar(ex.slug)}
                  aria-label={ativa ? `Pausar ${ex.titulo}` : `Ouvir ${ex.titulo}`}
                  className={`flex w-full items-center gap-4 rounded-[var(--raio-lg)] border bg-white p-3 text-left transition-colors ${
                    ativa ? "border-[var(--acento)]" : "border-[var(--tinta-fraca)]/40"
                  }`}
                >
                  <span className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl">
                    <img
                      src={`/img/exemplos/${ex.capa}.webp?v=${VERSAO_CAPAS}`}
                      alt=""
                      className="h-full w-full object-cover"
                      loading="lazy"
                    />
                    <span className="absolute inset-0 grid place-items-center bg-black/35 text-white">
                      {ativa ? <Pause className="h-6 w-6" /> : <Play className="h-6 w-6 translate-x-0.5" />}
                    </span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate" style={{ fontFamily: FONTES.display, fontWeight: 500, fontSize: "var(--t-base)" }}>
                      {ex.titulo}
                    </span>
                    <span className="block text-[var(--tinta-suave)]" style={{ fontSize: "var(--t-xs)" }}>
                      {ex.para} · {ex.genero}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
          <p className="mt-3 text-center text-[var(--tinta-suave)]" style={{ fontSize: "var(--t-xs)" }}>
            Trechos de 45 segundos. A música completa tem cerca de 4 minutos.
          </p>
        </section>

        {/* ── COMO FUNCIONA ───────────────────────────────────── */}
        <section className={`${COLUNA} mt-16 sm:mt-24`}>
          <h2
            className="text-balance text-center"
            style={{ fontFamily: FONTES.display, fontWeight: 500, fontSize: "var(--t-2xl)", lineHeight: 1.15 }}
          >
            Fica pronto hoje
          </h2>
          <ol className="mx-auto mt-7 max-w-xl space-y-4">
            {PASSOS.map((p) => (
              <li key={p.n} className="flex items-start gap-4">
                <span
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[var(--acento)]/10 text-[var(--acento)]"
                  style={{ fontFamily: FONTES.display, fontWeight: 600 }}
                >
                  {p.n}
                </span>
                <p className="pt-1.5" style={{ fontSize: "var(--t-base)", lineHeight: 1.5 }}>{p.texto}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* ── CTA FINAL ───────────────────────────────────────── */}
        <section className={`${COLUNA} mt-16 pb-16 text-center sm:mt-24`}>
          <h2
            className="mx-auto max-w-lg text-balance"
            style={{ fontFamily: FONTES.display, fontWeight: 500, fontSize: "var(--t-2xl)", lineHeight: 1.15 }}
          >
            Um presente que vai ser ouvido de novo em todo aniversário
          </h2>
          <div className="mt-6">
            <BotaoCriar posicao="final" direto={direto} />
          </div>
          <p className="mt-4 text-sm text-[var(--tinta-suave)]">Conte a história agora e ouça a prévia de graça.</p>
        </section>
      </main>

      <footer className="border-t border-[var(--tinta-fraca)]/30 pb-28 pt-8 text-center text-[var(--tinta-suave)]" style={{ fontSize: "var(--t-xs)" }}>
        <Link to="/" className="underline underline-offset-4">{MARCA.nome}</Link> ·{" "}
        <Link to="/termos" className="underline underline-offset-4">Termos</Link> ·{" "}
        <Link to="/privacidade" className="underline underline-offset-4">Privacidade</Link>
      </footer>

      <BarraCTA
        alvoRef={heroiRef}
        rotulo="Criar minha música"
        titulo="Uma música com o nome de quem você ama"
        sub="A prévia é grátis"
        busca={buscaDoBotao(direto)}
        aoClicar={() => irProCriar("barra", direto)}
      />
    </div>
  );
}
