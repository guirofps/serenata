import { useEffect, useState } from "react";
import { Check, Film } from "lucide-react";
import { FolhaPixUpsell } from "@/components/conta/FolhaPixUpsell";
import { trackEvent, trackEventOnce } from "@/lib/track";
import { useQuizStore } from "@/lib/quiz-store";
import { ofertaVideoAgora } from "@/lib/oferta-video-agora";
import { ORIGEM_VIDEO_AGORA, type DecisaoVideoAgora } from "@/lib/video-agora";
import { centavosDoVideo } from "@/lib/preco-video";
import { reaisDeCentavos } from "@/lib/indicacao";
import { FONTES } from "@/lib/marca";

// TESTE `video_agora` na /obrigado (desenho e regras em `video-agora.ts`).
//
// A = nada aqui (o componente só registra a exposição). B = o vídeo-presente
// por R$ 19,90 só nesta tela, pela MESMA folha do editor (`FolhaPixUpsell`,
// PIX ou cartão pelo Asaas), com `origem` dizendo de onde veio. Quem decide se
// a pessoa entra, em que braço e por quanto é o servidor (`ofertaVideoAgora`),
// com a mesma leitura que a cobrança faz depois.
//
// A COPY É VERDADE: os R$ 19,90 valem nesta tela (o servidor recusa depois de
// 2h); o vídeo continua no editor pelo preço normal; ela paga agora e sobe as
// fotos depois. Sem relógio, sem "últimas vagas".

export function CartaoVideoAgora({
  tokenEdicao,
  className = "",
}: {
  tokenEdicao: string;
  className?: string;
}) {
  const [decisao, setDecisao] = useState<DecisaoVideoAgora | null>(null);
  const [aberto, setAberto] = useState(false);
  const [pago, setPago] = useState(false);

  useEffect(() => {
    let vivo = true;
    const cupom = useQuizStore.getState().cupom ?? null;
    ofertaVideoAgora({ data: { tokenEdicao, cupom } })
      .then((d) => {
        if (vivo) setDecisao(d);
      })
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, [tokenEdicao]);

  // EXPOSIÇÃO, nos DOIS braços, uma vez: o denominador da leitura.
  useEffect(() => {
    if (!decisao?.elegivel || !decisao.braco) return;
    void trackEventOnce("video_agora_exposto", `video_agora_exposto:${tokenEdicao}`, {
      braco: decisao.braco,
      exp_video_agora: decisao.braco,
    });
  }, [decisao, tokenEdicao]);

  if (pago) {
    return (
      <div
        className={`rounded-[var(--raio-lg)] border border-[var(--acento)]/30 bg-[var(--acento)]/5 p-5 text-center ${className}`}
      >
        <div className="mx-auto mb-3 grid h-10 w-10 place-items-center rounded-full bg-[var(--acento)]/10 text-[var(--acento)]">
          <Check className="h-5 w-5" />
        </div>
        <p className="font-medium" style={{ fontSize: "var(--t-base)" }}>
          O vídeo é seu
        </p>
        <p
          className="mx-auto mt-1.5 max-w-xs text-[var(--tinta-suave)]"
          style={{ fontSize: "var(--t-sm)", lineHeight: 1.55 }}
        >
          Abra a sua música, suba as fotos de vocês e toque em "Gerar meu vídeo". Ele fica guardado
          lá.
        </p>
        <a
          href={`/editar/${tokenEdicao}#video`}
          onClick={() => trackEvent("video_agora_abrir_editor", { braco: "B" })}
          className="mt-4 inline-flex h-11 items-center justify-center rounded-full border border-[var(--acento)]/40 px-6 font-medium"
          style={{ fontSize: "var(--t-sm)" }}
        >
          Subir as fotos agora
        </a>
      </div>
    );
  }

  if (decisao?.braco !== "B" || !decisao.elegivel || !decisao.centavos) return null;

  const preco = reaisDeCentavos(decisao.centavos);
  const normalCentavos = centavosDoVideo(tokenEdicao);
  const temDesconto = normalCentavos > decisao.centavos;
  const normal = reaisDeCentavos(normalCentavos);

  return (
    <div
      className={`rounded-[var(--raio-lg)] border border-[var(--tinta-fraca)]/50 bg-[var(--papel-fundo)] p-5 text-center ${className}`}
    >
      <div className="mx-auto mb-3 grid h-10 w-10 place-items-center rounded-full bg-[var(--acento)]/10 text-[var(--acento)]">
        <Film className="h-5 w-5" />
      </div>
      <p className="text-[11px] uppercase tracking-[0.25em] text-[var(--acento)]">só nesta tela</p>
      <p
        className="mt-2"
        style={{ fontFamily: FONTES.display, fontSize: "var(--t-lg)", lineHeight: 1.25 }}
      >
        Transforme a música em vídeo
      </p>
      <p
        className="mx-auto mt-2 max-w-xs text-[var(--tinta-suave)]"
        style={{ fontSize: "var(--t-sm)", lineHeight: 1.55 }}
      >
        As fotos de vocês passando no ritmo da música, com a letra acendendo palavra por palavra.
        Pronto pra mandar no WhatsApp ou postar.
      </p>
      <p className="mt-3" style={{ fontSize: "var(--t-base)" }}>
        {temDesconto && (
          <span className="mr-2 text-[var(--tinta-suave)] line-through">{normal}</span>
        )}
        <strong>{preco}</strong>
      </p>
      <button
        type="button"
        onClick={() => {
          trackEvent("video_agora_clicou", { braco: "B", exp_video_agora: "B" });
          setAberto(true);
        }}
        className="cta mt-4 inline-flex h-12 w-full max-w-[300px] items-center justify-center rounded-full px-6 font-medium"
        style={{ fontSize: "var(--t-sm)" }}
      >
        Quero o vídeo por {preco}
      </button>
      <p
        className="mx-auto mt-2 max-w-xs text-[var(--tinta-suave)]"
        style={{ fontSize: "var(--t-xs)", lineHeight: 1.5 }}
      >
        {temDesconto
          ? `Esse valor vale só aqui. Depois, o vídeo continua no editor por ${normal}. `
          : ""}
        Você paga agora e sobe as fotos depois, no editor da sua música.
      </p>

      {aberto && (
        <FolhaPixUpsell
          ofertaId="video"
          origem={ORIGEM_VIDEO_AGORA}
          titulo="Vídeo da música"
          precoTexto={preco}
          tokenEdicao={tokenEdicao}
          aoPagar={() => {
            setAberto(false);
            setPago(true);
            trackEvent("video_agora_pago", { braco: "B", exp_video_agora: "B" });
          }}
          aoFechar={() => setAberto(false)}
        />
      )}
    </div>
  );
}
