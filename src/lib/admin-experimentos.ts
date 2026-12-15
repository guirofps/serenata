import { createServerFn } from "@tanstack/react-start";
import { FORA, type ExperimentoConfig, type Plano, type Variante } from "@/lib/experimentos";
import { EXP_PRECO, planoCompleto } from "@/lib/preco";
import { supabaseAdmin } from "@/lib/supabase-admin";

// AS DUAS FUNÇÕES QUE O PAINEL USA.
//
// Separadas de `admin-dados.ts` de propósito: aquilo é leitura pesada de
// funil, isto é escrita de configuração. Misturar faria a tela de config
// carregar 180 mil eventos pra salvar um checkbox.

/** Lê SEM cache: quem está editando não pode ver estado velho. */
export const carregarExperimentos = createServerFn({ method: "POST" }).handler(
  async (): Promise<ExperimentoConfig[]> => {
    const { exigirAdmin } = await import("@/lib/admin-auth.server");
    exigirAdmin();
    const { lerConfigFresca, TIMEOUT_PAINEL_MS } = await import("@/lib/experimentos-config.server");
    // Prazo de PAINEL, não de render: aqui tem gente esperando na frente da
    // tela e não existe fallback nenhum pra cair (ver os dois timeouts em
    // `experimentos-config.server.ts`).
    return lerConfigFresca(TIMEOUT_PAINEL_MS);
  },
);

export type EntradaSalvar = {
  id: string;
  ativo: boolean;
  exposicaoPct: number;
  nota: string;
  variantes: Variante[];
};

/** O que a linha `experimentos` diz AGORA, lido do banco — nunca do payload. */
type EstadoNoBanco = { ativo: boolean; variantes: Variante[] } | null;

type Decisao = { ok: true; variantes: Variante[] } | { ok: false; erro: string };

/**
 * O que volta pra tela depois de salvar.
 *
 * `salvo` é a linha COMO FICOU NO BANCO, não o rascunho que o formulário
 * mandou: exposição clampada em 0..100 e arredondada, nomes e URLs trimados,
 * peso negativo virando 0. Sem isto a tela ficava mentindo em silêncio —
 * digitar `150` em exposição deixava a tela dizendo 150 com o banco em 100, e
 * o próximo salvamento partia desse número que nunca existiu.
 */
export type ResultadoSalvar = { ok: true; salvo: ExperimentoConfig } | { ok: false; erro: string };

/**
 * Confere só a FORMA do payload — o suficiente pra não estourar 500 dentro
 * de `decidirSalvamento` quando o corpo do request não bate com `EntradaSalvar`
 * (campo faltando, tipo errado, `variantes` que não é array).
 *
 * `.validator()` do `createServerFn`, logo abaixo, NÃO faz esse trabalho: é
 * só um cast de tipo (`(data: EntradaSalvar) => data`), sem checagem em
 * tempo de execução — um `fetch` direto no endpoint, sem passar pela tela do
 * painel, entrega o que quiser como `data`. Sem esta função, `novas.length`
 * ou `novas.map(...)` dentro de `decidirSalvamento` quebra com `TypeError`
 * assim que `variantes` não é array, e o painel recebe um 500 genérico em
 * vez de `{ ok:false, erro }`.
 *
 * Não valida REGRA de negócio (isso é `decidirSalvamento`) — só que os tipos
 * batem o suficiente pra decidir sem explodir.
 */
export function formatoValido(data: unknown): data is EntradaSalvar {
  if (typeof data !== "object" || data === null) return false;
  const d = data as Record<string, unknown>;
  if (typeof d.id !== "string" || d.id.trim() === "") return false;
  if (typeof d.ativo !== "boolean") return false;
  if (typeof d.exposicaoPct !== "number" || !Number.isFinite(d.exposicaoPct)) return false;
  if (typeof d.nota !== "string") return false;
  if (!Array.isArray(d.variantes)) return false;
  return d.variantes.every((v) => {
    if (typeof v !== "object" || v === null) return false;
    const vv = v as Record<string, unknown>;
    if (typeof vv.nome !== "string") return false;
    if (typeof vv.peso !== "number") return false;
    if (vv.plano === undefined) return true;
    if (typeof vv.plano !== "object" || vv.plano === null) return false;
    const p = vv.plano as Record<string, unknown>;
    return (
      typeof p.texto === "string" &&
      typeof p.valor === "number" &&
      typeof p.ancora === "string" &&
      typeof p.checkout === "string"
    );
  });
}

/**
 * Tira espaço das pontas de nome e dos três campos de texto do plano.
 *
 * Roda ANTES de qualquer decisão, e o resultado (`novas`, dentro de
 * `decidirSalvamento`) é literalmente o que se GRAVA no final — não dá pra
 * decidir sobre um valor e persistir outro diferente, porque aí a decisão
 * vale pra um estado que nunca chega a existir no banco.
 *
 * Existe por dois furos encontrados na revisão:
 *   - `"https://pay/a"` e `"https://pay/a "` são strings DIFERENTES pro
 *     `Set` da Trava 3, mas o navegador ignora o espaço em volta da URL —
 *     as duas abrem o MESMO checkout mostrando preços diferentes.
 *   - `"FORA"` e `" fora "` não batem com `=== FORA` mas colidem do mesmo
 *     jeito com o sentinela: o script do `<head>` (`scriptExperimentos`, em
 *     `experimentos.ts`) compara com `toLowerCase()`.
 *
 * Peso também é normalizado aqui (nunca negativo, nunca `NaN`) — antes essa
 * conta vivia solta dentro do `.handler()` de `salvarExperimento`, calculada
 * em cima de `data.variantes` cru, ou seja, DEPOIS de todas as travas já
 * terem decidido em cima de outro valor. Uma normalização só, usada pela
 * decisão e pela gravação, é o que garante que as duas concordam.
 */
function normalizarVariante(v: Variante): Variante {
  const nome = v.nome.trim();
  const peso = Math.max(0, Number(v.peso) || 0);
  if (!v.plano) return { nome, peso };
  return {
    nome,
    peso,
    plano: {
      texto: String(v.plano.texto ?? "").trim(),
      valor: v.plano.valor,
      ancora: String(v.plano.ancora ?? "").trim(),
      checkout: String(v.plano.checkout ?? "").trim(),
    },
  };
}

/**
 * `true` só quando o plano está completo E faz sentido cobrar por ele.
 *
 * `planoCompleto` (de `@/lib/preco.ts`) é o MESMO juiz que decide, em
 * runtime, se uma variante entra em `variantesComPlano`/`planosDaConfig` —
 * exige os quatro campos, `ancora` incluída, todos não-vazios depois de
 * trim. Antes esta trava reimplementava essa checagem com uma versão mais
 * fraca (sem `ancora`, sem trim), e a divergência abria a pior falha
 * possível: o painel deixava ligar um experimento que `planoCompleto`
 * rejeitava depois — a variante continuava sendo SORTEADA (o script do
 * `<head>` só olha `ativo` e `variantes.length`), mas `PrecoDaOferta` não
 * achava plano nenhum pra ela e não renderizava bloco de preço nenhum. Tela
 * de oferta sem preço, e o caixa cobrando o valor do controle por baixo.
 * Duas noções de "plano válido" no mesmo repo sempre divergem de novo; por
 * isso uma importada da outra, não duas reescritas em paralelo.
 *
 * `valor > 0` é um requisito A MAIS que `planoCompleto` não faz (ele só
 * exige `Number.isFinite`, então `0` e negativo passam por ele) — preço
 * zero ou negativo no ar manda uma conversão sem sentido pro Google Ads.
 */
function planoProntoParaAtivar(p: Plano | undefined): p is Plano {
  return planoCompleto(p) && p.valor > 0;
}

function planosIguais(a: Plano | undefined, b: Plano | undefined): boolean {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return (
    a.texto === b.texto && a.valor === b.valor && a.ancora === b.ancora && a.checkout === b.checkout
  );
}

/**
 * Compara duas listas de variantes JÁ NORMALIZADAS, campo a campo, na MESMA
 * posição — não por nome casado entre as duas listas.
 *
 * Comparar por posição (índice) é proposital, não descuido: a primeira
 * variante é sempre o controle (`experimentos.ts`, topo), então REORDENAR
 * duas variantes sem mudar nenhum preço já é uma mudança de controle, e tem
 * que cair na Trava 1 igual a mudar o preço. Adicionar ou remover uma versão
 * também muda o comprimento e cai aqui.
 *
 * Antes disto, a comparação era `JSON.stringify` do objeto `plano` inteiro.
 * Funcionava, mas dependia da ordem das CHAVES do `jsonb` do banco bater com
 * a ordem que o formulário monta o objeto em JS — divergência nisso faria
 * TODO salvamento com o teste ligado ser recusado (falso negativo: "desligue
 * o teste" sem nada ter mudado de verdade). Comparar campo a campo não liga
 * pra ordem de chave nenhuma.
 */
function variantesIguaisParaTrava1(a: Variante[], b: Variante[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((va, i) => va.nome === b[i].nome && planosIguais(va.plano, b[i].plano));
}

/**
 * Os nomes de versão cujo PLANO muda nesta gravação — os únicos que precisam
 * ser nomes NOVOS, e os únicos que justificam ir ao banco perguntar se já têm
 * lead carimbado (ver Trava 2 em `decidirSalvamento`).
 *
 * Compara por NOME, não por posição, ao contrário de `variantesIguaisParaTrava1`
 * — e a diferença é o ponto. A Trava 1 pergunta "o conjunto mudou?" (reordenar
 * já é mudar o controle). Esta aqui pergunta outra coisa: "o que este RÓTULO
 * promete mudou?". É o rótulo que fica gravado no navegador de quem foi
 * sorteado e no `attribution` de quem virou lead, então é por ele que a
 * pergunta tem que ser feita.
 *
 * Um nome que não existia antes entra na lista mesmo com plano novinho: é
 * exatamente o caso do nome RECICLADO (o `B` que foi apagado semana passada e
 * voltou hoje com outro preço), que é o que a trava existe pra pegar.
 *
 * Versão sem plano fica de fora: ela não promete preço nenhum, então não há
 * dois preços possíveis embaixo do mesmo rótulo.
 */
export function nomesComPlanoAlterado(banco: EstadoNoBanco, entrada: EntradaSalvar): string[] {
  if (!banco) return [];
  const antes = new Map(
    (banco.variantes ?? []).map(normalizarVariante).map((v) => [v.nome, v.plano] as const),
  );
  const mudaram: string[] = [];
  for (const v of entrada.variantes.map(normalizarVariante)) {
    if (!v.nome || !v.plano) continue;
    if (!antes.has(v.nome) || !planosIguais(antes.get(v.nome), v.plano)) mudaram.push(v.nome);
  }
  return [...new Set(mudaram)];
}

/**
 * TODAS as travas de `salvarExperimento`, sem tocar em banco nem em rede.
 *
 * Extraída à parte de propósito: são elas que protegem dinheiro de verdade
 * (o teste de preço em produção), e são o único jeito de testar essas travas
 * sem inventar mock de Supabase — a função recebe o estado atual já lido, e
 * devolve só a decisão.
 *
 * `banco` PRECISA vir de uma leitura fresca da tabela, feita pelo chamador,
 * nunca do que o navegador mandou. A Trava 1 abaixo compara contra
 * `banco.ativo`, não contra `entrada.ativo` — é isso que fecha o furo de
 * mandar `ativo:false` junto com um preço novo pra passar pela trava
 * enquanto o teste está ligado de verdade.
 *
 * Em caso de aceite, devolve as variantes JÁ NORMALIZADAS
 * (`{ok:true, variantes}`) — é isso que `salvarExperimento` grava, não
 * `entrada.variantes` cru. Decidir sobre um valor e gravar outro é o mesmo
 * defeito que motivou normalizar antes de decidir (ver `normalizarVariante`).
 *
 * `nomesComLead` é a única coisa que esta função não consegue descobrir
 * sozinha: quais nomes de versão já aparecem em `quiz_responses.attribution`.
 * Quem lê o banco é o chamador (uma consulta só, e só quando algum plano
 * mudou — ver `nomesComPlanoAlterado`); aqui a lista chega pronta pra a
 * decisão continuar sendo pura e testável. Chamador que não consegue ler o
 * banco NÃO pode passar lista vazia: sem saber, a resposta certa é recusar
 * (fail-closed), e é o que `salvarExperimento` faz.
 */
export function decidirSalvamento(
  banco: EstadoNoBanco,
  entrada: EntradaSalvar,
  nomesComLead: readonly string[] = [],
): Decisao {
  if (!banco) return { ok: false, erro: "experimento não existe" };
  if (!entrada.variantes.length) return { ok: false, erro: "precisa de pelo menos uma versão" };

  const novas = entrada.variantes.map(normalizarVariante);
  const antigo = (banco.variantes ?? []).map(normalizarVariante);

  const nomeVazio = novas.find((v) => v.nome === "");
  if (nomeVazio) {
    // Nome vazio sorteia um valor FALSY (`""`). Em runtime, o script do
    // `<head>` só grava no `localStorage` quando `v` é truthy — então uma
    // variante `""` faz `if(!v)` continuar verdadeiro pra sempre, e a
    // exposição é RE-SORTEADA a cada visita da mesma pessoa. Isso quebra o
    // invariante central de um teste A/B válido: quem já foi sorteado nunca
    // é reclassificado (ver o comentário de `scriptExperimentos`).
    return { ok: false, erro: "toda versão precisa de um nome" };
  }
  // Comparado já normalizado (trim + minúsculas): o script do `<head>`
  // compara `?exp=` com `toLowerCase()` contra o sentinela, então `"FORA"` e
  // `" fora "` colidem com ele do mesmo jeito que `"fora"` colide.
  if (novas.some((v) => v.nome.toLowerCase() === FORA)) {
    return { ok: false, erro: `\`${FORA}\` é reservado pra quem não entra no teste` };
  }
  if (new Set(novas.map((v) => v.nome)).size !== novas.length) {
    return { ok: false, erro: "duas versões com o mesmo nome" };
  }

  // O NOME SAI DAQUI PRO HTML DE TODA VISITA, e é por isso que ele tem
  // charset. Três destinos, nenhum deles um lugar onde texto livre é inofensivo:
  //
  //   1. `scriptExperimentos` serializa dentro de um `<script>` inline. Um
  //      nome com `</script>` fecharia o bloco e o que viesse depois viraria
  //      código rodando na home, pra todo mundo. (O escape em `jsonParaScript`
  //      já fecha isso; aqui é a segunda tranca.)
  //   2. `cssExperimentos` escreve `[data-v="<id>:<nome>"]`. Uma aspa sai do
  //      seletor e o resto da string vira regra de CSS.
  //   3. `?exp=` compara o nome em minúsculas, e `,` e `:` são separadores
  //      dessa sintaxe.
  //
  // Nome de versão é rótulo curto de teste ("A", "B2", "C") — nunca precisou
  // ser mais que isto, então o charset não tira nada de ninguém.
  const NOME_OK = /^[A-Za-z0-9_-]{1,24}$/;
  const nomeTorto = novas.find((v) => !NOME_OK.test(v.nome));
  if (nomeTorto) {
    return {
      ok: false,
      erro: `nome de versão só aceita letra, número, hífen e sublinhado (até 24): "${nomeTorto.nome}"`,
    };
  }

  // O LINK DE CHECKOUT VIRA `href`. Antes bastava ser string não vazia, e
  // `javascript:...` é string não vazia — o botão de comprar da home passaria
  // a executar o que estivesse escrito ali. `https://` também garante que o
  // preço não trafega em claro no caminho do caixa.
  const linkTorto = novas.find((v) => {
    const url = v.plano?.checkout?.trim();
    if (!url) return false; // plano incompleto é problema da Trava 4, não deste
    try {
      return new URL(url).protocol !== "https:";
    } catch {
      return true;
    }
  });
  if (linkTorto) {
    return { ok: false, erro: `o link da versão ${linkTorto.nome} precisa ser uma URL https://` };
  }

  // TRAVA 1 — preço e link são só-leitura enquanto o teste está no ar.
  //
  // Quem já foi sorteada pro B tem o preço antigo gravado no navegador. Ela
  // volta, lê outro, e os dois preços ficam embaixo do mesmo rótulo. A
  // comparação é contra `banco.ativo` (o que a linha diz AGORA), não contra
  // `entrada.ativo` (o que o clique mandou) — senão bastaria mandar
  // `ativo:false` junto pra furar a trava, e ela não valeria nada.
  if (banco.ativo && !variantesIguaisParaTrava1(antigo, novas)) {
    return {
      ok: false,
      erro: "desligue o teste pra mexer em preço, link ou nome de versão",
    };
  }

  // TRAVA 2 — nome de versão é APOSENTADO, nunca reciclado.
  //
  // Vale com o teste DESLIGADO, e é aí que ela importa: o ciclo que a Trava 1
  // impõe é desligar → editar → religar, e é exatamente no meio dele que dá
  // pra trocar o preço do `B` de R$ 19 pra R$ 24 mantendo o rótulo. Os dias no
  // preço antigo e os dias no novo virariam uma média só debaixo do mesmo
  // nome, no painel e em toda leitura futura do histórico — o mesmo dano que a
  // Trava 1 impede no presente, só que espalhado no tempo, onde é pior porque
  // não dá pra desfazer.
  //
  // Por isso a régua não é "o experimento está no ar", é "este nome já tem
  // lead carimbado". Nome que nunca carimbou ninguém pode ser reprecificado à
  // vontade.
  const reciclados = nomesComPlanoAlterado(banco, entrada).filter((n) => nomesComLead.includes(n));
  if (reciclados.length) {
    return {
      ok: false,
      erro: `a versão ${reciclados.join(", ")} já tem lead carimbado com o preço antigo — aposente o nome e crie um novo (B vira B2)`,
    };
  }

  if (entrada.ativo) {
    // TRAVA — não liga com todo peso zerado.
    //
    // Peso `0` num braço isolado é válido (zera esse braço sem apagar a
    // variante, ver o comentário de `scriptExperimentos`). Mas TODOS em zero
    // é diferente: o painel diria "no ar" enquanto 100% do tráfego cai no
    // controle (`t>0` falha em `scriptExperimentos`, e `v` fica travado em
    // `e.v[0]`) — teste que não testa nada, e ninguém saberia olhando só o
    // toggle `ativo`. Decisão: RECUSAR, não aceitar com aviso. Mesma família
    // das outras travas — "no ar" tem que significar "rodando de verdade",
    // não "rodando, com ressalva que só aparece se alguém ler a nota".
    if (novas.every((v) => v.peso <= 0)) {
      return { ok: false, erro: "pelo menos uma versão precisa ter peso maior que zero" };
    }

    // TRAVA 3 — não liga com duas versões dividindo o mesmo checkout.
    //
    // É o defeito que o teste de preço inteiro existe pra impedir: a tela diz
    // um número e o caixa cobra outro. `v.plano?.checkout` já vem TRIMADO
    // (a lista é `novas`, normalizada acima) — sem isso, um espaço a mais
    // numa das duas URLs as fazia parecer diferentes pro `Set` enquanto o
    // navegador as trata como a mesma.
    const links = novas.map((v) => v.plano?.checkout).filter((s): s is string => !!s);
    if (links.length !== new Set(links).size) {
      return { ok: false, erro: "duas versões apontam pro mesmo link de checkout" };
    }

    // TRAVA 4 — versão sem plano completo (e com preço > 0) não entra no ar.
    //
    // SÓ no teste de preço: é o único que lê plano (`variantesComPlano`, em
    // `preco.ts`). Os testes de tela têm versões só com nome e peso, e esta
    // trava barrava ligar qualquer um deles pelo painel (23/10).
    const incompleta =
      entrada.id === EXP_PRECO ? novas.find((v) => !planoProntoParaAtivar(v.plano)) : undefined;
    if (incompleta) {
      return { ok: false, erro: `a versão ${incompleta.nome} está sem preço ou link válido` };
    }
  }

  return { ok: true, variantes: novas };
}

/**
 * Quais destes nomes JÁ têm lead carimbado neste experimento. `null` quando a
 * consulta falhou — que é diferente de "nenhum", e o chamador trata como
 * recusa (ver o fail-closed em `salvarExperimento`).
 *
 * A variante mora em `quiz_responses.attribution->'exp'->>'<id>'`, gravada
 * pela RPC de lead a partir do `mp_attribution` que `carimbarExperimentos`
 * mantém — a mesma leitura que `admin-dados.ts` faz pra montar o resultado do
 * teste.
 *
 * UMA consulta, com `limit` baixo: o interesse é "existe?", não "quantos". O
 * Postgres para de varrer assim que junta as primeiras linhas que casam, e o
 * filtro já está restrito aos poucos nomes cujo plano mudou.
 */
async function nomesJaCarimbados(expId: string, nomes: string[]): Promise<string[] | null> {
  // O id entra numa EXPRESSÃO de coluna do PostgREST (não num valor
  // parametrizado), então só passa o que é seguramente inofensivo ali. Todo
  // id real é `[a-z_]` — `preco` — e um que não seja não tem lead nenhum
  // mesmo, então recusar aqui não tira função de ninguém.
  if (!/^[a-z0-9_-]+$/i.test(expId)) return null;
  const coluna = `attribution->exp->>${expId}`;
  const { data, error } = await supabaseAdmin()
    .from("quiz_responses")
    .select(`v:${coluna}`)
    .in(coluna, nomes)
    .limit(50);
  if (error) {
    console.error("[experimentos] nomes carimbados não conferidos:", error.message);
    return null;
  }
  const vistos = (data ?? []).map((r) => String((r as { v?: unknown }).v ?? "")).filter(Boolean);
  return [...new Set(vistos)];
}

/**
 * Salva um experimento, com as travas que impedem estrago de um clique.
 *
 * A decisão em si mora em `decidirSalvamento` (testável sem banco). Aqui só
 * confere a FORMA do payload, lê o estado atual, chama a decisão, e — se ela
 * deixar — grava. Falha de forma ou de decisão volta pro chamador como
 * `{ ok:false, erro }`, nunca como exceção: é a tela do painel que decide
 * como mostrar isso, não um 500 genérico.
 */
export const salvarExperimento = createServerFn({ method: "POST" })
  .validator((data: EntradaSalvar) => data)
  .handler(async ({ data }): Promise<ResultadoSalvar> => {
    const { exigirAdmin } = await import("@/lib/admin-auth.server");
    exigirAdmin();

    // `.validator()` acima é só um cast — não checa nada em runtime. Quem
    // bate direto no endpoint (sem passar pela tela) pode mandar qualquer
    // corpo, e `decidirSalvamento` explodiria com `TypeError` no primeiro
    // `.length`/`.map` se `variantes` não for array. `formatoValido` é a
    // checagem de verdade, antes de decidir qualquer coisa.
    if (!formatoValido(data)) {
      return { ok: false, erro: "payload em formato inválido" };
    }

    const { invalidarConfig } = await import("@/lib/experimentos-config.server");
    const db = supabaseAdmin();

    const { data: linha } = await db
      .from("experimentos")
      .select("ativo, variantes")
      .eq("id", data.id)
      .maybeSingle();

    const banco: EstadoNoBanco = linha
      ? { ativo: Boolean(linha.ativo), variantes: (linha.variantes ?? []) as Variante[] }
      : null;

    // A ÚNICA COISA QUE A DECISÃO NÃO SABE SOZINHA: quais nomes já carimbaram
    // gente. Uma consulta só, e só quando algum PLANO mudou — salvar peso,
    // exposição ou nota não encosta no banco de leads.
    let nomesComLead: string[] = [];
    const mudaram = nomesComPlanoAlterado(banco, data);
    if (mudaram.length) {
      const encontrados = await nomesJaCarimbados(data.id, mudaram);
      if (encontrados === null) {
        // FAIL-CLOSED. Sem conseguir conferir, não dá pra afirmar que o nome é
        // novo — e gravar sob dúvida é justamente o que produz dois preços
        // debaixo do mesmo rótulo, de forma irreversível. Recusar custa um
        // "tente de novo"; aceitar custa o histórico.
        return { ok: false, erro: "não deu pra conferir se o nome já tem lead — nada foi salvo" };
      }
      nomesComLead = encontrados;
    }

    const decisao = decidirSalvamento(banco, data, nomesComLead);
    if (!decisao.ok) return decisao;

    // A exposição que se GRAVA é a clampada — e é ela que volta pra tela em
    // `salvo`, logo abaixo. Ver `ResultadoSalvar`.
    const exposicao = Math.max(0, Math.min(100, Math.round(data.exposicaoPct)));
    const { error } = await db
      .from("experimentos")
      .update({
        ativo: data.ativo,
        exposicao_pct: exposicao,
        nota: data.nota,
        // As variantes que se GRAVAM são as que a decisão devolveu
        // (`decisao.variantes`, já normalizadas) — nunca `data.variantes`
        // cru. É o que faz a decisão e a gravação concordarem sempre (ver o
        // comentário de `normalizarVariante`).
        variantes: decisao.variantes,
        atualizado_em: new Date().toISOString(),
      })
      .eq("id", data.id);
    if (error) return { ok: false, erro: error.message };

    // Só invalida DEPOIS do `update` confirmado — invalidar antes reabriria
    // a janela de até 60s de config velha que a invalidação existe pra
    // fechar, se o `update` acima falhasse por qualquer motivo.
    //
    // Isto derruba o cache SÓ NESTA instância. Em produção (Vercel) o site
    // roda em várias lambdas, cada uma com sua própria cópia de
    // `lidoEm`/`snapshotDoServidor` (variável de módulo, não compartilhada)
    // — as outras instâncias continuam servindo o snapshot antigo até a
    // própria janela de 60s delas vencer. Ver o comentário de
    // `invalidarConfig` em `experimentos-config.server.ts`.
    invalidarConfig();
    // O ESTADO GRAVADO, não o rascunho que chegou. Ver `ResultadoSalvar`.
    return {
      ok: true,
      salvo: {
        id: data.id,
        ativo: data.ativo,
        exposicaoPct: exposicao,
        nota: data.nota,
        variantes: decisao.variantes,
      },
    };
  });

// ── ENCERRAR COM CAMPEÃ (15/12) ──────────────────────────────────
//
// As colunas `encerrado_em` e `campea` são lidas SÓ aqui, à parte da config
// do site (`lerConfigFresca`): se a migration ainda não rodou num banco, o
// painel perde só a área de encerrados, e o site não perde nada.

export type Encerramentos = {
  colunasExistem: boolean;
  porId: Record<string, { encerradoEm: string; campea: string }>;
};

export const carregarEncerramentos = createServerFn({ method: "POST" }).handler(
  async (): Promise<Encerramentos> => {
    const { exigirAdmin } = await import("@/lib/admin-auth.server");
    exigirAdmin();
    const { data, error } = await supabaseAdmin()
      .from("experimentos")
      .select("id, encerrado_em, campea")
      .not("encerrado_em", "is", null);
    if (error) {
      console.error("[experimentos] encerramentos não lidos:", error.message);
      return { colunasExistem: false, porId: {} };
    }
    const porId: Encerramentos["porId"] = {};
    for (const r of (data ?? []) as Array<{
      id: string;
      encerrado_em: string;
      campea: string | null;
    }>) {
      porId[r.id] = { encerradoEm: r.encerrado_em, campea: r.campea ?? "" };
    }
    return { colunasExistem: true, porId };
  },
);

export type ResultadoEncerrar =
  | { ok: true; salvo: ExperimentoConfig; encerradoEm: string; campea: string }
  | { ok: false; erro: string };

export const encerrarExperimento = createServerFn({ method: "POST" })
  .validator((data: { id: string; campea: string }) => data)
  .handler(async ({ data }): Promise<ResultadoEncerrar> => {
    const { exigirAdmin } = await import("@/lib/admin-auth.server");
    exigirAdmin();
    if (typeof data?.id !== "string" || typeof data?.campea !== "string") {
      return { ok: false, erro: "payload em formato inválido" };
    }
    const { decidirEncerramento } = await import("@/lib/encerrar-teste");
    const { invalidarConfig } = await import("@/lib/experimentos-config.server");
    const db = supabaseAdmin();
    const { data: linha, error: erroLer } = await db
      .from("experimentos")
      .select("ativo, exposicao_pct, nota, variantes")
      .eq("id", data.id)
      .maybeSingle();
    if (erroLer) return { ok: false, erro: erroLer.message };

    const decisao = decidirEncerramento(
      data.id,
      linha
        ? {
            ativo: Boolean(linha.ativo),
            exposicaoPct: Number(linha.exposicao_pct ?? 100),
            variantes: (linha.variantes ?? []) as Variante[],
          }
        : null,
      data.campea,
    );
    if (!decisao.ok) return decisao;

    const encerradoEm = new Date().toISOString();
    const { error } = await db
      .from("experimentos")
      .update({
        ativo: decisao.ativo,
        exposicao_pct: decisao.exposicaoPct,
        variantes: decisao.variantes,
        encerrado_em: encerradoEm,
        campea: data.campea,
        atualizado_em: encerradoEm,
      })
      .eq("id", data.id);
    if (error) {
      const semColuna = /encerrado_em|campea/.test(error.message);
      return {
        ok: false,
        erro: semColuna
          ? "falta rodar o SQL das colunas de encerramento (migration 20261215000004) neste banco; nada foi mudado"
          : error.message,
      };
    }
    invalidarConfig();
    return {
      ok: true,
      encerradoEm,
      campea: data.campea,
      salvo: {
        id: data.id,
        ativo: decisao.ativo,
        exposicaoPct: decisao.exposicaoPct,
        nota: String(linha?.nota ?? ""),
        variantes: decisao.variantes,
      },
    };
  });

/** Tira o cartão da área de encerrados. Não mexe em ativo, exposição nem pesos. */
export const desarquivarExperimento = createServerFn({ method: "POST" })
  .validator((data: { id: string }) => data)
  .handler(async ({ data }): Promise<{ ok: boolean; erro?: string }> => {
    const { exigirAdmin } = await import("@/lib/admin-auth.server");
    exigirAdmin();
    if (typeof data?.id !== "string") return { ok: false, erro: "payload em formato inválido" };
    const { error } = await supabaseAdmin()
      .from("experimentos")
      .update({ encerrado_em: null, campea: null })
      .eq("id", data.id);
    return error ? { ok: false, erro: error.message } : { ok: true };
  });
