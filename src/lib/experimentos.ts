// TESTE A/B DE VERDADE: metade do tráfego em cada versão, sorteado aqui.
//
// O que existia antes era controle por CAMPANHA (`?f=b`): pra testar era
// preciso duplicar a campanha no Google Ads, e aí os dois lados nunca ficam
// comparáveis — orçamento, horário e leilão são diferentes, então a diferença
// medida pode ser da campanha e não da tela. Foi exatamente essa confusão que
// travou a leitura de "home contra /criar".
//
// Aqui o sorteio é por PESSOA, dentro da mesma campanha. Os dois lados vivem o
// mesmo leilão, o mesmo horário e o mesmo público. A diferença que sobrar é da
// tela.
//
// ── POR QUE NÃO É UM `if (Math.random() < 0.5)` NO COMPONENTE ──
//
// O quiz é renderizado NO SERVIDOR (o HTML de /criar já vem com a pergunta e
// os chips dentro). Sorteio no cliente quebra de duas formas: o servidor manda
// A, o cliente decide B, e a pessoa vê a tela trocar na frente dela — além do
// erro de hidratação do React, que descarta a árvore e refaz tudo.
//
// A solução é a que ferramenta séria de A/B usa: um script minúsculo, SÍNCRONO
// e antes de tudo, que sorteia e carimba a escolha no <html>. O CSS decide o
// que aparece. As duas versões vêm no HTML, e o navegador esconde uma antes do
// primeiro pixel. Sem piscada, sem hidratação errada, e funciona mesmo se o
// React demorar.
//
// ── O QUE NÃO FAZER ──
//
// Não mexer no `id` nem nas `variantes` de um experimento já rodando: a
// escolha fica gravada no navegador da pessoa, e trocar os nomes no meio
// embaralha quem já foi sorteado com quem chegou agora. Encerrar e criar
// outro com id novo é sempre mais barato que consertar dado sujo.

export type Experimento = {
  /** Vira `data-exp-<id>` no <html> e `mp_exp:<id>` no navegador. */
  id: string;
  /** A primeira é SEMPRE o controle: é ela que aparece sem JavaScript. */
  variantes: [string, ...string[]];
  /** Pesos em partes iguais quando ausente. */
  peso?: number[];
  ativo: boolean;
  /** O que está sendo testado e por quê. Aparece no painel. */
  nota: string;
};

// ── OS TIPOS DA CONFIG QUE VEM DO BANCO ──────────────────────────
//
// Moram aqui, não em `experimentos-config.server.ts`: aquele módulo lê o
// banco com service role, e se o tipo morasse lá o import viraria um ciclo
// (o server precisa de `EXPERIMENTOS`, e este arquivo precisaria do tipo de
// volta). Pior, `preco.ts` roda no cliente — encostar num módulo `.server.ts`
// dali vazaria service role pro bundle do navegador. `Experimento` acima é a
// forma ANTIGA (array fixo em código); estas são a forma nova, que troca o
// array por linha de banco.
//
// As duas NÃO deixam de conviver — só trocam de papel. `EXPERIMENTOS` vira o
// FALLBACK de `ExperimentoConfig` (ver `configDoCodigo` mais abaixo), nunca
// mais a fonte ativa de nada: TODO caminho deste arquivo lê `configAtual()`.
// Isso inclui `experimentosAtivos`, `varianteDe` e `variantesAtuais`, que por
// um tempo continuaram lendo o array direto — parecia inofensivo (são leitura
// do atributo que o `<head>` JÁ carimbou), mas era por ali que passava o
// `ativo` que decide se a escolha é GRAVADA em `mp_attribution`. Com o array
// mandando nisso, um experimento ligado pelo painel aparecia na tela e não
// aparecia no resultado.

/** O preço como número, como texto e como link. Um objeto só, de propósito. */
export type Plano = { texto: string; valor: number; ancora: string; checkout: string };

export type Variante = { nome: string; peso: number; plano?: Plano };

export type ExperimentoConfig = {
  id: string;
  ativo: boolean;
  exposicaoPct: number;
  nota: string;
  variantes: Variante[];
};

/**
 * O CHÃO, não a verdade.
 *
 * A configuração viva mora na tabela `experimentos`: `experimentos-config.server.ts`
 * lê o banco, e `configAtual()` (mais abaixo, ISOMÓRFICA de propósito — ver o
 * comentário dela) é quem devolve o snapshot pro `<head>`. Este array só entra
 * em jogo quando nem banco nem snapshot respondem, via `configDoCodigo()`, que
 * mapeia pra `ExperimentoConfig` forçando `ativo: false` — INDEPENDENTE do que
 * estiver escrito no campo `ativo` de cada entrada abaixo (o `preco` está
 * `true` aqui só porque `seo.ts` e `admin-dados.ts` ainda leem esse campo pra
 * outra coisa; o sorteio nunca mais olha pra ele). É o que mantém o pré-render
 * da home seguro: no build não existe banco, então o script pré-renderizado
 * nasce inerte e o sorteio acontece em /criar.
 */
export const EXPERIMENTOS: Experimento[] = [
  {
    id: "fluxo",
    // A = coautoria (o funil de hoje) · B = direto (sem escolher refrão nem
    // editar a letra; a música aparece assim que a letra sai).
    //
    // ── A TESE ─────────────────────────────────────────────────
    //
    // A coautoria veio da LoveTune e nunca foi testada. O que dá pra medir
    // hoje não a favorece: quem troca de refrão converte 9,57%, quem usa o
    // "aprimorar com IA" 10,91%, e quem simplesmente aceita o primeiro
    // converte 12,52%. Nenhuma leitura sugere que mexer na letra ajuda.
    //
    // E ela custa gente: em 7 dias, 742 pessoas atravessaram 11 passos do
    // quiz e sumiram DENTRO da coautoria (206 sem escolher refrão, 536 na
    // tela de edição). É o segundo maior vazamento do funil, atrás só da
    // abertura.
    //
    // ── POR QUE O B NÃO ECONOMIZA API ──────────────────────────
    //
    // O B chama exatamente as mesmas funções (`gerarRefroes` e `montarLetra`)
    // e só deixa de PERGUNTAR: escolhe o primeiro refrão sozinho e segue. Não
    // é economia, é atrito a menos, e é de propósito — trocar o motor junto
    // com a interface faria o teste medir duas coisas ao mesmo tempo.
    //
    // ── O QUE O B NÃO FAZ ──────────────────────────────────────
    //
    // Não oferece refazer a música antes do pagamento. Regeração pré-venda
    // custa R$ 0,32 por pedido de alguém que ainda não pagou nada, e a
    // decisão do dono é que o ajuste vira produto do PÓS-compra, no painel.
    variantes: ["A", "B"],
    peso: [1, 1],
    ativo: true,
    nota: "Com ou sem a coautoria (escolher refrão + editar a letra). O B chama as mesmas funções e só não pergunta. Medir por RECEITA MENOS CUSTO DE API por sessão, nunca por conversão: as duas variantes gastam parecido, mas quem decide é o dinheiro que sobra.",
  },
  {
    id: "preco",
    // A=38 (controle) · B=19 · C=9 · D=29 · E=54,90.
    //
    // Os cinco planos existem na Perfect Pay e os cinco foram conferidos
    // abrindo o checkout: o "Total Hoje" de cada tela bate com o texto do
    // plano em `preco.ts`. São PLANOS do mesmo produto, não produtos novos —
    // ver a nota lá sobre o fallback por valor do `reconhecerOferta`.
    variantes: ["A", "B", "C", "D", "E"],
    // PESO IGUAL, cinco fatias de 20%.
    //
    // Cinco braços é muita divisão pro volume desta operação: os extremos
    // (R$ 9 contra R$ 54,90) separam rápido porque a diferença é grande, mas
    // 29 contra 38 leva meses. Está registrado como escolha do dono, com a
    // conta na mesa, e não por descuido.
    peso: [1, 1, 1, 1, 1],
    ativo: true,
    nota: "Quanto custa a música. O preço vive em `preco.ts` como PLANO (número na tela + produto da Perfect Pay + valor da conversão no mesmo objeto), porque o que estraga teste de preço é a tela dizer um número e o caixa cobrar outro. Fora do teste: o funil espanhol (volume pequeno demais pra dividir) e quem chega com cupom da recuperação (o e-mail já prometeu um número exato).",
  },
  {
    id: "checkout_pix",
    // A = Perfect Pay hospedado (o antigo) · B = PIX transparente pela Woovi,
    // numa folha por cima da própria oferta.
    //
    // ── ISTO NÃO É UM TESTE, É UM INTERRUPTOR ──────────────────
    //
    // Nasce com peso [0, 1]: TODO MUNDO no B. A decisão do dono em 27/08 foi
    // migrar de uma vez, e ela se defende — a 10% seriam ~5 vendas por dia, e
    // eu já tinha medido que nesse volume um teste desses leva dias pra dizer
    // qualquer coisa. Comparar com a semana anterior é a leitura mais rápida
    // que existe aqui.
    //
    // O nome mudou de `checkout` pra `checkout_pix` de propósito: o id velho
    // já tinha sido sorteado como "A" pra quem visitou o site enquanto ele
    // estava com peso 0 no B, e essa escolha fica GRAVADA no navegador da
    // pessoa. Reaproveitar o id deixaria essas pessoas no checkout antigo pra
    // sempre, e ainda gravaria "A" na atribuição de quem viu o B.
    //
    // ── COMO SE DESLIGA ────────────────────────────────────────
    //
    // Pelo `ativo` no painel, não pelo peso. É a única alavanca que vence o
    // sorteio guardado: `scriptExperimentos` só carimba experimento ATIVO, e
    // `varianteDe` lê o carimbo do `<html>` — sem carimbo, ela devolve o
    // controle. Ou seja, desligar leva TODO MUNDO de volta pra Perfect Pay no
    // próximo carregamento, inclusive quem já tinha B guardado.
    //
    // Mexer no peso NÃO faz isso: quem já sorteou B continua em B.
    //
    // ── O QUE ESTÁ SENDO MEDIDO ────────────────────────────────
    //
    // 70% de quem clica em comprar não gera pedido nenhum (~250 pessoas por
    // dia). Boa parte disso é a troca de domínio: a pessoa sai de
    // serenatagift.com e cai num checkout com outra marca, que ela nunca viu.
    //
    // ── O GANHO QUE NÃO DEPENDE DO TESTE ───────────────────────
    //
    // A taxa. Woovi cobra 0,8% com piso de R$ 0,50; num ticket de R$ 38 a
    // Perfect Pay leva ~R$ 4,41. No volume de agosto isso são ~R$ 3.800 por
    // mês, e existe mesmo que a conversão fique idêntica. Por isso o teste
    // pode ser lido por EMPATE: empatou, migra.
    //
    // ── SÓ PT, SÓ SEM CUPOM ────────────────────────────────────
    //
    // A Woovi é PIX brasileiro; o funil espanhol cobra em dólar. E o cupom da
    // recuperação vive como produto da Perfect Pay, então quem chega com ele
    // fica fora — os dois filtros estão no `TelaOferta`, não aqui.
    variantes: ["A", "B"],
    peso: [0, 1],
    ativo: false,
    nota: "Onde a pessoa paga. B (todo mundo) = PIX transparente da Woovi numa folha sobre a oferta, sem trocar de domínio e sem pedir CPF. A = checkout hospedado da Perfect Pay, que continua sendo o caminho do CARTÃO (12,8% das vendas) pelo botão da folha, e do cupom, e do funil espanhol. DESLIGA PELO `ativo`, nunca pelo peso: só o `ativo` vence o sorteio já guardado no navegador da pessoa. Ler por RECEITA LÍQUIDA, não por conversão: a taxa cai de 11,39% (R$ 4,63 medidos) pra R$ 0,50, então empate na conversão já é vitória.",
  },
  {
    id: "whats_no_pix",
    // A = a folha do PIX como esta hoje.
    // B = mais uma caixa, "O codigo tambem no WhatsApp".
    //
    // ── POR QUE EXISTE ───────────────────────────────
    //
    // A Woovi manda o codigo do PIX no WhatsApp de quem gerou a cobranca, mas
    // so com `customer.phone` preenchido. Medido em 11/09: 38% dos pedidos tem
    // telefone (47% dos pagos, 17% das sessoes).
    //
    // ── ELE NAO SUBSTITUI O CAMPO DO MEIO DO FUNIL ──────────
    //
    // 72% dos numeros que a gente coleta (799 em 4 dias) vem de gente que
    // NUNCA gera PIX. Esses so existem por causa do campo da tela de espera, e
    // sao exatamente os que a recuperacao precisa alcancar. Tirar de la pra
    // "nao perguntar duas vezes" trocaria ~200 contatos/dia por um atrito que
    // o pre-preenchimento ja elimina.
    //
    // ── POR QUE PODE SUBIR A CONVERSAO ───────────────────
    //
    // Pra 38% dos pedidos o braco B nao pede nada: mostra o numero que ja
    // existe e diz que o codigo vai pra la. No instante da decisao, isso e
    // promessa de entrega, nao imposto.
    //
    // ── E POR QUE MESMO ASSIM VAI ATRAS DE EXPERIMENTO ───────
    //
    // E decisao nova na tela por onde passam ~87% das vendas, e foi isso que
    // o order bump fez em 31/08: `oferta_vista` normal e `checkout_click`
    // desabando. Quem detectou foi a comparacao entre bracos.
    //
    // Ler por RECEITA POR LEAD. Telefone coletado e insumo, nao resultado: um
    // braco que coleta 100% dos numeros e vende menos perdeu.
    variantes: ["A", "B"],
    peso: [1, 1],
    ativo: false,
    nota: "WhatsApp na folha do PIX, pre-preenchido com o numero que o quiz ja tem. Liga a automacao da Woovi que manda o codigo no WhatsApp. Ler por receita por lead; se checkout_click->pago cair no B, desligar pelo `ativo`.",
  },
  {
    id: "prova_blocos",
    // A = a tela como era antes de 10/09 (nenhum dos dois blocos).
    // B = sorteio da JBL + depoimento do Marcelo, nos DOIS lugares: o passo do
    //     e-mail e a tela da oferta.
    //
    // ── ENCERRADO EM 27/09/2026: EMPATE, E EMPATE AQUI É RESPOSTA ──
    //
    // Rodou de 10/09 a 27/09 e terminou empatado em receita por lead. Os
    // números por braço estão no painel; o que este comentário registra é a
    // LEITURA, que é a parte que se perde.
    //
    // Empate NÃO é "faltou amostra". Com os ~163 leads/dia do funil partidos em
    // dois, e uma base de 12,6%, o menor efeito que este teste consegue ver é
    // de uns 3,5 pontos — 28% de ganho relativo. Ou seja: 17 dias de empate
    // provam que o sorteio não faz nada GRANDE. Pode fazer algo pequeno, e é
    // justamente aí que ele não se paga, porque o que ele carrega não é pequeno.
    //
    // O que ele carrega: sorteio de prêmio atrelado à compra, sem autorização
    // da SPA/MF e com `REGULAMENTO` vazio (ver o topo de `SorteioSemanal.tsx`).
    // Risco regulatório acima de zero com retorno medido igual a zero é a pior
    // troca que existe — e foi por isso, não pelo número, que ele saiu do ar.
    //
    // ── POR QUE ZERANDO O PESO DO B, E NÃO PELO `ativo` ────────
    //
    // Mesmo movimento do braço E do teste de preço (28/08), pela mesma razão e
    // com uma razão extra que só vale aqui.
    //
    // A razão de sempre: `ativo:false` publica o controle pra TODO MUNDO no
    // próximo carregamento, inclusive pra quem já tem `B` guardado no
    // navegador. Em 10/08 fazer exatamente isso publicou o braço errado pra
    // 100% do tráfego.
    //
    // A razão extra, e ela é do sorteio: quem tem `B` guardado pode ter
    // COMPRADO vendo "cada música te dá um número pra concorrer". Apagar o
    // bloco desses navegadores não cancela o número — só esconde a promessa de
    // quem a recebeu. Enquanto houver número prometido, o bloco some pra
    // visita NOVA e a cauda seca sozinha.
    //
    // E O QUE ENCERRAR O TESTE NÃO FAZ: não desobriga o sorteio. Quem comprou
    // na vigência tem número, e isso é operação, não código. Desligar o bloco
    // sem sortear a JBL de verdade não resolve nada — piora, porque a promessa
    // já foi feita e some a única tela que a explicava.
    //
    // ── OS DOIS BLOCOS ANDAVAM JUNTOS, DE PROPÓSITO ────────────
    //
    // Testá-los separado responde uma pergunta melhor ("qual dos dois carrega
    // o resultado?") e custa o dobro ou o triplo do tráfego. O teste de preço
    // precisou de 842 leads por braço pra um efeito ENORME (12,6% contra
    // 6,4%); prova social costuma mexer muito menos que preço, e a ~163
    // leads/dia partir em quatro é desenhar um teste que nunca conclui.
    //
    // Consequência do empate: qual dos dois blocos fazia o quê ficou SEM
    // resposta, e não vale mais gastar tráfego pra descobrir — nenhum dos dois
    // moveu o número junto. O depoimento do Marcelo saiu de carona com o
    // sorteio; se alguém quiser prova social escrita de volta, é teste próprio
    // e sem a JBL dentro.
    //
    // ── SE O ASSUNTO VOLTAR ────────────────────────────────────
    //
    // Regulamento e certificado ANTES de o sorteio subir de novo, não depois.
    // E aí é experimento novo, com o B de hoje como controle — não religar
    // este, cuja leitura já está fechada.
    //
    // ── COMO ERA LIDO ──────────────────────────────────────────
    //
    // RECEITA POR LEAD, não conversão. É a mesma lição do preço, e aqui ela
    // tinha uma armadilha extra: o sorteio é isca, e isca atrai quem quer o
    // prêmio e não a música. Se ele subisse a captura de e-mail e derrubasse a
    // compra, a conversão do funil inteiro cairia e a receita por lead era o
    // único número que enxergava isso de uma vez.
    variantes: ["A", "B"],
    // ZERADO NO B desde 27/09 (ver acima). O array é o chão, não a verdade —
    // quem manda é a linha da tabela `experimentos` —, mas deixar o peso aqui
    // batendo com o banco evita que a próxima leitura ache que ainda é 50/50.
    peso: [1, 0],
    // NUNCA `true` aqui. O array é o chão, não a verdade: `configDoCodigo()`
    // força `ativo: false` em tudo, e quem manda é a linha da tabela
    // `experimentos`. Escrever `true` aqui só enganaria quem lê.
    ativo: false,
    nota: "ENCERRADO 27/09/2026 (empate em receita por lead), zerando o PESO do B e NÃO pelo `ativo`: quem já tem B guardado pode ter comprado vendo a promessa do sorteio, e apagar o bloco não cancela o número — só esconde a promessa de quem a recebeu. Visita nova cai em A (sem os blocos) e a cauda seca sozinha. Empate aqui não é falta de amostra: com ~163 leads/dia o teste só vê efeito de ~3,5 pontos pra cima, então o sorteio não faz nada grande — e o que ele carrega (prêmio atrelado à compra sem autorização da SPA/MF, regulamento vazio) não é pequeno. NÃO religar: se o sorteio voltar, regulamento antes e teste novo com o B de hoje como controle.",
  },
  {
    // SÓ BALLAD: a linha viva mora no banco da Ballad. Ver `abertura-en.ts`.
    id: "abertura_en",
    variantes: ["A", "B", "C"],
    peso: [1, 1, 1],
    ativo: false,
    nota: "BALLAD, 02/10. A abertura do /criar: 4% das visitas pagas passavam (Serenata 43-53%). A = como era. B = pula a abertura e cai na 1a pergunta. C = abertura com o preço às claras, botão grande pra ouvir o exemplo, CTA sem FREE. Ler por quem RESPONDEU a 1a pergunta (quiz_step q>=2), letra e venda por braço; 'passou da abertura' não compara, no B todo mundo passa.",
  },
  {
    // SÓ PT. Ver `VideoPresenteEditor.tsx` e `video-ocasiao.ts`.
    id: "video_fotos_ja",
    variantes: ["A", "B"],
    peso: [1, 1],
    ativo: false,
    nota: "08/10. Vídeo-presente no editor. A = como era. B = a 1a foto que o comprador sobe na visita traz a página até o vídeo (uma vez por presente) e a prévia toca sozinha, muda, com as fotos e a música dele; título do bloco pela ocasião do quiz (aniversário: status do WhatsApp). Mesmo preço, mesma folha. Ler por VÍDEO VENDIDO POR COMPRADOR EXPOSTO (video_fotos_ja_exposto -> video_presente_pago / pedido up:video), não por clique.",
  },
  {
    // SÓ PT. Ver `CartaoOutraMusica24h.tsx` e `janela-outra-musica.ts`.
    id: "outra_musica_24h",
    variantes: ["A", "B"],
    peso: [1, 1],
    ativo: false,
    nota: "08/10. Segunda música logo depois da compra. A = como era. B = cartão 'Faça outra pra mais alguém' (pacote extra de R$ 28, mesma folha do atalho) na /obrigado e no editor, por 24h desde o pagamento; o prazo é do CARTÃO, o preço não muda. Ler por RECEITA DE EXTRA EM 24H POR COMPRADOR EXPOSTO (outra_musica_24h_exposto -> pedido up:extra pago em 24h), com guarda: editor aberto e vídeo vendido não podem cair no B.",
  },
  {
    // SÓ SERENATA, funil pt sem tema. Ver `abertura-titulo.ts`.
    id: "abertura_titulo",
    variantes: ["A", "B", "C", "D", "E", "F"],
    peso: [1, 1, 1, 1, 1, 1],
    // NUNCA `true` aqui: quem liga é a linha da tabela `experimentos`.
    ativo: false,
    nota: "SERENATA, 23/10. O título da abertura do /criar, um ângulo por braço; subtítulo, botão e cartão iguais. A = 'Uma música feita da história de quem você ama'. B = 'O presente que vai fazer quem você ama chorar'. C = 'A única música do mundo com o nome dela'. D = 'O presente que não vai parar no fundo da gaveta'. E = 'Imagine a história de vocês virando música'. F = 'Mais de 6.600 famílias já deram esse presente' (número real, o mesmo do bloco de prova). Só pt sem tema. BALLAD (27/10): o mesmo id na linha do banco da Ballad, só no espanhol (hispanos dos EUA e México), frases em `TITULOS_ES_EUA`. Ler RECEITA POR SESSÃO por braço, entre sessões sem tema que montaram a abertura; responder a 1a pergunta é só sinal de saúde (o abertura_pergunta subiu isso 18% e empatou em venda).",
  },
  {
    // SÓ SERENATA, funil pt sem tema. Ver `abertura-pergunta.ts`.
    id: "abertura_pergunta",
    variantes: ["A", "B"],
    peso: [1, 1],
    // NUNCA `true` aqui: quem liga é a linha da tabela `experimentos`.
    ativo: false,
    nota: "SERENATA, 08/10. No celular, 61.066 sessões montaram a abertura do /criar e só 56,5% responderam a 1a pergunta (relacao), a maior queda antes do lead. A = abertura de hoje. B = a mesma abertura com 'Pra quem é a música?' e os chips da relação embaixo do cartão (cartão menor); tocar no chip grava a relação e vai direto pro nome, o 'começar' continua embaixo. Só pt sem tema (es, Ballad e ?t=gospel não mudam). Ler por braço, entre sessões pt sem tema que montaram a abertura: quem RESPONDEU a 1a pergunta (quiz_step q>=2), letra, oferta, venda e receita por lead.",
  },
  {
    // A = a prévia corta aos 40s, popup sem preço (como sempre foi).
    // B = a prévia vai até o fim do PRIMEIRO refrão (timestamps da música,
    //     entre 40s e 75s; sem timestamps, 60s estimados) e, no corte, um cartão com o
    //     preço e o botão de comprar aparece logo abaixo do player, no lugar
    //     do popup. Conta em `corte-previa.ts`, tela em `MusicaKaraoke`.
    //
    // Só no funil `pt`: o cartão é redigido em português, e o `/es` divide o
    // mesmo banco. Quem está no B fora do `pt` vê o A.
    id: "previa_refrao",
    variantes: ["A", "B"],
    peso: [1, 1],
    ativo: false,
    nota: "Prévia até o fim do 1o refrão (B, 40-75s pelos timestamps; sem timestamps, 60s estimados, motivo estimado_60s) com o preço e o botão ali, embaixo do player, contra 40s fixos + popup sem preço (A). Só funil pt. Evidência: 80% de quem não clicou em comprar deu play e 73% bateu no limite. Ler por RECEITA POR LEAD (attribution.exp.previa_refrao), e preview_limite por braço com previa_corte_s/previa_corte_motivo pra saber quantos B cortaram de fato no refrão.",
  },
  {
    // SÓ SERENATA (a folha do PIX é do funil `pt`). Ver `folha-pix.ts`.
    //
    // 7 dias, celular: 6.368 abriram a folha, 47% tocaram em "Gerar meu PIX",
    // e 22% desses desistiram na tela do CPF que vem depois (~96/dia). 44% de
    // quem não tocou saiu em menos de 5s sem rolar.
    //
    // O braço é lido pela INICIAL (`bracoDaFolha`): renomear B -> B2 pra
    // desgrudar quem foi sorteado não desliga o braço em silêncio.
    id: "folha_pix",
    variantes: ["A", "B", "C"],
    peso: [1, 1, 1],
    ativo: false,
    nota: "SERENATA, 08/10. A folha do PIX. A = como é hoje (resumo, 'Gerar meu PIX', tela do CPF, QR). B = o CPF no próprio resumo, colado no botão, lembrado no navegador; um toque gera o PIX. C = B com o resumo enxuto: título, preço, e-mail numa linha, CPF e um botão 'Gerar PIX de R$ X'; a lista do que vem fica atrás de 'O que eu recebo?'. Cartão, bump, cupom e erro iguais nos três. Ler por PAGO ÷ FOLHAS ABERTAS por braço (pix_transparente_abriu -> pix_transparente_pago + cartao_pago, com attribution.exp.folha_pix), não por toque no botão: no A o toque ainda tem a tela do CPF pela frente. Diagnóstico: pix_folha_variante (abriu), pix_folha_gerar (tocou e passou), pix_cpf_inline_faltou (tocou sem CPF), pix_transparente_gerado (código na tela).",
  },
  // ── OS QUATRO DE 16/10 ────────────────────────────────────────────
  //
  // Nascem DESLIGADOS (a linha do banco vem de
  // `20261016000000_experimentos_16out.sql`, também com `ativo = false`).
  // Quem liga é o dono, pelo painel, um de cada vez ou juntos: os sorteios
  // são independentes entre si.
  {
    // SÓ SERENATA, funil pt. Ver `letra-na-revisao.ts`.
    id: "letra_na_revisao",
    variantes: ["A", "B"],
    peso: [1, 1],
    ativo: false,
    nota: "SERENATA, 16/10. Os refrões começam a ser escritos na revisão. A = como é hoje (gerarRefroes só quando a tela dos refrões abre). B = a revisão dispara gerarRefroes em segundo plano ao montar e a tela dos refrões reaproveita a promessa se as respostas não mudaram (mesma cobrança do teto, uma chamada só). 23% somem entre o último passo e os refrões, com ~127s de espera. Ler por quem CHEGOU NOS REFRÕES (coautoria_refroes ÷ coautoria_pedida) e RECEITA POR LEAD; diagnóstico: letra_adiantada, letra_adiantada_usada (pronta, idade_s), letra_adiantada_falhou.",
  },
  {
    // SÓ SERENATA, funil pt. Ver `ouvir-de-novo.ts`.
    id: "ouvir_de_novo",
    variantes: ["A", "B"],
    peso: [1, 1],
    ativo: false,
    nota: "SERENATA, 16/10. Depois que a prévia corta. A = o player trava e não volta. B = botão 'Ouvir de novo' que volta a prévia pro 0 e toca; o corte vale de novo no mesmo ponto e o popup não reaparece. Ler por RECEITA POR LEAD (attribution.exp.ouvir_de_novo); uso do botão em previa_ouvir_de_novo (vez).",
  },
  {
    // SÓ SERENATA (a folha do PIX é do funil pt). Ver `pix-reabre.ts`.
    id: "pix_reabre",
    variantes: ["A", "B"],
    peso: [1, 1],
    ativo: false,
    nota: "SERENATA, 16/10. A folha do PIX depois de a aba recarregar (iPhone descarta a aba enquanto a pessoa está no banco). A = recarregou, a folha não volta. B = o PIX gerado fica no sessionStorage da aba e a oferta reabre a folha direto no QR se ele tem menos de 1h e segue pendente (buscarPix, a leitura da /pix/<ref>); já pago vai pra /obrigado. Ler por PAGO ÷ PIX GERADO por braço (pix_transparente_gerado -> pix_transparente_pago, attribution.exp.pix_reabre); diagnóstico: pix_reaberto, pix_reabre_descartado (motivo).",
  },
  {
    // SÓ SERENATA, funil pt. O braço é lido NO SERVIDOR. Ver `nome-cantado.ts`.
    id: "nome_cantado",
    variantes: ["A", "B"],
    peso: [1, 1],
    ativo: false,
    nota: "SERENATA, 16/10. ~7% das letras não têm o nome como foi digitado (apelido, 'meu amor') e convertem 14,5% contra 16,8%. A = a mensagem da letra de hoje. B = a mesma mensagem + instrução: o nome exatamente como digitado, cantado pelo menos no refrão ou na intro, apelido só junto. Braço lido pelo servidor (quiz_responses.attribution.exp.nome_cantado + esta linha). Ler por RECEITA POR LEAD e % de letras finais com o nome exato, por braço.",
  },
  {
    // SÓ SERENATA (a folha do PIX é do funil pt). Ver `pix-volte.ts`.
    id: "pix_volte",
    variantes: ["A", "B"],
    peso: [1, 1],
    ativo: false,
    nota: "SERENATA, 04/11. Tela do QR do PIX. A = como é hoje. B = caixa logo abaixo do botão de copiar: depois de pagar, volte para esta tela, a sua música abre aqui sozinha, + o e-mail onde ela também chega. Motivo: 'paguei e não recebi' é o 1º assunto do suporte e quase sempre a pessoa recebeu; a Teresinha abriu MED 25 min depois de pagar sem voltar à aba. Ler por MED/suporte 'não recebi' por comprador e PAGO ÷ PIX GERADO (não pode cair); diagnóstico pix_volte_exposto (braco). Pós-clique: no POS_COMPRA do vigiaExperimento.",
  },
  {
    // SÓ SERENATA, landing de anúncio `/presente`. Ver `lp-presente.ts`.
    id: "lp_headline",
    variantes: ["A", "B", "C"],
    peso: [1, 1, 1],
    // NUNCA `true` aqui: quem liga é a linha da tabela `experimentos`.
    ativo: false,
    nota: "SERENATA, 11/11. Headline da landing /presente (anúncio). A = 'Flores murcham. Chocolate acaba. Uma música fica pra sempre.' B = 'O único presente do mundo com o nome e a história de quem você ama'. C = 'O presente que faz quem você ama chorar na primeira nota'. O resto da página é igual. Ler RECEITA POR SESSÃO por braço, SÓ entre sessões com page_view em /presente (o sorteio roda no site inteiro); saúde: lp_presente_cta por sessão.",
  },
  {
    // SÓ SERENATA, selo de Black Friday na oferta. Ver `black-friday.ts`.
    id: "black_friday",
    variantes: ["A", "B"],
    peso: [1, 1],
    // NUNCA `true` aqui: quem liga é a linha da tabela `experimentos`.
    ativo: false,
    nota: "SERENATA, 24/11. Selo de Black Friday no cartão de preço da oferta. A = cartão de sempre. B = cartão preto com BLACK FRIDAY, 60% OFF gigante e botão dourado. O PREÇO NÃO MUDA: o 60% é a conta do riscado pro preço (R$ 97 por R$ 38). Sem selo pra quem tem crédito, cupom ou convite. Some sozinho depois de 29/11 23h59 de Brasília (a tela para de desenhar; desligar a linha depois). Ler RECEITA POR LEAD por braço entre sessões com black_friday_exposto.",
  },
  {
    // SÓ BALLAD, preço da música na COLÔMBIA. Ver `preco-local.ts`.
    id: "preco_co",
    variantes: ["A", "B", "C"],
    peso: [1, 1, 1],
    // NUNCA `true` aqui: quem liga é a linha da tabela `experimentos`.
    ativo: false,
    nota: "BALLAD, 12/11. Preço da MÚSICA só na Colômbia (o sorteio roda em todo país, mas o braço só muda algo com país CO). A = $39.900 COP, riscado $99.900 (como é). B = $29.900, riscado $74.900. C = $34.900, riscado $74.900. Vídeo e extra fixos. O número mora no código (mercados.ts), a linha só liga, desliga e muda peso; braço de peso 0 paga o controle. Ler por RECEITA DA MÚSICA EM DÓLAR POR SESSÃO EXPOSTA (preco_co_exposto -> pedido pago do quiz), por braço; conversão é sinal. Ignorado pelo vigiaExperimento. Encerrar com B ou C vencendo exige deploy trocando a tabela.",
  },
  {
    // SÓ BALLAD, preço da música no MÉXICO. Ver `preco-local.ts`.
    id: "preco_mx",
    variantes: ["A", "B", "C"],
    peso: [1, 1, 1],
    // NUNCA `true` aqui: quem liga é a linha da tabela `experimentos`.
    ativo: false,
    nota: "BALLAD, 12/11. Preço da MÚSICA só no México (o sorteio roda em todo país, mas o braço só muda algo com país MX). A = $199 MXN, riscado $549 (como é). B = $149, riscado $399. C = $249, riscado $699. Vídeo ($129) e extra ($149) fixos. O número mora no código (mercados.ts), a linha só liga, desliga e muda peso; braço de peso 0 paga o controle; manter o A em primeiro. Ler por RECEITA DA MÚSICA EM DÓLAR POR SESSÃO EXPOSTA (preco_mx_exposto -> pedido pago do quiz), por braço; conversão é sinal. B precisa converter 34% a mais pra empatar; C pode perder até 20%. Ignorado pelo vigiaExperimento. Encerrar com B ou C vencendo exige deploy trocando a tabela.",
  },
  {
    // SÓ SERENATA, matéria de anúncio `/tendencia`. Ver `materia-tendencia.ts`.
    id: "materia_titulo",
    variantes: ["A", "B", "C"],
    peso: [1, 1, 1],
    // NUNCA `true` aqui: quem liga é a linha da tabela `experimentos`.
    ativo: false,
    nota: "SERENATA, 11/11. Manchete da matéria /tendencia (anúncio em formato de notícia). A = 'Brasileiros estão trocando flores e perfume por músicas feitas com a história do casal'. B = 'O presente que já fez mais de 6.600 famílias chorarem não se compra em loja'. C = 'Quase metade é para a esposa: o presente que virou febre entre maridos brasileiros'. O resto da matéria é igual. Ler RECEITA POR SESSÃO por braço, SÓ entre sessões com page_view em /tendencia; saúde: materia_cta por sessão.",
  },
  {
    // SÓ SERENATA, roleta de desconto na folha do pagamento. Ver `roleta.ts`.
    id: "roleta_checkout",
    variantes: ["A", "B"],
    peso: [1, 1],
    // NUNCA `true` aqui: quem liga é a linha da tabela `experimentos`.
    ativo: false,
    nota: "SERENATA, 11/12. Roleta ao abrir a folha do pagamento. A = a folha de sempre. B = roleta de 4 giros por cima da folha (3%, 5%, 7%, 10%, iguais pra todo mundo); no 4º a pessoa aplica o cupom ROLETA10, 10% a menos só na música (R$ 38 -> R$ 34,20), cobrado pelo servidor. Fora do teste: quem já tem cupom, convite ou crédito. Ler por RECEITA POR SESSÃO EXPOSTA (roleta_exposto, nos dois braços -> pedido pago do quiz), não por conversão: o B precisa converter 11% a mais só pra empatar. Diagnóstico: roleta_girou (giro), roleta_aplicou, roleta_fechou (giros). Pós-clique: no POS_COMPRA do vigiaExperimento.",
  },
  {
    // SÓ SERENATA, cartão de raspar antes da oferta. Ver `raspadinha.ts`.
    id: "raspadinha_oferta",
    variantes: ["A", "B"],
    peso: [1, 1],
    // NUNCA `true` aqui: quem liga é a linha da tabela `experimentos`.
    ativo: false,
    nota: "SERENATA, 19/12. Raspadinha antes da oferta. A = a oferta de sempre. B = ao abrir a oferta, um cartão de raspar por cima; raspou (ou 'não consigo raspar'), aparece o riscado da oferta (R$ 97) e o preço cobrável (R$ 38), e 'Continuar' mostra a oferta de sempre. SEM desconto e sem copy de prêmio (o número é o mesmo pra todos). Fora: cupom, convite, crédito no navegador, braço B da escada. Ler por RECEITA POR SESSÃO EXPOSTA (raspadinha_exposto, nos dois braços -> pedido pago da música do quiz); clique em comprar é sinal. Diagnóstico: raspadinha_revelou (como), raspadinha_continuou. Age antes do clique: o vigiaExperimento mede.",
  },
  {
    // SÓ SERENATA, funil pt sem tema. Ver `quiz-toque.ts`.
    id: "quiz_toque",
    variantes: ["A", "B"],
    peso: [1, 1],
    // NUNCA `true` aqui: quem liga é a linha da tabela `experimentos`.
    ativo: false,
    nota: "SERENATA, 14/12. Menos toques no quiz do /criar. A = o quiz de hoje. B = (1) relação, ocasião e estilo avançam sozinhos no toque do chip, sem o Continuar (a voz, com o tom embaixo, segue com ele); (2) 'Pra quem' mostra os 6 primeiros e um chip 'Ver mais'; (3) a barra de progresso sem o número '1/8'. Só pt sem tema. Ler por braço, entre sessões com quiz_toque_exposto: LEAD POR SESSÃO que respondeu a 1a pergunta e RECEITA POR SESSÃO; toque é só sinal de saúde (o abertura_pergunta subiu isso 18% e empatou em venda).",
  },
  {
    // AS DUAS MARCAS, todo idioma: a revisão antes da letra. Ver `revisao-nova.ts`.
    id: "revisao_nova",
    variantes: ["A", "B"],
    peso: [1, 1],
    // NUNCA `true` aqui: quem liga é a linha da tabela `experimentos`.
    ativo: false,
    nota: "15/12, Ralph. A = a revisão de hoje (lista de rótulo e valor num cartão). B = revisão redesenhada: escolhas curtas em cartões de 2 colunas com ícone, história/memória/frase em cartões próprios (história longa recolhida com 'ver tudo'), e tocar num item leva ao passo dele e volta pra revisão. Ler por braço, entre sessões com revisao_nova_exposto: passou pra letra (quiz_step reveal) como saúde e RECEITA POR LEAD pra decidir. Diagnóstico: revisao_editou {campo}.",
  },
  {
    // SÓ SERENATA, escada de três planos na oferta. Ver `oferta-escada.ts`.
    id: "oferta_escada",
    variantes: ["A", "B"],
    peso: [1, 1],
    // NUNCA `true` aqui: quem liga é a linha da tabela `experimentos`.
    ativo: false,
    nota: "SERENATA, 15/12. A = preço único de hoje (R$ 38). B = três planos na oferta, 'Música + vídeo' marcado (Recomendado): só a música R$ 38; música + vídeo R$ 54,90 (de R$ 62,90); presente completo R$ 69,90 (de R$ 87,80). O plano vira item do bump, cobrado e liberado pelo servidor. Fora: cupom (menos ROLETA10), convite e crédito. Ler por RECEITA POR LEAD por braço (oferta_escada_exposto), somando vídeo e quadro comprados depois.",
  },
  {
    // SÓ SERENATA, funil pt, a espera dos refrões. Ver `espera-viva.ts`.
    id: "espera_viva",
    variantes: ["A", "B"],
    peso: [1, 1],
    // NUNCA `true` aqui: quem liga é a linha da tabela `experimentos`.
    ativo: false,
    nota: "SERENATA, 15/12. A espera pelos refrões da coautoria. A = a tela de espera de hoje. B = vídeo de reações mudo em loop + barra pelo tempo decorrido (para em 90%, sem porcentagem) + frases que mudam com o tempo e avisam quando demora. Exposto: espera_viva_exposto (braco), nos dois braços. Ler por quem CHEGOU NOS REFRÕES (coautoria_refroes ÷ coautoria_pedida) como saúde e RECEITA POR LEAD (attribution.exp.espera_viva) pra decidir.",
  },
  {
    // SÓ SERENATA, vídeo-presente por R$ 19,90 na /obrigado. Ver `video-agora.ts`.
    id: "video_agora",
    variantes: ["A", "B"],
    peso: [1, 1],
    // NUNCA `true` aqui: quem liga é a linha da tabela `experimentos`.
    ativo: false,
    nota: "SERENATA, 15/12. A = /obrigado de sempre (vídeo só no editor, R$ 24,90). B = cartão abaixo do 'Ouvir minha música completa' com o vídeo por R$ 19,90 só nesta tela; o servidor confere braço do quiz, música paga há menos de 2h e sem vídeo. Ler por RECEITA DE VÍDEO POR COMPRADOR EXPOSTO em 7 dias (video_agora_exposto), somando o vídeo comprado depois no editor. Pós-compra: no POS_COMPRA do vigiaExperimento.",
  },
  {
    // SÓ SERENATA, a folha do PIX/cartão. Ver `natal-pacote.ts`.
    id: "natal_pacote",
    variantes: ["A", "B"],
    peso: [1, 1],
    // NUNCA `true` aqui: quem liga é a linha da tabela `experimentos`.
    ativo: false,
    nota: "SERENATA, 15/12. Pacote de Natal na folha do pagamento. A = a folha de hoje. B = caixinha desmarcada 'Levar mais uma música pra outra pessoa' (+R$ 24, de R$ 38), que vira 1 CRÉDITO (o mesmo do pacote extra de R$ 28), usado pelo 'Quem é a próxima?' da /obrigado e do editor. Independente da escada, do quadro e do cupom (soma por cima). O servidor só soma com a linha ativa, braço B no quiz (attribution.exp.natal_pacote) e funil pt. Exposto: natal_pacote_exposto (braco), uma vez por sessão, nos DOIS braços; natal_pacote_marcou (marcado). Ler por RECEITA POR SESSÃO EXPOSTA (pedido pago do quiz, valor inteiro), com % que marca e extras por comprador ao lado. Pós-clique: no POS_COMPRA do vigiaExperimento.",
  },
];

/**
 * O teste dos blocos de prova. Constante e não string solta porque ele é lido
 * em dois arquivos de tela, e id digitado errado não falha: ele simplesmente
 * devolve o controle pra sempre, em silêncio.
 */
export const EXP_PROVA_BLOCOS = "prova_blocos";

const CHAVE = "mp_exp:";

/**
 * Quem não entrou no teste.
 *
 * É carimbada como qualquer variante, e por isso vira linha própria no painel
 * sem nenhuma agregação nova. Serve de canário: se o controle DENTRO do teste
 * se comporta muito diferente de quem está fora, o problema não é a variante,
 * é a tela quebrada embaixo dela. Foi exatamente isso que impediu de ler o
 * experimento `abertura`.
 */
export const FORA = "fora";

/**
 * Só os ativos, LIDOS DA CONFIG VIVA (`configAtual()`) — nunca do array em
 * código.
 *
 * Era o último caminho que ainda perguntava `ativo` pro array: enquanto
 * `scriptExperimentos`/`cssExperimentos` já liam o banco, quem CARIMBA
 * (`variantesAtuais` → `carimbarExperimentos`) lia o código. Ligar um
 * experimento pelo painel, portanto, sorteava e escondia a variante certa e
 * mesmo assim não gravava a escolha em `mp_attribution` — teste rodando na
 * tela e invisível no resultado, que é o pior dos dois mundos: gasta tráfego
 * e não responde nada.
 *
 * Devolve a forma NOVA (`ExperimentoConfigPublica`), porque é o que a config
 * viva tem. Os dois consumidores só precisam do `id`.
 */
export function experimentosAtivos(): ExperimentoConfigPublica[] {
  return configAtual().filter((e) => e.ativo);
}

/** `data-exp-preco` — o atributo que o CSS lê. */
export function atributoDe(id: string): string {
  return `data-exp-${id}`;
}

// ── A CONFIG ISOMÓRFICA: MESMA LEITURA NO SERVIDOR E NO CLIENTE ──────────
//
// `configAtual()` é quem `RootShell` (`__root.tsx`) chama pra saber que config
// passar pra `scriptExperimentos`/`cssExperimentos`. `RootShell` renderiza no
// servidor (a cada requisição) E hidrata no cliente (uma vez, no load) — se
// cada lado lesse a config de um lugar diferente, o <script> e o <style> que
// saem daqui divergiriam entre o HTML que o servidor mandou e o que o React
// monta ao hidratar. É O MESMO defeito que motiva todo o resto deste arquivo
// (ver o topo), só que na config em vez de no sorteio.
//
// A ponte é o <script> que `RootShell` escreve ANTES do de sorteio, com
// `scriptConfigGlobal` (mais abaixo): planta `window.__SRN_CFG__` com a
// config que o servidor acabou de usar. No servidor, `configAtual()` lê
// `snapshotDoServidor` — variável de módulo que `experimentos-config.server.ts`
// preenche a cada requisição, ANTES do render, via `definirConfigDoServidor`
// (chamada pelo `requestMiddleware` em `src/start.ts`). No cliente,
// `configAtual()` lê `window.__SRN_CFG__`, que é literalmente o JSON que o
// servidor escreveu. Os dois lados partem do MESMO valor — não de uma cópia
// dele, do mesmo objeto serializado — então a string que sai depois de
// `scriptExperimentos`/`cssExperimentos` é idêntica dos dois lados.
//
// `experimentos-config.server.ts` continua sendo o ÚNICO arquivo que importa
// o cliente Supabase com service role: ele só lê o banco e empurra o
// resultado pra cá. Nunca o contrário — se este arquivo importasse algo de
// lá, o ciclo (e o vazamento de service role pro bundle do cliente) voltaria.
// É por isso que `configAtual()` mora AQUI, isomórfica, e não no `.server.ts`.

/**
 * O que `nota` NÃO É: `nota` é estratégia de preço interna (o porquê de cada
 * braço, pra quem olha o painel — ver o comentário de `preco` em
 * `EXPERIMENTOS`), digitada por gente, e vai continuar sendo depois que o
 * painel deixar editar. Nenhum dos três consumidores do <head>
 * (`scriptConfigGlobal`, `scriptExperimentos`, `cssExperimentos`) LÊ `nota` —
 * então ela não tem por que sair pro HTML público, que qualquer um pode abrir
 * com "ver código-fonte". `plano` FICA — a tela e o link de checkout são
 * montados no cliente a partir dele —, mas só o das variantes que estão de
 * fato no ar: ver o corte por posição em `projetarParaPublico`.
 */
export type ExperimentoConfigPublica = Omit<ExperimentoConfig, "nota">;

/**
 * Reduz a config aos campos públicos, antes de qualquer serialização.
 *
 * IDEMPOTENTE de propósito, e não por acaso: `configAtual()` roda isto tanto
 * no servidor (sobre o snapshot cru, que TEM `nota`) quanto no cliente (sobre
 * `window.__SRN_CFG__`, que É o resultado desta mesma função já rodada no
 * servidor, momentos antes). A função nunca LÊ `nota` do que recebe — só
 * reconstrói os campos que quer manter, campo por campo — então reprojetar
 * um valor já projetado devolve exatamente o mesmo valor. É isso que garante
 * que os dois lados do <head> continuem idênticos mesmo depois deste corte.
 *
 * ── EXPERIMENTO DESLIGADO PUBLICA SÓ O PLANO DO CONTROLE ──────────
 *
 * O ciclo que o painel IMPÕE pra mexer em preço é desligar → editar → religar
 * (Trava 1, `admin-experimentos.ts`). Se o desligado continuasse publicando o
 * plano de todas as variantes, os preços e links NOVOS ficariam no "ver
 * código-fonte" de qualquer visitante durante essa janela — preço que ainda
 * não foi decidido, e link de checkout que ninguém deveria abrir ainda.
 *
 * Mas o corte NÃO pode ser "sem plano nenhum quando desligado": `planoControle()`
 * (`preco.ts`) lê o plano da variante-CONTROLE da config viva, e é esse
 * caminho que faz "mudar o preço pelo painel, sem deploy" funcionar com o
 * teste desligado — que é justamente o estado normal de quem não está
 * testando nada. Sem ele, o site voltaria a exibir o preço do catálogo em
 * código e o painel viraria enfeite.
 *
 * Então o corte é por POSIÇÃO: o plano da primeira variante (o controle — é o
 * preço que está na tela, público por definição) fica; o das demais cai. Com
 * o teste LIGADO, todos ficam, porque aí todos já estão sendo exibidos.
 *
 * `cssExperimentos` não é afetada: ela só lê `id`, `ativo` e `nome`.
 */
function projetarParaPublico(cfg: ExperimentoConfigPublica[]): ExperimentoConfigPublica[] {
  return cfg.map((e) => ({
    id: e.id,
    ativo: e.ativo,
    exposicaoPct: e.exposicaoPct,
    variantes: e.variantes.map((v, i) => ({
      nome: v.nome,
      peso: v.peso,
      plano: e.ativo || i === 0 ? v.plano : undefined,
    })),
  }));
}

declare global {
  interface Window {
    /** Escrito pelo servidor no <head>, antes do <script> de sorteio. JÁ projetada. */
    __SRN_CFG__?: ExperimentoConfigPublica[];
  }
}

/** Preenchida por `definirConfigDoServidor`, a cada requisição, só no servidor. */
let snapshotDoServidor: ExperimentoConfig[] | null = null;

/**
 * Só `experimentos-config.server.ts` chama isto — depois de ler o banco. Se a
 * leitura falhar, ele simplesmente NÃO chama, e o snapshot anterior continua
 * valendo (ver o comentário de `recarregar` lá): cair pro fallback do código
 * a cada soluço do banco tiraria gente do teste em silêncio.
 *
 * Recebe a config CRUA (com `nota`) — `configAtual()` é quem projeta na
 * saída. Guardar a crua aqui deixa outro código de servidor (o painel, Task
 * 6) ler `nota` de algum outro caminho no futuro, se precisar; hoje só
 * `lerConfigFresca()` faz isso, direto, sem passar por este snapshot.
 */
export function definirConfigDoServidor(cfg: ExperimentoConfig[]): void {
  snapshotDoServidor = cfg;
}

/**
 * SÓ PARA TESTE. Devolve o snapshot do servidor pro estado "nunca li o banco
 * ainda" — sem isto, testar o ramo de fallback de `configAtual()` depende de
 * rodar ANTES de qualquer teste que chame `definirConfigDoServidor`, porque
 * `snapshotDoServidor` é uma variável de módulo e persiste entre `it`s do
 * mesmo arquivo.
 */
export function _resetConfigDoServidorParaTeste(): void {
  snapshotDoServidor = null;
}

/**
 * O chão de `configAtual()`, quando nem o snapshot do servidor nem
 * `window.__SRN_CFG__` respondem — instância fria antes da primeira leitura,
 * ou build sem banco (pré-render). TUDO `ativo: false`, sempre, mesmo que
 * `EXPERIMENTOS` diga outra coisa: ver o comentário do array acima.
 */
function configDoCodigo(): ExperimentoConfig[] {
  return EXPERIMENTOS.map((e) => ({
    id: e.id,
    ativo: false, // NUNCA true no fallback. Ver restrições globais do plano.
    exposicaoPct: 100,
    nota: e.nota,
    variantes: e.variantes.map((nome, i) => ({ nome, peso: e.peso?.[i] ?? 1 })),
  }));
}

/**
 * A config viva, JÁ PROJETADA pro que o <head> público usa (`nota` fora — ver
 * `projetarParaPublico`). Lida dos dois lados. Ver o comentário grande acima.
 */
export function configAtual(): ExperimentoConfigPublica[] {
  if (typeof window !== "undefined") {
    return projetarParaPublico(window.__SRN_CFG__ ?? configDoCodigo());
  }
  return projetarParaPublico(snapshotDoServidor ?? configDoCodigo());
}

/**
 * O <script> que planta `window.__SRN_CFG__` — a ponte que faz `configAtual()`
 * ser isomórfica (ver o comentário grande acima). PRECISA vir ANTES do
 * <script> de `scriptExperimentos` no <head>: se viesse depois, o sorteio já
 * teria rodado sem saber a config viva.
 *
 * Escapa `<`, `>` e `&`: os campos de `Plano` (texto, ancora, checkout) são
 * texto digitado no painel, não literal de código — um `</script>` digitado
 * ali dentro fecharia a tag mais cedo e injetaria HTML no <head> de todo
 * visitante do site. `scriptExperimentos` não corre este risco porque só
 * embarca id, nome de variante, peso e exposição; este aqui embarca a config
 * pública inteira (`nota` já saiu — ver `configAtual`/`projetarParaPublico`),
 * `Plano` incluído.
 */
/**
 * JSON pronto pra viver DENTRO de um `<script>` inline.
 *
 * `JSON.stringify` sozinho não serve: ele escapa aspas e barras, mas deixa
 * `<` passar — e `</script>` dentro de uma string fecha o bloco no parser do
 * HTML, que não sabe nada de JavaScript. Como o nome de versão virou campo
 * editável no painel de testes A/B, um nome com `</script><script>` viraria
 * código rodando em TODA página do site, pra todo visitante.
 *
 * `\u003c` e companhia são a mesma string pro JavaScript e nada de especial
 * pro HTML: o valor chega idêntico do outro lado.
 *
 * Estava certo em `scriptConfigGlobal` desde sempre e faltando em
 * `scriptExperimentos`, que é o mais exposto dos dois — é ele que serializa o
 * NOME digitado no painel.
 */
function jsonParaScript(valor: unknown): string {
  return JSON.stringify(valor).replace(
    /[<>&\u2028\u2029]/g,
    (c) =>
      ({
        "<": "\\u003c",
        ">": "\\u003e",
        "&": "\\u0026",
        "\u2028": "\\u2028",
        "\u2029": "\\u2029",
      })[c]!,
  );
}

export function scriptConfigGlobal(cfg: ExperimentoConfigPublica[]): string {
  return `window.__SRN_CFG__=${jsonParaScript(cfg)};`;
}

/**
 * O script que roda ANTES do React, direto no <head>.
 *
 * Síncrono de propósito: se ele fosse `async` ou rodasse no `onload`, o
 * navegador já teria pintado o controle e a troca apareceria. É pequeno
 * porque tudo aqui atrasa o primeiro pixel de toda visita.
 *
 * A ordem de decisão é: `?exp=` força e gruda > o que já está guardado no
 * navegador (quem já foi sorteado nunca é reclassificado) > a EXPOSIÇÃO, que
 * decide se a pessoa entra no teste ou cai em `FORA` > só então o peso, que
 * escolhe a variante entre quem entrou. Sortear a exposição depois de `?exp=`
 * e do guardado é o que deixa forçar variante pra testar continuar funcionando
 * mesmo com a exposição em 1%.
 *
 * `peso || 1` era o bug: `0` é peso VÁLIDO (zerar um braço é como se para de
 * mandar tráfego pra ele sem apagar a variante — o painel vai deixar fazer
 * isso), e `||` trata `0` como ausente e troca por 1. É `?? 1` que faz a
 * distinção certa: só peso AUSENTE (undefined) vira 1. Com todos os pesos
 * zerados, `t` (a soma) dá `0`, e o `if(t>0)` abaixo pula o sorteio inteiro —
 * `v` fica no valor com que já entrou no bloco, o controle (`e.v[0]`), sem
 * tocar em `Math.random()` nem arriscar dividir por zero.
 */
export function scriptExperimentos(cfg: ExperimentoConfigPublica[]): string {
  const ativos = cfg.filter((e) => e.ativo && e.variantes.length > 0);
  if (!ativos.length) return "";
  const compacto = ativos.map((e) => ({
    id: e.id,
    v: e.variantes.map((v) => v.nome),
    p: e.variantes.map((v) => v.peso ?? 1),
    x: e.exposicaoPct,
  }));
  return `(function(){try{
var C=${jsonParaScript(compacto)},D=document.documentElement,U=new URLSearchParams(location.search),F=U.get("exp")||"";
for(var i=0;i<C.length;i++){var e=C[i],k="${CHAVE}"+e.id,v=null;
var m=F.split(",").map(function(s){return s.trim()}).filter(function(s){return s.indexOf(e.id+":")===0});
if(m.length){var f=m[0].split(":")[1];if(String(f).toLowerCase()==="${FORA}")v="${FORA}";for(var j=0;j<e.v.length;j++){if(e.v[j].toLowerCase()===String(f).toLowerCase())v=e.v[j];}}
if(!v){try{var s=localStorage.getItem(k);if(s==="${FORA}"||e.v.indexOf(s)>=0)v=s;}catch(_){}}
if(!v&&Math.random()*100>=e.x){v="${FORA}";}
if(!v){var t=0;for(var j=0;j<e.p.length;j++)t+=e.p[j];v=e.v[0];
if(t>0){var r=Math.random()*t,a=0;for(var j=0;j<e.v.length;j++){a+=e.p[j];if(r<a){v=e.v[j];break;}}}}
try{localStorage.setItem(k,v);}catch(_){}
D.setAttribute("data-exp-"+e.id,v);}
}catch(_){}})();`;
}

/**
 * O CSS que esconde a versão que não foi sorteada.
 *
 * `display:contents` e não `block`: o invólucro precisa sumir do layout, senão
 * ele vira uma caixa a mais dentro de um flex e desalinha tudo.
 *
 * Três redes de segurança, nesta ordem de prioridade: `:not([data-exp-...])`
 * é JavaScript desligado ou script bloqueado (sem atributo nenhum, aparece o
 * controle); `[data-exp-...="fora"]` é quem a exposição deixou de fora do
 * teste (aparece o controle também); e o experimento DESLIGADO nem chega a
 * gerar as duas regras acima — só a do controle, incondicional.
 */
/**
 * Escapa um valor pra dentro de uma string CSS entre aspas.
 *
 * `[data-v="${e.id}:${v}"]` monta seletor por concatenação, e uma aspa no
 * nome sai do seletor e transforma o resto da folha em regra de quem
 * escreveu. A gravação nova recusa nome fora de `[A-Za-z0-9_-]`
 * (`admin-experimentos.ts`), mas o banco pode ter linha anterior a essa
 * trava, e é o CSS de toda página do site que está em jogo.
 *
 * A barra invertida vem primeiro pelo motivo de sempre: escapá-la depois
 * escaparia de novo as que acabaram de ser inseridas.
 */
function cssLiteral(valor: string): string {
  return valor.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

export function cssExperimentos(cfg: ExperimentoConfigPublica[]): string {
  const linhas: string[] = [];
  // TODOS os experimentos, não só os ativos. Descoberto do jeito ruim em
  // 10/08: ao desligar um experimento, as regras dele sumiam do CSS, e o
  // bloco da variante ficava SEM nenhuma regra de `display:none` — ou seja,
  // desligar publicava a variante pra 100% do tráfego. Desligar tem que ser a
  // coisa mais segura de fazer com um experimento, não a mais perigosa.
  for (const e of cfg) {
    if (!e.variantes.length) continue;
    // Escapados na fronteira: daqui pra baixo `id` e `nomes` só entram em
    // string CSS, e é aqui que eles param de poder sair dela.
    const id = cssLiteral(e.id);
    const nomes = e.variantes.map((v) => cssLiteral(v.nome));
    const controle = nomes[0];
    linhas.push(nomes.map((v) => `[data-v="${id}:${v}"]`).join(",") + "{display:none}");

    if (!e.ativo) {
      // Desligado: só o controle aparece, pra quem tiver escrito conteúdo de
      // controle dentro de um <Variante> não ficar com a tela vazia.
      linhas.push(`[data-v="${id}:${controle}"]{display:contents}`);
      continue;
    }
    for (const v of nomes) {
      linhas.push(`html[${atributoDe(id)}="${v}"] [data-v="${id}:${v}"]{display:contents}`);
    }
    // Quem ficou de fora do teste vê o CONTROLE. Sem esta regra, a tela dele
    // sairia sem preço nenhum.
    linhas.push(`html[${atributoDe(id)}="${FORA}"] [data-v="${id}:${controle}"]{display:contents}`);
    linhas.push(`html:not([${atributoDe(id)}]) [data-v="${id}:${controle}"]{display:contents}`);
  }
  return linhas.join("");
}

/**
 * A variante desta pessoa. No servidor devolve o controle.
 *
 * O controle sai da CONFIG VIVA, pela mesma razão de `experimentosAtivos`:
 * quem decide qual é a primeira variante é o painel. Sem banco, `configAtual()`
 * já cai sozinha no array em código, que é de onde isto lia antes.
 */
export function varianteDe(id: string): string {
  const controle = configAtual().find((e) => e.id === id)?.variantes[0]?.nome ?? "A";
  if (typeof document === "undefined") return controle;
  return document.documentElement.getAttribute(atributoDe(id)) ?? controle;
}

/** Todas as escolhas, no formato que vai pro banco: `{ preco: "B" }`. */
export function variantesAtuais(): Record<string, string> {
  if (typeof document === "undefined") return {};
  const out: Record<string, string> = {};
  for (const e of experimentosAtivos()) {
    const v = document.documentElement.getAttribute(atributoDe(e.id));
    if (v) out[e.id] = v;
  }
  return out;
}

/**
 * Carimba as escolhas em `mp_attribution`, que é de onde `trackEvent` relê a
 * cada evento e de onde a RPC de lead copia pro `quiz_responses.attribution`.
 *
 * É isto que faz o experimento aparecer no funil INTEIRO sem tocar em nenhuma
 * rota: cada `page_view`, `quiz_step` e `checkout_click` já carrega a
 * atribuição, e agora carrega a variante junto.
 */
export function carimbarExperimentos(): void {
  if (typeof window === "undefined") return;
  const vars = variantesAtuais();
  if (!Object.keys(vars).length) return;
  try {
    const cru = localStorage.getItem("mp_attribution");
    const atual = cru ? (JSON.parse(cru) as Record<string, unknown>) : {};
    const antes = JSON.stringify(atual.exp ?? null);
    if (antes === JSON.stringify(vars)) return; // idempotente
    localStorage.setItem(
      "mp_attribution",
      JSON.stringify({
        ...atual,
        exp: vars,
        captured_at: atual.captured_at ?? new Date().toISOString(),
      }),
    );
  } catch {
    // Modo anônimo: o teste ainda roda na tela, só não é medido.
  }
}
