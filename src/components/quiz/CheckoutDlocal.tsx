import { useEffect, useState } from "react";
import { ArrowLeft, RefreshCw } from "lucide-react";
import { criarCheckoutDlocal } from "@/lib/dlocalgo-checkout";
import { getOrCreateSessionId } from "@/lib/session-context";
import { bracoLocalParaEnviar } from "@/lib/preco-local-tela";
import { guardarTransacao } from "@/lib/google-ads";
import { trackEvent } from "@/lib/track";
import { Button } from "@/components/ui/button";
import { nomeCompletoValido } from "@/lib/documento-mx";
import { CAMPO_DOCUMENTO, validarDocumento, type PaisDocumento } from "@/lib/documento-pais";
import { TEXTO_SPEI_DESTAQUE as S, type MetodoDlocal } from "@/lib/spei-destaque";

/** O que a pessoa vê antes de abrir a página da dLocal, com os métodos do país dela. */
const COMO_FUNCIONA: Record<PaisDocumento, string> = {
  MX: "Elige OXXO para recibir tu ficha y pagarla en efectivo en cualquier OXXO (vale 3 días), o transferencia para pagar desde tu banco. Tu canción completa llega a tu correo en cuanto se confirme el pago.",
  CO: "Paga con PSE desde tu banco, con Nequi o en efectivo (Efecty y otros puntos). Tu canción completa llega a tu correo en cuanto se confirme el pago.",
  CL: "Paga con Webpay o con transferencia desde tu banco. Tu canción completa llega a tu correo en cuanto se confirme el pago.",
  PE: "Paga con Yape, con transferencia desde tu banco o en efectivo (PagoEfectivo, Tambo+ y otros). Tu canción completa llega a tu correo en cuanto se confirme el pago.",
  // Métodos da página da dLocal na Argentina, vistos numa cobrança real (12/11).
  AR: "Pagá en efectivo en Rapipago o Pago Fácil, con transferencia desde tu banco o con el QR de tu billetera. Tu canción completa llega a tu mail en cuanto se confirme el pago.",
};

// OXXO E TRANSFERÊNCIA (México, teste `oxxo_mx`), a partir da folha do Stripe.
//
// A página de pagamento é da dLocal Go (o transparente deles é só cartão), e
// abre em TELA CHEIA (24/10). Nasceu num iframe dentro da folha, mas no celular
// a página deles é mais larga que a folha e rola de lado: em 23-24/10, 4 das 7
// pessoas que escolheram OXXO tocaram em "abrir em outra aba", e nenhuma das 5
// cobranças passou do formulário (todas em `CREATED`). A volta das duas portas
// cai na `/es/pago-oxxo`, que diz se já pagou ou se a ficha está esperando.

const T_TU = {
  dadosTitulo: "Tus datos para el pago",
  nome: "Nombre completo",
  nomeErro: "Escribe tu nombre y apellido.",
  gerar: "Continuar al pago",
  docRecusado: "Revisa tu nombre y tu documento e inténtalo de nuevo.",
  voltar: "Pagar con tarjeta",
  abrindo: "Abriendo el pago seguro…",
  erro: "No pudimos abrir el pago en este momento. Inténtalo de nuevo o paga con tarjeta.",
  tentar: "Intentar de nuevo",
  voltou: "¿No terminaste el pago? Puedes abrirlo de nuevo o pagar con tarjeta.",
};

// A Argentina em voseo (12/11), como o resto do funil de lá.
const T_AR: typeof T_TU = {
  ...T_TU,
  nomeErro: "Escribí tu nombre y apellido.",
  docRecusado: "Revisá tu nombre y tu documento y probá de nuevo.",
  erro: "No pudimos abrir el pago en este momento. Probá de nuevo o pagá con tarjeta.",
  voltou: "¿No terminaste el pago? Podés abrirlo de nuevo o pagar con tarjeta.",
};

export function CheckoutDlocal({
  pais,
  aoVoltar,
  aoSemMusica,
  escolherMetodo = false,
  semDocumento = false,
  metodoInicial,
  textoComo,
  aoTrocar,
  cupom,
  item,
}: {
  pais: PaisDocumento;
  aoVoltar: () => void;
  aoSemMusica: () => void;
  /** Teste `spei_destaque` (B, México): a pessoa escolhe aqui, transferência primeiro. */
  escolherMetodo?: boolean;
  /** Teste `documento_depois` (B, México): sem o campo, a página da dLocal é quem pede. */
  semDocumento?: boolean;
  /** Teste `local_primeiro` (B): o método já escolhido antes, e o texto dele. */
  metodoInicial?: MetodoDlocal;
  textoComo?: string;
  aoTrocar?: () => void;
  /** O cupom da roleta, quando ela foi aplicada. */
  cupom?: string;
  /** O plano "música + vídeo" da escada (`oferta_escada`). O servidor soma. */
  item?: string;
}) {
  const T = pais === "AR" ? T_AR : T_TU;
  const [erro, setErro] = useState(false);
  const [metodo, setMetodo] = useState<MetodoDlocal | null>(metodoInicial ?? null);
  const escolher = (m: MetodoDlocal) => {
    trackEvent("spei_destaque_escolheu", { metodo: m });
    setMetodo(m);
  };
  // VOLTOU DA DLOCAL PELO "VOLTAR" (29/10). O Safari e o Chrome do celular
  // devolvem a página congelada (bfcache), com o "Abriendo el pago seguro…"
  // girando pra sempre: o efeito já tinha terminado e nada o refaz. No
  // `pageshow` com `persisted` a folha vira a tela de tentar de novo, que
  // reabre a MESMA cobrança (o servidor devolve a que está aberta).
  const [voltou, setVoltou] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  // O DOCUMENTO É PEDIDO AQUI, NÃO NA PÁGINA DA DLOCAL (29/10). Lá a pessoa
  // escrevia "ife" ou o RFC sem homoclave e a ficha voltava "Documento
  // inválido" depois de ela já ter escolhido pagar. Conferido na hora
  // (`documento-mx.ts`) e mandado pronto; a página deles não pede de novo.
  // Fica só na memória desta folha: nunca vai pro storage.
  const [nome, setNome] = useState("");
  const [documento, setDocumento] = useState("");
  const [tocou, setTocou] = useState(false);
  const [dados, setDados] = useState<{ nome?: string; documento?: string } | null>(null);
  const [recusado, setRecusado] = useState(false);
  const docOk = validarDocumento(pais, documento);
  const campo = CAMPO_DOCUMENTO[pais];
  const nomeOk = nomeCompletoValido(nome);
  // No B do `documento_depois` a cobrança sai sem passar pelo formulário. Se o
  // servidor recusar (`recusado`), o formulário aparece como no A.
  const pulaDados = semDocumento && !recusado;

  useEffect(() => {
    if (!pulaDados || dados || (escolherMetodo && !metodo)) return;
    setDados({});
    setTentativa((n) => n + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pulaDados, metodo]);

  const enviarDados = () => {
    setTocou(true);
    if (!docOk.ok) {
      trackEvent("dlocal_documento_invalido", { motivo: docOk.motivo, pais });
      return;
    }
    if (!nomeOk) return;
    trackEvent("dlocal_documento_ok", { tipo: docOk.tipo, pais });
    setRecusado(false);
    setDados({ nome: nome.trim().replace(/\s+/g, " "), documento: docOk.documento });
    setTentativa((n) => n + 1);
  };

  useEffect(() => {
    const aoMostrar = (e: PageTransitionEvent) => {
      if (!e.persisted) return;
      trackEvent("dlocal_checkout_voltou_bfcache", {});
      setVoltou(true);
    };
    window.addEventListener("pageshow", aoMostrar);
    return () => window.removeEventListener("pageshow", aoMostrar);
  }, []);

  useEffect(() => {
    if (!dados) return;
    let vivo = true;
    setErro(false);
    setVoltou(false);
    criarCheckoutDlocal({
      data: {
        sessionId: getOrCreateSessionId(),
        bracoLocal: bracoLocalParaEnviar(),
        cupom,
        ...(item ? { item } : {}),
        ...dados,
        ...(metodo ? { metodo } : {}),
        ...(dados.documento ? {} : { semDocumento: true }),
      },
    })
      .then((r) => {
        if (!vivo) return;
        if (r.ok) {
          trackEvent("dlocal_checkout_abriu", { pagamento: r.pagamentoId, modo: "tela_cheia" });
          // O MESMO ID QUE O SERVIDOR MANDA PRO TIKTOK (29/10): a venda da
          // dLocal sobe pelo servidor com `eventId` = id do pagamento deles
          // (`api/lib/dlocalgo.ts`). Sem guardar aqui, a `/es/gracias` caía no
          // hash da sessão e o pixel contava a mesma venda com OUTRO id.
          guardarTransacao(r.pagamentoId);
          window.location.assign(r.url);
          return;
        }
        trackEvent("dlocal_checkout_erro", { erro: r.erro });
        if (r.erro === "sem-musica") return aoSemMusica();
        if (r.erro === "documento") {
          setRecusado(true);
          setDados(null);
          return;
        }
        if (r.erro === "ja-pago") {
          window.location.href = "/es/gracias";
          return;
        }
        setErro(true);
      })
      .catch(() => {
        if (!vivo) return;
        trackEvent("dlocal_checkout_erro", { erro: "rede" });
        setErro(true);
      });
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tentativa]);

  return (
    <div>
      <button
        onClick={() => {
          trackEvent("dlocal_checkout_voltou_cartao", {});
          aoVoltar();
        }}
        className="mb-2 ml-1 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> {T.voltar}
      </button>
      {escolherMetodo && !metodo ? (
        <div className="mx-2 space-y-3 text-left">
          <p className="px-1 text-sm font-semibold">{S.titulo}</p>
          <button
            onClick={() => escolher("transferencia")}
            className="w-full rounded-2xl border-2 border-primary bg-primary/5 px-4 py-4 text-left"
          >
            <span className="flex items-center justify-between gap-2">
              <span className="text-base font-semibold">{S.transferencia}</span>
              <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-800">
                {S.rapido}
              </span>
            </span>
            <span className="mt-1 block text-xs leading-snug text-muted-foreground">{S.transferenciaSub}</span>
          </button>
          <button
            onClick={() => escolher("oxxo")}
            className="w-full rounded-2xl border border-border bg-card px-4 py-3.5 text-left"
          >
            <span className="block text-sm font-medium">{S.oxxo}</span>
            <span className="mt-1 block text-xs leading-snug text-muted-foreground">{S.oxxoSub}</span>
          </button>
        </div>
      ) : (
        <p className="mx-2 mb-3 rounded-xl bg-muted/50 px-3 py-2.5 text-xs leading-relaxed text-muted-foreground">
          {textoComo ?? (metodo === "transferencia" ? S.comoTransferencia : metodo === "oxxo" ? S.comoOxxo : COMO_FUNCIONA[pais])}
          {metodo && !dados ? (
            <button
              onClick={() => (aoTrocar ? aoTrocar() : setMetodo(null))}
              className="ml-1 font-medium text-primary underline"
            >
              {S.trocar}
            </button>
          ) : null}
        </p>
      )}
      {escolherMetodo && !metodo ? null : !dados && !pulaDados ? (
        <div className="mx-2 space-y-4 rounded-2xl border border-border bg-card px-4 py-5 text-left">
          <div className="space-y-1">
            <p className="text-sm font-semibold">{T.dadosTitulo}</p>
            <p className="text-xs leading-snug text-muted-foreground">{campo.sub}</p>
          </div>
          <div className="space-y-1.5">
            <input
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              autoComplete="name"
              placeholder={T.nome}
              aria-label={T.nome}
              className="w-full rounded-xl border border-input bg-background px-3 py-3 text-base outline-none focus:border-ring"
            />
            {tocou && !nomeOk ? <p className="text-xs text-amber-700">{T.nomeErro}</p> : null}
          </div>
          <div className="space-y-1.5">
            <input
              value={documento}
              onChange={(e) => setDocumento(e.target.value.toUpperCase().slice(0, 24))}
              onKeyDown={(e) => {
                if (e.key === "Enter") enviarDados();
              }}
              autoComplete="off"
              autoCapitalize="characters"
              inputMode={pais === "CO" || pais === "PE" || pais === "AR" ? "numeric" : "text"}
              spellCheck={false}
              placeholder={campo.rotulo}
              aria-label={campo.rotulo}
              aria-invalid={tocou && !docOk.ok}
              className="w-full rounded-xl border border-input bg-background px-3 py-3 text-base uppercase tracking-wide outline-none focus:border-ring"
            />
            {tocou && !docOk.ok ? <p className="text-xs text-amber-700">{docOk.mensagem}</p> : null}
            {recusado ? <p className="text-xs text-amber-700">{T.docRecusado}</p> : null}
          </div>
          <Button size="lg" className="w-full" onClick={enviarDados}>
            {T.gerar}
          </Button>
        </div>
      ) : erro || voltou ? (
        <div className="px-3 py-6 text-center">
          <p className={voltou && !erro ? "text-sm text-muted-foreground" : "text-sm text-amber-900"}>
            {voltou && !erro ? T.voltou : T.erro}
          </p>
          <button
            onClick={() => setTentativa((n) => n + 1)}
            className="cta mt-4 inline-flex items-center gap-2 rounded-full px-6 py-2.5 text-sm font-medium"
          >
            <RefreshCw className="h-4 w-4" /> {T.tentar}
          </button>
        </div>
      ) : (
        <p className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
          <RefreshCw className="h-4 w-4 animate-spin" /> {T.abrindo}
        </p>
      )}
    </div>
  );
}
