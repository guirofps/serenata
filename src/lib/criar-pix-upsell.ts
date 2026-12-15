import { createServerFn } from "@tanstack/react-start";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { emailDaSessao } from "@/lib/conta-sessao";
import { literalLike } from "@/lib/sql-like";
import { gatewayPix } from "@/lib/criar-pix";
import { cpfValido, soDigitosCpf } from "@/lib/cpf";
import { ErroGateway } from "@/lib/gateway";
import { OFERTAS, type Oferta } from "@/lib/creditos";
import { centavosComCupom, codigoAplicado, type Alvo } from "@/lib/cupom";
import { ORIGEM_VIDEO_AGORA, valorDoVideoNoUpsell } from "@/lib/video-agora";
import { MARCA_ATIVA, ehBallad } from "./marca-identidade.js";
import { marcarSeVeioDeEmail } from "@/lib/toque-email.server";

// O PIX DOS UPSELLS: música extra, três músicas e quadro.
//
// ── POR QUE ELE É OUTRO ARQUIVO, E NÃO O MESMO `criar-pix` ───────
//
// O do funil e este respondem a perguntas diferentes em quase tudo:
//
//                    funil                        upsell
//   quem é           sessão anônima do quiz       conta logada (Supabase Auth)
//   preço            braço do experimento         catálogo fixo (`OFERTAS`)
//   o que entrega    a música daquele quiz        crédito ou direito ao quadro
//   quantas vezes    uma                          quantas ela quiser
//
// Essa última linha é a que mais separa os dois. No funil a referência PODE
// ser o id do quiz, e isso é uma virtude: duplo-clique devolve a mesma
// cobrança. Aqui não pode — a pessoa tem direito de comprar dois créditos
// extras, e uma referência derivada do e-mail colidiria com a compra
// anterior, que já está COMPLETED. A `criar` da Woovi recusaria, e a segunda
// venda simplesmente não aconteceria.
//
// ── ENTÃO A IDEMPOTÊNCIA MUDA DE LUGAR ───────────────────────────
//
// A referência carrega um uuid novo por COMPRA (`up:<oferta>:<uuid>`), e o
// que protege contra duplo-clique é outra coisa: antes de criar, procura um
// pedido pendente DA MESMA oferta, DA MESMA pessoa, da última hora. Achou,
// devolve o PIX dele. É a mesma garantia, movida pro nosso lado.
//
// Uma hora não é chute: é o tempo que o código PIX da Woovi vale (`expiresIn`
// 3600 em `woovi.ts`). Reaproveitar um mais velho seria entregar um QR morto.
//
// ── E O PREÇO NUNCA VEM DO CLIENTE ───────────────────────────────
//
// Mesma regra do funil, e aqui é ainda mais direta: o valor sai de `OFERTAS`,
// pelo id. O navegador escolhe QUAL oferta, nunca QUANTO ela custa.

/** O domínio do site, pro link que vai no e-mail de PIX abandonado. */
function urlDoSite(): string {
  const u = process.env.VITE_APP_URL;
  return u?.startsWith("http") ? u : MARCA_ATIVA.url;
}

/**
 * A oferta, pelo id, vinda do catálogo e não do cliente.
 *
 * Recusa as ocultas: `tres` está escondida desde 25/08 por não vender, e uma
 * oferta escondida na tela mas comprável pela rota é exatamente o tipo de
 * porta que ninguém lembra que existe.
 */
function ofertaValida(id: string): Oferta | null {
  return OFERTAS.find((o) => o.id === id && !o.oculta) ?? null;
}

export type ResultadoPixUpsell =
  | {
      ok: true;
      copiaECola: string;
      valorCentavos: number;
      referencia: string;
      reaproveitado: boolean;
    }
  | {
      ok: false;
      /**
       * `cpf-necessario` e `cpf-invalido` sao PEDIDO DE CORRECAO, nao falha: a
       * folha mostra o campo em vez da tela de erro. Quem decide que eles
       * existem e o gateway (`exigeCpf`), nunca a tela.
       */
      erro: "sem-sessao" | "oferta-invalida" | "gateway" | "cpf-necessario" | "cpf-invalido" | "oferta-expirada";
    };

/**
 * O MIOLO, compartilhado pelas DUAS portas de entrada.
 *
 * Quem chama aqui já provou quem é — por sessão do Supabase (painel) ou por
 * `token_edicao` (editor). Daqui pra frente o caminho é idêntico, e é
 * idêntico de propósito: duas cópias disto divergiriam na primeira correção,
 * e o que elas guardam é a regra de o cliente nunca escolher o preço.
 */
async function gerarCobranca(
  email: string,
  ofertaId: string,
  cpfCru?: string,
  /**
   * De qual música é a compra. SÓ o vídeo usa: ele é uma peça de UMA música,
   * e o webhook lê isto do pedido pra saber o que renderizar. Quadro e música
   * extra continuam sem, de propósito: `pedidos.musica_id` preenchido num
   * upsell deles é território que outras consultas não esperam.
   */
  musicaId?: string | null,
  /** Só o CÓDIGO do cupom (campanha MUSICA10). O valor sai daqui. */
  cupom?: string,
  /**
   * DE ONDE veio o pedido, nunca quanto. Só `video_agora` (a /obrigado) muda
   * algo, e só se o servidor confirmar o braço B e a janela de 2h
   * (`valorDoVideoNoUpsell`, `video-agora.ts`).
   */
  origem?: string,
): Promise<ResultadoPixUpsell> {
  {
    const oferta = ofertaValida(ofertaId);
    if (!oferta) return { ok: false, erro: "oferta-invalida" };
    const musicaDoPedido = oferta.id === "video" ? (musicaId ?? null) : null;

    const db = supabaseAdmin();
    const agora = new Date();
    // O CUPOM, recalculado aqui (07/10). O navegador manda o código; o valor
    // sai do catálogo. A busca do PIX vivo logo abaixo já filtra por
    // `valor_centavos`, então um PIX de R$ 28 nunca é devolvido pra quem
    // agora tem cupom, nem o contrário (e o de R$ 19,90 da /obrigado nunca é
    // devolvido pra quem paga o vídeo pelo editor a R$ 24,90).
    //
    // O vídeo tem preço por música (`preco-video.ts`) e, vindo da /obrigado,
    // pode sair a R$ 19,90 (teste `video_agora`): `valorDoVideoNoUpsell`.
    const catalogo = Math.round(oferta.precoBrl * 100);
    const { valorCentavos, cupomAplicado, videoAgora } =
      oferta.id === "video"
        ? await valorDoVideoNoUpsell(db, { musicaId: musicaDoPedido, origem, cupom, agora, ballad: ehBallad() })
        : {
            valorCentavos: centavosComCupom(catalogo, cupom, agora, oferta.id as Alvo),
            cupomAplicado: codigoAplicado(catalogo, cupom, agora, oferta.id as Alvo),
            videoAgora: false,
          };
    // A tela da /obrigado mostrou R$ 19,90. Se o servidor não confirma mais
    // (passaram as 2h, o teste desligou), NÃO cobra outro valor por baixo do
    // pano: recusa, e a folha manda pro editor, onde o preço é o de sempre.
    if (origem === ORIGEM_VIDEO_AGORA && oferta.id === "video" && !videoAgora) {
      return { ok: false, erro: "oferta-expirada" };
    }

    // ── O GATEWAY DA CONTA, E NAO A WOOVI CRAVADA ────────────────
    //
    // Ate 11/09/2026 este arquivo chamava `woovi.criar` direto. Passou
    // despercebido enquanto so existia um gateway de PIX; o dia em que isso
    // deixou de ser verdade foi o dia em que a chave da Woovi parou de
    // resolver no DICT, e este caminho seguiu gerando cobranca impagavel
    // DEPOIS da compra, que e o pior lugar possivel pra isso.
    const gw = gatewayPix();

    // O CPF, QUANDO O GATEWAY PEDE. A folha tem passo de resumo desde
    // 11/09/2026 justamente pra caber esta pergunta — antes dele a cobranca
    // nascia no `useEffect` de montagem e nao havia onde pedir nada.
    //
    // Conferido AQUI, antes da rede: CPF errado vira pedido de correcao com a
    // pessoa ainda olhando o campo, e nao "nao consegui gerar o PIX agora".
    const cpf = soDigitosCpf(cpfCru);
    if (gw.exigeCpf) {
      if (!cpf) return { ok: false, erro: "cpf-necessario" };
      if (!cpfValido(cpf)) return { ok: false, erro: "cpf-invalido" };
    }

    // ── DUPLO-CLIQUE: reaproveita o PIX ainda vivo ───────────────
    //
    // OS DOIS PREFIXOS: durante uma troca de gateway convivem cobrancas dos
    // dois lados, e procurar so por um deixaria a pessoa gerar outra em cima
    // de uma que ja existe.
    const umaHoraAtras = new Date(Date.now() - 3600_000).toISOString();
    let consultaVivo = db
      .from("pedidos")
      .select("payment_id, pix_codigo")
      .eq("gateway", gw.nome)
      .eq("status", "pendente")
      .eq("valor_centavos", valorCentavos)
      .ilike("email", literalLike(email))
      .gte("created_at", umaHoraAtras)
      .like("payment_id", `${gw.nome}:up:${oferta.id}:%`);
    // Vídeo de OUTRA música é outra compra: reaproveitar o PIX do vídeo da
    // música A pra quem clicou no vídeo da música B renderizaria o errado.
    if (musicaDoPedido) consultaVivo = consultaVivo.eq("musica_id", musicaDoPedido);
    const { data: vivo } = await consultaVivo
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (vivo?.pix_codigo) {
      return {
        ok: true,
        copiaECola: vivo.pix_codigo as string,
        valorCentavos,
        referencia: (vivo.payment_id as string).slice(`${gw.nome}:`.length),
        reaproveitado: true,
      };
    }

    // `crypto.randomUUID` roda no servidor (Node 19+), e é o que dá à segunda
    // compra da MESMA oferta uma referência própria.
    const referencia = `up:${oferta.id}:${crypto.randomUUID()}`;

    let cobranca;
    try {
      cobranca = await gw.criar({
        referencia,
        valorCentavos,
        descricao: `Serenata · ${
          oferta.id === "quadro" ? "Quadro para imprimir" : oferta.id === "video" ? "Vídeo da música" : "Música extra"
        }`,
        nome: null,
        email,
        cpf: cpf || null,
      });
    } catch (err) {
      const g = err instanceof ErroGateway ? err : null;
      console.error(`[pix-upsell] ${gw.nome} falhou:`, g?.message ?? err);
      return { ok: false, erro: "gateway" };
    }

    const { error } = await db.from("pedidos").upsert(
      {
        // O prefixo sai do gateway QUE RESPONDEU: e por ele que o webhook
        // acha o pedido. Cravar "woovi" faria o pagamento pelo Asaas chegar e
        // nao casar com linha nenhuma.
        payment_id: `${cobranca.gateway}:${referencia}`,
        gateway: cobranca.gateway,
        status: "pendente",
        email,
        valor_centavos: valorCentavos,
        taxa_centavos: cobranca.taxaCentavos,
        pix_codigo: cobranca.copiaECola,
        pix_expira: cobranca.expiraEm,
        pix_url: `${urlDoSite()}/pix/${referencia}`,
        ...(cupomAplicado ? { cupom: cupomAplicado } : {}),
        ...(musicaDoPedido ? { musica_id: musicaDoPedido } : {}),
      },
      { onConflict: "payment_id" },
    );
    await marcarSeVeioDeEmail(db, `${cobranca.gateway}:${referencia}`);
    if (error) {
      // A cobrança JÁ EXISTE no gateway; sumir com o QR seria pior. Entrega e
      // grita no log — mesma decisão do `criar-pix` do funil.
      console.error("[pix-upsell] pedido pendente não gravou:", error.message);
    }

    return { ok: true, copiaECola: cobranca.copiaECola, valorCentavos, referencia, reaproveitado: false };
  }
}

/**
 * PORTA 1: quem está LOGADO no painel.
 *
 * O TOKEN, não o e-mail. Server function é rota HTTP: aceitar o e-mail
 * deixaria qualquer um gerar cobrança (e crédito) no nome de outro. Mesma
 * regra de `meusCreditos`.
 */
export const criarPixUpsell = createServerFn({ method: "POST" })
  .validator((data: { token: string; ofertaId: string; cpf?: string; cupom?: string }) => data)
  .handler(async ({ data }): Promise<ResultadoPixUpsell> => {
    const email = await emailDaSessao(data.token);
    if (!email) return { ok: false, erro: "sem-sessao" };
    return gerarCobranca(email, data.ofertaId, data.cpf, undefined, data.cupom);
  });

/**
 * PORTA 2: quem chegou pelo LINK, não pelo login.
 *
 * O quadro é vendido em quatro lugares, e só dois ficam atrás de conta: o
 * painel de créditos e a aba do quadro. Os outros dois — o editor do presente
 * (`/editar/<token_edicao>`) e `/meu-quadro` — abrem por TOKEN. E foi por ali
 * que saiu a primeira venda de quadro depois da migração, ainda pela Perfect
 * Pay: R$ 24,90 pagando 11,4% de taxa onde pagaria R$ 0,50.
 *
 * ── O TOKEN DE EDIÇÃO É PROVA SUFICIENTE ─────────────────────────
 *
 * Ele já autoriza baixar o MP3, editar o presente e publicar a página: quem
 * tem o token é dono daquela música. Exigir login aqui seria inventar, no
 * meio de uma compra, uma barreira que o resto do editor não tem.
 *
 * E o e-mail NÃO vem do cliente: sai do quiz daquela música. É o mesmo
 * endereço que já recebeu a entrega, e é ele que o webhook vai creditar.
 */
export const criarPixUpsellPorToken = createServerFn({ method: "POST" })
  .validator((data: { tokenEdicao: string; ofertaId: string; cpf?: string; cupom?: string; origem?: string }) => data)
  .handler(async ({ data }): Promise<ResultadoPixUpsell> => {
    if (!data.tokenEdicao) return { ok: false, erro: "sem-sessao" };
    const db = supabaseAdmin();
    const { data: m } = await db
      .from("musicas")
      .select("id, quiz_response_id")
      .eq("token_edicao", data.tokenEdicao)
      .maybeSingle();
    if (!m?.quiz_response_id) return { ok: false, erro: "sem-sessao" };

    const { data: q } = await db
      .from("quiz_responses")
      .select("email")
      .eq("id", m.quiz_response_id)
      .maybeSingle();
    const email = (q?.email as string | null)?.trim().toLowerCase();
    if (!email) return { ok: false, erro: "sem-sessao" };

    // A música vem do TOKEN, nunca do cliente: é a mesma prova de posse que
    // abre o editor. Só o vídeo a usa (ver `gerarCobranca`).
    return gerarCobranca(email, data.ofertaId, data.cpf, m.id as string, data.cupom, data.origem);
  });
