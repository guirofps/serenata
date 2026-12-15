// DAR O QUE A PESSOA COMPROU, quando o upsell é pago.
//
// Música extra e "três músicas" viram CRÉDITO (linha em `creditos`); o quadro
// vira DIREITO (linha em `quadros`, com `musica_id` nulo — o nulo é o direito:
// ela ainda vai escolher de qual música o quadro é).
//
// ── POR QUE VIROU MÓDULO ─────────────────────────────────────────
//
// Até 27/08 só a Perfect Pay vendia upsell, e isto morava dentro do webhook
// dela. Com o PIX da Woovi vendendo os mesmos três produtos, passam a existir
// dois lugares creditando a mesma coisa — e duas cópias de "insere em
// creditos, ignora 23505, alerta se falhar" divergem no primeiro conserto.
//
// ── O 23505 É AMIGO, NÃO ERRO ────────────────────────────────────
//
// `creditos_um_por_pedido` e `quadros_um_por_pedido` são índices ÚNICOS por
// pedido. Reenvio do mesmo evento (que todo gateway faz) bate no índice e
// devolve 23505, que é o banco dizendo "já creditei". Tratar isso como falha
// encheria a caixa do dono de alarme por um sistema funcionando certo.
//
// Qualquer OUTRO erro é grave e vira alerta: a pessoa pagou e não recebeu.

import type { SupabaseClient } from "@supabase/supabase-js";
import { literalLike } from "../../src/lib/sql-like.js";
import { statusDoVideoNovo } from "../../src/lib/video-agora.js";
import { musicaExtraDaReferencia } from "../../src/lib/bump.js";

export type OfertaPaga = { id: string; creditos: number };

export type ResultadoCredito = {
  creditou: boolean;
  quadro: boolean;
  /** Nasceu a linha em `videos` (o render foi pedido se a música é conhecida). */
  video: boolean;
  /** Erro que NÃO é duplicata. Quem chamou tem que alertar o dono. */
  erro: string | null;
};

/**
 * A música do vídeo, quando o pedido não diz.
 *
 * O vídeo é vendido de dentro do editor, e aí o pedido já nasce com
 * `musica_id`. Mas a rota do painel também aceita a oferta, e ali não tem
 * música. Quem tem UMA música só (a imensa maioria: 279 de 290 em 17/08) não
 * precisa escolher nada. Com duas ou mais, a linha nasce sem música e espera,
 * igual ao quadro: adivinhar entregaria o vídeo da música errada.
 */
async function unicaMusicaDoEmail(sb: SupabaseClient, email: string): Promise<string | null> {
  const { data: quizzes } = await sb.from("quiz_responses").select("id").ilike("email", literalLike(email));
  const ids = (quizzes ?? []).map((q) => q.id as string);
  if (!ids.length) return null;
  const { data: musicas } = await sb
    .from("musicas")
    .select("id")
    .in("quiz_response_id", ids)
    .eq("status", "pronta")
    .limit(2);
  return musicas && musicas.length === 1 ? (musicas[0].id as string) : null;
}

/**
 * Pede o render. Não estoura: Inngest fora do ar deixa a linha em
 * `aguardando`, e o vigia pega do banco depois. Pagamento nunca vira 500 por
 * causa disto (o gateway reenviaria e a pessoa pagaria a ansiedade de novo).
 */
async function pedirRender(videoId: string): Promise<void> {
  const chave = process.env.INNGEST_EVENT_KEY;
  if (!chave) {
    console.error("[video] INNGEST_EVENT_KEY ausente, render não pedido:", videoId);
    return;
  }
  try {
    await fetch(`https://inn.gs/e/${chave}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "video/renderizar", data: { videoId } }),
    });
  } catch (err) {
    console.error("[video] evento de render falhou:", videoId, err);
  }
}

export async function creditarUpsell(
  sb: SupabaseClient,
  args: {
    oferta: OfertaPaga;
    email: string;
    pedidoId: string | null;
    /** Vai pra `creditos.nota`, pro suporte saber de onde veio. */
    nota?: Record<string, unknown>;
  },
): Promise<ResultadoCredito> {
  const out: ResultadoCredito = { creditou: false, quadro: false, video: false, erro: null };

  if (args.oferta.creditos > 0) {
    const { error } = await sb.from("creditos").insert({
      email: args.email,
      quantidade: args.oferta.creditos,
      origem: "compra",
      pedido_id: args.pedidoId,
      nota: { oferta: args.oferta.id, ...(args.nota ?? {}) },
    });
    if (error && error.code !== "23505") out.erro = `crédito: ${error.message}`;
    else out.creditou = !error;
  }

  if (args.oferta.id === "quadro") {
    const { error } = await sb.from("quadros").insert({
      email: args.email,
      pedido_id: args.pedidoId,
    });
    if (error && error.code !== "23505") {
      out.erro = [out.erro, `quadro: ${error.message}`].filter(Boolean).join(" · ");
    } else {
      out.quadro = !error;
    }
  }

  if (args.oferta.id === "video") {
    // A música: do pedido (vendido no editor) ou a única dela (painel).
    let musicaId: string | null = null;
    if (args.pedidoId) {
      const { data: p } = await sb.from("pedidos").select("musica_id").eq("id", args.pedidoId).maybeSingle();
      musicaId = (p?.musica_id as string | null) ?? null;
    }
    if (!musicaId) musicaId = await unicaMusicaDoEmail(sb, args.email);

    // SEM FOTO, NASCE ESPERANDO AS FOTOS (14/12, teste `video_agora`). O vídeo
    // comprado na /obrigado é pago antes de ela subir qualquer foto; renderizar
    // agora sairia com o fundo da marca. Igual ao bump: `aguardando_fotos`, sem
    // render, e o editor ("Gerar meu vídeo") ou o `videoPendente` disparam.
    // Leitura que falha conta como "tem foto": o caminho de sempre.
    let status: string | null = null;
    if (musicaId) {
      const { data: m, error: erroFotos } = await sb
        .from("musicas")
        .select("foto_path, galeria")
        .eq("id", musicaId)
        .maybeSingle();
      if (!erroFotos && m) {
        const fotos = (m.foto_path ? 1 : 0) + (((m.galeria as string[] | null) ?? []).length || 0);
        status = statusDoVideoNovo(fotos);
      }
    }

    const { data: novo, error } = await sb
      .from("videos")
      .insert({ email: args.email, pedido_id: args.pedidoId, musica_id: musicaId, ...(status ? { status } : {}) })
      .select("id")
      .maybeSingle();
    if (error && error.code !== "23505") {
      out.erro = [out.erro, `vídeo: ${error.message}`].filter(Boolean).join(" · ");
    } else {
      out.video = !error;
      // Só pede render de linha NOVA, com música e com foto. 23505 é reenvio do
      // mesmo pagamento: o render dele já foi pedido na primeira vez.
      if (novo?.id && musicaId && !status) await pedirRender(novo.id as string);
    }
  }

  return out;
}

/**
 * O VÍDEO COMPRADO JUNTO COM A MÚSICA (order bump do checkout).
 *
 * Nasce `aguardando_fotos`, e NÃO pede render: no checkout ela ainda não subiu
 * foto nenhuma, e um vídeo feito agora sairia com o fundo da marca no lugar
 * das fotos de vocês. Quem dispara é ela, no editor ("Gerar meu vídeo"), ou o
 * `videoPendente` depois de uns dias, pra ninguém pagar e ficar sem.
 *
 * Chamado pelos DOIS webhooks de pagamento (Woovi e Asaas). Devolve o erro
 * que não é duplicata, pra quem chamou alertar o dono; `videos_um_por_pedido`
 * faz o reenvio do mesmo evento bater no 23505 e não criar dois.
 */
export async function liberarVideoDoBump(
  sb: SupabaseClient,
  args: { email: string; pedidoId: string | null; musicaId: string | null },
): Promise<string | null> {
  const { error } = await sb.from("videos").insert({
    email: args.email,
    pedido_id: args.pedidoId,
    musica_id: args.musicaId,
    status: "aguardando_fotos",
  });
  if (error && error.code !== "23505") return error.message;
  return null;
}

/**
 * LIBERA O QUE FOI COMPRADO NO BUMP: o vídeo (esperando as fotos) e o quadro.
 *
 * UM lugar só, chamado pelos DOIS caminhos que pagam o pedido base: o webhook
 * do Asaas (PIX) e o `criar-cartao.ts` (cartão, que confirma na hora). Até
 * 30/09 isto morava só no webhook, depois da trava "pedido já pago, sai
 * cedo" — e o cartão grava o pedido como pago ANTES do webhook chegar. Os 10
 * bumps pagos no cartão em setembro ficaram sem vídeo e sem quadro.
 *
 * Idempotente pelos índices únicos das duas tabelas (23505 = já existia), então
 * os dois caminhos podem chamar a mesma venda sem duplicar nada. Devolve os
 * erros pra quem chamou decidir como gritar.
 */
export async function liberarItensDoBump(
  sb: SupabaseClient,
  args: {
    email: string;
    pedidoId: string | null;
    musicaId: string | null;
    video: boolean;
    quadro: boolean;
    /** Teste `natal_pacote`: a música a mais vira um crédito. */
    musica?: boolean;
  },
): Promise<string[]> {
  const erros: string[] = [];
  if (args.video) {
    const e = await liberarVideoDoBump(sb, args);
    if (e) erros.push(`vídeo: ${e}`);
  }
  if (args.quadro) {
    const { error } = await sb.from("quadros").insert({ email: args.email, pedido_id: args.pedidoId });
    if (error && error.code !== "23505") erros.push(`quadro: ${error.message}`);
  }
  if (args.musica) {
    const e = await creditarMusicaExtra(sb, args);
    if (e) erros.push(`música a mais: ${e}`);
  }
  return erros;
}

/**
 * A MÚSICA A MAIS DO CHECKOUT (teste `natal_pacote`, `natal-pacote.ts`).
 *
 * Vira um crédito, o mesmo do pacote extra: uma música nova completa, usada
 * pelo "Quem é a próxima?" da /obrigado e do editor. `creditos_um_por_pedido`
 * faz o reenvio do mesmo pagamento bater no 23505 (já creditado).
 */
export async function creditarMusicaExtra(
  sb: SupabaseClient,
  args: { email: string; pedidoId: string | null },
): Promise<string | null> {
  const { error } = await sb.from("creditos").insert({
    email: args.email,
    quantidade: 1,
    origem: "compra",
    pedido_id: args.pedidoId,
    nota: { oferta: "bump_musica" },
  });
  if (error && error.code !== "23505") return error.message;
  return null;
}

/**
 * Este pagamento levou a música a mais? Pela referência (`:m`, que só o
 * servidor escreve, junto com os R$ 24 que o webhook já conferiu) ou pela
 * coluna do pedido. A coluna é lida À PARTE e o erro vira "não": antes da
 * migration ela não existe, e um select com ela derrubaria o webhook inteiro.
 */
export async function levouMusicaExtra(
  sb: SupabaseClient,
  args: { pedidoId: string | null; referencia?: string | null },
): Promise<boolean> {
  if (musicaExtraDaReferencia(args.referencia)) return true;
  if (!args.pedidoId) return false;
  const { data, error } = await sb.from("pedidos").select("bump_musica").eq("id", args.pedidoId).maybeSingle();
  if (error) return false;
  return (data as { bump_musica?: boolean } | null)?.bump_musica === true;
}

/**
 * O VÍDEO DO COMBO DA ESCADA NA BALLAD (teste `oferta_escada`, 15/12).
 *
 * Os caixas da música da Ballad (Stripe, ficha e cartão da dLocal) gravam
 * `bump_video` no pedido quando a pessoa escolhe "música + vídeo". Pago o
 * pedido, o vídeo nasce esperando as fotos, igual ao bump da Serenata. Lido
 * pela coluna do pedido que NÓS gravamos, nunca do gateway. Devolve o erro
 * pra quem chamou avisar os donos; sem combo (ou sem a coluna), não faz nada.
 */
export async function liberarVideoDoCombo(
  sb: SupabaseClient,
  args: { paymentId: string; email: string | null; musicaId: string | null },
): Promise<string | null> {
  const { data, error } = await sb
    .from("pedidos")
    .select("id, bump_video")
    .eq("payment_id", args.paymentId)
    .maybeSingle();
  if (error) {
    // Sem a coluna não existe combo (o caixa grava no insert e falharia antes).
    console.warn("[escada] bump_video não lido:", error.message);
    return null;
  }
  if (data?.bump_video !== true) return null;
  if (!args.email) return "combo pago sem e-mail pra liberar o vídeo";
  return liberarVideoDoBump(sb, { email: args.email, pedidoId: (data.id as string) ?? null, musicaId: args.musicaId });
}
