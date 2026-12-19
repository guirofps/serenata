-- TESTE `raspadinha_oferta` (Serenata, 19/12): cartão de raspar antes da oferta,
-- que revela o preço de sempre (sem desconto). Desenho em `src/lib/raspadinha.ts`.
-- Nasce DESLIGADO: quem liga é o `ativo` desta linha, depois do deploy.
insert into public.experimentos (id, ativo, exposicao_pct, nota, variantes)
values (
  'raspadinha_oferta',
  false,
  100,
  'SERENATA, 19/12. Raspadinha antes da oferta. A = a oferta de sempre. B = ao abrir a oferta, um cartão de raspar por cima; raspou (ou ''não consigo raspar''), aparece o riscado da oferta (R$ 97) e o preço cobrável (R$ 38), e ''Continuar'' mostra a oferta de sempre. SEM desconto e sem copy de prêmio. Fora: cupom, convite, crédito no navegador, braço B da escada. Ler por RECEITA POR SESSÃO EXPOSTA (raspadinha_exposto, nos dois braços -> pedido pago da música do quiz); clique em comprar é sinal. Diagnóstico: raspadinha_revelou (como), raspadinha_continuou. Age antes do clique: o vigiaExperimento mede.',
  '[{"nome":"A","peso":1},{"nome":"B","peso":1}]'::jsonb
)
on conflict (id) do nothing;
