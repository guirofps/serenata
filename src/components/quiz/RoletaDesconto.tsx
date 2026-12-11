import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { trackEvent } from "@/lib/track";
import { FATIAS, GIROS, GRAUS_POR_FATIA, MAX_GIROS, PORCENTO_FINAL, rotacaoDoGiro, type TextosRoleta } from "@/lib/roleta";
import { usePausarVideosAtras, useVoltarFechaAFolha } from "@/lib/folha-pagamento";

// A RODA DO TESTE `roleta_checkout`. As regras, e o que a copy não pode dizer,
// estão em `roleta.ts`. Desenhada em SVG: sem imagem pra baixar numa tela em que
// a pessoa está com o dedo no pagar.

const DURACAO_MS = 2200;
// Vinho, ouro, vinho escuro e terracota: as cores da marca, uma por desconto.
const COR: Record<number, string> = { 3: "#b5566a", 5: "#8f3347", 7: "#c08a3e", 10: "#5e1a2c" };

/** Uma fatia com a ponta no centro, centrada no topo (raio 100). */
const meia = ((GRAUS_POR_FATIA / 2) * Math.PI) / 180;
const FATIA = `M0 0 L${(-100 * Math.sin(meia)).toFixed(3)} ${(-100 * Math.cos(meia)).toFixed(3)} A100 100 0 0 1 ${(100 * Math.sin(meia)).toFixed(3)} ${(-100 * Math.cos(meia)).toFixed(3)} Z`;

/**
 * Sem folha por baixo (Ballad), é a roleta que segura o voltar do celular e
 * pausa os vídeos da oferta. Na Serenata quem faz isso é a folha do PIX.
 */
function FazDeFolha({ aoVoltar }: { aoVoltar: () => void }) {
  usePausarVideosAtras();
  useVoltarFechaAFolha(aoVoltar);
  return null;
}

export function RoletaDesconto({
  textos: T,
  aoVoltar,
  girosIniciais,
  precoCheio,
  precoComDesconto,
  aoGirar,
  aoAplicar,
  aoDispensar,
}: {
  textos: TextosRoleta;
  /** Só quando não há folha por baixo: o voltar do celular. */
  aoVoltar?: () => void;
  /** Quantos ela já girou nesta aba (recarregou no meio). */
  girosIniciais: number;
  precoCheio: ReactNode;
  precoComDesconto: ReactNode;
  /** Um giro terminou: guarda na aba. */
  aoGirar: (feitos: number) => void;
  aoAplicar: () => void;
  aoDispensar: (feitos: number) => void;
}) {
  const [feitos, setFeitos] = useState(girosIniciais);
  const [girando, setGirando] = useState(false);
  // Parada entre duas fatias antes do 1º giro: nascer no 10% parecia já ganho.
  const [rotacao, setRotacao] = useState(() =>
    girosIniciais > 0 ? rotacaoDoGiro(girosIniciais - 1, 0) : -GRAUS_POR_FATIA / 2,
  );
  const relogio = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (relogio.current && clearTimeout(relogio.current)), []);

  const restam = MAX_GIROS - feitos;
  const acabou = restam <= 0;
  const atual = feitos > 0 ? GIROS[feitos - 1] : 0;

  function girar() {
    if (girando || acabou) return;
    setGirando(true);
    setRotacao((r) => rotacaoDoGiro(feitos, r));
    const parado = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    // Relógio e não `transitionend`: com a animação desligada no sistema o
    // evento nunca vem, e o botão ficaria travado.
    relogio.current = setTimeout(
      () => {
        const n = feitos + 1;
        setFeitos(n);
        setGirando(false);
        aoGirar(n);
        trackEvent("roleta_girou", { giro: n, porcento: GIROS[n - 1] });
      },
      parado ? 150 : DURACAO_MS,
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="roleta-titulo"
      className="fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-foreground/60 px-5 py-6 backdrop-blur-[3px]"
    >
      {aoVoltar && <FazDeFolha aoVoltar={aoVoltar} />}
      <div className="w-full max-w-sm rounded-3xl border border-primary/10 bg-background px-5 pb-5 pt-6 text-center shadow-2xl">
        <h2 id="roleta-titulo" className="text-xl font-bold leading-tight">
          {acabou ? T.tituloFim : T.titulo}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {acabou ? T.subFim : T.sub}
        </p>

        <div className="relative mx-auto mt-5 aspect-square w-[min(68vw,15rem,38vh)]">
          <div className="absolute left-1/2 top-[-10px] z-10 h-0 w-0 -translate-x-1/2 border-x-[13px] border-t-[22px] border-x-transparent border-t-foreground drop-shadow" />
          <svg viewBox="-108 -108 216 216" aria-hidden className="h-full w-full">
            <circle r="106" fill="#2d1016" />
            <g
              style={{
                transform: `rotate(${rotacao}deg)`,
                transformOrigin: "0 0",
                transition: girando ? `transform ${DURACAO_MS}ms cubic-bezier(0.15, 0.75, 0.2, 1)` : "none",
              }}
              className="motion-reduce:!transition-none"
            >
              {FATIAS.map((p, i) => (
                <g key={i} transform={`rotate(${i * GRAUS_POR_FATIA})`}>
                  <path d={FATIA} fill={COR[p]} stroke="#fbf4ea" strokeWidth="1.5" />
                  <text
                    y="-66"
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fill="#fffaf2"
                    fontSize={p === PORCENTO_FINAL ? 24 : 19}
                    fontWeight="700"
                  >
                    {p}%
                  </text>
                </g>
              ))}
            </g>
            <circle r="17" fill="#fffaf2" stroke="#2d1016" strokeWidth="4" />
            <circle r="5" fill="#b5566a" />
          </svg>
        </div>

        <div aria-live="polite" className="mt-4 min-h-[3.25rem]">
          {girando ? (
            <p className="text-base font-semibold">{T.girando}</p>
          ) : acabou ? (
            <p className="text-base">
              <span className="text-muted-foreground line-through">{precoCheio}</span>{" "}
              <span className="text-2xl font-bold text-primary">{precoComDesconto}</span>
            </p>
          ) : feitos > 0 ? (
            <p className="text-base font-semibold">{T.deu(atual)}</p>
          ) : null}
          {!acabou && <p className="mt-0.5 text-sm text-muted-foreground">{T.restam(restam)}</p>}
        </div>

        <Button size="lg" className="mt-3 w-full text-base font-bold" disabled={girando} onClick={acabou ? aoAplicar : girar}>
          {acabou ? T.aplicar : feitos > 0 ? T.deNovo : T.girar}
        </Button>
        {!girando && (
          <button
            type="button"
            onClick={() => aoDispensar(feitos)}
            className="mt-3 text-xs text-muted-foreground underline underline-offset-4"
          >
            {T.semDesconto}
          </button>
        )}
      </div>
    </div>
  );
}
