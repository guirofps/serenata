import { type Locale } from "@/lib/i18n";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { conversaoCompra, transacaoGuardada } from "@/lib/google-ads";
import { compraGa4 } from "@/lib/ga4";
import { compraTiktok } from "@/lib/tiktok-pixel";
import { meuPlano, meuPlanoCobravel } from "@/lib/preco";
import { centavosComCupom } from "@/lib/cupom";
import { paisDaTela, valorDaCompra } from "@/lib/valor-conversao";
import { bracoLocalDaTela } from "@/lib/preco-local-tela";
import { useQuizStore } from "@/lib/quiz-store";
import { buscarPresenteDaCompra, type PresenteDaCompra } from "@/lib/pos-compra";
import { sessaoJaPagou, entrarNaConta } from "@/lib/coautoria";
import { confirmarCheckoutStripe } from "@/lib/stripe-checkout";
import { marcarSessaoGasta, getOrCreateSessionId, getStoredAttribution } from "@/lib/session-context";
import { trackEvent } from "@/lib/track";
import { ttclidDaVenda } from "@/lib/clique-recente";
import { varianteDe } from "@/lib/experimentos";
import { TEMA_CLARO, FONTES, MARCA } from "@/lib/marca";
import { ehBallad } from "@/lib/marca-identidade";
import { Logo } from "@/components/marca/Logo";
import { ConviteOutraMusica } from "@/components/conta/ConviteOutraMusica";
import { AtalhoOutraMusica } from "@/components/conta/AtalhoOutraMusica";
import { AtalhoExtraBallad } from "@/components/conta/AtalhoExtraBallad";
import { CartaoOutraMusica24h } from "@/components/conta/CartaoOutraMusica24h";
import { CartaoVideoAgora } from "@/components/conta/CartaoVideoAgora";
import { linkSuporte, TEXTO_SUPORTE } from "@/lib/suporte-whatsapp";
import { Check, Mail, Inbox, Pencil, Loader2, ArrowRight } from "lucide-react";

// Página de PÓS-COMPRA — o destino do redirect do checkout (Cakto/Perfect Pay).
//
// Ela existe por um motivo bem prático: o e-mail com o link (montar o presente)
// pode cair em Promoções/Spam num domínio novo. Se a pessoa não souber disso,
// paga e acha que não recebeu nada. Aqui a gente AVISA, na hora, com a compra
// fresca na cabeça.
//
// Sem gateway acoplado: é uma página informativa. Se o checkout mandar `?email=`
// no redirect, personaliza; se não mandar, funciona igual.


const COPY = {
  // Ballad Gift (EUA), a partir do português. Sem WhatsApp: o link vai por
  // mensagem de texto, e o suporte é o e-mail.
  en: {
    confirmado: "payment confirmed",
    tudoCerto: "All set. The song is yours.",
    faltaUmPasso: "One step left, and it's right below.",
    enviamos: "We sent", seuEmail: "your email",
    oLinkPraMontar: "the link to put the gift together. It'll arrive in a moment.",
    preparando: "Getting your gift ready…",
    proximoPasso: "next step",
    prontoKicker: "all set",
    monteOPresente: (n?: string | null) => `Put together ${n ? `${n}'s gift` : "the gift"}`,
    prontoTitulo: (n?: string | null) => `${n ? `${n}'s song` : "Your song"} is ready`,
    escolhaGravacao:
      "Pick the recording, add your photos together and a line of your own. It takes two minutes.",
    entregaPorLink:
      "Your song doesn't arrive on its own: it's behind this button. We don't send files by text or as email attachments.",
    montarBotao: "Put the gift together",
    entrarBotao: "Go to my account",
    ouvirBotao: "Listen to my full song",
    depoisDeAbrir: "There you download the MP3, add your photos and get the link to send.",
    copiarLink: "Copy the gift link",
    copiado: "Link copied",
    copiarNaMao: "Copy the gift link:",
    enviarZap: null,
    zapTexto: (n?: string | null) => `I made a song for ${n ?? "you"}. Tap to listen:`,
    contaDiscreta: "Prefer to come back later? Go to my account",
    aindaSaindo: "The recording is still coming out of the oven. Go ahead and start: it shows up on its own when it's ready.",
    tambemMandamos: "We also sent this link to",
    praNaoPerder: ", so you don't lose it. If you can't find it, check Promotions and Spam.",
    naoAchou: "Can't find the email within a minute?",
    ondeOlhar: 'Check the Promotions tab and your Spam folder. If it\'s there, mark it "not spam" and move it to your Inbox, so the next ones arrive straight away.',
    passos: [
      `Open the email from ${MARCA.nome} (check spam too).`,
      "Click the link and put the gift together: a photo and a line of your own.",
      "Copy the ready link and send it to the one you love.",
    ],
    semPressa: "No rush: the link above is also in your email and never expires. ",
    podeFechar: "You can close this page, the email arrives on its own. ",
    qualquerCoisa: "Anything at all, just reply to the email or write to us at",
  },
  pt: {
    confirmado: "pagamento confirmado",
    tudoCerto: "Deu tudo certo. Sua música é sua.",
    faltaUmPasso: "Falta um passo, e ele é aqui embaixo mesmo.",
    enviamos: "Enviamos para", seuEmail: "o seu e-mail",
    oLinkPraMontar: "o link pra montar o presente. Ele chega em instantes.",
    preparando: "Preparando o seu presente…",
    proximoPasso: "o próximo passo",
    prontoKicker: "tudo pronto",
    monteOPresente: (n?: string | null) => `Monte o presente${n ? ` de ${n}` : ""}`,
    prontoTitulo: (n?: string | null) => `A música${n ? ` de ${n}` : ""} está pronta`,
    // "e veja virar vídeo" é o motivo a mais pra montar AGORA, e não uma
    // oferta: a ação desta tela continua UMA (ver o comentário do convite
    // discreto no fim do arquivo). A venda do vídeo mora no editor, embaixo
    // da prévia, com as fotos que ela acabou de subir.
    // Sem "e veja virar vídeo" desde 30/09: o vídeo é um produto pago à parte
    // (R$ 24,90), e a promessa gerava ticket de quem esperava ele de graça.
    escolhaGravacao:
      "Escolha a gravação, ponha as fotos de vocês e uma frase sua. Leva dois minutos.",
    // A ENTREGA É POR LINK, e isso precisa estar escrito.
    // Em 26/08, cinco dos sete tickets do dia eram gente esperando a música
    // chegar sozinha — por WhatsApp ou anexa no e-mail. O produto estava
    // pronto e funcionando nos cinco. O que faltava era ninguém ter dito que
    // não existe arquivo a caminho.
    entregaPorLink:
      "A sua música não chega sozinha: ela está neste botão. Não mandamos arquivo por WhatsApp nem anexo no e-mail.",
    montarBotao: "Montar o presente",
    entrarBotao: "Entrar na minha conta",
    ouvirBotao: "Ouvir minha música completa",
    depoisDeAbrir: "Lá você baixa o MP3, sobe as fotos de vocês e pega o link pra mandar.",
    copiarLink: "Copiar o link do presente",
    copiado: "Link copiado",
    copiarNaMao: "Copie o link do presente:",
    enviarZap: "Enviar pelo WhatsApp",
    zapTexto: (n?: string | null) => `Fiz uma música pra ${n ?? "você"}. Toca aqui pra ouvir:`,
    contaDiscreta: "Prefere voltar depois? Entrar na minha conta",
    aindaSaindo: "A gravação ainda está saindo do forno. Pode ir montando: ela aparece sozinha quando ficar pronta.",
    tambemMandamos: "Também mandamos esse link para",
    praNaoPerder: ", pra você não perder. Se não achar, olhe em Promoções e no Spam.",
    naoAchou: "Não achou o e-mail em 1 minuto?",
    ondeOlhar: 'Olhe na aba Promoções e no Spam. Se estiver lá, marque como "não é spam" e mova pra Caixa de entrada. Assim os próximos chegam direto.',
    passos: [
      "Abra o e-mail da Serenata (confira o spam também).",
      "Clique no link e monte o presente: uma foto e uma frase sua.",
      "Copie o link pronto e mande pra quem você ama.",
    ],
    semPressa: "Sem pressa: o link acima também está no seu e-mail e não expira. ",
    podeFechar: "Pode fechar esta página, o e-mail chega sozinho. ",
    qualquerCoisa: "Qualquer coisa, é só responder o e-mail ou falar com a gente em",
  },
  es: {
    confirmado: "pago confirmado",
    tudoCerto: "Todo salió bien. La canción ya es tuya.",
    faltaUmPasso: "Falta un paso, y está aquí abajo mismo.",
    enviamos: "Enviamos a", seuEmail: "tu correo",
    oLinkPraMontar: "el link para armar el regalo. Llega en un momento.",
    preparando: "Preparando tu regalo…",
    proximoPasso: "el siguiente paso",
    prontoKicker: "todo listo",
    monteOPresente: (n?: string | null) => `Arma el regalo${n ? ` de ${n}` : ""}`,
    prontoTitulo: (n?: string | null) => `La canción${n ? ` de ${n}` : ""} está lista`,
    escolhaGravacao: "Elige la grabación, pon las fotos de ustedes y una frase tuya. Toma dos minutos.",
    entregaPorLink:
      "Tu canción no llega sola: está en este botón. No mandamos archivos por WhatsApp ni adjuntos por correo.",
    montarBotao: "Armar el regalo",
    entrarBotao: "Entrar a mi cuenta",
    ouvirBotao: "Escuchar mi canción completa",
    depoisDeAbrir: "Ahí descargas el MP3, subes sus fotos y copias el link para mandar.",
    copiarLink: "Copiar el link del regalo",
    copiado: "Link copiado",
    copiarNaMao: "Copia el link del regalo:",
    enviarZap: "Enviar por WhatsApp",
    zapTexto: (n?: string | null) => `Hice una canción para ${n ?? "ti"}. Tócala aquí:`,
    contaDiscreta: "¿Prefieres volver después? Entrar a mi cuenta",
    aindaSaindo: "La grabación todavía se está terminando. Puedes ir armando: aparece sola cuando esté lista.",
    tambemMandamos: "También mandamos ese link a",
    praNaoPerder: ", para que no lo pierdas. Si no lo encuentras, revisa Promociones y Spam.",
    naoAchou: "¿No encuentras el correo en 1 minuto?",
    ondeOlhar: 'Revisa la pestaña Promociones y la carpeta de Spam. Si está ahí, márcalo como "no es spam" y muévelo a tu Bandeja de entrada. Así los siguientes llegan directo.',
    passos: [
      "Abre el correo de Serenata (revisa también el spam).",
      "Haz clic en el link y arma el regalo: una foto y una frase tuya.",
      "Copia el link listo y mándaselo a quien tú quieres.",
    ],
    semPressa: "Sin prisa: el link de arriba también está en tu correo y no expira. ",
    podeFechar: "Puedes cerrar esta página, el correo llega solo. ",
    qualquerCoisa: "Cualquier cosa, responde el correo o escríbenos a",
  },
} as const;

// O ESPANHOL DA BALLAD (hispanos dos EUA). O mesmo `tú` de cima, com o que é
// do PAÍS trocado: sem botão de WhatsApp (a Ballad não tem, ver `ehBallad`), o
// link vai "por mensaje", e o e-mail a abrir é o da marca do deploy.
const COPY_ES_EUA = {
  ...COPY.es,
  entregaPorLink:
    "Tu canción no llega sola: está en este botón. No mandamos archivos por mensaje ni adjuntos por correo.",
  enviarZap: null,
  passos: [
    `Abre el correo de ${MARCA.nome} (revisa también el spam).`,
    COPY.es.passos[1],
    COPY.es.passos[2],
  ],
};

export function Obrigado({
  locale = "pt",
  email,
  code,
  sessaoStripe,
}: {
  locale?: Locale;
  email?: string;
  code?: string;
  /** O `session_id` que o Stripe devolve no `return_url` (Ballad Gift). */
  sessaoStripe?: string;
}) {
  const C = locale === "es" && ehBallad() ? COPY_ES_EUA : (COPY[locale] ?? COPY.pt);
  // Ballad Gift: o Stripe pode trazer a pessoa de volta ANTES do webhook. A
  // confirmação aqui só adianta a entrega (a trava no banco impede entregar
  // duas vezes); quem mostra o botão continua sendo `sessaoJaPagou`, abaixo.
  const confirmouStripe = useRef(false);
  useEffect(() => {
    if (!sessaoStripe || confirmouStripe.current) return;
    confirmouStripe.current = true;
    confirmarCheckoutStripe({ data: { sessaoId: sessaoStripe } })
      .then((r) => trackEvent("obrigado_stripe_confirmado", { pago: r.pago }))
      .catch(() => {});
  }, [sessaoStripe]);
  // O WHATSAPP DO SUPORTE, aqui e não antes.
  //
  // 248 dos 294 compradores nunca entraram na conta (medido em 18/08): quem
  // não acha o e-mail não tem canal nenhum, e essa pessoa hoje simplesmente
  // some. Esta é a primeira tela depois do pagamento, então é o primeiro
  // lugar legítimo pro número aparecer.
  const tz = TEXTO_SUPORTE[locale === "es" ? "es" : "pt"];
  const [presente, setPresente] = useState<PresenteDaCompra | null>(null);
  const [procurando, setProcurando] = useState(true);
  const [entrando, setEntrando] = useState(false);
  const [copiado, setCopiado] = useState(false);
  // Teste A/B da tela pós-compra (30/09). Lido no render: o `<html>` já vem
  // carimbado com o braço sorteado, então não há pisca entre A e B.
  const direto = varianteDe("obrigado_direto") === "B";
  // Trava de disparo único da conversão: a venda só é contada uma vez, mesmo
  // que o `presente` seja setado de novo ou o React remonte o efeito.
  const jaContou = useRef(false);
  // Crédito e cortesia chegam aqui como "pago", mas sem dinheiro: não viram
  // conversão de anúncio.
  const semDinheiro = useRef(false);

  // O BOTÃO PRINCIPAL: loga a pessoa na conta e cai no painel (/dashboard),
  // sem passar pelo e-mail. Nasceu pra cortar MED — o público mais velho paga,
  // não acha o e-mail e acha que não recebeu.
  //
  // O link do login volta no CORPO da resposta (nunca na URL do /obrigado, que
  // vaza pro gtag/UTMify) e o clique navega pro Supabase.
  //
  // PLANO B que garante nunca ficar pior que hoje: se a geração do login
  // falhar, o botão cai no /editar/<token>, que é o destino de sempre.
  async function entrarNaMinhaConta() {
    if (entrando) return;
    setEntrando(true);
    trackEvent("obrigado_entrar_conta_click", {});
    try {
      const r = await entrarNaConta({ data: { sessionId: getOrCreateSessionId() } });
      if (r.ok && r.link) {
        window.location.href = r.link;
        return;
      }
    } catch (err) {
      console.error("[obrigado] entrar na conta falhou:", err);
    }
    setEntrando(false);
    if (presente?.tokenEdicao) window.location.href = `/editar/${presente.tokenEdicao}`;
  }

  // Conversão do Google Ads: é aqui que o algoritmo aprende quem comprou.
  useEffect(() => {
    // SÓ CONTA COM PAGAMENTO CONFIRMADO, e uma vez só.
    //
    // Antes este efeito rodava no MOUNT (dep `[code]`) e disparava a venda com
    // `code ?? transacaoGuardada()`. A referência do PIX (`transacaoGuardada`)
    // é gravada no instante em que o PIX é GERADO, não em que é pago — então
    // quem gerava o PIX e caía aqui sem pagar contava uma venda falsa, e o
    // TikTok registrava "PIX gerado" como compra. `presente` só é setado quando
    // `sessaoJaPagou.pago` é true ou o `code` da Perfect Pay resolve numa
    // compra REAL, então gatilhar nele conta só pagamento confirmado.
    if (!presente || jaContou.current) return;
    jaContou.current = true;
    if (semDinheiro.current) {
      marcarSessaoGasta();
      return;
    }
    // O valor e a moeda saem do PLANO desta venda, não de um número cravado.
    //
    // Com o teste A/B de preço rodando, "o preço" deixou de ser um número só:
    // mandar o do catálogo faria o Google aprender 38 em cima de vendas que
    // entraram por outro valor, e ele otimiza a campanha pelo que recebe. O
    // erro seria silencioso e só apareceria no ROAS, semanas depois.
    //
    // A variante é lida do navegador, que é o mesmo que voltou do gateway —
    // a pessoa acabou de pagar nesta aba. `temCupom` reproduz a mesma exceção
    // do checkout: quem veio pela recuperação foi cobrada no produto do
    // controle, então é o valor do controle que tem que ser reportado.
    //
    // O VALOR COBRADO, não o da tela (08/10). Braço com peso 0 é cobrado como
    // o controle, e MUSICA10/SRN27 descontam no servidor: o número certo é
    // `pedidos.valor_centavos`, que a busca do presente devolve. A conta da
    // tela fica só de reserva, e já sobre o braço COBRÁVEL com o cupom.
    const cupom = useQuizStore.getState().cupom;
    const reserva =
      locale === "pt"
        ? centavosComCupom(Math.round((Number(meuPlanoCobravel("pt").valor) || 0) * 100), cupom) / 100
        : // Ballad, em inglês OU espanhol: o Stripe cobra o braço cobrável da
          // linha `preco` do banco dela, a mesma nos dois idiomas.
          locale === "en" || ehBallad()
          ? Number(meuPlanoCobravel("en").valor) || 0
          : // Espanhol: o link da Perfect Pay do braço da tela (o cupom é produto de lá).
            meuPlano(locale, { temCupom: Boolean(cupom) }).valor;
    const plano = { valor: valorDaCompra({ locale, pedido: presente, reserva, pais: paisDaTela(), braco: bracoLocalDaTela() }) };
    conversaoCompra({
      valor: plano.valor,
      moeda: locale === "pt" ? "BRL" : "USD",
      // `code` é o que a Perfect Pay devolve no redirect. No checkout
      // transparente não existe redirect de gateway, então a própria tela do
      // PIX guarda a referência antes de mandar a pessoa pra cá. Sem um dos
      // dois, `transaction_id` sai vazio e um F5 conta a venda de novo.
      transactionId: code ?? sessaoStripe ?? transacaoGuardada(),
      // Só a Ballad usa (conversões otimizadas, ver `conversaoCompra`): o
      // e-mail que a página já tem, o da URL quando o checkout manda, senão
      // o que a pessoa digitou no quiz deste navegador.
      email: email || useQuizStore.getState().email,
    });
    // GA4 recebe a MESMA venda, com o MESMO id. `send_to` vai fixo no GA4
    // dentro de `compraGa4`: sem ele este `purchase` chegaria também no
    // destino do Ads e viraria uma terceira contagem da venda.
    compraGa4({
      valor: plano.valor,
      moeda: locale === "pt" ? "BRL" : "USD",
      transactionId: code ?? sessaoStripe ?? transacaoGuardada(),
    });
    // TikTok recebe a MESMA venda, com o MESMO id de dedupe. Duas escadas
    // paralelas sairiam de sincronia no primeiro conserto, e aí o Google
    // contaria uma coisa e o TikTok outra sem ninguém saber qual está certa.
    // No-op enquanto `VITE_TIKTOK_PIXEL_ID` não existir.
    //
    // SÓ dispara se a venda REALMENTE veio do TikTok (tem `ttclid` na
    // atribuição first-touch, que mora no localStorage). Sem esse gate, todo
    // comprador de Google/direto/orgânico que caísse aqui mandava um
    // CompletePayment, e o TikTok reivindicava a venda por view-through,
    // inflando o painel. Venda de TikTok que volta por e-mail numa sessão sem
    // `ttclid` aqui é coberta pelo server-side, que lê o ttclid do banco.
    // O último clique conta também (16/10), a mesma régua do servidor.
    if (ttclidDaVenda(getStoredAttribution())) {
      compraTiktok({
        valor: plano.valor,
        moeda: locale === "pt" ? "BRL" : "USD",
        eventId: code ?? sessaoStripe ?? transacaoGuardada(),
      });
    }
    // Esta sessão já virou venda. Quem voltar ao /criar por qualquer caminho
    // ganha uma sessão nova lá, senão a segunda música sobrescreve a primeira.
    // Marcado DEPOIS da conversão de propósito: o evento de venda tem que
    // sair na sessão que gerou a venda.
    marcarSessaoGasta();
  }, [presente, code, sessaoStripe, locale, email]);

  // Busca o presente pra dar o botão AQUI em vez de mandar a pessoa caçar
  // e-mail. Faz polling porque o redirect chega antes do webhook: a pessoa
  // volta do gateway em milissegundos e o pedido leva alguns segundos.
  //
  // ── DOIS CAMINHOS, PORQUE UM DELES NÃO É NOSSO ───────────────────
  //
  // O caminho original dependia do `code` que a Perfect Pay devolve no
  // redirect. Quando ele não vem, `procurando` nasce falso, nenhum polling
  // acontece, e a tela mostra só "enviamos pro seu e-mail" — foi exatamente
  // essa tela que o sócio fotografou, sem botão nenhum.
  //
  // Isso custou caro: 33 compradores em 10 dias foram procurar login em vez
  // de montar o presente, e sete abriram ticket dizendo que não acharam a
  // música.
  //
  // O segundo caminho não depende de ninguém: a pessoa acabou de sair do
  // NOSSO funil, então o navegador dela ainda tem a sessão, e `sessaoJaPagou`
  // devolve os tokens a partir dela. Os dois rodam juntos e o primeiro que
  // achar ganha.
  useEffect(() => {
    let vivo = true;
    let tentativas = 0;
    setProcurando(true);

    async function procurar() {
      if (!vivo) return;
      try {
        if (code) {
          const p = await buscarPresenteDaCompra({ data: { code } });
          if (!vivo) return;
          if (p) {
            setPresente(p);
            setProcurando(false);
            trackEvent("obrigado_presente_achado", { via: "code" });
            return;
          }
        }
        const s = await sessaoJaPagou({ data: { sessionId: getOrCreateSessionId() } });
        if (!vivo) return;
        if (s.pago && s.tokenEdicao) {
          semDinheiro.current = !s.dinheiroEntrou;
          setPresente({
            tokenEdicao: s.tokenEdicao,
            token: s.token ?? "",
            titulo: null,
            nome: null,
            gerando: false,
            valorCentavos: s.valorCentavos,
            gateway: s.gateway,
          });
          setProcurando(false);
          trackEvent("obrigado_presente_achado", { via: "sessao" });
          return;
        }
        // TERCEIRO CAMINHO (08/10): a referência que a folha do PIX ou do
        // cartão guardou nesta aba (`mp_tx`). É o que acha a compra feita pela
        // `/pix/<ref>` ou pela `/oferta/<token>` num navegador sem a sessão do
        // funil, que é o caso de quem abre o link do e-mail no celular.
        const referencia = code ? undefined : transacaoGuardada();
        if (referencia) {
          const p = await buscarPresenteDaCompra({ data: { referencia } });
          if (!vivo) return;
          if (p) {
            setPresente(p);
            setProcurando(false);
            trackEvent("obrigado_presente_achado", { via: "referencia" });
            return;
          }
        }
      } catch (err) {
        console.error("[obrigado] busca falhou:", err);
      }
      tentativas += 1;
      // ~90s. Passou disso, o e-mail assume (e ele já foi enviado).
      if (tentativas >= 30) {
        setProcurando(false);
        trackEvent("obrigado_presente_nao_achado", { tinhaCode: Boolean(code) });
        return;
      }
      setTimeout(procurar, 3000);
    }

    procurar();
    return () => {
      vivo = false;
    };
  }, [code]);

  return (
    <div
      className="grid min-h-screen place-items-center bg-[var(--papel)] px-6 py-12 text-[var(--tinta)]"
      style={TEMA_CLARO}
    >
      <main className="w-full max-w-md">
        <div className="mb-8 flex justify-center">
          <Logo tamanho="md" />
        </div>

        <div className="text-center">
          <div className="mx-auto mb-5 grid h-14 w-14 place-items-center rounded-full bg-[var(--acento)]/10 text-[var(--acento)]">
            <Check className="h-6 w-6" />
          </div>
          <p className="text-[11px] uppercase tracking-[0.3em] text-[var(--tinta-suave)]">
            {C.confirmado}
          </p>
          <h1
            className="mt-3 text-balance"
            style={{ fontFamily: FONTES.display, fontWeight: 500, fontSize: "var(--t-2xl)", lineHeight: 1.2 }}
          >
            {C.tudoCerto}
          </h1>
          <p
            className="mx-auto mt-4 max-w-sm text-[var(--tinta-suave)]"
            style={{ fontSize: "var(--t-base)", lineHeight: 1.6 }}
          >
            {presente ? (
              <>{C.faltaUmPasso}</>
            ) : (
              <>
                {C.enviamos}{" "}
                {email ? <><strong className="text-[var(--tinta)]">{email}</strong></> : C.seuEmail}{" "}
                {C.oLinkPraMontar}
              </>
            )}
          </p>
        </div>

        {/* O CAMINHO CURTO: o botão que leva direto ao editor, sem passar por
            e-mail nenhum. É o momento de maior intenção que existe, e até
            03/08 a gente o gastava mandando a pessoa procurar na caixa de
            entrada — com 3 de 6 compradores nunca montando o presente. */}
        {procurando && (
          <div className="mt-8 flex items-center justify-center gap-3 rounded-[var(--raio-lg)] border border-[var(--tinta-fraca)]/50 bg-[var(--papel-fundo)] px-5 py-6 text-[var(--tinta-suave)]">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span style={{ fontSize: "var(--t-sm)" }}>{C.preparando}</span>
          </div>
        )}

        {presente && (
          <div className="mt-8 rounded-[var(--raio-lg)] border-2 border-[var(--acento)]/30 bg-[var(--acento)]/5 p-6 text-center">
            <p className="text-[11px] uppercase tracking-[0.25em] text-[var(--acento)]">
              {direto ? C.prontoKicker : C.proximoPasso}
            </p>
            <p
              className="mt-2"
              style={{ fontFamily: FONTES.display, fontSize: "var(--t-xl)", lineHeight: 1.25 }}
            >
              {direto ? C.prontoTitulo(presente.nome) : C.monteOPresente(presente.nome)}
            </p>
            <p
              className="mx-auto mt-2 max-w-xs text-[var(--tinta-suave)]"
              style={{ fontSize: "var(--t-sm)", lineHeight: 1.6 }}
            >
              {C.escolhaGravacao}
            </p>
            {/* DIRETO NO EDITOR, SEM LOGIN (30/09).
                O botão era "Entrar na minha conta", que passa por magic link
                até o painel, e só de lá se chega ao editor. Medido no suporte:
                194 compradores escreveram "paguei e cadê a música", metade em
                menos de 30 minutos, e só 23% deles tinham chegado ao editor.
                O link com o token é a credencial (é o mesmo do e-mail), e é lá
                que a música toca inteira, o MP3 baixa e as fotos sobem. O
                login continua, embaixo, pra quem quer voltar depois.

                EM TESTE (`obrigado_direto`): A é a tela de antes (botão da
                conta), B é esta. Leitura: comprador que abre o editor em 1h,
                ticket de "cadê a música" por comprador e vídeo vendido. */}
            {!direto ? (
              <button
                type="button"
                onClick={entrarNaMinhaConta}
                disabled={entrando}
                className="cta mt-5 inline-flex items-center gap-2 rounded-full px-8 py-4 font-medium disabled:opacity-70"
                style={{ fontSize: "var(--t-base)" }}
              >
                {entrando ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
                {C.entrarBotao}
              </button>
            ) : (
            <>
            <a
              href={`/editar/${presente.tokenEdicao}`}
              onClick={() => trackEvent("obrigado_ouvir_click", {})}
              className="cta mt-5 inline-flex items-center gap-2 rounded-full px-8 py-4 font-medium"
              style={{ fontSize: "var(--t-base)" }}
            >
              <ArrowRight className="h-4 w-4" />
              {C.ouvirBotao}
            </a>
            <p className="mx-auto mt-2 max-w-xs text-[var(--tinta-suave)]" style={{ fontSize: "var(--t-xs)", lineHeight: 1.55 }}>
              {C.depoisDeAbrir}
            </p>
            {presente.token && (
              <div className="mt-4 flex flex-col items-stretch gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    const link = `${window.location.origin}/p/${presente.token}`;
                    trackEvent("obrigado_copiar_link", {});
                    // RESERVA QUANDO A ÁREA DE TRANSFERÊNCIA RECUSA (08/10).
                    // Navegador de app (Instagram, Gmail) e Safari antigo
                    // recusam ou nem têm `clipboard`, e o `catch {}` vazio
                    // deixava o botão mudo: a pessoa tocava e nada acontecia.
                    // O `prompt` mostra o link já selecionado pra copiar na mão.
                    try {
                      if (!navigator.clipboard) throw new Error("sem clipboard");
                      await navigator.clipboard.writeText(link);
                      setCopiado(true);
                      window.setTimeout(() => setCopiado(false), 2500);
                    } catch {
                      trackEvent("obrigado_copiar_link_falhou", {});
                      window.prompt(C.copiarNaMao, link);
                    }
                  }}
                  className="inline-flex h-11 items-center justify-center rounded-full border border-[var(--acento)]/40 font-medium"
                  style={{ fontSize: "var(--t-sm)" }}
                >
                  {copiado ? C.copiado : C.copiarLink}
                </button>
                {C.enviarZap && (
                  <a
                    href={`https://wa.me/?text=${encodeURIComponent(
                      `${C.zapTexto(presente.nome)} ${typeof window !== "undefined" ? window.location.origin : MARCA.url}/p/${presente.token}`,
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => trackEvent("obrigado_enviar_zap", {})}
                    className="inline-flex h-11 items-center justify-center rounded-full font-medium text-white"
                    style={{ fontSize: "var(--t-sm)", background: "#25D366" }}
                  >
                    {C.enviarZap}
                  </a>
                )}
              </div>
            )}
            <button
              type="button"
              onClick={entrarNaMinhaConta}
              disabled={entrando}
              className="mt-4 inline-flex items-center gap-1 underline underline-offset-2 text-[var(--tinta-suave)] disabled:opacity-60"
              style={{ fontSize: "var(--t-xs)" }}
            >
              {entrando && <Loader2 className="h-3 w-3 animate-spin" />}
              {C.contaDiscreta}
            </button>
            </>
            )}
            {presente.gerando && (
              <p className="mt-3 text-[var(--tinta-suave)]" style={{ fontSize: "var(--t-xs)" }}>
                {C.aindaSaindo}
              </p>
            )}
            {/* Logo abaixo do botão, e não no rodapé: é aqui que a pessoa
                decide se clica agora ou "espera chegar". Ver `entregaPorLink`. */}
            <p
              className="mx-auto mt-4 max-w-xs text-[var(--tinta-suave)]"
              style={{ fontSize: "var(--t-xs)", lineHeight: 1.55 }}
            >
              {C.entregaPorLink}
            </p>
          </div>
        )}

        {/* TESTE `video_agora` (a ligar): no B, o vídeo-presente por R$ 19,90
            só nesta tela, ABAIXO da ação principal (ouvir/montar), nunca
            acima. No A nada aparece (o componente só registra a exposição).
            Quem decide elegibilidade, braço e preço é o servidor
            (`video-agora.ts`); daqui só sai a pergunta. Só Serenata e pt;
            crédito e cortesia ficam de fora pelo servidor (sem dinheiro).
            Ballad desde 15/12: inglês e espanhol, US$ 9. */}
        {(ehBallad() ? locale === "en" || locale === "es" : locale === "pt") && presente?.tokenEdicao && (
          <CartaoVideoAgora tokenEdicao={presente.tokenEdicao} className="mt-8" locale={locale} />
        )}

        {/* TESTE `outra_musica_24h` (08/10): no B, o cartão "Faça outra pra
            mais alguém" logo abaixo das ações principais, por 24h a partir do
            pagamento. No A não aparece nada (o componente só mede a
            exposição). Só pt, e só com o presente na mão: o `token_edicao` é a
            credencial da cobrança, a mesma do atalho lá embaixo. */}
        {locale === "pt" && presente?.tokenEdicao && (
          <CartaoOutraMusica24h
            tokenEdicao={presente.tokenEdicao}
            tokenPublico={presente.token || null}
            origem="obrigado"
            emailConhecido={email ?? null}
            className="mt-8"
          />
        )}

        {/* Com o botão na tela, o caça-ao-e-mail vira ruído: os três passos
            começavam com "abra o e-mail", que passa a contradizer o caminho
            curto. Vira uma linha de rodapé. */}
        {presente ? (
          <p
            className="mt-6 text-center text-[var(--tinta-suave)]"
            style={{ fontSize: "var(--t-sm)", lineHeight: 1.6 }}
          >
            {C.tambemMandamos}{" "}
            {email ? <><strong className="text-[var(--tinta)]">{email}</strong></> : C.seuEmail}
            {C.praNaoPerder}
          </p>
        ) : (
        <>
        {/* O AVISO que justifica a página: olhar o spam. Em destaque, porque é
            o ponto onde a pessoa mais se perde num remetente novo. */}
        <div className="mt-8 rounded-[var(--raio-lg)] border border-[var(--acento)]/25 bg-[var(--acento)]/5 p-5">
          <div className="flex gap-3">
            <Inbox className="mt-0.5 h-5 w-5 shrink-0 text-[var(--acento)]" />
            <div>
              <p className="font-medium" style={{ fontSize: "var(--t-sm)" }}>
                {C.naoAchou}
              </p>
              <p
                className="mt-1 text-[var(--tinta-suave)]"
                style={{ fontSize: "var(--t-sm)", lineHeight: 1.6 }}
              >
                {C.ondeOlhar}
              </p>
            </div>
          </div>
        </div>

        {/* Os 3 passos, pra não deixar dúvida do que fazer com o e-mail. */}
        <ol className="mt-8 space-y-4">
          {[
            { icon: Mail, txt: C.passos[0] },
            { icon: Pencil, txt: C.passos[1] },
            { icon: Check, txt: C.passos[2] },
          ].map((p, i) => (
            <li key={i} className="flex items-center gap-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-[var(--tinta-fraca)] text-[var(--acento)]">
                <p.icon className="h-4 w-4" />
              </span>
              <span style={{ fontSize: "var(--t-sm)", lineHeight: 1.5 }}>{p.txt}</span>
            </li>
          ))}
        </ol>
        </>
        )}

        {/* SOLICITAR A MÚSICA PELO WHATSAPP.
            Não é "precisa de ajuda?", é o pedido que a pessoa realmente tem.
            Medido em 18/08: 248 dos 294 compradores nunca entraram na conta,
            e quem digitou o e-mail errado não tem canal nenhum. Ela some, e a
            gente só descobre pelo ticket.

            A mensagem já vai escrita com nome, título e código da música. O
            atendente recebe "oi" e gasta três mensagens perguntando quem é;
            assim ele já procura e responde. É esse trabalho que o botão
            existe pra poupar. */}
        {/* Pela MARCA, não pelo idioma: o espanhol da Ballad também não tem
            WhatsApp nenhum. */}
        {!ehBallad() && (() => {
          const zap = linkSuporte({
            locale: locale === "es" ? "es" : "pt",
            motivo: "receber",
            nome: presente?.nome ?? null,
            titulo: presente?.titulo ?? null,
            token: presente?.tokenEdicao?.slice(0, 8) ?? null,
          });
          if (!zap) return null;
          return (
            <div className="mx-auto mt-10 max-w-md rounded-[var(--raio-lg)] border border-[#25D366]/40 bg-[#25D366]/[0.06] p-5 text-center">
              <p className="font-medium" style={{ fontSize: "var(--t-base)" }}>
                {tz.receberTitulo}
              </p>
              <p
                className="mx-auto mt-1.5 max-w-sm text-[var(--tinta-suave)]"
                style={{ fontSize: "var(--t-sm)", lineHeight: 1.55 }}
              >
                {tz.receberSub}
              </p>
              <a
                href={zap}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => trackEvent("suporte_zap_click", { origem: "obrigado" })}
                className="mt-4 inline-flex h-12 w-full items-center justify-center gap-2 rounded-full font-medium text-white transition-opacity hover:opacity-90"
                style={{ fontSize: "var(--t-sm)", background: "#25D366" }}
              >
                {tz.receberBotao}
              </a>
            </div>
          );
        })()}

        {/* DISCRETO, e de propósito.
            A ação desta tela é UMA: montar o presente. O comprador ainda nem
            viu o dele pronto, então um cartão vendendo a segunda música
            competiria com a primeira e faria ele sair sem montar nada. O
            cartão inteiro fica no editor, que é depois. Aqui é só uma porta
            visível pra quem já sabe que quer outra, que é o caso de quem
            comprou pensando em duas pessoas. */}
        {/* Na Ballad Gift (16/10) o convite também aparece, em inglês e em
            espanhol: ele é só a porta pro `/criar` (ou `/es/criar`) a preço
            cheio, cobrado pelo Stripe como a primeira, e a letra sai de graça
            de novo. Fica de fora lá só o pacote barato, que é produto
            brasileiro, em PIX. */}
        <div className="mt-10 text-center">
          <ConviteOutraMusica
            locale={ehBallad() ? (locale === "es" ? "es" : "en") : locale === "es" ? "es" : "pt"}
            origem="obrigado"
            variante="discreto"
          />
          {/* E, logo abaixo, o caminho BARATO pra quem já decidiu.
              O convite acima manda pro `/criar`, que é o funil inteiro a preço
              cheio, e era a única porta que existia aqui: em agosto, 32
              recompras saíram a R$ 38+ (R$ 1.317,40) quando o pacote teria
              cobrado R$ 896. O pacote precisa do `token_edicao` desta compra
              pra cobrar sem login, por isso só aparece com o presente na mão. */}
          {!ehBallad() && presente?.tokenEdicao && (
            <AtalhoOutraMusica
              locale={locale === "es" ? "es" : "pt"}
              tokenEdicao={presente.tokenEdicao}
              origem="obrigado"
            />
          )}
          {/* Na Ballad, o mesmo caminho barato pelo Stripe (teste `extra_ballad`, 28/10). */}
          {ehBallad() && presente?.tokenEdicao && (
            <AtalhoExtraBallad
              locale={locale === "es" ? "es" : "en"}
              tokenEdicao={presente.tokenEdicao}
              origem="obrigado"
            />
          )}
        </div>

        <p
          className="mt-8 text-center text-[var(--tinta-suave)]"
          style={{ fontSize: "var(--t-xs)", lineHeight: 1.6 }}
        >
          {presente
            ? C.semPressa
            : C.podeFechar}
          {C.qualquerCoisa}{" "}
          <a
            href={`mailto:${MARCA.emailContato}`}
            // Mesmo tratamento: 44px sem empurrar a frase em volta.
            className="-my-3 inline-flex h-11 items-center py-3 text-[var(--acento)] underline underline-offset-2"
          >
            {MARCA.emailContato}
          </a>
          .
        </p>
      </main>
    </div>
  );
}

