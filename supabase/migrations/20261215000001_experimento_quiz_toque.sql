-- TESTE `quiz_toque` (Serenata, 14/12): menos toques nas perguntas de escolha
-- do /criar. Desenho em `src/lib/quiz-toque.ts`. Nasce DESLIGADO.
insert into public.experimentos (id, ativo, exposicao_pct, nota, variantes)
values (
  'quiz_toque',
  false,
  100,
  'SERENATA, 14/12. Menos toques no quiz do /criar. A = o quiz de hoje. B = três mudanças juntas: (1) pergunta de escolha única sem outra pergunta na tela (relação, ocasião, estilo) avança sozinha no toque do chip, sem o Continuar (o chip acende 250ms antes); a voz, que tem o tom embaixo, texto e história seguem com o Continuar; (2) "Pra quem" mostra só os 6 primeiros (esposa, namorada, filha, filho, marido, mãe) e um chip "Ver mais" que abre o resto no lugar; quem volta com resposta escondida vê todos; (3) a barra de progresso perde o número "1/8" (são ~11 telas até a letra), a barra fica. Só pt sem tema na Serenata (es, Ballad e ?t=gospel não mudam). Ler por braço (attribution.exp.quiz_toque), entre sessões com quiz_toque_exposto (sai uma vez por sessão quando o passo relacao monta, nos dois braços): LEAD POR SESSÃO que respondeu a 1a pergunta e RECEITA POR SESSÃO. O abertura_pergunta subiu "respondeu a 1a pergunta" 18% e empatou em venda: toque e clique são só sinal de saúde. Diagnóstico: quiz_toque_ver_mais.',
  '[{"nome":"A","peso":1},{"nome":"B","peso":1}]'::jsonb
)
on conflict (id) do nothing;
