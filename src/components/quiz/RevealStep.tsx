import { useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  gerarRefroes,
  gerarRefroesStream,
  montarLetra,
  montarLetraStream,
  finalizarLetra,
  type RefroesGerados,
} from "@/lib/coautoria";
import { getOrCreateSessionId, getStoredAttribution } from "@/lib/session-context";
import type { LetraGerada } from "@/lib/letra-prompt";
import { useQuizStore } from "@/lib/quiz-store";
import { primeiraVez, trackEvent, trackEventOnce } from "@/lib/track";
import { leadGa4 } from "@/lib/ga4";
import { irParaCheckout } from "@/lib/checkout";
import { Button } from "@/components/ui/button";
import { MusicaDaSessao, type EstadoMusica } from "@/components/quiz/MusicaDaSessao";
import { AvisarWhatsApp } from "@/components/quiz/AvisarWhatsApp";
import { PreviaPresente } from "@/components/quiz/PreviaPresente";
import { EscolherRefrao } from "@/components/quiz/coautoria/EscolherRefrao";
import { EditorLetra } from "@/components/quiz/coautoria/EditorLetra";
import { QrCode } from "lucide-react";
import { type Locale, caminho } from "@/lib/i18n";
import { APartirDe } from "@/components/quiz/PrecoDaOferta";
import { t } from "@/lib/textos";
import { ehArgentina } from "@/lib/mercado-es";
import { varianteDe, variantesAtuais, FORA } from "@/lib/experimentos";
import { ehBallad } from "@/lib/marca-identidade";
import { EXP_ESPERA_VIVA, entraNaEsperaViva, esperaVivaLigada } from "@/lib/espera-viva";
import { EsperaViva } from "@/components/quiz/EsperaViva";
import { faltouHistoria } from "@/lib/erro-historia";
import { chaveDosRefroes, pegarRefroesAdiantados } from "@/lib/letra-na-revisao";

// A REVELAÇÃO — agora é COAUTORIA, não letra pronta.
//
// Fluxo: escolher o refrão (2 opções) → editar a letra montada em cima dele
// → confirmar. Só no confirmar a música dispara, porque a letra não é final
// antes disso. Continua ANTES do pagamento (regra do CLAUDE.md).
//
// É a mecânica do LoveTune, enxugada pra 2 etapas: quando a pessoa escolhe e
// edita, a letra vira dela, e pagar é quase consequência.

// Frases de loading HONESTAS. Nada de barra que trava em 99% (anti-padrão da
// Cantoria).


type Fase =
  | { t: "carregando"; msg: string; parcial?: string; refroes?: string[] }
  | { t: "refroes"; dados: RefroesGerados }
  | { t: "editando"; letra: LetraGerada }
  | { t: "revelando"; letra: LetraGerada }
  | { t: "erro"; msg: string; tentar: () => void }
  /** O modelo recusou a história duas vezes: curta, cortada ou sem sentido. */
  | { t: "historia-curta" }
  | { t: "sem-dados" };

// Com SSR a store persistida começa VAZIA e só hidrata depois do mount. Sem
// esperar, a geração dispara sem a história e a letra sai genérica. Este hook
// segura tudo até os dados existirem.
function useStoreHidratada() {
  const [hidratada, setHidratada] = useState(() =>
    typeof window === "undefined" ? false : useQuizStore.persist.hasHydrated(),
  );
  useEffect(() => {
    if (hidratada) return;
    const unsub = useQuizStore.persist.onFinishHydration(() => setHidratada(true));
    if (useQuizStore.persist.hasHydrated()) setHidratada(true);
    return unsub;
  }, [hidratada]);
  return hidratada;
}

// TETO DO "OUTRA OPÇÃO" (16/10). Sem teto, cada toque gasta uma chamada do
// limite de 24 por hora da sessão: uma pessoa regerou ~20 vezes em 9 minutos
// e ficou travada uma hora sem conseguir montar a letra (10 sessões bateram
// o limite em 3 dias, 5 nunca finalizaram). Cinco opções novas é mais do que
// quase todo mundo usa, e sobra folga pra letra.
const MAX_REGERAR = 5;

export function RevealStep({ locale = "pt" }: { locale?: Locale }) {
  const T = t(locale);
  const respostas = useQuizStore((s) => s.respostas);
  const hidratada = useStoreHidratada();
  const [fase, setFase] = useState<Fase>({ t: "carregando", msg: "" });
  const [loadingIdx, setLoadingIdx] = useState(0);
  const [regerando, setRegerando] = useState(false);
  const [finalizando, setFinalizando] = useState(false);
  const [estadoMusica, setEstadoMusica] = useState<EstadoMusica>("gerando");
  /** A prévia cortou aos 40s e o paywall subiu. Recolhe o pedido de WhatsApp. */
  const [paywallSubiu, setPaywallSubiu] = useState(false);
  const jaComecou = useRef(false);
  /** Quantas vezes pediu "outra opção" de refrão. Ver `MAX_REGERAR`. */
  const regeracoes = useRef(0);
  /** TESTE `espera_viva` (`espera-viva.ts`): a espera dos refrões no braço B. */
  const [esperaViva, setEsperaViva] = useState(false);

  // respostas VIVAS (pós-hidratação), nunca o snapshot do render.
  const vivas = () => useQuizStore.getState().respostas;
  const temHistoria = (r: Record<string, unknown>) =>
    Boolean(String(r.historia1 ?? "").trim() || String(r.historia2 ?? "").trim());

  // ── TESTE `letra_na_revisao` (`letra-na-revisao.ts`) ─────────────
  //
  // A primeira chamada dos refrões. No B, a revisão pode ter disparado essa
  // mesma chamada (mesma sessão, mesmo idioma, mesmas respostas) e guardado
  // a promessa: aqui ela é reaproveitada, sem chamar o servidor de novo e,
  // portanto, sem cobrar o teto duas vezes. Respostas diferentes dão outra
  // chave e caem na chamada normal, exatamente como no A.
  //
  // Se a promessa adiantada falhou, uma chamada nova (a de sempre): a falha
  // da revisão não pode virar tela de erro que o A não teria mostrado.
  // "Outra opção" e "tentar de novo" nunca passam por aqui com a promessa: ela
  // é consumida no primeiro uso.
  async function primeirosRefroes(aoVivo = false): Promise<RefroesGerados> {
    const sessionId = getOrCreateSessionId();
    const adiantada = pegarRefroesAdiantados(chaveDosRefroes(sessionId, vivas(), locale));
    if (adiantada) {
      try {
        const dados = await adiantada.promessa;
        trackEvent("letra_adiantada_usada", {
          pronta: adiantada.pronta,
          idade_s: Math.round(adiantada.idadeMs / 1000),
        });
        return dados;
      } catch (err) {
        trackEvent("letra_adiantada_falhou", {
          motivo: err instanceof Error ? err.message.slice(0, 120) : "desconhecido",
        });
      }
    }
    // TESTE `espera_viva` B: os refrões aparecem enquanto são escritos. Se o
    // fluxo falhar (recusa, sobrecarga, parado), cai na chamada de sempre, que
    // insiste na recusa. Evento pra ver a queda no painel.
    if (aoVivo) {
      try {
        return await refroesComStreaming(sessionId);
      } catch (err) {
        trackEvent("refroes_stream_falhou", {
          motivo: err instanceof Error ? err.message.slice(0, 120) : "desconhecido",
        });
        setFase({ t: "carregando", msg: T.loadingLetra[0] });
      }
    }
    return gerarRefroes({ data: { sessionId, respostas: vivas(), locale } });
  }

  /** Lê o fluxo dos refrões e vai pintando os dois na espera. Sem `final`, lança. */
  async function refroesComStreaming(sessionId: string): Promise<RefroesGerados> {
    const resp = (await gerarRefroesStream({
      data: { sessionId, respostas: vivas(), locale },
    })) as unknown as Response;
    if (!resp?.body) throw new Error("sem corpo no stream");
    const leitor = resp.body.getReader();
    const dec = new TextDecoder();
    let sobra = "";
    let final: RefroesGerados | null = null;
    // Mesmo limite da letra: parado 25s, ou 60s no total, desiste e cai no antigo.
    const inicio = Date.now();
    const lerComLimite = () =>
      Promise.race([
        leitor.read(),
        new Promise<never>((_, rej) =>
          setTimeout(
            () => rej(new Error("stream parado")),
            Math.max(1000, Math.min(25_000, 60_000 - (Date.now() - inicio))),
          ),
        ),
      ]);
    for (;;) {
      let pedaco: ReadableStreamReadResult<Uint8Array>;
      try {
        pedaco = await lerComLimite();
      } catch (err) {
        void leitor.cancel().catch(() => {});
        throw err;
      }
      const { done, value } = pedaco;
      if (done) break;
      sobra += dec.decode(value, { stream: true });
      const linhas = sobra.split("\n");
      sobra = linhas.pop() ?? "";
      for (const linha of linhas) {
        if (!linha.trim()) continue;
        let msg: { refroes?: string[]; final?: RefroesGerados; erro?: string };
        try {
          msg = JSON.parse(linha);
        } catch {
          continue;
        }
        if (msg.erro) throw new Error(msg.erro);
        if (msg.refroes?.length) setFase({ t: "carregando", msg: "", refroes: msg.refroes });
        if (msg.final) final = msg.final;
      }
    }
    if (!final) throw new Error("stream terminou sem os refrões");
    return final;
  }

  // ── A VARIANTE B: DIRETO AO PONTO ─────────────────────────────
  //
  // Mesmas funções do A, sem as perguntas. Escolhe o primeiro refrão sozinho,
  // monta a letra e finaliza: a pessoa sai do quiz e a próxima coisa que vê é
  // a música dela.
  //
  // O primeiro refrão não é sorteio: `gerarRefroes` devolve a lista na ordem
  // que o modelo escreveu, e a primeira é a que ele considerou melhor. É a
  // mesma que 84% das pessoas escolhem quando são perguntadas.
  //
  // Erro aqui cai na MESMA tela de erro do A, com "tentar de novo": o teste é
  // sobre atrito, não sobre robustez, e uma variante que falha diferente
  // mediria outra coisa.
  async function caminhoDireto() {
    setFase({ t: "carregando", msg: T.loadingLetra[0] });
    try {
      const dados = await primeirosRefroes();
      const letra = await montarLetra({
        data: {
          sessionId: getOrCreateSessionId(),
          respostas: vivas(),
          refrao: dados.refroes[0],
          locale,
        },
      });
      trackEventOnce("fluxo_direto", "v1");
      await finalizar(letra.letra, letra);
    } catch (err) {
      console.error("[fluxo-direto] falhou:", err);
      if (pedirMaisHistoria(err)) return;
      setFase({ t: "erro", msg: T.naoConsegui, tentar: () => caminhoDireto() });
    }
  }

  /**
   * "Tente de novo" não resolve história curta: o mesmo pedido volta com a
   * mesma recusa. Aqui a saída é contar mais (11/12).
   */
  function pedirMaisHistoria(err: unknown): boolean {
    if (!faltouHistoria(err)) return false;
    trackEvent("coautoria_historia_curta", {});
    setFase({ t: "historia-curta" });
    return true;
  }

  async function carregarRefroes(regen = false, aoVivo = false) {
    if (regen) {
      if (regeracoes.current >= MAX_REGERAR) return;
      regeracoes.current += 1;
      setRegerando(true);
    } else setFase({ t: "carregando", msg: T.loadingLetra[0] });
    try {
      // Só a carga inicial pode reaproveitar a revisão (`primeirosRefroes`);
      // a regeração é sempre uma chamada nova.
      const dados = regen
        ? await gerarRefroes({
            data: { sessionId: getOrCreateSessionId(), respostas: vivas(), locale },
          })
        : await primeirosRefroes(aoVivo);
      setFase({ t: "refroes", dados });
      trackEventOnce("coautoria_refroes", "v1");
    } catch (err) {
      console.error("[coautoria] refrões falharam:", err);
      // A REGERAÇÃO QUE FALHA NÃO APAGA O QUE ESTAVA NA TELA (16/10). Antes
      // ela trocava os dois refrões pela tela de erro, e quem já tinha um
      // bom ficava sem nenhum. Os refrões de antes continuam escolhíveis.
      if (regen) return;
      if (pedirMaisHistoria(err)) return;
      setFase({ t: "erro", msg: T.naoConsegui, tentar: () => carregarRefroes() });
    } finally {
      setRegerando(false);
    }
  }

  async function escolherRefrao(refrao: string) {
    setFase({ t: "carregando", msg: T.loadingRefrao });
    trackEvent("coautoria_refrao_escolhido", {});
    const dados = { sessionId: getOrCreateSessionId(), respostas: vivas(), refrao, locale };
    try {
      // ── A LETRA APARECENDO, EM VEZ DE 13 SEGUNDOS DE TELA PARADA ──
      //
      // Medido em 30/08: a chamada leva 13,5s. Esse tempo nao cai. O que muda
      // e a pessoa VER a letra sendo escrita, verso a verso, no lugar de uma
      // frase parada.
      //
      // Se qualquer coisa der errado no caminho novo, cai no antigo abaixo,
      // que continua intacto. Streaming e ganho de percepcao: nao pode custar
      // a entrega.
      const letra = await comStreaming(dados);
      setFase({ t: "editando", letra });
    } catch (err) {
      // ── A QUEDA NAO PODE SER MUDA ────────────────────────────
      //
      // Se o framework serializar em vez de transmitir, tudo continua
      // FUNCIONANDO: o cliente estoura aqui e cai no `montarLetra` de
      // sempre. A tela fica igual, a letra sai igual — e cada letra passa a
      // custar DUAS chamadas ao Claude, sem ninguem perceber. Apareceria so
      // na fatura, dias depois.
      //
      // Este evento e o que transforma isso num numero visivel no painel em
      // minutos. Se ele disparar em toda sessao, o streaming nao pegou e o
      // certo e voltar atras.
      trackEvent("letra_stream_falhou", {
        motivo: err instanceof Error ? err.message.slice(0, 120) : "desconhecido",
      });
      console.error("[coautoria] streaming falhou, tentando o caminho antigo:", err);
      try {
        // Respiro antes do caminho antigo (16/10): a falha do stream quase
        // sempre é sobrecarga, que passa em segundos. Pedir de novo no mesmo
        // instante era bater na mesma parede.
        await new Promise((r) => setTimeout(r, 1500));
        const letra = await montarLetra({ data: dados });
        setFase({ t: "editando", letra });
      } catch (err2) {
        console.error("[coautoria] montar letra falhou:", err2);
        if (pedirMaisHistoria(err2)) return;
        setFase({ t: "erro", msg: T.naoMontei, tentar: () => escolherRefrao(refrao) });
      }
    }
  }

  /**
   * Le o fluxo linha a linha e vai pintando a letra na tela.
   *
   * O canal e uma linha de JSON por mensagem: varias `{parcial}` e um `{final}`.
   * Sem `final`, isto LANCA — e quem chama cai no `montarLetra` de sempre.
   */
  async function comStreaming(dados: {
    sessionId: string;
    respostas: Record<string, unknown>;
    refrao: string;
    locale: string;
  }): Promise<LetraGerada> {
    const resp = (await montarLetraStream({ data: dados })) as unknown as Response;
    if (!resp?.body) throw new Error("sem corpo no stream");
    const leitor = resp.body.getReader();
    const dec = new TextDecoder();
    let sobra = "";
    let texto = "";
    let final: LetraGerada | null = null;
    // ── O FLUXO PODE PARAR CALADO (01/10) ─────────────────────────
    // O servidor responde 200 e o texto deixa de chegar: sem limite, a tela
    // ficava em "escrevendo a letra" pra sempre e o caminho antigo nunca era
    // tentado (o dono pegou isso testando a Ballad). Parado 25s, ou 75s no
    // total, cancela e LANÇA: quem chama cai no `montarLetra`.
    const inicio = Date.now();
    const lerComLimite = () =>
      Promise.race([
        leitor.read(),
        new Promise<never>((_, rej) =>
          setTimeout(
            () => rej(new Error("stream parado")),
            Math.max(1000, Math.min(25_000, 75_000 - (Date.now() - inicio))),
          ),
        ),
      ]);
    for (;;) {
      let pedaco: ReadableStreamReadResult<Uint8Array>;
      try {
        pedaco = await lerComLimite();
      } catch (err) {
        void leitor.cancel().catch(() => {});
        throw err;
      }
      const { done, value } = pedaco;
      if (done) break;
      sobra += dec.decode(value, { stream: true });
      const linhas = sobra.split("\n");
      sobra = linhas.pop() ?? "";
      for (const linha of linhas) {
        if (!linha.trim()) continue;
        let msg: { parcial?: string; final?: LetraGerada; erro?: string };
        try {
          msg = JSON.parse(linha);
        } catch {
          continue;
        }
        if (msg.erro) throw new Error(msg.erro);
        if (msg.parcial) {
          texto += msg.parcial;
          setFase({ t: "carregando", msg: T.loadingRefrao, parcial: texto });
        }
        if (msg.final) final = msg.final;
      }
    }
    if (!final) throw new Error("stream terminou sem a letra");
    return final;
  }

  // `baseDireta` existe pro caminho B, que finaliza sem nunca ter passado
  // pela fase "editando" (e portanto sem `fase.letra` pra ler).
  async function finalizar(letraEditada: string, baseDireta?: LetraGerada) {
    const base = baseDireta ?? (fase.t === "editando" ? fase.letra : null);
    if (!base) return;
    setFinalizando(true);
    try {
      const pedido = {
        sessionId: getOrCreateSessionId(),
        respostas: vivas(),
        letra: letraEditada,
        titulo: base.titulo,
        estiloSuno: base.estilo_suno,
        versoDestaque: base.verso_destaque,
        locale,
        // Pro caso de a linha do lead nunca ter chegado ao banco (rede caiu
        // no passo do e-mail): o servidor cria com eles (29/10).
        email: useQuizStore.getState().email ?? null,
        attribution: getStoredAttribution() as Record<string, unknown> | null,
      };
      let r = await finalizarLetra({ data: pedido });

      // ── `musicaId` NULO NÃO É SUCESSO ─────────────────────────
      //
      // `finalizarLetra` resolve normalmente mesmo quando não conseguiu criar
      // a música, e este código tratava isso como se tudo tivesse dado certo:
      // gravava `letra_finalizada`, mostrava a letra e mandava a pessoa pra
      // oferta, onde ela era barrada por falta de música. Doze casos em 7
      // dias, todos com a letra escrita e nenhum com música.
      //
      // A causa principal está consertada no servidor (a linha do quiz agora
      // é criada em vez de faltar). Esta é a segunda camada, pra qualquer
      // OUTRA causa: uma tentativa a mais, que é grátis — sem música criada
      // não há Suno gasto, e a idempotência do servidor impede duplicar se a
      // primeira tiver funcionado no meio do caminho.
      if (!r?.musicaId) {
        trackEvent("finalizar_sem_musica", { tentativa: 1 });
        r = await finalizarLetra({ data: pedido });
        // Ainda nada: registra alto. Não dá pra consertar da tela, mas o
        // `vigiaGeracao` varre o banco de 10 em 10 minutos e este evento é o
        // que permite saber que existiu.
        if (!r?.musicaId) trackEvent("finalizar_sem_musica", { tentativa: 2 });
      }
      // A letra grátis é quando a visita vira lead. Uma vez por SESSÃO, a
      // régua do `trackEventOnce` (auditoria 30/09): a refação grátis finaliza
      // de novo, e sem a dedupe cada refação seria um lead a mais no GA4.
      if (primeiraVez("letra_finalizada", "v1")) {
        void trackEvent("letra_finalizada", { titulo: base.titulo });
        leadGa4();
      }
      // Guarda a letra final ANTES de revelar: é o que permite voltar pra
      // esta tela depois sem recomeçar a coautoria.
      useQuizStore.getState().setLetraFinal({
        titulo: base.titulo,
        letra: letraEditada,
        estiloSuno: base.estilo_suno,
        versoDestaque: base.verso_destaque,
        // De QUAL sessão é esta letra. Sem isso ela valia pra sempre, e quem
        // voltava pra escrever outra caía na revelação da anterior. Ver o
        // comentário do campo em `quiz-store.ts`.
        sessionId: getOrCreateSessionId(),
      });
      setFase({ t: "revelando", letra: { ...base, letra: letraEditada } });
    } catch (err) {
      console.error("[coautoria] finalizar falhou:", err);
      // A `base` vai JUNTO no "tentar de novo" (08/10). No caminho B a fase
      // nunca foi "editando", então `finalizar` sem `baseDireta` achava base
      // nula e voltava calado: o botão não fazia nada e a pessoa ficava presa
      // na tela de erro.
      setFase({ t: "erro", msg: T.naoPreparei, tentar: () => finalizar(letraEditada, base) });
    } finally {
      setFinalizando(false);
    }
  }

  // Começa UMA vez, depois de hidratar e com história.
  useEffect(() => {
    if (!hidratada || jaComecou.current) return;

    // JÁ TEM LETRA? Volta direto pra revelação, sem refazer a coautoria.
    //
    // É o conserto de quem sai desta tela (pra ver a oferta, ou tocando em
    // voltar sem querer) e tenta retornar: antes caía em "Qual refrão fica
    // melhor?", perdia a letra escolhida e queimava outra chamada de IA.
    // SÓ SE A LETRA FOR DESTA SESSÃO.
    //
    // O atalho existe pra quem sai desta tela e volta (ver acima). Sem a
    // conferência de sessão ele pegava também quem começou um quiz NOVO com
    // uma letra velha guardada no navegador: a tela abria a revelação da
    // música anterior, com o título antigo, e a barra parava em ~93% pra
    // sempre — porque a checagem procura a música da sessão nova, que ainda
    // não existe.
    //
    // Reproduzido em 31/08 às 23:53, com o título de uma sessão das 21:36 na
    // tela. Letra sem `sessionId` (gravada antes desta versão) conta como de
    // outra sessão: o pior caso vira refazer a coautoria, que é o certo.
    const guardada = useQuizStore.getState().letraFinal;
    const jaEscrita = guardada?.sessionId === getOrCreateSessionId() ? guardada : null;
    if (jaEscrita) {
      jaComecou.current = true;
      setFase({
        t: "revelando",
        letra: {
          titulo: jaEscrita.titulo,
          letra: jaEscrita.letra,
          estilo_suno: jaEscrita.estiloSuno,
          verso_destaque: jaEscrita.versoDestaque,
        },
      });
      return;
    }

    if (!temHistoria(vivas())) {
      setFase({ t: "sem-dados" });
      return; // sem marcar jaComecou: se a história chegar, começa.
    }
    jaComecou.current = true;
    // A ENTRADA NA TELA, que não era medida.
    //
    // Entre o último passo do quiz (`recado`) e o primeiro sinal desta tela
    // (`coautoria_refroes`, que só dispara com a letra JÁ escrita) somem 23%
    // das pessoas — 1.446 em 7 dias, com 127s de média e 240s no p90. Sem um
    // evento aqui não dá pra saber se elas desistem digitando o recado ou
    // esperando o modelo, e as duas causas pedem conserto oposto: uma é copy,
    // a outra é latência.
    trackEventOnce("coautoria_pedida", "v1", { fluxo: varianteDe("fluxo") ?? "A" });
    // A ESCOLHA DO CAMINHO, uma vez só. `varianteDe` lê o atributo que o
    // <head> já carimbou, então não pisca nem sorteia de novo.
    if (varianteDe("fluxo") === "B") caminhoDireto();
    else {
      // TESTE `espera_viva`: só a espera dos refrões da coautoria (o caminho
      // direto espera outra coisa). O exposto sai nos dois braços e só com o
      // teste ligado (`variantesAtuais` traz só quem tem carimbo no <html>).
      let aoVivo = false;
      if (entraNaEsperaViva(locale, ehBallad())) {
        const braco = variantesAtuais()[EXP_ESPERA_VIVA];
        if (braco) {
          void trackEventOnce("espera_viva_exposto", "v1", { braco });
          aoVivo = esperaVivaLigada(braco, locale, ehBallad());
          setEsperaViva(aoVivo);
        }
      }
      carregarRefroes(false, aoVivo);
    }
  }, [hidratada]); // eslint-disable-line react-hooks/exhaustive-deps

  // Frases de loading só na carga inicial dos refrões.
  useEffect(() => {
    if (fase.t !== "carregando" || fase.msg !== "") return;
    const id = setInterval(() => setLoadingIdx((i) => Math.min(i + 1, T.loadingLetra.length - 1)), 1600);
    return () => clearInterval(id);
  }, [fase]);

  // ── telas ──────────────────────────────────────────────────────
  if (fase.t === "carregando") {
    // Braço B do `espera_viva`: a espera dos refrões (não a da letra em volta
    // do refrão escolhido, que já mostra a letra nascendo).
    if (esperaViva && !fase.parcial && fase.msg !== T.loadingRefrao) {
      return <EsperaViva nome={respostas.nome as string | undefined} refroes={fase.refroes} />;
    }
    const msg = fase.msg === "" ? T.loadingLetra[loadingIdx] : fase.msg;
    return (
      <div className="flex flex-col items-center gap-6 py-8 text-center">
        {/* A espera mostra o PRESENTE, não uma bolinha girando: é o único
            momento em que a pessoa para e olha, e vem logo antes da tela em
            que a gente pede dinheiro. */}
        {/* Com a letra ja chegando, ela e a tela. O presente e a frase de
            espera saem: quem ja esta lendo a propria letra nao precisa de
            nada dizendo que ela esta sendo escrita. */}
        {fase.parcial ? (
          <div className="w-full max-w-md text-left">
            <p className="mb-3 text-center text-sm text-muted-foreground">{msg}</p>
            <p className="whitespace-pre-wrap font-serif text-[17px] leading-relaxed text-foreground">
              {fase.parcial}
              <span className="ml-0.5 inline-block h-[1.1em] w-[2px] translate-y-[3px] animate-pulse bg-primary align-middle" />
            </p>
          </div>
        ) : (
          <>
            <PreviaPresente nome={respostas.nome as string | undefined} locale={locale} />
            <p className="text-lg text-muted-foreground">{msg}</p>
          </>
        )}
      </div>
    );
  }

  if (fase.t === "erro") {
    return (
      <div className="flex flex-col items-center gap-4 py-16 text-center">
        <p className="text-muted-foreground">{fase.msg}</p>
        <Button onClick={fase.tentar}>{T.tentarDeNovo}</Button>
      </div>
    );
  }

  if (fase.t === "historia-curta") {
    // O louvor tem o passo da história dele (`quiz-flow-gospel.ts`).
    const passo = respostas.tipo === "louvor" ? "historia1_louvor" : "historia1";
    return (
      <div className="flex flex-col items-center gap-5 py-16 text-center">
        <p className="max-w-sm text-lg text-muted-foreground">{T.historiaCurta}</p>
        <Button onClick={() => window.location.assign(`${caminho("/criar", locale)}?step=${passo}`)}>
          {T.contarMais}
        </Button>
      </div>
    );
  }

  if (fase.t === "sem-dados") {
    return (
      <div className="flex flex-col items-center gap-4 py-16 text-center">
        <p className="text-lg font-semibold">{T.faltouImportante}</p>
        <p className="max-w-sm text-muted-foreground">
          {T.precisoDaHistoria}
        </p>
        <a href={`${caminho("/criar", locale)}?step=historia1`} className="underline underline-offset-4">
          {T.contarAHistoria}
        </a>
      </div>
    );
  }

  if (fase.t === "refroes") {
    return (
      <EscolherRefrao
        key={fase.dados.refroes.join("|")}
        dados={fase.dados}
        aoEscolher={escolherRefrao}
        aoRegerar={() => carregarRefroes(true)}
        podeRegerar={regeracoes.current < MAX_REGERAR}
        regerando={regerando}
        locale={locale}
      />
    );
  }

  if (fase.t === "editando") {
    return (
      <EditorLetra
        letraInicial={fase.letra.letra}
        aoFinalizar={finalizar}
        finalizando={finalizando}
        locale={locale}
      />
    );
  }

  // fase "revelando" — a música já está sendo gerada; mostra o presente.
  const letra = fase.letra;
  // Sem nome, o espanhol lia "una canción para você" (08/10).
  const nome =
    (respostas.nome as string) ||
    (locale === "en" ? "you" : locale === "es" ? (ehArgentina() ? "vos" : "ti") : "você");
  const bracoZap = varianteDe("zap_previa");
  const zapNaPrevia = bracoZap !== "A" && bracoZap !== FORA;

  return (
    <div className="space-y-6">
      {/* Mockup da PÁGINA PRESENTE: a letra aparece DENTRO do presente,
          faltando só a música (que o fake door desbloqueia). */}
      <div className="overflow-hidden rounded-3xl border bg-card shadow-lg">
        <div className="bg-gradient-to-b from-primary/10 to-transparent px-6 pb-4 pt-8 text-center">
          <p className="text-xs uppercase tracking-widest text-muted-foreground">
            {T.umaMusicaPra} {nome}
          </p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight">{letra.titulo}</h1>
        </div>

        <div className="px-6 pb-6">
          <MusicaDaSessao
            letra={letra.letra}
            aoMudarEstado={setEstadoMusica}
            aoTravarPrevia={() => setPaywallSubiu(true)}
            locale={locale}
          />
        </div>

        <div className="flex items-center justify-center gap-2 border-t bg-secondary/30 py-3 text-xs text-muted-foreground">
          <QrCode className="h-4 w-4" /> {T.linkEQr}
        </div>
      </div>

      {/* ── O PEDIDO DE WHATSAPP ACOMPANHA A PRÉVIA ─────────────────
         
          Ele só existia enquanto a música gerava. Em 30/08 a prévia passou a sair
          aos ~30s em vez de ~120s, e a janela encolheu junto, sem ninguém notar.
         
          Medido em 31/08: a mediana pra digitar e enviar é de 28 SEGUNDOS. Em 30s
          só 55% conseguem; em 45s, 74%. E a taxa caiu de ~65% pra ~42% na mesma
          semana em que a prévia acelerou.
         
          Os 28s também dizem outra coisa: digitar um telefone com máscara leva uns
          10s. O resto é DECIDIR se dá o número. Não falta tempo de digitação,
          falta tempo de decisão — e é isso que a janela maior compra.
         
          Agora ele vive também enquanto a prévia toca (mais ~40s de atenção
          ociosa: a pessoa está ouvindo, não lendo) e sai quando o paywall sobe.
          Pedir telefone por cima do momento de decidir a compra seria trocar a
          venda pelo insumo do atendimento.
         
          ATRÁS DE EXPERIMENTO, a 50%: esta é a tela do pico emocional do funil e
          não havia baseline por braço. O controle continua rodando pra comparar.

          FORA do cartão de propósito. Ali dentro é o mockup da PÁGINA
          PRESENTE, que é o produto aparecendo na tela; um formulário de
          captura dentro dele faz o presente parecer um cadastro. */}
      {estadoMusica === "pronta" && zapNaPrevia && !paywallSubiu && (
        <AvisarWhatsApp locale={locale} origem="previa" />
      )}

      {/* O CTA só existe DEPOIS que a prévia toca (ou falha).
          Antes ele ficava na tela durante os ~2min de geração: quem tocava
          nele ia pro paywall sem nunca ter ouvido a própria música, e voltar
          recomeçava a coautoria inteira. Além do desperdício, é a ordem
          errada — não se pede dinheiro antes de mostrar o produto. */}
      {estadoMusica === "gerando" ? (
        <p className="text-center text-sm text-muted-foreground">
          {T.prontaEmBreve}
        </p>
      ) : (
        <IrPagar nome={nome} locale={locale} />
      )}
    </div>
  );
}

// Daqui NÃO se vai mais direto pro gateway: vai pra tela de oferta
// (`?step=oferta`), que é a última superfície nossa antes do formulário da
// Perfect Pay. O `checkout_click` mudou de lugar junto — ele agora marca o
// clique em PAGAR, não o clique em "quero saber". Assim o funil separa quem
// desiste ao ver o preço de quem desiste no formulário de cartão.
function IrPagar({ nome, locale }: { nome: string; locale: Locale }) {
  const navigate = useNavigate();
  const T = t(locale);

  return (
    <div>
      <Button
        size="lg"
        className="cta w-full rounded-full border-0"
        onClick={() => {
          trackEvent("ver_oferta_click", {});
          navigate({ to: caminho("/criar", locale), search: { step: "oferta" } } as never);
        }}
      >
        {T.queroCantada(nome)}
      </Button>
      {/* O preço vinha CRAVADO aqui, em português e em real: o funil
          espanhol mostrava "A partir de R$ 37" no pico emocional, logo depois
          da pessoa ouvir a própria música. Depois passou a sair do catálogo de
          moeda; desde 18/08 sai do PLANO sorteado pra esta pessoa.
          Este é o primeiro preço que ela lê no funil inteiro — se ele não
          acompanhasse o teste, metade do tráfego leria um número aqui e
          encontraria outro na tela seguinte. */}
      <APartirDe
        locale={locale}
        frase={T.aPartirDe}
        className="mt-3 text-center text-xs text-muted-foreground"
      />
    </div>
  );
}
