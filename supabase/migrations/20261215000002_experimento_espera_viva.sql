-- TESTE `espera_viva` (Serenata, 15/12): a tela de espera dos refrões da
-- coautoria. Desenho em `src/lib/espera-viva.ts`. Nasce DESLIGADO. Só o funil
-- pt da Serenata (o /es e a Ballad ficam de fora no código).
insert into public.experimentos (id, ativo, exposicao_pct, nota, variantes)
values (
  'espera_viva',
  false,
  100,
  'SERENATA, 15/12. A espera pelos refrões da coautoria (23% de quem pede os refrões some antes de vê-los, ~127s de espera; o letra_na_revisao não mexeu nisso). A = a tela de espera de hoje (presente de exemplo + frase). B = vídeo de reações mudo em loop (pausável; com movimento reduzido no sistema não toca sozinho) + barra pelo TEMPO decorrido, sem porcentagem, que nunca passa de 90% sem a resposta + frases que mudam com o tempo e, passado o tempo típico, dizem que está demorando. Sem refrão ao vivo (gerarRefroes não transmite). Exposto: espera_viva_exposto (braco), nos dois braços, uma vez por sessão, quando a espera começa. Ler por quem CHEGOU NOS REFRÕES (coautoria_refroes ÷ coautoria_pedida, por attribution.exp.espera_viva) como sinal de saúde e por RECEITA POR LEAD por braço pra decidir. Age antes da oferta: fora do POS_COMPRA do vigiaExperimento.',
  '[{"nome":"A","peso":1},{"nome":"B","peso":1}]'::jsonb
)
on conflict (id) do nothing;
