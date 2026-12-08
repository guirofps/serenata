-- TESTE `lp_direto` (Serenata, 08/12): o botão das landings de anúncio
-- (`/presente` e `/tendencia`) abre direto a primeira pergunta do quiz, sem
-- passar pela abertura do `/criar`. Desenho em `src/lib/lp-direto.ts`.
-- Nasce DESLIGADO: quem liga é o painel (aba Testes A/B), depois do deploy.
-- Na Ballad não existe (as duas rotas respondem só na Serenata).
insert into public.experimentos (id, ativo, exposicao_pct, nota, variantes)
values (
  'lp_direto',
  false,
  100,
  'SERENATA, 08/12. Botao das landings /presente e /tendencia. A = leva pra abertura do /criar (como e). B = abre direto a primeira pergunta do quiz. Quem ja tem letra pronta no navegador passa pela abertura nos dois bracos. Ler RECEITA POR SESSAO por braco, so entre sessoes que clicaram no botao (lp_presente_cta ou materia_cta); saude: respondeu a primeira pergunta dividido por clicou.',
  '[{"nome":"A","peso":1},{"nome":"B","peso":1}]'::jsonb
)
on conflict (id) do nothing;
