-- TESTE `curp_depois` (Ballad, 04/12). Desenho em `src/lib/curp-depois.ts`.
-- No cartão da dLocal no México, o CURP vira o último passo. Nasce DESLIGADO:
-- quem liga é o script, depois do deploy, só no banco da Ballad.
insert into public.experimentos (id, ativo, exposicao_pct, nota, variantes)
values (
  'curp_depois',
  false,
  100,
  'BALLAD, 04/12. Mexico, cartao dLocal (braco B do cartao_dlocal): CURP so aparece no toque em pagar, como ultimo passo. 30/11-04/12: 71 viram o campo do cartao e so 14 enviaram. Ler por PAGO / curp_depois_exposto por braco; diagnostico em cartao_dlocal_tocou_pagar. Pos-clique: no POS_COMPRA do vigiaExperimento.',
  '[{"nome":"A","peso":1},{"nome":"B","peso":1}]'::jsonb
)
on conflict (id) do nothing;
