-- TESTE `oferta_escada` (Serenata, 15/12): a caixa de preço da oferta vira uma
-- escada de três planos. Desenho em `src/lib/oferta-escada.ts`. Nasce DESLIGADO.
insert into public.experimentos (id, ativo, exposicao_pct, nota, variantes)
values (
  'oferta_escada',
  false,
  100,
  'SERENATA, 15/12 (Ralph, opção 1 de docs/oferta-3-opcoes.html). A = o preço único de hoje (R$ 38). B = três planos na oferta, "Música + vídeo" já marcado com o selo Recomendado: só a música R$ 38; música + vídeo R$ 54,90 (riscado R$ 62,90); presente completo com o quadro R$ 69,90 (riscado R$ 87,80). O plano vira item do bump (video_escada +R$ 16,90, completo_escada +R$ 31,90, bump.ts), cobrado pelo servidor e liberado pelo mesmo caminho do bump (vídeo nasce esperando as fotos). Fora: cupom (menos ROLETA10), convite e crédito. Ler por RECEITA POR LEAD por braço (oferta_escada_exposto, nos dois braços), SOMANDO vídeo e quadro comprados depois no editor: o risco é o combo só antecipar, mais barato, o vídeo que ~12% já compram a R$ 24,90. Diagnóstico: oferta_escada_escolheu, oferta_escada_plano (no clique de comprar).',
  '[{"nome":"A","peso":1},{"nome":"B","peso":1}]'::jsonb
)
on conflict (id) do nothing;
