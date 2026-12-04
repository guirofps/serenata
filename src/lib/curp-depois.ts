// TESTE `curp_depois` (Ballad, 04/12): no cartão da dLocal no México, o CURP
// vira o ÚLTIMO passo, em vez de aparecer junto do cartão.
//
// Medido de 30/11 a 04/12 (só México, braço B do `cartao_dlocal`): 74 abriram o
// formulário, 71 viram o campo do cartão carregar (~3s), e só 14 chegaram a
// enviar o cartão. De quem enviou, 10 de 12 pagaram (83%; no Stripe o cartão
// mexicano passa em 29%). O vazamento é entre VER o formulário e tocar em pagar,
// e o suspeito é o CURP: a dLocal recusa o cartão mexicano sem documento
// ("Missing fields", 12/11), então ele não pode sair, só mudar de lugar.
//
//   A = como é hoje: cartão, nome e CURP na mesma tela.
//   B = cartão e nome; o CURP só aparece quando a pessoa toca em pagar com o
//       nome certo, como "Último paso". Quem já começou a digitar o cartão tende
//       a terminar.
//
// Só vale dentro do braço B do `cartao_dlocal` (é onde existe o formulário),
// só no México. Ler por PAGO ÷ `curp_depois_exposto` por braço, e o diagnóstico
// pelo `cartao_dlocal_tocou_pagar` (o que faltou em cada toque, nos dois braços).
// Age depois do clique: está no `POS_COMPRA` do `vigiaExperimento`.

export const EXP_CURP_DEPOIS = "curp_depois";

/** O B só existe no México. Pela inicial, como os outros testes. */
export function curpDepoisLigado(
  variante: string | null | undefined,
  pais: string | null | undefined,
): boolean {
  return (
    String(pais ?? "")
      .trim()
      .toUpperCase() === "MX" &&
    String(variante ?? "")
      .trim()
      .toUpperCase()
      .startsWith("B")
  );
}

/**
 * O campo do documento aparece? Sempre que a cobrança pede documento, menos no
 * B antes do toque em pagar (ou de uma recusa por documento, que revela).
 */
export function documentoVisivel(
  pedeDocumento: boolean,
  curpDepois: boolean,
  revelado: boolean,
): boolean {
  return pedeDocumento && (!curpDepois || revelado);
}

/** O que faltou no toque em pagar: o diagnóstico dos dois braços. */
export function faltaNoToque(
  nomeOk: boolean,
  pedeDocumento: boolean,
  docOk: boolean,
): "nome" | "documento" | null {
  if (!nomeOk) return "nome";
  if (pedeDocumento && !docOk) return "documento";
  return null;
}

export const TEXTO_CURP_DEPOIS = {
  titulo: "Último paso: tu CURP",
  sub: "Viene en tu INE (18 caracteres). Tu banco la pide para aprobar el pago. No se publica ni se comparte.",
} as const;
