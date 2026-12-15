-- TESTE `natal_pacote` (Serenata, 15/12): mais uma música no mesmo pagamento,
-- que vira 1 crédito. Desenho em `src/lib/natal-pacote.ts`.
-- Nasce DESLIGADO. Só Serenata (a Ballad não tem PIX nem esta linha).
--
-- A COLUNA E A LINHA NA MESMA MIGRATION, de propósito: o servidor só grava
-- `bump_musica` quando a linha do teste está ativa, então ligar o teste
-- garante que a coluna existe.

alter table public.pedidos
  add column if not exists bump_musica boolean not null default false;

insert into public.experimentos (id, ativo, exposicao_pct, nota, variantes)
values (
  'natal_pacote',
  false,
  100,
  'SERENATA, 15/12. Pacote de Natal na folha do pagamento (PIX e cartão do Asaas). A = a folha de hoje. B = caixinha desmarcada "Levar mais uma música pra outra pessoa" por +R$ 24 (de R$ 38), que vira 1 CRÉDITO (o mesmo do pacote extra de R$ 28), usado quando ela quiser pelo "Quem é a próxima?" da /obrigado e do editor. Soma por cima da escada, do quadro e do cupom. O servidor só soma com esta linha ativa, braço B no quiz (attribution.exp.natal_pacote) e funil pt; a referência do PIX ganha :m e o pedido grava bump_musica. Exposto: natal_pacote_exposto {braco}, uma vez por sessão, nos DOIS braços; natal_pacote_marcou {marcado}. Ler por RECEITA POR SESSÃO EXPOSTA (pedido pago do quiz, valor inteiro), com % que marca e extras por comprador ao lado. Pós-clique: no POS_COMPRA do vigiaExperimento. Desligar pelo ativo.',
  '[{"nome":"A","peso":1},{"nome":"B","peso":1}]'::jsonb
)
on conflict (id) do nothing;
