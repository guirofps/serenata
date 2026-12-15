-- TESTE `video_agora` (Serenata, 14/12): o vídeo-presente oferecido na /obrigado,
-- logo depois de pagar a música. Desenho em `src/lib/video-agora.ts`.
-- Nasce DESLIGADO. Só Serenata (a Ballad não tem esta linha).
insert into public.experimentos (id, ativo, exposicao_pct, nota, variantes)
values (
  'video_agora',
  false,
  100,
  'SERENATA, 14/12. Vídeo-presente na /obrigado. A = a /obrigado de sempre (o vídeo segue no editor a R$ 24,90). B = cartão abaixo do "Ouvir minha música completa" com o vídeo por R$ 19,90 só nesta tela, pela folha do upsell (PIX ou cartão, Asaas); depois o vídeo segue no editor pelo preço normal; ela paga e sobe as fotos depois (o vídeo nasce aguardando_fotos). O servidor só cobra 19,90 com origem video_agora, braço B no quiz (attribution.exp.video_agora), música paga em dinheiro há menos de 2h, sem vídeo nem bump de vídeo e sem cupom que desconte o vídeo; senão recusa (nada é cobrado). Fora nos dois braços: crédito/cortesia, quem já tem o vídeo, cupom no vídeo, Ballad, espanhol. Exposição: video_agora_exposto {braco}, uma vez, nos DOIS braços, quando o servidor diz que é elegível; video_agora_clicou e video_agora_pago no B. Ler por RECEITA DE VÍDEO POR COMPRADOR EXPOSTO em 7 dias, SOMANDO o vídeo comprado depois no editor a R$ 24,90 (pedidos asaas:up:video pagos pela musica_id): o risco do B é só adiantar mais barato uma venda que sairia de qualquer jeito (~12% dos compradores levam o vídeo). Pós-compra: no POS_COMPRA do vigiaExperimento. Desligar pelo ativo.',
  '[{"nome":"A","peso":1},{"nome":"B","peso":1}]'::jsonb
)
on conflict (id) do nothing;
