// TESTE `natal_pacote` (Serenata, 15/12): mais uma música no MESMO pagamento.
//
// No Natal a pessoa presenteia várias pessoas. Hoje ela compra uma, sai, e
// pra segunda teria que refazer o quiz inteiro a R$ 38 (ou achar o pacote de
// R$ 28 no editor: só 3,4% acham). No B, a folha do pagamento mostra uma
// caixinha desmarcada: "levar mais uma música pra outra pessoa", +R$ 24. Ela
// vira um CRÉDITO (o mesmo do pacote extra), usado quando ela quiser pelo
// "Quem é a próxima?" da /obrigado e do editor.
//
// ── POR QUE CRÉDITO E NÃO A SEGUNDA MÚSICA PRONTA ────────────────
//
// Regra da casa: nunca cobrar por algo que ainda não foi produzido. A segunda
// música não existe ainda, e nem a história dela. O crédito é uma promessa que
// a gente controla (não depende do provedor), igual ao pacote extra.
//
// ── O PREÇO NÃO VEM DO NAVEGADOR ────────────────────────────────
//
// O navegador só diz "marquei". O servidor (`criar-pix.ts`, `criar-cartao.ts`)
// só soma os R$ 24 (`MUSICA_EXTRA` em `bump.ts`) se a linha do teste está
// ATIVA no banco, o quiz carimbou o braço B e o funil é o pt. Fora disso o
// pedido é ignorado e a cobrança sai como sempre. A conferência da linha ativa
// também é o que garante que a coluna `pedidos.bump_musica` existe (as duas
// nascem na mesma migration) antes de alguém gravar nela.
//
// Ler por RECEITA POR SESSÃO EXPOSTA à folha (`natal_pacote_exposto`, nos dois
// braços), com extras por comprador ao lado: o risco do B é a caixinha a mais
// baixar o pagamento da música, ou só adiantar mais barato o pacote de R$ 28.

export const EXP_NATAL_PACOTE = "natal_pacote";

/** A folha mostra a caixinha? Só no B e só no funil pt. */
export function natalPacoteNaFolha(
  braco: string | null | undefined,
  locale: string | null | undefined,
): boolean {
  return braco === "B" && (locale ?? "pt") === "pt";
}

/**
 * O servidor aceita a música a mais? As três condições juntas; qualquer
 * dúvida (linha não lida, braço ausente) é NÃO, e a cobrança sai sem ela.
 */
export function aceitaMusicaExtra(args: {
  pediu: unknown;
  ativo: boolean;
  attribution: unknown;
  locale: string | null | undefined;
}): boolean {
  if (args.pediu !== true || !args.ativo) return false;
  if ((args.locale ?? "pt") !== "pt") return false;
  const braco = (args.attribution as { exp?: Record<string, unknown> } | null)?.exp?.[
    EXP_NATAL_PACOTE
  ];
  // Braço AUSENTE no banco também passa: quem começou o quiz antes de o teste
  // ligar recebe o carimbo no navegador, mas o `attribution` do quiz só é
  // regravado no próximo passo salvo, e na oferta não há próximo passo. Sem
  // isto ela veria a caixinha, marcaria e pagaria sem a música a mais. O que
  // trava é o A explícito; o preço continua saindo daqui, nunca do navegador.
  return braco === undefined || braco === null || braco === "B";
}
