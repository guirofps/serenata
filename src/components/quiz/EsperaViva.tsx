import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import {
  etapaDaEspera,
  etapasDa,
  legendaDoVideo,
  progressoDaEspera,
  rotulosDaEspera,
  tituloDaEspera,
} from "@/lib/espera-viva";

// O BRAÇO B DO TESTE `espera_viva`: a espera dos refrões com o vídeo de
// reações e uma barra que anda pelo relógio. As regras (e por que a barra
// nunca passa de 90%) moram em `espera-viva.ts`.
//
// O relógio começa quando a tela monta, que é quando a chamada dos refrões
// sai. Com movimento reduzido no sistema, o vídeo NÃO toca sozinho (fica a
// capa, com o botão de tocar) e a barra anda por degraus, sem transição.

// Desde 15/12 os refrões chegam ao vivo (`gerarRefroesStream`): assim que o
// primeiro verso aparece, os dois refrões tomam o lugar do vídeo. O vídeo
// era o que ocupar a espera; com a coisa de verdade na tela, ela ganha.
export function EsperaViva({ nome, refroes, locale }: { nome?: string; refroes?: string[]; locale?: string }) {
  const ETAPAS = etapasDa(locale);
  const R = rotulosDaEspera(locale);
  const [segundos, setSegundos] = useState(0);
  const [reduzido, setReduzido] = useState(false);
  const [tocando, setTocando] = useState(false);
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const inicio = Date.now();
    const id = setInterval(() => setSegundos((Date.now() - inicio) / 1000), 500);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const parado = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    setReduzido(parado);
    if (parado) return;
    const v = video.current;
    if (!v) return;
    // `muted` pela propriedade: o React não garante o atributo, e sem ele o
    // navegador recusa tocar sozinho.
    v.muted = true;
    v.play().then(
      () => setTocando(true),
      () => setTocando(false),
    );
  }, []);

  function alternar() {
    const v = video.current;
    if (!v) return;
    if (v.paused) {
      v.muted = true;
      void v.play().then(
        () => setTocando(true),
        () => setTocando(false),
      );
    } else {
      v.pause();
      setTocando(false);
    }
  }

  const etapa = etapaDaEspera(segundos);
  // Movimento reduzido: a barra pula de frase em frase, sem deslizar.
  const fracao = reduzido ? progressoDaEspera(ETAPAS[etapa].desde) : progressoDaEspera(segundos);

  return (
    <div className="flex w-full flex-col items-center gap-5 py-6 text-center">
      <p className="font-display text-xl font-semibold tracking-tight text-foreground">
        {tituloDaEspera(nome, locale)}
      </p>

      <div className="w-full max-w-sm">
        <div className="h-2 w-full overflow-hidden rounded-full bg-secondary" aria-hidden>
          <div
            className={`h-full rounded-full bg-primary ${reduzido ? "" : "transition-[width] duration-500 ease-linear"}`}
            style={{ width: `${(fracao * 100).toFixed(1)}%` }}
          />
        </div>
        <p className="mt-3 min-h-[3em] text-base text-muted-foreground" aria-live="polite">
          {ETAPAS[etapa].texto}
        </p>
      </div>

      {refroes && refroes.length > 0 ? (
        <div className="flex w-full max-w-md flex-col gap-3 text-left" aria-live="polite">
          {refroes.map((texto, i) => (
            <div key={i} className="rounded-2xl border border-border bg-card p-4 shadow-sm">
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {R.caminhos[i === 0 ? 0 : 1]}
              </p>
              <p className="whitespace-pre-wrap font-serif text-[17px] leading-relaxed text-foreground">
                {texto}
                {i === refroes.length - 1 && (
                  <span className="ml-0.5 inline-block h-[1.1em] w-[2px] translate-y-[3px] animate-pulse bg-primary align-middle" />
                )}
              </p>
            </div>
          ))}
        </div>
      ) : (
        <figure className="w-full max-w-sm">
          <div
            className="relative overflow-hidden rounded-[1.2rem] bg-[var(--noite)] p-1"
            style={{ border: "1px solid oklch(0.78 0.10 82 / 0.35)" }}
          >
            <video
              ref={video}
              src="/video/reacoes.mp4"
              poster="/video/reacoes-poster.jpg"
              muted
              loop
              playsInline
              preload="metadata"
              className="block w-full rounded-[0.95rem]"
              onClick={alternar}
              onPlay={() => setTocando(true)}
              onPause={() => setTocando(false)}
            />
            <button
              type="button"
              onClick={alternar}
              aria-label={tocando ? R.pausar : R.tocar}
              className="absolute bottom-3 right-3 inline-flex h-9 w-9 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm"
            >
              {tocando ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            </button>
          </div>
          <figcaption className="mt-2 text-sm text-muted-foreground">{legendaDoVideo(locale)}</figcaption>
        </figure>
      )}
    </div>
  );
}
