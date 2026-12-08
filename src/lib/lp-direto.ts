// O TESTE `lp_direto` (Serenata, 08/12/2026): o botão da landing abre o quiz.
//
// Pedido do Ralph: "nessa do presente tem um botão, já podia iniciar o quiz ao
// clicar, e não ir pro criar". Hoje todo botão da `/presente` e da `/tendencia`
// leva pra ABERTURA do `/criar`, que é outra tela de apresentação com outro
// botão ("começar"). Quem clicou em "Criar minha música" já decidiu; a landing
// fez o trabalho da abertura, e a pessoa clica duas vezes pra uma decisão só.
//
//   A  como é: o botão leva pra abertura do `/criar`
//   B  o botão abre direto a primeira pergunta (`/criar?step=relacao`)
//
// ── POR QUE É TESTE E NÃO TROCA DIRETA ───────────────────────────
//
// Dois números da casa. A favor: na abertura do `/criar`, só 43% a 53% das
// visitas pagas tocavam em "começar" (`abertura-en.ts`). Contra: o
// `abertura_pergunta` levou 18% mais gente a responder a primeira pergunta e
// EMPATOU em venda (quem ele puxava a mais desistia antes do e-mail). Mais
// gente no quiz não é mais venda até a leitura dizer que é.
//
// O `abertura_en` B da Ballad (sem abertura, 0 de 31) NÃO é o mesmo caso: lá
// era tráfego frio do anúncio caindo numa pergunta. Aqui a pessoa leu a
// landing e pediu pra criar.
//
// ── QUEM TEM LETRA PRONTA PASSA PELA ABERTURA, MESMO NO B ────────
//
// É o "começar" da abertura que abre sessão nova quando já existe uma letra no
// navegador (04/10: a segunda música sobrescrevia a primeira). Pular a abertura
// com letra pronta reabriria esse defeito. Em vez de copiar a regra pra cá, o
// B devolve essa pessoa pro caminho de sempre. É pouca gente (voltou em até 7
// dias com letra e sem comprar), e o evento do clique diz `direto: false`.
//
// ── COMO O BRAÇO CHEGA NO BOTÃO ──────────────────────────────────
//
// A página nasce no servidor com o destino do A. Depois de montar, ela lê o
// carimbo do <html> (`botaoVaiDireto`) e os links ganham `?step=relacao` no
// próprio `href`: abrir em outra aba e o voltar do navegador funcionam, e sem
// a linha no banco, com o teste desligado ou sem JavaScript, é o A.
//
// ── O QUE MEDIR ──────────────────────────────────────────────────
//
// RECEITA POR SESSÃO, por braço (`attribution.exp.lp_direto`), SÓ entre as
// sessões que CLICARAM no botão (`lp_presente_cta` ou `materia_cta`): o sorteio
// roda no site inteiro e o braço só faz diferença nesse clique. Sinal de
// saúde: respondeu a primeira pergunta (`quiz_step` com q >= 2) ÷ clicou. O
// evento do clique leva `direto` (o que aquele clique fez de verdade).
//
// A régua do `vigiaExperimento` (clique na oferta ÷ oferta vista) conta toda
// sessão do site, onde este braço não muda nada: está na lista que ele ignora.

import { varianteDe } from "@/lib/experimentos";

export const EXP_LP_DIRETO = "lp_direto";

/** A primeira pergunta do quiz ("Pra quem é a música?"). O teste cobra que seja. */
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

/** A regra do teste. Pura. */
export function vaiDireto(args: { braco: string | null; temLetra: boolean }): boolean {
  return args.braco === "B" && !args.temLetra;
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
  return vaiDireto({ braco: varianteDe(EXP_LP_DIRETO), temLetra: temLetraGuardada(cru) });
}
