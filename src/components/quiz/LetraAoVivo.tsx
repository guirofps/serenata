import { useEffect, useRef } from "react";
import type { Locale } from "@/lib/i18n";
import { rotuloSecao } from "@/lib/secoes-letra";

// A LETRA NASCENDO, DENTRO DE UM QUADRO (15/12).
//
// Antes ela crescia solta na página: a tela ia ficando enorme e a pessoa
// precisava rolar atrás do texto, com "[Verse 1]" e "[Short Intro - máx 8s]"
// no meio (o dono: "ficou bem feio e ficou dando scroll gigante"). Agora o
// quadro tem altura fixa e acompanha sozinho o último verso; as seções saem
// como etiqueta, na língua de quem lê. O texto que vai pro gerador não muda.
export function LetraAoVivo({ texto, titulo, locale }: { texto: string; titulo: string; locale: Locale }) {
  const caixa = useRef<HTMLDivElement>(null);

  // Segue o fim enquanto a letra chega, a menos que a pessoa tenha subido pra
  // reler: aí não puxa ela de volta.
  const grudado = useRef(true);
  useEffect(() => {
    const el = caixa.current;
    if (el && grudado.current) el.scrollTop = el.scrollHeight;
  }, [texto]);

  const linhas = texto.split("\n");

  return (
    <div className="w-full max-w-md">
      <p className="mb-3 text-center text-sm text-muted-foreground">{titulo}</p>
      <div className="relative overflow-hidden rounded-3xl border border-border bg-card shadow-lg">
        {/* Degradê no topo: o texto que sobe "some" em vez de ser cortado. */}
        <div className="pointer-events-none absolute inset-x-0 top-0 z-10 h-10 bg-gradient-to-b from-card to-transparent" />
        <div
          ref={caixa}
          onScroll={(e) => {
            const el = e.currentTarget;
            grudado.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
          }}
          className="h-[52vh] max-h-[420px] min-h-[260px] overflow-y-auto px-6 pb-6 pt-8 text-left"
        >
          {linhas.map((l, i) => {
            const ultima = i === linhas.length - 1;
            const secao = /^\s*\[[^\]]*\]?\s*$/.test(l) && l.trim().startsWith("[");
            if (secao) {
              // Seção ainda chegando ("[Ver"): espera fechar pra não piscar
              // um rótulo pela metade.
              if (!l.includes("]")) return null;
              return (
                <p
                  key={i}
                  className="mb-1 mt-5 text-[11px] font-semibold uppercase tracking-widest text-primary first:mt-0"
                >
                  {rotuloSecao(l.trim(), locale)}
                </p>
              );
            }
            if (!l.trim()) return null;
            return (
              <p key={i} className="font-serif text-[17px] leading-relaxed text-foreground">
                {l}
                {ultima && (
                  <span className="ml-0.5 inline-block h-[1.1em] w-[2px] translate-y-[3px] animate-pulse bg-primary align-middle" />
                )}
              </p>
            );
          })}
        </div>
      </div>
    </div>
  );
}
