-- TESTE `revisao_nova` (15/12, Serenata e Ballad, todo idioma): a revisão
-- antes da letra redesenhada. Desenho em `src/lib/revisao-nova.ts`. Nasce
-- DESLIGADO; ligar pelo painel ou por `update ... set ativo = true`.
insert into public.experimentos (id, ativo, exposicao_pct, nota, variantes)
values (
  'revisao_nova',
  false,
  100,
  '15/12, Ralph. A = a revisão de hoje (lista de rótulo e valor num cartão). B = revisão redesenhada: escolhas curtas em cartões de 2 colunas com ícone, história/memória/frase em cartões próprios (história longa recolhida com "ver tudo"), e tocar num item leva ao passo dele e volta pra revisão. Ler por braço (attribution.exp.revisao_nova), entre sessões com revisao_nova_exposto: passou pra letra (quiz_step reveal) como saúde e RECEITA POR LEAD pra decidir. Diagnóstico: revisao_editou {campo}.',
  '[{"nome":"A","peso":1},{"nome":"B","peso":1}]'::jsonb
)
on conflict (id) do nothing;
