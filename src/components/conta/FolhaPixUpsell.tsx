import { useState, type ComponentProps } from "react";
import { Loader2 } from "lucide-react";
import {
  criarPixUpsell,
  criarPixUpsellPorToken,
  type ResultadoPixUpsell,
} from "@/lib/criar-pix-upsell";
import { supabase } from "@/lib/supabase-client";
import { PixPagamento } from "@/components/quiz/PixPagamento";
import { FormularioCartao } from "@/components/quiz/FormularioCartao";
import { cobrarCartaoUpsell, cobrarCartaoUpsellPorToken } from "@/lib/criar-cartao-upsell";
import { trackEvent } from "@/lib/track";
import { Button } from "@/components/ui/button";
import { cpfValido, formatarCpf, soDigitosCpf } from "@/lib/cpf";
import { useQuizStore } from "@/lib/quiz-store";
import { OFERTAS } from "@/lib/creditos";
import { descontoNaTela, type Alvo } from "@/lib/cupom";
import { centavosDoVideo } from "@/lib/preco-video";
import { ORIGEM_VIDEO_AGORA, VIDEO_AGORA_CENTAVOS } from "@/lib/video-agora";
import { reaisDeCentavos } from "@/lib/indicacao";
import { TEMA_CLARO } from "@/lib/marca";

// A FOLHA DE PAGAMENTO DO UPSELL: música extra, quadro e vídeo. PIX OU
// cartão, os dois pelo Asaas, o que a pessoa preferir (dono, 02/10).
//
// Mesma tela do funil (`PixPagamento`), outra origem. O que muda aqui:
//
//   - quem paga está LOGADO, então o servidor sabe quem é sem perguntar;
//   - depois de pagar a pessoa NÃO vai pro `/obrigado`: ela já é cliente, e
//     o certo é ela ver o saldo novo no lugar onde clicou;
//   - o cartão é o NOSSO formulário (`FormularioCartao`, o mesmo do funil),
//     cobrado no Asaas por `criar-cartao-upsell.ts`. Até 02/10 o botão de
//     cartão saía pro checkout da Perfect Pay, e 5 vendas brasileiras
//     escorreram por ali a 11,39% depois de 26/09.
//
// ── SÓ EM PORTUGUÊS ──────────────────────────────────────────────
//
// Quem comprou no funil espanhol pagou em dólar, e a Woovi só faz PIX
// brasileiro. Lá o upsell segue no checkout hospedado — quem decide isso é o
// componente que abre esta folha, não ela.

type Fase =
  /**
   * O PASSO DE RESUMO, que esta folha nao tinha.
   *
   * Ate 11/09/2026 a cobranca nascia no `useEffect` de montagem: abrir a
   * folha pra ver o preco ja criava PIX na conta do gateway. E o mesmo
   * defeito que a folha do funil tinha e que foi consertado em 27/08 ("em 28
   * minutos nasceram 11 cobrancas, quase todas de quem so foi ver quanto
   * custava").
   *
   * E e ele que da lugar pra pedir o CPF quando o gateway exige, sem o que
   * este caminho ficava indisponivel inteiro.
   */
  | { t: "resumo" }
  | { t: "criando" }
  | { t: "pronto"; dados: Extract<ResultadoPixUpsell, { ok: true }> }
  | { t: "erro" }
  | { t: "cartao" }
  /** O banco segurou o cartão pra análise: o webhook libera quando aprovar. */
  | { t: "analise" }
  /**
   * O preço da /obrigado (teste `video_agora`) não vale mais: o servidor
   * recusou em vez de cobrar outro valor. Nada foi cobrado.
   */
  | { t: "expirou" };

export function FolhaPixUpsell({
  ofertaId,
  titulo,
  precoTexto,
  tokenEdicao,
  origem,
  aoPagar,
  aoFechar,
}: {
  ofertaId: string;
  /**
   * O vídeo oferecido na /obrigado (teste `video_agora`). Só diz DE ONDE vem o
   * pedido: o servidor confere o braço e a janela e decide o preço. Sem cupom
   * em cima (o servidor também ignora).
   */
  origem?: typeof ORIGEM_VIDEO_AGORA;
  /** Presente: quem chegou pelo link do editor, sem login. */
  tokenEdicao?: string;
  /** O que fazer depois de pagar. Por padrão, recarrega a tela. */
  aoPagar?: () => void;
  /** "Música extra", "Quadro para imprimir" — só pra pessoa se situar. */
  titulo: string;
  precoTexto: string;
  aoFechar: () => void;
}) {
  const [fase, setFase] = useState<Fase>({ t: "resumo" });
  // O CUPOM DA CAMPANHA (MUSICA10) vale nos extras também (dono, 07/10). A
  // folha mostra o preço com desconto e manda SÓ o código; o servidor
  // recalcula do catálogo. Sem cupom, nada muda.
  const cupomDaStore = useQuizStore((s) => s.cupom);
  const cupom = origem ? null : cupomDaStore;
  // O vídeo tem preço por música (teste `preco_video`), lido do token, como no servidor.
  const catalogoC =
    origem === ORIGEM_VIDEO_AGORA
      ? VIDEO_AGORA_CENTAVOS
      : ofertaId === "video" && tokenEdicao
      ? centavosDoVideo(tokenEdicao)
      : Math.round((OFERTAS.find((o) => o.id === ofertaId)?.precoBrl ?? 0) * 100);
  const desconto = descontoNaTela(cupom, "pt", catalogoC, ofertaId as Alvo);
  const precoMostrado = desconto?.por ?? precoTexto;
  const cupomDaCompra = desconto?.codigo;
  // Quando o servidor diz que o gateway exige CPF, o campo aparece. A tela
  // NAO sabe (nem deve saber) com qual gateway esta falando: com a Woovi o
  // campo nunca aparece, e nada aqui muda.
  const [precisaCpf, setPrecisaCpf] = useState(false);
  const [cpf, setCpf] = useState("");
  const [avisoCpf, setAvisoCpf] = useState<string | null>(null);
  const cpfOk = cpfValido(cpf);
  const [cobrando, setCobrando] = useState(false);
  const [erroCartao, setErroCartao] = useState<string | null>(null);

  function terminouDePagar() {
    // Recarregar é o padrão porque é o jeito honesto de garantir que saldo,
    // extrato e quadros venham do servidor já atualizados.
    if (aoPagar) aoPagar();
    else window.location.reload();
  }

  async function pagarNoCartao(dados: Parameters<ComponentProps<typeof FormularioCartao>["aoPagar"]>[0]) {
    setCobrando(true);
    setErroCartao(null);
    try {
      // As mesmas duas portas do PIX: o e-mail que recebe sai da sessão ou do
      // token, nunca do formulário.
      const r = tokenEdicao
        ? await cobrarCartaoUpsellPorToken({ data: { tokenEdicao, ofertaId, cupom: cupomDaCompra, origem, ...dados } })
        : await (async () => {
            const { data: sess } = await supabase.auth.getSession();
            const token = sess.session?.access_token;
            if (!token) return { ok: false, erro: "sem-sessao" } as const;
            return cobrarCartaoUpsell({ data: { token, ofertaId, cupom: cupomDaCompra, ...dados } });
          })();
      if (r.ok) {
        trackEvent("cartao_upsell_pago", { oferta: ofertaId, pago: r.pago });
        if (r.pago) terminouDePagar();
        else setFase({ t: "analise" });
        return;
      }
      trackEvent("cartao_upsell_recusado", { oferta: ofertaId, erro: r.erro });
      if (r.erro === "oferta-expirada") {
        setFase({ t: "expirou" });
        return;
      }
      setErroCartao(
        r.erro === "recusado" ? r.motivo : "Não consegui processar agora. Tenta o PIX, que cai na hora.",
      );
    } catch {
      trackEvent("cartao_upsell_recusado", { oferta: ofertaId, erro: "excecao" });
      setErroCartao("Não consegui processar agora. Tenta o PIX, que cai na hora.");
    } finally {
      setCobrando(false);
    }
  }

  function abrirCartao() {
    trackEvent("cartao_upsell_aberto", { oferta: ofertaId, de: fase.t });
    setErroCartao(null);
    setFase({ t: "cartao" });
  }

  async function gerar() {
    setFase({ t: "criando" });
    setAvisoCpf(null);
    try {
      // ── DUAS PORTAS, PORQUE SAO DUAS TELAS DIFERENTES ────
      //
      // O painel exige login (Supabase Auth). O editor do presente e aberto
      // pelo TOKEN do link, e nao tem login nenhum — foi por la que saiu a
      // primeira venda de quadro depois da migracao, ainda pela Perfect Pay.
      //
      // Nenhuma das duas aceita e-mail vindo do navegador: o que prova quem
      // esta comprando e a sessao assinada ou a posse do token.
      const r = tokenEdicao
        ? await criarPixUpsellPorToken({
            data: { tokenEdicao, ofertaId, cpf: cpf || undefined, cupom: cupomDaCompra, origem },
          })
        : await (async () => {
            const { data: sess } = await supabase.auth.getSession();
            const token = sess.session?.access_token;
            if (!token) return { ok: false, erro: "sem-sessao" } as const;
            return criarPixUpsell({ data: { token, ofertaId, cpf: cpf || undefined, cupom: cupomDaCompra } });
          })();
      if (!r.ok) {
        // CPF nao e falha, e pedido de correcao: volta pro resumo com o
        // campo aberto em vez de mandar pra tela de erro.
        if (r.erro === "cpf-necessario" || r.erro === "cpf-invalido") {
          trackEvent("pix_upsell_cpf_pedido", { oferta: ofertaId, motivo: r.erro });
          setPrecisaCpf(true);
          setAvisoCpf(
            r.erro === "cpf-invalido" ? "Esse CPF nao confere. Confere os numeros?" : null,
          );
          setFase({ t: "resumo" });
          return;
        }
        trackEvent("pix_upsell_falhou", { oferta: ofertaId, erro: r.erro });
        setFase({ t: r.erro === "oferta-expirada" ? "expirou" : "erro" });
        return;
      }
      trackEvent("pix_upsell_gerado", { oferta: ofertaId, reaproveitado: r.reaproveitado });
      setFase({ t: "pronto", dados: r });
    } catch (err) {
      console.error("[pix-upsell] falhou:", err);
      trackEvent("pix_upsell_falhou", { oferta: ofertaId, erro: "excecao" });
      setFase({ t: "erro" });
    }
  }

  return (
    // O TEMA VEM AQUI, NA PRÓPRIA FOLHA (16/10). As cores (`--papel`, `--tinta`,
    // `--acento`) só existem dentro de tela que aplica o `TEMA_CLARO`, e o
    // `/quadro/<token>` é escuro e não aplica: lá a folha abria TRANSPARENTE por
    // cima do fundo borrado ("a tela fica turva e parada", cliente em 16/10).
    // 7 pedidos de CPF e ZERO PIX gerados no quadro em 3 dias, contra 24 de 28
    // no vídeo, que abre no editor. Dentro de tela já tematizada nada muda.
    <div className="fixed inset-0 z-50 flex items-end justify-center text-[var(--tinta)] sm:items-center" style={TEMA_CLARO}>
      <button
        aria-label="Fechar"
        onClick={() => {
          trackEvent("pix_upsell_fechou", { oferta: ofertaId });
          aoFechar();
        }}
        className="absolute inset-0 bg-black/40 backdrop-blur-[2px]"
      />
      {/* `dvh` onde existe (29/10): no Safari do iPhone `vh` é a altura SEM a barra
          do navegador, e o pé da folha (o botão de pagar) ficava atrás dela. */}
      <div className="relative max-h-[92vh] supports-[height:100dvh]:max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-[var(--papel)] px-5 pb-8 pt-4 shadow-2xl sm:rounded-3xl">
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-[var(--tinta-fraca)]/40 sm:hidden" />
        <p className="mb-4 text-center text-sm text-[var(--tinta-fraca)]">{titulo}</p>

        {fase.t === "resumo" && (
          <div className="space-y-4 py-2">
            {desconto ? (
              <div className="text-center">
                <p className="text-sm text-[var(--tinta-fraca)] line-through">{precoTexto}</p>
                <p className="font-display text-3xl font-semibold">{precoMostrado}</p>
                <p className="mt-2 inline-block rounded-full bg-[var(--acento)]/10 px-3 py-1 text-xs font-semibold text-[var(--acento)]">
                  Cupom {desconto.codigo} · −{desconto.texto}
                </p>
              </div>
            ) : (
              <p className="text-center font-display text-3xl font-semibold">{precoTexto}</p>
            )}

            {precisaCpf && (
              <div className="space-y-1.5 rounded-2xl border border-[var(--tinta-fraca)]/20 px-4 py-3 text-left">
                <p className="text-[11px] uppercase tracking-wide text-[var(--tinta-fraca)]">
                  Seu CPF
                </p>
                <input
                  inputMode="numeric"
                  autoComplete="off"
                  value={formatarCpf(cpf)}
                  onChange={(e) => setCpf(soDigitosCpf(e.target.value))}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && cpfOk) void gerar();
                  }}
                  placeholder="000.000.000-00"
                  className="w-full rounded-xl border border-[var(--tinta-fraca)]/25 bg-[var(--papel)] px-3 py-2.5 text-base tabular-nums outline-none"
                  aria-label="CPF"
                  autoFocus
                />
                {avisoCpf && !cpf ? <p className="text-xs text-amber-700">{avisoCpf}</p> : null}
                {cpf.length === 11 && !cpfOk ? (
                  <p className="text-xs text-amber-700">
                    Esse CPF nao confere. Confere os numeros?
                  </p>
                ) : null}
                <p className="text-[11px] leading-snug text-[var(--tinta-fraca)]">
                  O banco pede pra emitir o PIX no seu nome.
                </p>
              </div>
            )}

            <Button
              size="lg"
              className="w-full"
              disabled={precisaCpf && !cpfOk}
              onClick={() => void gerar()}
            >
              Gerar o PIX
            </Button>
            <Button size="lg" variant="outline" className="w-full" onClick={abrirCartao}>
              Pagar com cartão
            </Button>
          </div>
        )}

        {fase.t === "criando" && (
          <div className="flex flex-col items-center gap-3 py-10 text-center">
            <Loader2 className="h-6 w-6 animate-spin text-[var(--acento)]" />
            <p className="text-sm text-[var(--tinta-fraca)]">Gerando o seu PIX...</p>
          </div>
        )}

        {fase.t === "erro" && (
          // Nunca deixa sem caminho: o checkout de sempre continua ali.
          <div className="space-y-3 py-4 text-center">
            <p className="text-sm font-semibold">Não consegui gerar o PIX agora</p>
            <p className="text-xs leading-snug text-[var(--tinta-fraca)]">
              Nada foi cobrado. Tenta de novo em um minutinho.
            </p>
            <Button
              size="lg"
              className="w-full"
              onClick={() => {
                setFase({ t: "resumo" });
              }}
            >
              Tentar de novo
            </Button>
            <Button size="lg" variant="outline" className="w-full" onClick={abrirCartao}>
              Pagar com cartão
            </Button>
          </div>
        )}

        {fase.t === "cartao" && (
          <FormularioCartao
            precoTexto={precoMostrado}
            // O e-mail do formulário é só o do titular no Asaas. Quem recebe o
            // que foi comprado é a conta (sessão ou token), decidido no servidor.
            emailDoQuiz=""
            cobrando={cobrando}
            erro={erroCartao}
            aoPagar={(d) => void pagarNoCartao(d)}
            aoVoltar={() => {
              setErroCartao(null);
              setFase({ t: "resumo" });
            }}
          />
        )}

        {fase.t === "expirou" && (
          <div className="space-y-3 py-4 text-center">
            <p className="text-sm font-semibold">Essa condição era só daquela tela</p>
            <p className="text-xs leading-snug text-[var(--tinta-fraca)]">
              Nada foi cobrado. O vídeo continua disponível no editor da sua música, pelo preço normal.
            </p>
            {tokenEdicao ? (
              <Button size="lg" className="w-full" onClick={() => (window.location.href = `/editar/${tokenEdicao}`)}>
                Abrir o editor
              </Button>
            ) : null}
            <Button size="lg" variant="outline" className="w-full" onClick={aoFechar}>
              Fechar
            </Button>
          </div>
        )}

        {fase.t === "analise" && (
          <div className="space-y-3 py-6 text-center">
            <p className="text-sm font-semibold">Pagamento em análise</p>
            <p className="text-xs leading-snug text-[var(--tinta-fraca)]">
              O banco está conferindo o seu cartão. Assim que aprovar, libera sozinho aqui, normalmente em poucos minutos.
            </p>
            <Button size="lg" className="w-full" onClick={aoFechar}>
              Entendi
            </Button>
          </div>
        )}

        {fase.t === "pronto" && (
          <PixPagamento
            copiaECola={fase.dados.copiaECola}
            // O valor que o servidor cobrou de fato (com cupom, se houver).
            valorTexto={reaisDeCentavos(fase.dados.valorCentavos)}
            referencia={fase.dados.referencia}
            // NÃO manda pro `/obrigado`: quem compra aqui já é cliente. O
            // certo é ver o saldo novo no lugar onde clicou, e o recarregar
            // é o jeito honesto de garantir que o painel inteiro (saldo,
            // extrato, quadros) venha do servidor já atualizado.
            aoPagar={() => {
              trackEvent("pix_upsell_pago", { oferta: ofertaId });
              terminouDePagar();
            }}
            aoEscolherCartao={abrirCartao}
          />
        )}
      </div>
    </div>
  );
}
