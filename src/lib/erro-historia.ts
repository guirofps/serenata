// O nome do erro "o modelo recusou a história duas vezes" (`letra-claude.ts`).
// Arquivo próprio e sem imports: a tela precisa reconhecer o erro, e importar
// de `letra-claude` levaria os prompts pro navegador.
export const ERRO_HISTORIA = "historia-insuficiente";

export function faltouHistoria(err: unknown): boolean {
  return err instanceof Error && err.message.includes(ERRO_HISTORIA);
}
