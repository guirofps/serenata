-- TESTE `roleta_checkout` (Serenata, 11/12): roleta de 4 giros por cima da folha
-- do pagamento, que termina em 10% de desconto. Desenho em `src/lib/roleta.ts`.
-- Nasce DESLIGADO. A Ballad usa o MESMO id no banco dela (a nota lá é outra).
insert into public.experimentos (id, ativo, exposicao_pct, nota, variantes)
values (
  'roleta_checkout',
  false,
  100,
  'SERENATA, 11/12. Roleta ao abrir a folha do pagamento. A = a folha de sempre. B = roleta de 4 giros por cima da folha (3%, 5%, 7%, 10%, iguais pra todo mundo); no 4º a pessoa aplica o cupom ROLETA10, 10% a menos só na música (R$ 38 -> R$ 34,20), cobrado pelo servidor. Fora do teste: quem já tem cupom, convite ou crédito. Ler por RECEITA POR SESSÃO EXPOSTA (roleta_exposto, nos dois braços -> pedido pago do quiz), não por conversão: o B precisa converter 11% a mais só pra empatar. Diagnóstico: roleta_girou (giro), roleta_aplicou, roleta_fechou (giros). Pós-clique: no POS_COMPRA do vigiaExperimento.',
  '[{"nome":"A","peso":1},{"nome":"B","peso":1}]'::jsonb
)
on conflict (id) do nothing;
