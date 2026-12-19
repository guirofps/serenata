import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { trackEvent } from "@/lib/track";
import { usePausarVideosAtras, useVoltarFechaAFolha } from "@/lib/folha-pagamento";
import { LIMIAR_RASPADO, TEXTOS_RASPADINHA as T } from "@/lib/raspadinha";

// O CARTÃO DO TESTE `raspadinha_oferta`. As regras, e o que a copy não pode
// dizer, estão em `raspadinha.ts`. A tinta é um <canvas> por cima do preço:
// o dedo apaga com `destination-out` e, passado o limiar, o resto some de uma
// vez. Sem imagem pra baixar.

const PINCEL = 26; // raio do dedo, em px de tela
const AMOSTRA = 6; // de quantos em quantos px se conta o que já saiu

export function RaspadinhaPreco({
  nome,
  riscado,
  preco,
  aoFechar,
}: {
  nome: string;
  /** A âncora da oferta (`plano.ancora`), nunca um número escrito aqui. */
  riscado: string;
  /** O preço cobrável desta pessoa, o mesmo da oferta e do QR. */
  preco: string;
  aoFechar: () => void;
}) {
  usePausarVideosAtras();
  useVoltarFechaAFolha(aoFechar);

  const caixa = useRef<HTMLDivElement>(null);
  const tela = useRef<HTMLCanvasElement>(null);
  const ultimo = useRef<{ x: number; y: number } | null>(null);
  const movimentos = useRef(0);
  const [revelado, setRevelado] = useState(false);
  const [raspado, setRaspado] = useState(0);

  // Desenha a tinta no tamanho real do cartão (e de novo se ele mudar). Antes da pintura:
  // com `useEffect` o preço aparecia por um quadro antes da tinta.
  useLayoutEffect(() => {
    const c = tela.current;
    const box = caixa.current;
    if (!c || !box) return;
    const pintar = () => {
      const { width, height } = box.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      c.width = Math.round(width * dpr);
      c.height = Math.round(height * dpr);
      const ctx = c.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalCompositeOperation = "source-over";
      ctx.fillStyle = "#f3c9d2";
      ctx.fillRect(0, 0, width, height);
      // Listras diagonais, como bilhete de raspar.
      ctx.strokeStyle = "#fbe3e8";
      ctx.lineWidth = 14;
      for (let x = -height; x < width + height; x += 34) {
        ctx.beginPath();
        ctx.moveTo(x, height);
        ctx.lineTo(x + height, 0);
        ctx.stroke();
      }
      ctx.fillStyle = "#5e1a2c";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = `800 ${Math.min(34, width / 8)}px system-ui, sans-serif`;
      ctx.fillText(T.raspeAqui, width / 2, height / 2 - 12);
      ctx.font = "600 14px system-ui, sans-serif";
      ctx.fillText(`${T.raspeComDedo} 👆`, width / 2, height / 2 + 20);
    };
    pintar();
    const ro = new ResizeObserver(() => {
      if (!revelado) pintar();
    });
    ro.observe(box);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function revelar(como: "raspou" | "botao") {
    if (revelado) return;
    setRevelado(true);
    setRaspado(1);
    trackEvent("raspadinha_revelou", { como });
  }

  function medir() {
    const c = tela.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    const { data } = ctx.getImageData(0, 0, c.width, c.height);
    const passo = AMOSTRA * Math.min(window.devicePixelRatio || 1, 2);
    let total = 0;
    let limpo = 0;
    for (let y = 0; y < c.height; y += passo) {
      for (let x = 0; x < c.width; x += passo) {
        total++;
        if (data[(y * c.width + x) * 4 + 3] < 40) limpo++;
      }
    }
    const f = total ? limpo / total : 0;
    setRaspado(f);
    if (f >= LIMIAR_RASPADO) revelar("raspou");
  }

  function riscar(e: React.PointerEvent<HTMLCanvasElement>) {
    if (revelado) return;
    const c = tela.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    const r = c.getBoundingClientRect();
    const p = { x: e.clientX - r.left, y: e.clientY - r.top };
    ctx.globalCompositeOperation = "destination-out";
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = PINCEL * 2;
    ctx.beginPath();
    const de = ultimo.current ?? p;
    ctx.moveTo(de.x, de.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    ultimo.current = p;
    if (++movimentos.current % 6 === 0) medir();
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="raspadinha-titulo"
      className="fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-foreground/90 px-5 py-6 backdrop-blur-md"
    >
      <div className="w-full max-w-sm rounded-3xl border border-primary/10 bg-background px-5 pb-5 pt-6 text-center shadow-2xl">
        <span className="inline-block rounded-full bg-primary px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-primary-foreground">
          {T.selo}
        </span>
        <h2 id="raspadinha-titulo" className="mt-3 text-xl font-bold leading-tight">
          {T.titulo(nome)}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">{T.sub}</p>

        <div
          ref={caixa}
          className="relative mx-auto mt-5 h-44 w-full select-none overflow-hidden rounded-2xl border-2 border-foreground/70 bg-secondary/40"
        >
          <div className="flex h-full flex-col items-center justify-center px-4" aria-live="polite">
            <p className="text-xs text-muted-foreground">{T.revelado}</p>
            <p className="mt-1 text-base text-muted-foreground">
              <span className="line-through">{riscado}</span>
            </p>
            <p className="font-display text-5xl font-semibold tracking-tight text-primary">{preco}</p>
            <p className="mt-1 text-[11px] text-muted-foreground">{T.detalhe}</p>
          </div>
          <canvas
            ref={tela}
            aria-hidden
            className={`absolute inset-0 h-full w-full touch-none transition-opacity duration-500 ${revelado ? "pointer-events-none opacity-0" : "cursor-pointer opacity-100"}`}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture?.(e.pointerId);
              ultimo.current = null;
              riscar(e);
            }}
            onPointerMove={(e) => {
              if (e.buttons || e.pointerType === "touch") riscar(e);
            }}
            onPointerUp={() => {
              ultimo.current = null;
              medir();
            }}
            onPointerCancel={() => {
              ultimo.current = null;
            }}
          />
        </div>

        {!revelado && (
          <>
            <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full border border-foreground/60">
              <div
                className="h-full bg-primary transition-[width] duration-200"
                style={{ width: `${Math.min(100, Math.round((raspado / LIMIAR_RASPADO) * 100))}%` }}
              />
            </div>
            <p className="mt-1.5 text-xs font-medium text-muted-foreground">{T.barra}</p>
          </>
        )}

        <Button
          size="lg"
          className="mt-4 w-full text-base font-bold"
          disabled={!revelado}
          onClick={() => {
            trackEvent("raspadinha_continuou");
            aoFechar();
          }}
        >
          {revelado ? T.continuar : T.bloqueado}
        </Button>
        {!revelado && (
          <button
            type="button"
            onClick={() => revelar("botao")}
            className="mt-3 text-xs text-muted-foreground underline underline-offset-4"
          >
            {T.naoConsigo}
          </button>
        )}
      </div>
    </div>
  );
}
