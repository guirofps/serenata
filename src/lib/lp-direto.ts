// O BOTÃO DA LANDING ABRE O QUIZ (Serenata, 08/12/2026).
//
// Pedido do Ralph: "nessa do presente tem um botão, já podia iniciar o quiz ao
// clicar, e não ir pro criar". Até aqui todo botão da `/presente` e da
// `/tendencia` levava pra ABERTURA do `/criar`, que é outra tela de
// apresentação com outro botão ("começar"). Quem clicou em "Criar minha
// música" já decidiu; a landing fez o trabalho da abertura, e a pessoa clicava
// duas vezes pra uma decisão só. Agora o botão abre a primeira pergunta
// (`/criar?step=relacao`).
//
// ── NÃO É TESTE A/B, POR DECISÃO DO RALPH ────────────────────────
//
// Nasceu no mesmo dia como teste `lp_direto` (commit 585f191, nunca ligado) e
// virou regra pra todos minutos depois: "não precisa de teste ab pra isso,
// pode fazer direto". Sem braço de controle, a leitura é ANTES × DEPOIS de
// 08/12, com o que isso tem de fraco (dezembro é Natal). O que se sabia: na
// abertura do `/criar` só 43% a 53% das visitas pagas tocavam em "começar"
// (`abertura-en.ts`); e o `abertura_pergunta` levou 18% mais gente a responder
// a primeira pergunta e empatou em venda. Se a venda por clique da landing
// cair, voltar é trocar `vaiDireto` pra devolver `false`.
//
// ── QUEM TEM LETRA PRONTA PASSA PELA ABERTURA ────────────────────
//
// É o "começar" da abertura que abre sessão nova quando já existe uma letra no
// navegador (04/10: a segunda música sobrescrevia a primeira). Pular a abertura
// com letra pronta reabriria esse defeito. Em vez de copiar a regra pra cá,
// essa pessoa segue pelo caminho de sempre. É pouca gente (voltou em até 7
// dias com letra e sem comprar), e o evento do clique diz `direto: false`.
//
// ── COMO CHEGA NO BOTÃO ──────────────────────────────────────────
//
// A página nasce no servidor com o destino antigo (não se sabe ali se há letra
// guardada). Depois de montar, lê o navegador (`botaoVaiDireto`) e os links
// ganham `?step=relacao` no próprio `href`: abrir em outra aba e o voltar do
// navegador funcionam. Sem JavaScript, ou num clique antes de a página montar,
// é a abertura, que continua funcionando.
//
// ── O QUE OLHAR ──────────────────────────────────────────────────
//
// Entre as sessões que clicaram no botão (`lp_presente_cta`, `materia_cta`,
// que levam `direto`): respondeu a primeira pergunta (`quiz_step` com q >= 2)
// ÷ clicou, e letras e vendas por clique no card das landings do painel,
// antes × depois de 08/12.

/** A primeira pergunta do quiz ("Pra quem é esse presente?"). O teste cobra que seja. */
export const PASSO_DIRETO = "relacao";

/** A chave da store do quiz no `localStorage` (`quiz-store.ts`). */
const CHAVE_QUIZ = "mp_quiz";

/** Há letra pronta guardada? Lê o cru da store persistida, sem importá-la. Pura. */
export function temLetraGuardada(cru: string | null): boolean {
  if (!cru) return false;
  try {
    const dado = JSON.parse(cru) as { state?: { letraFinal?: unknown } } | null;
    return Boolean(dado?.state?.letraFinal);
  } catch {
    return false;
  }
}

/** A regra: direto pra todo mundo, menos quem tem letra pronta. Pura. */
export function vaiDireto(args: { temLetra: boolean }): boolean {
  return !args.temLetra;
}

/** A `search` do link pro `/criar`: com o passo quando vai direto, vazia quando não. */
export function buscaDoBotao(direto: boolean): { step?: string } {
  return direto ? { step: PASSO_DIRETO } : {};
}

/** No navegador: este visitante vai direto? Chamar depois de montar a página. */
export function botaoVaiDireto(): boolean {
  if (typeof window === "undefined") return false;
  let cru: string | null = null;
  try {
    cru = localStorage.getItem(CHAVE_QUIZ);
  } catch {
    // Modo anônimo sem armazenamento: não há letra guardada pra proteger.
  }
  return vaiDireto({ temLetra: temLetraGuardada(cru) });
}
