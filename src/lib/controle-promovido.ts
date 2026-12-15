// Sem import nenhum: a vigia de experimentos (Inngest) lê este arquivo direto.

/**
 * Teste com o controle zerado e outra versão recebendo o tráfego: a campeã já
 * foi promovida. A vigia de experimentos não pode julgar (nem desligar) esse
 * teste, porque desligar devolveria o controle pra todo mundo.
 */
export function controlePromovido(variantes: ReadonlyArray<{ peso?: number }>): boolean {
  if (!variantes.length) return false;
  return (variantes[0].peso ?? 0) <= 0 && variantes.slice(1).some((v) => (v.peso ?? 0) > 0);
}
