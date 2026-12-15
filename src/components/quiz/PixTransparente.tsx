import { useEffect, useRef, useState } from "react";
import { criarPix, type ResultadoPix } from "@/lib/criar-pix";
import { BUMPS, MUSICA_EXTRA, itemDoBraco, type ItemBump } from "@/lib/bump";
import { extrasDoItem } from "@/lib/oferta-escada";
import { configAtual, varianteDe, FORA } from "@/lib/experimentos";
import { EXP_NATAL_PACOTE, natalPacoteNaFolha } from "@/lib/natal-pacote";
import { cobrarCartao } from "@/lib/criar-cartao";
import { FormularioCartao } from "@/components/quiz/FormularioCartao";

// Mesmo formato do resumo: "R$ 38" quando e redondo, "R$ 62,90" quando nao e.
const reais = (v: number) => `R$ ${v.toFixed(2).replace(".", ",").replace(/,00$/, "")}`;
import { getOrCreateSessionId } from "@/lib/session-context";
import { useQuizStore } from "@/lib/quiz-store";
import { trackEvent, trackEventOnce } from "@/lib/track";
import { usePausarVideosAtras, useVoltarFechaAFolha } from "@/lib/folha-pagamento";
import { guardarTransacao } from "@/lib/google-ads";
import { pagamentoGa4 } from "@/lib/ga4";
import { PixPagamento } from "@/components/quiz/PixPagamento";
import { EXP_PIX_VOLTE, emailDaCaixa, pixVolteLigado } from "@/lib/pix-volte";
import { ResumoDoPedido } from "@/components/quiz/ResumoDoPedido";
import { Button } from "@/components/ui/button";
import { TelaCpf } from "@/components/quiz/TelaCpf";
import {
  EXP_FOLHA_PIX,
  bracoDaFolha,
  cpfNoResumo,
  guardarCpf,
  lerCpfGuardado,
} from "@/lib/folha-pix";

// O CHECKOUT DE PIX NA NOSSA PRÓPRIA PÁGINA.
//
// Dois passos, e o primeiro foi acrescentado depois de a coisa estar no ar:
//
//   1. RESUMO  — o que é, quanto custa, pra onde vai, garantia
//   2. QR      — o pagamento em si (`PixPagamento`, compartilhado com /pix)
//
// ── POR QUE O RESUMO ENTROU ──────────────────────────────────────
//
// A primeira versão ia do botão direto pro QR, e isso estava errado de dois
// jeitos que só ficaram visíveis com o painel do gateway aberto:
//
//   - CREDIBILIDADE. Um QR sozinho não diz o que está sendo comprado. O
//     checkout hospedado dizia tudo isso de graça, porque tinha uma página
//     inteira pra isso; ao trazer o pagamento pra cá eu trouxe o QR e deixei
//     a página pra trás.
//
//   - COBRANÇA NASCIDA DE UM TOQUE. Em 28 minutos nasceram 11 cobranças na
//     Woovi, quase todas de quem só foi ver o preço. Não custa dinheiro, mas
//     destrói a comparação: na Perfect Pay o PIX só nascia DEPOIS do
//     formulário do gateway, então "PIX gerado" lá e aqui não eram a mesma
//     coisa, e o número novo parecia catastrófico sem ser.
//
// ── O QUE EXISTE PRA CONSERTAR ───────────────────────────────────
//
// 70% de quem clica em comprar não gera pedido nenhum, uns 250 por dia.
// Parte disso é a troca de domínio: a pessoa sai de serenatagift.com, cai num
// checkout de outra marca, e desiste. Aqui ela não sai.
//
// E a taxa cai de 11,39% (R$ 4,63 de média, medido) pra R$ 0,50 — uns
// R$ 5.500 por mês que não dependem de a conversão melhorar um ponto.

type Fase =
  | { t: "resumo" }
  /**
   * O CPF, e SO quando o gateway pede.
   *
   * Quem manda mostrar isto e o servidor, devolvendo `cpf-necessario` — a
   * tela nao sabe (nem deve saber) com qual gateway esta falando. A Woovi nao
   * pede CPF e a folha some com o campo sozinha quando o PIX volta pra la.
   *
   * Nasceu em 11/09/2026, quando a Woovi ficou tres horas sem receber e a
   * unica alternativa era um gateway que exige CPF.
   */
  | { t: "cpf"; email: string; aviso: string | null }
  | { t: "gerando" }
  | { t: "pronto"; dados: Extract<ResultadoPix, { ok: true }> }
  | { t: "erro" }
  /** O cartão na NOSSA tela, em vez do redirect. Ver `cartaoAqui`. */
  | { t: "cartao" };

export function PixTransparente({
  nome,
  titulo,
  valorTexto,
  valorBase,
  ancora,
  email,
  cupom,
  aoDesistir,
  aoVoltar,
  pixInicial,
  aoGerar,
  aoPago,
  itemFixo,
}: {
  nome: string;
  titulo: string | null;
  /** O preço como a pessoa viu na oferta. Quem manda de verdade é o servidor. */
  valorTexto: string;
  /** O mesmo preço em reais, pra somar o quadro e mostrar o total. */
  valorBase: number;
  ancora?: string;
  email: string;
  /** Cupom da recuperação, se ela chegou com um. O servidor confere e aplica. */
  cupom?: string;
  /** Fecha a folha. Desde 26/09 NÃO leva mais pra Perfect Pay. */
  aoDesistir: () => void;
  /** O voltar do celular fecha a folha (e só ela). Ver `folha-pagamento.ts`. */
  aoVoltar: () => void;
  /**
   * TESTE `pix_reabre` (`pix-reabre.ts`), braço B: um PIX JÁ GERADO, relido
   * do servidor depois de a aba recarregar. A folha abre direto no QR. Sem
   * ele (o A, e o B que não tinha nada pra reabrir), começa no resumo.
   */
  pixInicial?: { copiaECola: string; valorCentavos: number; referencia: string };
  /** Braço B do `pix_reabre`: o QR acabou de aparecer, guarda a referência. */
  aoGerar?: (referencia: string) => void;
  /** Braço B do `pix_reabre`: caiu, esquece a referência antes de sair. */
  aoPago?: () => void;
  /**
   * TESTE `oferta_escada`: o plano que ela escolheu na oferta. Já vem somado em
   * `valorTexto`/`valorBase`; aqui só viaja pro servidor (que cobra pelo
   * catálogo) e tira a caixinha do bump, porque a escolha já foi feita.
   */
  itemFixo?: ItemBump;
}) {
  const [fase, setFase] = useState<Fase>(() =>
    pixInicial
      ? { t: "pronto", dados: { ok: true, expiraEm: null, ...pixInicial } }
      : { t: "resumo" },
  );
  // As mesmas duas travas do caixa da Ballad (16/10): o voltar fecha a folha
  // em vez de sair da oferta, e o vídeo de reações para por trás dela.
  useVoltarFechaAFolha(aoVoltar);
  usePausarVideosAtras();

  // ── TESTE `folha_pix` (08/10) ──────────────────────────────────
  //
  // A = a folha de sempre. B = o CPF no resumo, colado no botão. C = B com o
  // resumo enxuto. Lido UMA vez por abertura (estado, não chamada solta): a
  // tela não troca de braço no meio se o carimbo mudar. Ver `folha-pix.ts`.
  //
  // O CPF lembrado só é lido nos braços que mostram o campo: no A a folha
  // fica exatamente como era, sem nem encostar no armazenamento.
  const [braco] = useState(() => bracoDaFolha(varianteDe(EXP_FOLHA_PIX)));
  const [cpfLembrado] = useState(() => (cpfNoResumo(braco) ? lerCpfGuardado() : ""));
  // TESTE `pix_volte` (`pix-volte.ts`): a caixa "depois de pagar, volte aqui"
  // na tela do QR. Esta folha só existe no funil pt. Lido uma vez por abertura.
  const [bracoVolte] = useState(() => varianteDe(EXP_PIX_VOLTE));
  const volte = pixVolteLigado(bracoVolte, "pt");
  const contouVolte = useRef(false);
  useEffect(() => {
    if (fase.t !== "pronto" || contouVolte.current) return;
    contouVolte.current = true;
    trackEvent("pix_volte_exposto", { braco: bracoVolte });
  }, [fase.t, bracoVolte]);
  // Uma vez por abertura (a folha monta a cada "comprar"). A trava existe
  // pro StrictMode do dev, que roda o efeito duas vezes.
  const contouAbertura = useRef(false);
  useEffect(() => {
    if (contouAbertura.current) return;
    contouAbertura.current = true;
    // A folha REABERTA pelo `pix_reabre` não é abertura nova: contar aqui
    // inflaria o diagnóstico do `folha_pix` com quem só recarregou a aba.
    if (pixInicial) return;
    trackEvent("pix_folha_variante", { braco, cpf_lembrado: Boolean(cpfLembrado) });
  }, [braco, cpfLembrado]);

  // ── O ORDER BUMP DO QUADRO ───────────────────────────────────────
  //
  // Atrás de experimento, e não solto: esta é a folha por onde passam ~87%
  // das vendas, e uma decisão a mais antes do botão de pagar mexe na
  // conversão principal. Com experimento dá pra desligar pelo `ativo` no
  // painel sem deploy, que é o mesmo interruptor do `checkout_pix`.
  //
  // A ESCOLHA É FEITA AQUI, ANTES DE GERAR, e não dá pra mudar depois. Não é
  // preferência de desenho: a referência do PIX carrega o bump (`:q`), a
  // Woovi recusa reaproveitar um correlationID com outro valor, e deixar
  // marcar e desmarcar depois criaria duas cobranças vivas do mesmo quiz.
  // QUALQUER braço que não seja o controle liga o bump, e isso não é frescura.
  //
  // Era `=== "B"`. Em 31/08, pra desgrudar quem tinha ficado preso numa versão
  // com defeito, a variante foi RENOMEADA de `B` pra `B2` — que é o único jeito
  // de reclassificar quem já foi sorteado (peso não faz isso, e `ativo` desliga
  // pra todo mundo). Com a comparação cravada no nome, renomear passaria a
  // desligar o experimento EM SILÊNCIO: o painel mostraria B2 ativo e a tela
  // nunca renderizaria nada.
  //
  // `FORA` vem da constante e não escrito à mão: ele vale `"fora"`, minúsculo,
  // e comparar com `"FORA"` daria sempre verdadeiro — o bump apareceria pra
  // quem a exposição tirou do teste.
  const bracoBump = varianteDe("bump_quadro");
  // O braço decide QUAL item a caixinha oferece (quadro, vídeo ou completo).
  const itemBump = itemDoBraco(bracoBump === FORA ? "fora" : bracoBump);
  const bumpLigado = itemBump !== null;

  // ── TESTE `natal_pacote` (15/12, `natal-pacote.ts`) ──────────────
  //
  // B = a caixinha "levar mais uma música pra outra pessoa" (+R$ 24, vira
  // crédito). Independente do item acima: pode vir junto com a escada, com o
  // quadro e com cupom. Esta folha só existe no funil pt. Lido uma vez por
  // abertura. A exposição sai nos DOIS braços, uma vez por sessão, só com o
  // teste ligado (desligado, todo mundo cai no controle e o evento seria ruído).
  const [bracoNatal] = useState(() => varianteDe(EXP_NATAL_PACOTE));
  const natalLigado = natalPacoteNaFolha(bracoNatal === FORA ? null : bracoNatal, "pt");
  const [musicaExtra, setMusicaExtra] = useState(false);
  useEffect(() => {
    if (pixInicial || bracoNatal === FORA) return;
    if (!configAtual().find((e) => e.id === EXP_NATAL_PACOTE)?.ativo) return;
    void trackEventOnce("natal_pacote_exposto", "v1", { braco: bracoNatal });
  }, [bracoNatal]);
  const extraDoNatal = musicaExtra ? MUSICA_EXTRA.centavos / 100 : 0;

  // ── O CARTÃO NA NOSSA TELA ───────────────────────────────────────
  //
  // Atrás de experimento com peso 0: em produção ninguém cai aqui, e o botão
  // "Pagar com cartão" continua indo pro checkout de sempre. Só `?exp=` abre.
  //
  // Não é excesso de zelo — é a lição de 31/08, quando o order bump foi a 100%
  // sem malha e custou 50 minutos de vendas. Um caminho que cobra cartão pela
  // primeira vez não estreia em todo mundo.
  //
  // A comparação é com o CONTROLE e não com o nome do braço: renomear variante
  // é o único jeito de desgrudar quem já foi sorteado, e com `=== "B"` cravado
  // renomear desligaria o experimento em silêncio.
  // O preço que o formulário do cartão mostra é o TOTAL, com o quadro quando
  // ela marcou. Mostrar o preço base ali e cobrar outro repetiria o defeito
  // que a folha do PIX teve em 31/08 — "R$ 38" impresso em cima de um código
  // de R$ 62,90.
  const reaisTotal = (v: number) => `R$ ${v.toFixed(2).replace(".", ",").replace(/,00$/, "")}`;
  // ── SÓ ASAAS (26/09) ──────────────────────────────────────────
  //
  // O dono decidiu: venda do funil brasileiro sai SÓ pelo Asaas. Até aqui, o
  // cartão caía na Perfect Pay quando o sorteio do `cartao_asaas` não vinha
  // (e o erro do PIX mandava pra lá também). Em 26/09, 01h07 a 01h47, o Asaas
  // ficou em manutenção programada e 5 vendas escorreram pra Perfect Pay por
  // esse plano B, a 11,39% de taxa. O cartão agora é sempre o formulário nosso.
  const cartaoAqui = true;
  const [cobrando, setCobrando] = useState(false);
  const [erroCartao, setErroCartao] = useState<string | null>(null);
  /**
   * Saindo pro checkout antigo.
   *
   * Estado separado porque o `finally` abaixo devolve o botão ao normal, e
   * durante os 1,8s do aviso ele voltaria a aceitar clique: a pessoa mandaria
   * um segundo cartão pra um gateway que acabou de não responder.
   */
  const [saindo, setSaindo] = useState(false);

  async function pagarNoCartao(dados: {
    cartao: {
      numero: string;
      titular: string;
      validadeMes: string;
      validadeAno: string;
      cvv: string;
    };
    titular: {
      nome: string;
      email: string;
      cpf: string;
      cep: string;
      numeroEndereco: string;
      telefone: string;
    };
  }) {
    setCobrando(true);
    setErroCartao(null);
    try {
      const r = await cobrarCartao({
        data: {
          sessionId: getOrCreateSessionId(),
          quadro: bumpItem === "quadro",
          bump: bumpItem ?? undefined,
          cartao: dados.cartao,
          titular: dados.titular,
          cupom,
          musicaExtra: natalLigado && musicaExtra,
        },
      });
      if (r.ok) {
        trackEvent("cartao_pago", { pago: r.pago });
        // O MESMO id que o servidor manda pro TikTok (dedupe) e que a /obrigado
        // usa como transaction_id. Sem isto ela pegava a referência de um PIX
        // antigo da mesma aba, ou nenhuma, e cada F5 contava de novo.
        if (r.pago) guardarTransacao(r.idExterno);
        // Pagou no cartão: o PIX guardado pelo `pix_reabre` não pode voltar.
        aoPago?.();
        window.location.href = "/obrigado";
        return;
      }
      // Já pago (08/10): nada foi cobrado agora, e a música dela está na
      // /obrigado. Mesma saída do PIX.
      if (r.erro === "ja-pago") {
        trackEvent("cartao_ja_pago");
        window.location.href = "/obrigado";
        return;
      }
      // ── A VOLTA PRO CHECKOUT ANTIGO ────────────────────────
      //
      // `outroCaminho` só vem preenchido quando o servidor já passou pelas
      // três travas (erro de infra, nenhuma cobrança nascida, sem quadro).
      // A tela não decide nada disso: se veio, é seguro ir.
      //
      // Com aviso e um respiro antes de sair. Um redirecionamento seco no meio
      // de um pagamento parece falha do site — e a pessoa que não entende o
      // que houve não paga no destino.
      if (r.erro === "gateway" && r.outroCaminho) {
        trackEvent("cartao_failover", { destino: "perfectpay" });
        setSaindo(true);
        setErroCartao("O cartão não respondeu agora. Te levando pro outro checkout, um instante.");
        window.setTimeout(() => {
          window.location.href = r.outroCaminho as string;
        }, 1800);
        return;
      }
      // Recusa do banco é caminho normal: a pessoa continua com o cartão na
      // mão e pode tentar outro. Erro nosso vira mensagem genérica.
      const msg =
        r.erro === "recusado"
          ? r.motivo
          : "Não consegui processar agora. Tenta o PIX, que cai na hora.";
      trackEvent("cartao_recusado", { erro: r.erro });
      setErroCartao(msg);
    } catch {
      trackEvent("cartao_recusado", { erro: "excecao" });
      setErroCartao("Não consegui processar agora. Tenta o PIX, que cai na hora.");
    } finally {
      setCobrando(false);
    }
  }
  // `quadro` ficou com o nome antigo, mas é "a caixinha está marcada", seja
  // qual for o item do braço.
  const [quadro, setQuadro] = useState(false);
  const bumpItem: ItemBump | null = itemFixo ?? (quadro && itemBump ? itemBump : null);

  // A última tentativa, pra "tentar de novo" repetir exatamente o mesmo pedido.
  const ultimaTentativa = useRef<[string, string | undefined, string | undefined] | null>(null);

  async function gerar(emailFinal: string, telefoneFinal?: string, cpf?: string) {
    ultimaTentativa.current = [emailFinal, telefoneFinal, cpf];
    setFase({ t: "gerando" });
    try {
      const r = await criarPix({
        // Vai um SIM OU NÃO, nunca um valor: quanto o quadro custa é o
        // catálogo do servidor que decide.
        data: {
          sessionId: getOrCreateSessionId(),
          email: emailFinal,
          quadro: bumpItem === "quadro",
          bump: bumpItem ?? undefined,
          cpf,
          telefone: telefoneFinal,
          cupom,
          // Teste `natal_pacote`: só o SIM; o servidor confere braço e linha.
          musicaExtra: natalLigado && musicaExtra,
        },
      });
      if (!r.ok) {
        // JÁ PAGOU (08/10): a música dela está liberada. Mesma saída do
        // checkout da Ballad (`CheckoutStripe.tsx`): a /obrigado, que lê a
        // sessão e mostra o caminho pro editor. Gerar outro PIX aqui era um
        // segundo jeito de pagar a mesma música.
        if (r.erro === "ja-pago") {
          trackEvent("pix_transparente_ja_pago");
          window.location.href = "/obrigado";
          return;
        }
        // CPF NAO E FALHA, E PEDIDO DE CORRECAO. Mandar isto pra tela de erro
        // ("nao consegui gerar o PIX agora") jogaria fora uma venda por um
        // campo que a pessoa preenche em cinco segundos.
        if (r.erro === "cpf-necessario" || r.erro === "cpf-invalido") {
          trackEvent("pix_cpf_pedido", { motivo: r.erro, braco });
          setFase({
            t: "cpf",
            email: emailFinal,
            aviso: r.erro === "cpf-invalido" ? "Esse CPF não confere. Confere os números?" : null,
          });
          return;
        }
        trackEvent("pix_transparente_falhou", { erro: r.erro, braco });
        setFase({ t: "erro" });
        return;
      }
      trackEvent("pix_transparente_gerado", {
        valor: r.valorCentavos,
        quadro,
        bump: bumpItem,
        braco,
        ...(natalLigado ? { musica_extra: musicaExtra } : {}),
      });
      // No GA4 como `add_payment_info`. O payload acima é em CENTAVOS e a
      // função quer unidade cheia: a divisão mora aqui, onde a unidade é
      // conhecida. PIX só existe em real, por isso BRL sem consultar locale.
      pagamentoGa4({ valor: r.valorCentavos / 100, moeda: "BRL", meio: "pix" });
      aoGerar?.(r.referencia);
      setFase({ t: "pronto", dados: r });
    } catch (err) {
      console.error("[pix] criar falhou:", err);
      trackEvent("pix_transparente_falhou", { erro: "excecao", braco });
      setFase({ t: "erro" });
    }
  }

  if (fase.t === "cartao") {
    return (
      <FormularioCartao
        precoTexto={
          // A música a mais (`natal_pacote`) soma por cima de qualquer item.
          natalLigado && musicaExtra
            ? reaisTotal(
                valorBase + (!itemFixo && bumpItem ? BUMPS[bumpItem].centavos / 100 : 0) + extraDoNatal,
              )
            : itemFixo
              ? valorTexto
              : bumpItem
                ? reaisTotal(valorBase + BUMPS[bumpItem].centavos / 100)
                : valorTexto
        }
        emailDoQuiz={email}
        telefoneDoQuiz={useQuizStore.getState().whatsapp}
        cobrando={cobrando || saindo}
        erro={erroCartao}
        aoPagar={pagarNoCartao}
        aoVoltar={() => {
          setErroCartao(null);
          setFase({ t: "resumo" });
        }}
      />
    );
  }

  if (fase.t === "cpf") {
    return (
      <TelaCpf
        aviso={fase.aviso}
        // Telefone vazio como antes da extração: o que ela digitou no resumo
        // já foi gravado no quiz pela primeira chamada, e o servidor cai nele.
        aoEnviar={(cpf) => {
          // Nos braços que lembram o CPF, o corrigido aqui também fica.
          if (cpfNoResumo(braco)) guardarCpf(cpf);
          void gerar(fase.email, "", cpf);
        }}
        aoVoltar={() => setFase({ t: "resumo" })}
      />
    );
  }

  if (fase.t === "erro") {
    // NUNCA deixa a pessoa sem caminho, mas o caminho é o NOSSO: tentar de
    // novo (a falha costuma ser o Asaas fora por minutos) ou o cartão, que
    // também é Asaas. Até 26/09 este botão levava pra Perfect Pay.
    return (
      <div className="space-y-3 rounded-2xl border border-amber-500/30 bg-amber-50 px-4 py-4 text-left">
        <p className="text-sm font-semibold text-amber-900">Não consegui gerar o PIX agora</p>
        <p className="text-xs leading-snug text-amber-800/80">
          Nada foi cobrado. O banco que gera o PIX está instável neste momento. Tenta de novo em um
          minutinho, a sua música continua aqui.
        </p>
        <Button
          size="lg"
          className="w-full"
          onClick={() => {
            trackEvent("pix_transparente_tentou_de_novo");
            const t = ultimaTentativa.current;
            if (t) void gerar(t[0], t[1], t[2]);
            else setFase({ t: "resumo" });
          }}
        >
          Tentar de novo
        </Button>
        <button
          type="button"
          onClick={() => setFase({ t: "cartao" })}
          className="w-full text-xs text-amber-900/70 underline underline-offset-4"
        >
          Pagar com cartão
        </button>
      </div>
    );
  }

  if (fase.t === "pronto") {
    return (
      <PixPagamento
        avisoVolte={volte ? { email: emailDaCaixa(ultimaTentativa.current?.[0] ?? email) } : undefined}
        copiaECola={fase.dados.copiaECola}
        // O VALOR AQUI SAI DA COBRANCA, NAO DA OFERTA.
        //
        // `valorTexto` e o preco do braco ("R$ 38"), e com o quadro marcado a
        // cobranca e de R$ 62,90. A tela do QR mostrava 38 em cima de um
        // codigo que cobra 62,90 — a pessoa le um numero, o banco mostra
        // outro, e isso vira reclamacao mesmo tendo ela mesma marcado a
        // caixinha. Pego no primeiro PIX real do bump.
        //
        // `dados.valorCentavos` e o que o SERVIDOR compos e mandou pro
        // gateway: e a unica fonte que nao pode divergir do codigo na tela.
        valorTexto={reais(fase.dados.valorCentavos / 100)}
        referencia={fase.dados.referencia}
        // A tela de obrigado é a mesma de quem pagou pelo checkout antigo: um
        // só lugar decide o que acontece depois da compra.
        aoPagar={() => {
          aoPago?.();
          window.location.href = "/obrigado";
        }}
        aoEscolherCartao={cartaoAqui ? () => setFase({ t: "cartao" }) : aoDesistir}
      />
    );
  }

  return (
    <ResumoDoPedido
      nome={nome}
      titulo={titulo}
      precoTexto={valorTexto}
      precoBase={valorBase}
      ancora={ancora}
      email={email}
      telefoneInicial={useQuizStore.getState().whatsapp ?? ""}
      gerando={fase.t === "gerando"}
      quadro={bumpLigado && !itemFixo ? quadro : null}
      item={itemBump ?? "quadro"}
      extras={extrasDoItem(itemFixo ?? null)}
      aoTrocarQuadro={(v) => {
        setQuadro(v);
        trackEvent("bump_quadro_marcou", { marcado: v, item: itemBump });
      }}
      musicaExtra={natalLigado ? musicaExtra : null}
      aoTrocarMusicaExtra={(v) => {
        setMusicaExtra(v);
        trackEvent("natal_pacote_marcou", { marcado: v });
      }}
      braco={braco}
      cpfInicial={cpfLembrado}
      aoConfirmar={(emailFinal, telefoneFinal, cpf) => {
        // O TOQUE QUE PASSOU, nos três braços: e-mail conferido e, no B e no
        // C, CPF fechando. No A ainda tem a tela do CPF pela frente, por isso
        // a leitura do teste é pago ÷ folha aberta, não este evento.
        trackEvent("pix_folha_gerar", { braco, cpf_no_resumo: Boolean(cpf) });
        // Guardado no toque, antes da rede: só os dígitos, só neste navegador.
        if (cpf) guardarCpf(cpf);
        void gerar(emailFinal, telefoneFinal, cpf);
      }}
      aoEscolherCartao={cartaoAqui ? () => setFase({ t: "cartao" }) : aoDesistir}
    />
  );
}
