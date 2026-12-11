import type { Locale } from "@/lib/i18n";
import { mercadoEs } from "@/lib/mercado-es";
import { ehBallad } from "@/lib/marca-identidade";

// O DICIONÁRIO da interface.
//
// Só o que é "moldura": botão, aviso, rótulo, estado de carregamento. O
// CONTEÚDO do quiz (perguntas, chips, gatilhos) mora em `quiz-flow.ts` e
// `quiz-flow-es.ts`, porque lá não é tradução, é redação — a pergunta em
// espanhol tem exemplo mexicano, gatilho mexicano e mínimo próprio.
//
// Nada aqui pode mudar uma string do português: os valores `pt` são cópia
// literal do que já rodava. Se um `t(...)` mudar o texto brasileiro, é bug.

const PT = {
  // ── moldura do quiz ──────────────────────────────────────────
  continuar: "Continuar",
  verMinhaLetra: "Ver minha letra",
  voltar: "Voltar",
  tudoCerto: "Tudo certo?",
  ultimaConferida: "Última conferida antes de escrever a letra.",
  escreverLetra: "Escrever minha letra grátis",
  emailPlaceholder: "seu@email.com",
  emailQuisDizer: "Você quis dizer",
  // Barra flutuante de CTA das duas homes.
  barraRotulo: "Criar minha música",
  barraTitulo: "A letra e um trecho da música, grátis",
  barraSub: "Você paga só pela música inteira e a página",
  oPresenteDe: "O presente de",
  quemVoceAma: "quem você ama",
  estaNascendo: "está começando a nascer.",
  reacoesLegenda: "Reações de quem ouviu uma música feita por nós.",

  // ── faixa do entregável ──────────────────────────────────────
  // "MONTAR" virou "RECEBER EM 2 MINUTOS" (17/08). Montar descreve trabalho
  // pra quem está no meio de um formulário; receber descreve prêmio, e o prazo
  // é a parte que responde "quando" — a mesma promessa da tela de abertura, e
  // dentro do medido (84-110s do pedido ao arquivo).
  //
  // Sem ponto final: o rótulo é renderizado em caixa alta com `tracking`, onde
  // ponto vira sujeira. A chave continua `oQueVaiMontar` de propósito, pra não
  // espalhar renomeação por um texto que muda de novo no próximo teste.
  oQueVaiMontar: "o que você vai receber em 1 minuto",
  seuLouvor: "o seu louvor",
  musicaCantada: "música cantada",
  paginaComFotos: "página com fotos",
  karaoke: "karaokê",
  qrCode: "QR Code",

  // ── campo de história ────────────────────────────────────────
  semIdeia: "Sem ideia? Toque num pra começar a frase.",
  faltamChars: (n: number) => `Escreva um pouco mais, faltam ${n} caracteres`,
  duasLinhas: "Duas ou três linhas já bastam",
  perfeito: "Perfeito ✓",
  frasesDeVerdade: "Escreva com frases de verdade, pelo menos 3 palavras.",
  completeAFrase: "Agora completa a frase com as suas palavras.",
  palavrasReais: "Use palavras reais, evite números e símbolos soltos.",
  naoRepita: "Evite repetir o mesmo caractere várias vezes seguidas.",
  preferoFalar: "Prefiro contar falando",
  pararGravar: "Parar de gravar",
  // Os avisos do ditado por voz (16/10). Moravam em português dentro do hook
  // (`use-dictation.ts`) e apareciam assim no inglês e no espanhol da Ballad.
  ditadoSemSuporte: "Seu navegador não suporta ditado. Pode escrever no campo.",
  ditadoSemPermissao: "Preciso da permissão do microfone pra te ouvir.",
  ditadoSemFala: "Não consegui ouvir nada. Tenta de novo?",
  ditadoFalhou: "Deu ruim na gravação. Pode escrever no campo.",
  naoLembro: "Não lembro de nada agora, seguir sem isso",

  // ── campo de nome ────────────────────────────────────────────
  avisoComposto: (primeiro: string) =>
    `Nome e sobrenome vão ser cantados inteiros. Se você chama de ${primeiro}, fica melhor na música.`,
  usarSo: (primeiro: string) => `Usar só “${primeiro}”`,

  // ── coautoria ────────────────────────────────────────────────
  opcao: (n: number) => `Opção ${n}`,
  outraOpcao: "Ver outras opções",
  gerandoOutras: "Gerando outras…",
  suaLetraSeuJeito: "Sua letra, do seu jeito",
  qualRefrao: "Qual refrão fica melhor?",
  refraoSub: "É a parte que mais se canta. Escolha a que te tocar, dá pra ajustar tudo depois.",
  usarEsteRefrao: "Usar este refrão",
  linkEQrEnviar: "link + QR Code pra enviar",
  assimVaiReceber: "É assim que {n} vai receber",
  estaPronta: "Está pronta",
  preparandoSua: "Preparando sua música…",
  melhorarComIA: "melhorar com IA",
  falhouMelhorar: "Não consegui melhorar agora. A letra continua como está.",

  // ── espera e geração ─────────────────────────────────────────
  loadingLetra: [
    "Lendo a sua história…",
    "Procurando os detalhes que só vocês têm…",
    "Escrevendo dois caminhos pro refrão…",
  ],
  loadingRefrao: "Escrevendo a letra em volta do seu refrão…",
  loadingMusica: [
    "Encontrando o tom da sua história…",
    "Dando ritmo às palavras…",
    "Ajustando os últimos detalhes…",
  ],
  sendoCantada: "sendo cantada",
  gravandoVoz: "Gravando a voz…",
  quasePronta: "Quase pronta…",
  prontaBang: "Pronta!",
  ajustandoDetalhes: "ajustando os detalhes",
  completa: "completa",
  esperaOuvirOutras: "enquanto isso, ouça outras",
  levaDoisMinutos: "Leva cerca de 1 minuto. Pode ir ouvindo outras aqui embaixo enquanto a sua fica pronta.",
  isSoQueVaiEnviar: "é isso que você vai enviar",
  comoVaiChegar: "Você manda o link no WhatsApp. A pessoa toca, e a letra acende no ritmo da música, com as fotos de vocês.",
  prontaEmBreve: "Assim que a gravação ficar pronta, você ouve um trecho aqui.",
  demorouMais: "A gravação demorou mais que o esperado",
  avisamosPorEmail: "Assim que ficar pronta, avisamos no seu e-mail.",

  // ── prévia / karaokê ─────────────────────────────────────────
  ouviuPedacinho: "Você ouviu um pedacinho…",
  musicaContinua: "A música continua…",
  canteJunto: "Cante junto, é a sua música",
  ouvirAMusica: "Ouvir a música",
  // Rótulos do botão de play. Só leitor de tela vê, e por isso passaram
  // despercebidos em português no funil espanhol.
  ariaOuvir: "Ouvir",
  ariaPausar: "Pausar",
  // O que a prévia entrega quando corta. Estava CRAVADO em português dentro
  // do componente, e aparecia assim no funil espanhol.
  desbloqueieCompleta:
    "Desbloqueie a música completa + a página presente pra enviar + o MP3 pra guardar.",
  desbloquearBotao: "Desbloquear minha música",
  // ── popup do fim da prévia ───────────────────────────────────
  popupTitulo: "Gostou? Essa música é sua.",
  popupTexto:
    "Ela já está gravada inteira, com a letra que você escreveu. Aqui você ouviu só o começo.",
  popupItens: [
    "A música completa, nas duas versões",
    "A página presente com as fotos e o QR Code",
    "O MP3 pra guardar pra sempre",
  ],
  popupCta: "Quero a música completa",
  popupDepois: "Agora não",
  // ── WhatsApp (na espera, enquanto a música grava) ───────────
  //
  // A promessa é mandar O LINK. Nada de "a gente monta o presente pra você":
  // quem coloca as fotos é o comprador, dentro da plataforma.
  //
  // A PRIMEIRA VERSÃO CONVIDAVA A SAIR, e o número mostrou o preço disso.
  // Ela dizia "se você sair da página, eu te aviso". Medido em 24h, entre quem
  // chegou na espera: quem deixou o WhatsApp clicou em comprar 39% das vezes,
  // contra 54% de quem ignorou o campo e 65% de quem dispensou dizendo que
  // esperava ali. Não prova causa (pode ser que quem já ia sair seja quem
  // aceita o aviso), mas não faz sentido correr o risco de dar licença pra
  // embora justo antes da prévia, que é a peça que mais vende.
  //
  // Agora é EXTRA, não saída: recebe no WhatsApp ALÉM do que já vai ver aqui.
  // ── O WHATSAPP É RESERVA, NÃO É CANAL DE ENTREGA (27/08) ────────
  //
  // A copy anterior prometia: "mando o link no seu WhatsApp também". Duas
  // coisas quebravam nisso.
  //
  // 1. A GENTE NÃO CUMPRE. Os números de WhatsApp do atendimento caem toda
  //    hora, e promessa que depende de canal instável é promessa que vira
  //    reclamação. Prometer menos e entregar é melhor negócio que o inverso.
  //
  // 2. ENSINAVA A ESPERAR A COISA ERRADA. Em 26/08, CINCO dos sete tickets do
  //    dia eram gente esperando a música chegar por WhatsApp ou anexa no
  //    e-mail. A entrega é por LINK, e o funil inteiro dizia o contrário aqui.
  //
  // A troca é de enquadramento, não de campo: o telefone continua sendo
  // pedido, e como SEGURO. "Se o e-mail falhar, a gente te acha" é motivo
  // melhor pra dar o número do que "receba em dois lugares" — protege ela em
  // vez de encher a caixa. E o aviso de spam vai junto, porque é onde a
  // música chega de verdade.
  /** Aviso de que a caixa da letra rola. Ver `EditorLetra`. */
  temMaisLetra: "tem mais letra",
  /** Por que o "Continuar" nao avancou. Ver `Quiz`.
   *
   *  GENERICO SO COMO ULTIMO RECURSO. Medido em 31/08, com o evento
   *  `continuar_bloqueado` recem-ligado: uma pessoa tocou CINCO vezes em seis
   *  segundos no passo do contato. Ela tinha respondido — o e-mail dela e que
   *  nao passava na validacao — e a unica coisa que a tela dizia era
   *  "responde essa pra continuar", que pra ela era mentira. */
  faltaResponder: "Responde essa pra continuar",
  bloqueioEmailVazio: "Escreve o teu e-mail pra receber a letra",
  bloqueioEmailErrado: "Esse e-mail tem algo errado. Falta o @ ou o ponto?",
  bloqueioChips: "Toca numa das opções acima",
  bloqueioTexto: "Preenche esse campo pra continuar",
  /** Rótulo do campo de nome de QUEM COMPRA, na tela de espera. */
  compradorCampo: "Seu nome",
  compradorPlaceholder: "como você se chama",
  // O QUE O NÚMERO AUTORIZA. Até 15/09/2026 dizia "só usamos se o e-mail falhar",
  // e o número era usado pra recuperar Pix não pago: a Meta desativou o WhatsApp
  // Business por spam. O texto tem que cobrir o que o atendimento faz. Curto de
  // propósito: é um funil de emoção, não lugar pra parágrafo.
  zapTitulo: "Avisos do seu pedido no WhatsApp?",
  zapTexto:
    "A Serenata só te chama sobre este pedido.",
  zapCampo: "Seu WhatsApp (opcional)",
  zapBotao: "Quero receber",
  zapDispensar: "Só por e-mail",
  zapInvalido: "Confere o número, parece faltar um dígito.",
  zapPronto: "Guardado ✓",
  zapSpam: "A música chega sempre por e-mail. Vale conferir a caixa de spam e a aba Promoções.",
  umaMusicaPra: "uma música pra",
  linkEQr: "link + QR Code pra compartilhar",
  queroCantada: (n: string) => `Quero a música de ${n} cantada`,
  aPartirDe: (preco: string) =>
    `A partir de ${preco}, pagamento único. A letra continua sua de qualquer jeito.`,

  // ── erros ────────────────────────────────────────────────────
  naoConsegui: "Não consegui escrever agora. Tente de novo.",
  naoMontei: "Não consegui montar a letra. Tente de novo.",
  naoPreparei: "Não consegui preparar a música. Tente de novo.",
  tentarDeNovo: "Tentar de novo",
  faltouImportante: "Faltou a parte mais importante",
  precisoDaHistoria:
    "Preciso da história pra escrever uma letra que seja só dela. Vamos voltar e me contar?",
  contarAHistoria: "Contar a história",
  historiaCurta:
    "Com o que você contou, ainda não deu pra escrever uma letra só de vocês. Me conta um pouco mais? Vale uma mania, um apelido, um momento que marcou.",
  contarMais: "Contar mais um pouco",

  // ── rótulos da revisão ───────────────────────────────────────
  rotulos: {
    tipo: "O que é",
    relacao: "Pra quem", nome: "Nome", ocasiao: "Ocasião", estilo: "Estilo",
    voz: "Voz", tom: "Tom", historia1: "Sobre ela(e)", historia2: "Uma memória",
    recado: "Sua frase", filhos: "Filhos citados",
  } as Record<string, string>,
};

type Textos = typeof PT;

const ES: Textos = {
  continuar: "Continuar",
  verMinhaLetra: "Ver mi letra",
  voltar: "Regresar",
  tudoCerto: "¿Todo bien?",
  ultimaConferida: "Una última revisada antes de escribir la letra.",
  escreverLetra: "Escribir mi letra gratis",
  emailPlaceholder: "tu@correo.com",
  emailQuisDizer: "¿Quisiste decir",
  // Mesma promessa da home ES, na mesma voz: a letra e um pedaço são
  // grátis, e o pago é a canção inteira mais a página.
  barraRotulo: "Crear mi canción",
  barraTitulo: "La letra y un pedazo de la canción, gratis",
  barraSub: "Pagas solo por la canción completa y la página",
  oPresenteDe: "El regalo de",
  quemVoceAma: "quien tú quieres",
  estaNascendo: "ya está naciendo.",
  reacoesLegenda: "Reacciones de quien escuchó una canción hecha por nosotros.",

  oQueVaiMontar: "lo que vas a armar",
  seuLouvor: "tu alabanza",
  musicaCantada: "canción cantada",
  paginaComFotos: "página con fotos",
  karaoke: "karaoke",
  qrCode: "código QR",

  semIdeia: "¿Sin ideas? Toca una para empezar la frase.",
  faltamChars: (n: number) => `Escribe un poco más, faltan ${n} caracteres`,
  duasLinhas: "Con dos o tres líneas basta",
  perfeito: "Perfecto ✓",
  frasesDeVerdade: "Escribe con frases de verdad, por lo menos 3 palabras.",
  completeAFrase: "Ahora completa la frase con tus palabras.",
  palavrasReais: "Usa palabras reales, evita números y símbolos sueltos.",
  naoRepita: "Evita repetir el mismo carácter varias veces seguidas.",
  preferoFalar: "Mejor lo cuento hablando",
  pararGravar: "Dejar de grabar",
  ditadoSemSuporte: "Tu navegador no permite dictar. Puedes escribir en el campo.",
  ditadoSemPermissao: "Necesito permiso para usar el micrófono y escucharte.",
  ditadoSemFala: "No escuché nada. ¿Lo intentas de nuevo?",
  ditadoFalhou: "Algo falló en la grabación. Puedes escribir en el campo.",
  naoLembro: "No me acuerdo de nada ahorita, seguir sin esto",

  avisoComposto: (primeiro: string) =>
    `El nombre y el apellido se van a cantar completos. Si le dices ${primeiro}, queda mejor en la canción.`,
  usarSo: (primeiro: string) => `Usar solo “${primeiro}”`,

  opcao: (n: number) => `Opción ${n}`,
  outraOpcao: "Ver otras opciones",
  gerandoOutras: "Generando otras…",
  suaLetraSeuJeito: "Tu letra, a tu manera",
  qualRefrao: "¿Cuál coro queda mejor?",
  refraoSub: "Es la parte que más se canta. Elige la que te mueva; todo se puede ajustar después.",
  usarEsteRefrao: "Usar este coro",
  linkEQrEnviar: "link + código QR para enviar",
  assimVaiReceber: "Así es como {n} lo va a recibir",
  estaPronta: "Ya está lista",
  preparandoSua: "Preparando tu canción…",
  melhorarComIA: "mejorar con IA",
  falhouMelhorar: "No pude mejorarla ahora. La letra sigue como estaba.",

  loadingLetra: [
    "Leyendo tu historia…",
    "Buscando los detalles que solo ustedes tienen…",
    "Escribiendo dos caminos para el coro…",
  ],
  loadingRefrao: "Escribiendo la letra alrededor de tu coro…",
  loadingMusica: [
    "Encontrando el tono de tu historia…",
    "Dándole ritmo a las palabras…",
    "Ajustando los últimos detalles…",
  ],
  sendoCantada: "grabándose",
  gravandoVoz: "Grabando la voz…",
  quasePronta: "Casi lista…",
  prontaBang: "¡Lista!",
  ajustandoDetalhes: "ajustando los detalles",
  completa: "completa",
  esperaOuvirOutras: "mientras tanto, escucha otras",
  levaDoisMinutos: "Tarda cerca de 1 minuto. Puedes ir escuchando otras aquí abajo mientras la tuya queda lista.",
  isSoQueVaiEnviar: "esto es lo que vas a enviar",
  comoVaiChegar: "Le mandas el link por WhatsApp. La persona lo toca, y la letra se enciende al ritmo de la canción, con las fotos de ustedes.",
  prontaEmBreve: "En cuanto la grabación esté lista, escuchas un pedazo aquí.",
  demorouMais: "La grabación tardó más de lo esperado",
  avisamosPorEmail: "En cuanto esté lista, te avisamos a tu correo.",

  ouviuPedacinho: "Escuchaste solo un pedacito…",
  musicaContinua: "La canción sigue…",
  canteJunto: "Canta con ella, es tu canción",
  ouvirAMusica: "Escuchar la canción",
  ariaOuvir: "Escuchar",
  ariaPausar: "Pausar",
  desbloqueieCompleta:
    "Desbloquea la canción completa + la página regalo para enviar + el MP3 para guardar.",
  desbloquearBotao: "Desbloquear mi canción",
  popupTitulo: "¿Te gustó? Esta canción es tuya.",
  popupTexto:
    "Ya está grabada entera, con la letra que tú escribiste. Aquí escuchaste solo el comienzo.",
  popupItens: [
    "La canción completa, en las dos versiones",
    "La página regalo con las fotos y el código QR",
    "El MP3 para guardarlo para siempre",
  ],
  popupCta: "Quiero la canción completa",
  popupDepois: "Ahora no",
  // Mesmo enquadramento do português: reserva, não canal de entrega. Ver o
  // comentário longo no bloco `pt`.
  temMaisLetra: "hay más letra",
  faltaResponder: "Respondé esta para continuar",
  bloqueioEmailVazio: "Escribí tu correo para recibir la letra",
  bloqueioEmailErrado: "Ese correo tiene algo raro. ¿Falta la arroba o el punto?",
  bloqueioChips: "Tocá una de las opciones de arriba",
  bloqueioTexto: "Completá ese campo para continuar",
  compradorCampo: "Tu nombre",
  compradorPlaceholder: "cómo te llamás",
  zapTitulo: "¿Avisos de tu pedido por WhatsApp?",
  zapTexto:
    "Serenata solo te escribe sobre este pedido.",
  zapCampo: "Tu WhatsApp (opcional)",
  zapBotao: "Quiero recibir",
  zapDispensar: "Solo por e-mail",
  zapInvalido: "Revisa el número, parece que falta un dígito.",
  zapPronto: "Guardado ✓",
  zapSpam: "La canción llega siempre por e-mail. Conviene revisar la carpeta de spam y la pestaña Promociones.",
  umaMusicaPra: "una canción para",
  linkEQr: "link + código QR para compartir",
  queroCantada: (n: string) => `Quiero la canción de ${n} cantada`,
  aPartirDe: (preco: string) =>
    `Desde ${preco}, pago único. La letra es tuya de todos modos.`,

  naoConsegui: "No pude escribirla ahora. Inténtalo de nuevo.",
  naoMontei: "No pude armar la letra. Inténtalo de nuevo.",
  naoPreparei: "No pude preparar la canción. Inténtalo de nuevo.",
  tentarDeNovo: "Intentar de nuevo",
  faltouImportante: "Faltó la parte más importante",
  precisoDaHistoria:
    "Necesito la historia para escribir una letra que sea solo suya. ¿Regresamos y me cuentas?",
  contarAHistoria: "Contar la historia",
  historiaCurta:
    "Con lo que contaste todavía no alcanza para escribir una letra que sea solo suya. ¿Me cuentas un poco más? Una costumbre, un apodo, un momento que marcó.",
  contarMais: "Contar un poco más",

  rotulos: {
    relacao: "Para quién", nome: "Nombre", ocasiao: "Ocasión", estilo: "Estilo",
    voz: "Voz", tom: "Tono", historia1: "Sobre ella(él)", historia2: "Un recuerdo",
    recado: "Tu frase", filhos: "Hijos mencionados",
  },
};

// ── A MOLDURA EM RIOPLATENSE ──────────────────────────────────────
//
// O ES acima é espanhol neutro-mexicano, escrito quando o alvo era o México.
// Isto é o que muda pra ARGENTINA, e é o mesmo desenho da camada do quiz
// (`quiz-flow-ar.ts`): sobreposição só do que diverge, nunca um dicionário
// paralelo que sai de sincronia na primeira melhoria.
//
// ── O QUE É E O QUE NÃO É DIFERENÇA ───────────────────────────────
//
// Nem todo `tu` é tuteo. O POSSESSIVO é idêntico nos dois espanhóis: "tu
// canción", "es tuya", "tu WhatsApp" estão certos na Argentina e não entram
// aqui. O que muda é o pronome sujeito (`tú` → `vos`), o preposicional
// (`para ti` → `para vos`, `contigo` → `con vos`) e a CONJUGAÇÃO —
// `dices/querés`, `puedes/podés`, `escucha/escuchá`, `elige/elegí`.
//
// Trocar possessivo por engano seria pior que não trocar nada: viraria um
// espanhol que não existe em lugar nenhum.
//
// `aquí` → `acá` entra junto. Não é gramática, é sotaque, e é exatamente o
// tipo de palavra que faz um argentino sentir que o site é daqui.
const AR: Partial<Textos> = {
  quemVoceAma: "quien vos querés",
  frasesDeVerdade: "Escribí con frases de verdad, por lo menos 3 palabras.",
  completeAFrase: "Ahora completá la frase con tus palabras.",
  avisoComposto: (primeiro: string) =>
    `El nombre y el apellido se van a cantar completos. Si le decís ${primeiro}, queda mejor en la canción.`,
  refraoSub:
    "Es la parte que más se canta. Elegí la que te mueva; todo se puede ajustar después.",
  esperaOuvirOutras: "mientras tanto, escuchá otras",
  levaDoisMinutos:
    "Tarda cerca de 1 minuto. Podés ir escuchando otras acá abajo mientras la tuya queda lista.",
  prontaEmBreve: "En cuanto la grabación esté lista, escuchás un pedazo acá.",
  desbloqueieCompleta:
    "Ya está grabada entera, con la letra que escribiste vos. Acá escuchaste solo el comienzo.",
  zapInvalido: "Revisá el número, parece que falta un dígito.",
  ditadoSemSuporte: "Tu navegador no permite dictar. Podés escribir en el campo.",
  ditadoSemFala: "No escuché nada. ¿Lo intentás de nuevo?",
  ditadoFalhou: "Algo falló en la grabación. Podés escribir en el campo.",
  historiaCurta:
    "Con lo que contaste todavía no alcanza para escribir una letra que sea solo suya. ¿Me contás un poco más? Una costumbre, un apodo, un momento que marcó.",
};

// INGLÊS, pra Ballad Gift (EUA). Redigido a partir do PORTUGUÊS, que é o
// funil validado, e não do espanhol. Mesma promessa, mesma ordem, mesmos
// números (letra grátis, trecho cantado antes de pagar, 1 minuto).
//
// O que muda de verdade, e não é tradução:
//   - Nada de WhatsApp. Nos EUA o presente vai por mensagem de texto
//     (SMS/iMessage). Os campos `zap*` existem só pra satisfazer o tipo: o
//     bloco que os usa não aparece na Ballad.
//   - Sem travessão na copy, igual à regra do funil brasileiro.
const EN: Textos = {
  continuar: "Continue",
  verMinhaLetra: "See my lyrics",
  voltar: "Back",
  tudoCerto: "All good?",
  ultimaConferida: "One last look before we write the lyrics.",
  escreverLetra: "Write my free lyrics",
  emailPlaceholder: "you@email.com",
  emailQuisDizer: "Did you mean",
  barraRotulo: "Create my song",
  barraTitulo: "The lyrics and a sung preview, free",
  barraSub: "You only pay for the full song and the gift page",
  oPresenteDe: "The gift for",
  quemVoceAma: "someone you love",
  estaNascendo: "is starting to come to life.",
  reacoesLegenda: "Real reactions from people who heard a song we made.",

  oQueVaiMontar: "what you'll get in 1 minute",
  seuLouvor: "your worship song",
  musicaCantada: "sung song",
  paginaComFotos: "page with photos",
  karaoke: "sing-along lyrics",
  qrCode: "QR code",

  semIdeia: "Not sure where to start? Tap one to begin the sentence.",
  faltamChars: (n: number) => `Write a little more, ${n} characters to go`,
  duasLinhas: "Two or three lines are plenty",
  perfeito: "Perfect ✓",
  frasesDeVerdade: "Write in real sentences, at least 3 words.",
  completeAFrase: "Now finish the sentence in your own words.",
  palavrasReais: "Use real words, avoid stray numbers and symbols.",
  naoRepita: "Avoid repeating the same character over and over.",
  preferoFalar: "I'd rather say it out loud",
  pararGravar: "Stop recording",
  ditadoSemSuporte: "Your browser doesn't support voice typing. You can type it in instead.",
  ditadoSemPermissao: "I need access to your microphone to hear you.",
  ditadoSemFala: "I didn't catch anything. Want to try again?",
  ditadoFalhou: "Something went wrong with the recording. You can type it in instead.",
  naoLembro: "Nothing comes to mind right now, skip this",

  avisoComposto: (primeiro: string) =>
    `First and last name will both be sung. If you call them ${primeiro}, it sounds better in the song.`,
  usarSo: (primeiro: string) => `Use just “${primeiro}”`,

  opcao: (n: number) => `Option ${n}`,
  outraOpcao: "See other options",
  gerandoOutras: "Writing new ones…",
  suaLetraSeuJeito: "Your lyrics, your way",
  qualRefrao: "Which chorus feels right?",
  refraoSub: "It's the part that gets sung the most. Pick the one that moves you, you can tweak everything later.",
  usarEsteRefrao: "Use this chorus",
  linkEQrEnviar: "link + QR code to send",
  assimVaiReceber: "This is how {n} will receive it",
  estaPronta: "It's ready",
  preparandoSua: "Getting your song ready…",
  melhorarComIA: "polish with AI",
  falhouMelhorar: "Couldn't polish it right now. Your lyrics stay as they are.",

  loadingLetra: [
    "Reading your story…",
    "Looking for the details only you two share…",
    "Writing two takes on the chorus…",
  ],
  loadingRefrao: "Writing the lyrics around your chorus…",
  loadingMusica: [
    "Finding the key of your story…",
    "Giving the words a rhythm…",
    "Putting on the finishing touches…",
  ],
  sendoCantada: "being sung",
  gravandoVoz: "Recording the vocals…",
  quasePronta: "Almost ready…",
  prontaBang: "Ready!",
  ajustandoDetalhes: "fine-tuning the details",
  completa: "complete",
  esperaOuvirOutras: "meanwhile, listen to others",
  levaDoisMinutos: "It takes about 1 minute. Listen to a few others below while yours gets ready.",
  isSoQueVaiEnviar: "this is what you'll send",
  comoVaiChegar: "You text them the link. They tap it, and the lyrics light up with the music, over your photos together.",
  prontaEmBreve: "As soon as the recording is ready, you'll hear a preview right here.",
  demorouMais: "The recording is taking longer than expected",
  avisamosPorEmail: "We'll email you as soon as it's ready.",

  ouviuPedacinho: "You heard a little piece…",
  musicaContinua: "The song keeps going…",
  canteJunto: "Sing along, it's your song",
  ouvirAMusica: "Play the song",
  ariaOuvir: "Play",
  ariaPausar: "Pause",
  desbloqueieCompleta:
    "Unlock the full song + the gift page to send + the MP3 to keep.",
  desbloquearBotao: "Unlock my song",
  popupTitulo: "Love it? This song is yours.",
  popupTexto:
    "It's already fully recorded, with the lyrics you wrote. You only heard the beginning here.",
  popupItens: [
    "The full song, in both versions",
    "The gift page with your photos and QR code",
    "The MP3 to keep forever",
  ],
  popupCta: "I want the full song",
  popupDepois: "Not now",
  temMaisLetra: "more lyrics below",
  faltaResponder: "Answer this one to continue",
  bloqueioEmailVazio: "Enter your email to get the lyrics",
  bloqueioEmailErrado: "Something's off with that email. Missing the @ or a dot?",
  bloqueioChips: "Tap one of the options above",
  bloqueioTexto: "Fill in this field to continue",
  compradorCampo: "Your name",
  compradorPlaceholder: "what should we call you",
  zapTitulo: "Order updates by text?",
  zapTexto: "Ballad Gift only contacts you about this order.",
  zapCampo: "Your phone (optional)",
  zapBotao: "Text me",
  zapDispensar: "Email only",
  zapInvalido: "Double-check the number, a digit seems to be missing.",
  zapPronto: "Saved ✓",
  zapSpam: "Your song always arrives by email. Check your spam and Promotions tabs too.",
  umaMusicaPra: "a song for",
  linkEQr: "link + QR code to share",
  queroCantada: (n: string) => `I want ${n}'s song sung`,
  aPartirDe: (preco: string) =>
    `From ${preco}, one-time payment. The lyrics are yours either way.`,

  naoConsegui: "Couldn't write it right now. Please try again.",
  naoMontei: "Couldn't put the lyrics together. Please try again.",
  naoPreparei: "Couldn't prepare the song. Please try again.",
  tentarDeNovo: "Try again",
  faltouImportante: "The most important part is missing",
  precisoDaHistoria:
    "I need the story to write lyrics that are theirs alone. Shall we go back so you can tell me?",
  contarAHistoria: "Tell the story",
  historiaCurta:
    "There isn't quite enough here yet to write lyrics that are yours alone. Can you tell me a little more? A habit, a nickname, a moment you both remember.",
  contarMais: "Tell a little more",

  rotulos: {
    tipo: "Type",
    relacao: "For", nome: "Name", ocasiao: "Occasion", estilo: "Style",
    voz: "Voice", tom: "Mood", historia1: "About them", historia2: "A memory",
    recado: "Your message", filhos: "Kids mentioned",
  } as Record<string, string>,
};

// O ESPANHOL DA BALLAD (hispanos dos EUA, 09/10). A base `ES` é `tú`, mas
// cinco frases das travas do botão ficaram em voseo quando o funil virou
// argentino (escritas direto na base, não na sobreposição `AR`). Na Serenata a
// sobreposição argentina as cobre e ninguém via; aqui elas apareceriam.
//
// O resto é o que depende do PAÍS, igual ao inglês da Ballad: o link vai por
// mensagem de texto, não por WhatsApp. Os campos `zap*` só satisfazem o tipo
// (o bloco que os usa não aparece na Ballad, ver `AvisarWhatsApp`).
//
// 29/10: as cinco travas em `tú` e o "Serenata" do `zapTexto` valem pra todo
// espanhol da Ballad, em qualquer país (`BALLAD_TU`). Só o que depende do país
// fica por mercado.
const BALLAD_TU: Partial<Textos> = {
  faltaResponder: "Responde esta para continuar",
  bloqueioEmailVazio: "Escribe tu correo para recibir la letra",
  bloqueioChips: "Toca una de las opciones de arriba",
  bloqueioTexto: "Completa ese campo para continuar",
  compradorPlaceholder: "cómo te llamas",
  zapTexto: "Solo te escribimos sobre este pedido.",
};

const EUA: Partial<Textos> = {
  ...BALLAD_TU,
  comoVaiChegar:
    "Le mandas el link por mensaje. La persona lo toca, y la letra se ilumina al ritmo de la canción, con las fotos de ustedes.",
  zapTitulo: "¿Avisos de tu pedido por mensaje?",
  zapCampo: "Tu teléfono (opcional)",
  zapBotao: "Quiero recibir",
};

// LATAM DA BALLAD (Colômbia, Chile, Peru; 29/10). Lá o presente vai pelo
// WhatsApp, como no Brasil: a frase da base já diz isso. O "ahorita" é
// mexicano e sai.
const LATAM: Partial<Textos> = {
  ...BALLAD_TU,
  naoLembro: "No me acuerdo de nada ahora, seguir sin esto",
};

// ESPANHA NA BALLAD (29/10). `vosotros` onde a frase fala com o CASAL (as
// fotos e os detalhes "de vocês dois"); o resto já é `tú` singular, que é
// igual na Espanha. WhatsApp, como na LatAm.
const ESPANHA: Partial<Textos> = {
  ...BALLAD_TU,
  naoLembro: "No me acuerdo de nada ahora, seguir sin esto",
  comoVaiChegar:
    "Le mandas el link por WhatsApp. La persona lo toca, y la letra se enciende al ritmo de la canción, con vuestras fotos.",
  loadingLetra: [
    "Leyendo tu historia…",
    "Buscando los detalles que solo vosotros tenéis…",
    "Escribiendo dos caminos para el coro…",
  ],
};

// ARGENTINA NA BALLAD (12/11). O voseo é o `AR` de cima, o mesmo da Serenata
// de agosto (e as cinco travas da base, que já são voseo, aqui ficam). Só sai o
// que é da Serenata ou do México: o nome da marca no aviso e o "ahorita".
const BALLAD_AR: Partial<Textos> = {
  zapTexto: "Solo te escribimos sobre este pedido.",
  naoLembro: "No me acuerdo de nada ahora, seguir sin esto",
};

const POR_IDIOMA: Record<Locale, Textos> = { pt: PT, es: ES, en: EN };

/** Os textos da moldura no idioma dado. Idioma desconhecido cai em português. */
export function t(locale: Locale, pais?: string | null): Textos {
  if (locale === "es") {
    // O México herda o `EUA` inteiro: nenhuma frase daqui fala de morar lá.
    switch (mercadoEs(pais)) {
      case "eua":
      case "mexico":
        return { ...ES, ...EUA };
      case "espanha":
        return ehBallad() ? { ...ES, ...ESPANHA } : ES;
      case "latam":
        return ehBallad() ? { ...ES, ...LATAM } : ES;
      case "argentina":
        return ehBallad() ? { ...ES, ...AR, ...BALLAD_AR } : { ...ES, ...AR };
    }
  }
  return POR_IDIOMA[locale] ?? PT;
}
