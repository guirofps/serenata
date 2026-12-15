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
import { ehBallad } from "@/lib/marca-identidade";
import { FolhaStripeVideo } from "@/components/presente/FolhaStripeVideo";
import { NaMoeda } from "@/components/quiz/PrecoDaOferta";
import { precoUsdTexto } from "@/lib/creditos";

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

// BALLAD (15/12): o mesmo cartão em inglês e espanhol, a US$ 9 (o preço de
// loja do país pela tabela, `NaMoeda`), pela folha do Stripe do editor (com o
// botão da dLocal onde existe). O preço continua vindo do servidor.
const TEXTO_BALLAD = {
  en: {
    soAqui: "only on this screen",
    titulo: "Turn your song into a video",
    texto: "Your photos moving to the rhythm of the song, with the lyrics lighting up word by word. Ready to send or post.",
    quero: (p: string) => `I want the video for ${p}`,
    depois: (n: string) => `This price is only here. Later, the video stays in your song's editor for ${n}. `,
    fotos: "You pay now and add your photos later, in your song's editor.",
    eSeu: "The video is yours",
    abra: "Open your song, add your photos and tap “Make my video”. It stays saved there.",
    subir: "Add the photos now",
  },
  es: {
    soAqui: "solo en esta pantalla",
    titulo: "Convierte tu canción en video",
    texto: "Sus fotos al ritmo de la canción, con la letra iluminándose palabra por palabra. Listo para enviar o publicar.",
    quero: (p: string) => `Quiero el video por ${p}`,
    depois: (n: string) => `Este precio es solo aquí. Después, el video sigue en el editor de tu canción por ${n}. `,
    fotos: "Pagas ahora y subes las fotos después, en el editor de tu canción.",
    eSeu: "El video es tuyo",
    abra: "Abre tu canción, sube sus fotos y toca “Crear mi video”. Se queda guardado ahí.",
    subir: "Subir las fotos ahora",
  },
};

export function CartaoVideoAgora({
  tokenEdicao,
  className = "",
  locale = "pt",
}: {
  tokenEdicao: string;
  className?: string;
  locale?: string;
}) {
  const ballad = ehBallad();
  const TB = TEXTO_BALLAD[locale === "es" ? "es" : "en"];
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
          {ballad ? TB.eSeu : "O vídeo é seu"}
        </p>
        <p
          className="mx-auto mt-1.5 max-w-xs text-[var(--tinta-suave)]"
          style={{ fontSize: "var(--t-sm)", lineHeight: 1.55 }}
        >
          {ballad
            ? TB.abra
            : 'Abra a sua música, suba as fotos de vocês e toque em "Gerar meu vídeo". Ele fica guardado lá.'}
        </p>
        <a
          href={`/editar/${tokenEdicao}#video`}
          onClick={() => trackEvent("video_agora_abrir_editor", { braco: "B" })}
          className="mt-4 inline-flex h-11 items-center justify-center rounded-full border border-[var(--acento)]/40 px-6 font-medium"
          style={{ fontSize: "var(--t-sm)" }}
        >
          {ballad ? TB.subir : "Subir as fotos agora"}
        </a>
      </div>
    );
  }

  if (decisao?.braco !== "B" || !decisao.elegivel || !decisao.centavos) return null;

  if (ballad) {
    // "$9" e "$12": o `NaMoeda` troca pelo preço de loja do país (tabela).
    const precoUsd = `$${decisao.centavos / 100}`;
    const normalUsd = precoUsdTexto("video") ?? "$12";
    return (
      <div
        className={`rounded-[var(--raio-lg)] border border-[var(--tinta-fraca)]/50 bg-[var(--papel-fundo)] p-5 text-center ${className}`}
      >
        <div className="mx-auto mb-3 grid h-10 w-10 place-items-center rounded-full bg-[var(--acento)]/10 text-[var(--acento)]">
          <Film className="h-5 w-5" />
        </div>
        <p className="text-[11px] uppercase tracking-[0.25em] text-[var(--acento)]">{TB.soAqui}</p>
        <p className="mt-2" style={{ fontFamily: FONTES.display, fontSize: "var(--t-lg)", lineHeight: 1.25 }}>
          {TB.titulo}
        </p>
        <p className="mx-auto mt-2 max-w-xs text-[var(--tinta-suave)]" style={{ fontSize: "var(--t-sm)", lineHeight: 1.55 }}>
          {TB.texto}
        </p>
        <p className="mt-3" style={{ fontSize: "var(--t-base)" }}>
          <span className="mr-2 text-[var(--tinta-suave)] line-through">
            <NaMoeda texto={normalUsd} semTeste />
          </span>
          <strong>
            <NaMoeda texto={precoUsd} semTeste />
          </strong>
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
          <NaMoeda texto={precoUsd} como={TB.quero} semTeste />
        </button>
        <p className="mx-auto mt-2 max-w-xs text-[var(--tinta-suave)]" style={{ fontSize: "var(--t-xs)", lineHeight: 1.5 }}>
          <NaMoeda texto={normalUsd} como={TB.depois} semTeste />
          {TB.fotos}
        </p>
        {aberto && (
          <FolhaStripeVideo
            tokenEdicao={tokenEdicao}
            precoTexto={precoUsd}
            locale={locale}
            origem={ORIGEM_VIDEO_AGORA}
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
