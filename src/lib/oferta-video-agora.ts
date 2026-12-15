import { createServerFn } from "@tanstack/react-start";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { ehBallad } from "@/lib/marca-identidade";
import { decisaoVideoAgoraDaMusica, type DecisaoVideoAgora } from "@/lib/video-agora";

// A /obrigado pergunta AO SERVIDOR se mostra o cartão do teste `video_agora`, e
// por quanto. A tela não decide preço nem elegibilidade sozinha: a mesma
// leitura (`decisaoVideoAgoraDaMusica`) é a que a cobrança faz depois, então o
// número do cartão é o que o PIX e o cartão cobram.
//
// O braço também vem daqui, do quiz (`attribution.exp.video_agora`), e não do
// `<html>`: é o mesmo que a cobrança vai ler. Quem fez o quiz antes de o teste
// ligar não tem braço no quiz e fica de fora nos dois braços.
//
// Aberto pelo `token_edicao`, a mesma prova de posse que abre o editor.

const FORA: DecisaoVideoAgora = { elegivel: false, braco: null, centavos: null };

export const ofertaVideoAgora = createServerFn({ method: "POST" })
  .validator((data: { tokenEdicao: string; cupom?: string | null }) => data)
  .handler(async ({ data }): Promise<DecisaoVideoAgora> => {
    if (!data.tokenEdicao) return FORA;
    // Vender um vídeo que esta instalação não sabe renderizar seria cobrar por
    // algo que não vai ser produzido (a mesma trava do `videoDoEditor`).
    const habilitado = Boolean(
      process.env.REMOTION_SERVE_URL &&
      process.env.REMOTION_FUNCTION_NAME &&
      process.env.REMOTION_AWS_ACCESS_KEY_ID,
    );
    if (!habilitado) return FORA;
    const db = supabaseAdmin();
    const { data: m } = await db
      .from("musicas")
      .select("id")
      .eq("token_edicao", data.tokenEdicao)
      .maybeSingle();
    if (!m?.id) return FORA;
    return decisaoVideoAgoraDaMusica(db, m.id as string, {
      agora: new Date(),
      // Ballad desde 15/12 (US$ 9, en e es); a decisão é a mesma do caixa.
      ballad: ehBallad(),
      cupomDaTela: data.cupom ?? null,
    });
  });
