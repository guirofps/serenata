import type { supabaseAdmin } from "@/lib/supabase-admin";

/**
 * O cupom que baixou o preço, no pedido da Ballad (11/12). Num update à parte,
 * como a moeda e o "veio de e-mail": se falhar, a cobrança já nasceu certa e só
 * este registro se perde.
 */
export async function marcarCupomDoPedido(
  db: ReturnType<typeof supabaseAdmin>,
  paymentId: string,
  cupom: string | null,
): Promise<void> {
  if (!cupom) return;
  try {
    const { error } = await db.from("pedidos").update({ cupom }).eq("payment_id", paymentId);
    if (error) console.warn("[cupom] não gravou no pedido:", error.message);
  } catch (e) {
    console.warn("[cupom] não gravou no pedido:", e);
  }
}
