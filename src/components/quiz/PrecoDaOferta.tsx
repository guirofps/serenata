import { useEffect } from "react";
import { Variante } from "@/components/Variante";
import type { Locale } from "@/lib/i18n";
import type { Cupom } from "@/lib/cupom";
import { EXP_PRECO, planoCobravelDe, planoControle, variantesComPlano } from "@/lib/preco";
import { ehBallad } from "@/lib/marca-identidade";
import { MERCADOS_LOCAIS, textoNaMoeda, textoUsdComPorcento } from "@/lib/mercados";
import { bracoLocalDaTela, idDoTesteLocal, paisEmTesteDePreco, textosPorBracoNaTela } from "@/lib/preco-local-tela";
import { paisAtual } from "@/lib/mercado-es";
import { trackEventOnce } from "@/lib/track";

/**
 * Um preço em dólar, com a versão de cada mercado local ao lado (peso
 * mexicano, euro, peso colombiano, peso chileno, sol).
 *
 * Só na Ballad, a única que cobra em moeda local (`mercados.ts`). Todas as
 * moedas vão no HTML e o `data-pais` do `<html>` escolhe qual aparece
 * (`cssPrecoPorPais`), pelo mesmo motivo das variantes de preço: nada
 * renderiza de novo e o número não pisca. `como` monta a frase em volta ("a
 * partir de …") em todas as moedas.
 *
 * POR QUE AINDA UM SPAN POR MOEDA, com o servidor já sabendo o país (29/10):
 * o `data-pais` é a ÚNICA coisa que decide o preço na tela, carimbado pelo
 * servidor ou, sem ele, pela rede do navegador (`pais-acesso.ts`). Desenhar um
 * preço só exigiria que o país do desenho e o do `<html>` nunca discordassem,
 * e no dia em que discordarem a tela mostraria um número e o caixa outro.
 * Com todos no HTML, o que aparece é sempre o do carimbo, que é o do caixa.
 *
 * TESTE DE PREÇO DO PAÍS (`preco_co`, 12/11; `preco-local.ts`): na moeda de um
 * país em teste, o span da moeda leva um span por BRAÇO, e o CSS dos
 * experimentos esconde os que não foram sorteados, pelo mesmo motivo. Só
 * acontece quando a linha do teste existe na config e o preço muda com o braço
 * (`textosPorBraco`); fora disso o HTML é o de antes, byte a byte.
 *
 * `semTeste` é pro PÓS-COMPRA: o editor abre por link em qualquer aparelho, e
 * o carimbo daquele navegador não é o braço de quem comprou.
 */
export function NaMoeda({
  texto,
  como = (t) => t,
  semTeste = false,
  porcento,
}: {
  texto: string;
  como?: (preco: string) => string;
  semTeste?: boolean;
  /** A roleta (11/12): o preço com este % a menos, na conta do caixa (`comPorcento`). Só na Ballad. */
  porcento?: number;
}) {
  if (!ehBallad()) return <>{como(texto)}</>;
  const locais = MERCADOS_LOCAIS.map((m) => ({
    moeda: m.moeda,
    texto: textoNaMoeda(m, texto, null, porcento),
    porBraco: semTeste ? null : textosPorBracoNaTela(m, texto, porcento),
  })).filter((x): x is { moeda: typeof x.moeda; texto: string; porBraco: typeof x.porBraco } => !!x.texto);
  const emDolar = textoUsdComPorcento(texto, porcento);
  if (!locais.length) return <>{como(emDolar)}</>;
  return (
    <>
      <span className="preco-usd">{como(emDolar)}</span>
      {locais.map((x) => (
        <span key={x.moeda} className={`preco-${x.moeda}`}>
          {x.porBraco
            ? x.porBraco.bracos.map((b) => (
                <span key={b.nome} data-v={`${x.porBraco?.id}:${b.nome}`}>
                  {como(b.texto)}
                </span>
              ))
            : como(x.texto)}
        </span>
      ))}
    </>
  );
}

/**
 * QUEM VIU O PREÇO num país com teste de preço ligado (`preco_co`, 12/11): o
 * denominador da leitura. Uma vez por sessão, na primeira tela do funil que
 * mostra o preço (revelação ou oferta). O lead não guarda país, por isso um
 * evento próprio, com o braço JÁ pela regra do cobrável (o que a pessoa viu).
 * Não desenha nada: mora fora dos `<Variante>`, que renderizam todos os braços.
 */
function ExpostoAoPrecoLocal() {
  useEffect(() => {
    if (!ehBallad() || !paisEmTesteDePreco()) return;
    const id = idDoTesteLocal();
    if (!id) return;
    void trackEventOnce(`${id}_exposto`, "v1", { braco: bracoLocalDaTela(), pais: paisAtual() });
  }, []);
  return null;
}

// O NÚMERO NA TELA, no formato que sobrevive ao servidor.
//
// `/criar?step=oferta` é uma URL renderizada no servidor — reload, botão
// voltar e o link do e-mail de recuperação caem direto nela. O servidor não
// sabe qual preço esta pessoa tirou no sorteio, porque o sorteio mora no
// navegador dela. Então as DUAS versões vêm no HTML e o CSS esconde a
// perdedora antes do primeiro pixel (ver `experimentos.ts`).
//
// A alternativa — ler a variante e renderizar um só — mostraria o preço do
// controle por um instante e trocaria na frente da pessoa, no exato momento
// em que ela está decidindo gastar. Preço que pisca é preço em que não se
// confia.
//
// Com o experimento desligado, o CSS deixa só o controle visível: esta tela
// volta a ser a de sempre sem nenhuma mudança aqui.
//
// O NÚMERO É O COBRÁVEL (16/10), nunca o do braço cru. Braço zerado pelo peso
// (D R$ 29, E R$ 54,90, B/C) continua grudado no navegador de quem foi
// sorteado em agosto, e o servidor cobra esses como o controle
// (`braco-cobravel.ts`). Com `planoDe` a tela mostrava R$ 29 e a folha cobrava
// R$ 38 (cara de isca e troca), ou mostrava R$ 54,90 e cobrava R$ 38 (venda
// perdida no preço que converte pela metade). O público dos remarketings é
// justamente essa visita antiga.

export function PrecoDaOferta({
  locale,
  hojePor,
  descontado,
  porcento,
}: {
  locale: Locale;
  /** "hoje por" / "hoy por" — a ponte entre o riscado e o preço. */
  hojePor: string;
  /** O cupom da recuperação, quando é MESMO o dela. Ver `TelaOferta`. */
  descontado: Cupom | null;
  /** A roleta aplicada na Ballad: o riscado vira o preço cheio do braço dela. */
  porcento?: number;
}) {
  // COM CUPOM NÃO HÁ TESTE.
  //
  // O e-mail de recuperação prometeu um número exato ("de R$ 38 por R$ 28") e
  // o cupom da Perfect Pay só existe no produto do controle. Quem chega por
  // esse caminho é tirado do sorteio em `varianteDePreco`, e a tela tem que
  // contar a mesma história: um preço só, o que o e-mail prometeu.
  if (descontado) {
    return (
      <>
        <ExpostoAoPrecoLocal />
        <p className="text-sm text-muted-foreground">
          {/* No português a âncora é o preço REAL da pessoa (o braço dela), o
              mesmo que o cupom descontou. No espanhol, o de sempre. */}
          {/* `NaMoeda` também aqui (29/10): fora da Ballad ele devolve o texto
              puro, e na Ballad o riscado e o preço saem na moeda do país. */}
          <span className="line-through">
            <NaMoeda texto={locale === "pt" ? descontado.de : planoControle(locale).texto} />
          </span>{" "}
          {hojePor}
        </p>
        <p className="font-display text-5xl font-semibold tracking-tight"><NaMoeda texto={descontado.por} /></p>
      </>
    );
  }

  return (
    <>
      <ExpostoAoPrecoLocal />
      {variantesComPlano(locale).map((v) => {
        const plano = planoCobravelDe(locale, v);
        return (
          <Variante key={v} exp={EXP_PRECO} v={v}>
            <p className="text-sm text-muted-foreground">
              <span className="line-through"><NaMoeda texto={porcento ? plano.texto : plano.ancora} /></span> {hojePor}
            </p>
            <p className="font-display text-5xl font-semibold tracking-tight"><NaMoeda texto={plano.texto} porcento={porcento} /></p>
          </Variante>
        );
      })}
    </>
  );
}

/**
 * O mesmo preço na barra fixa do rodapé.
 *
 * Existe separado porque a barra é um `<p>` só, e `<Variante>` renderiza um
 * `<div>` — enfiar div dentro de p é HTML inválido e o navegador reescreve a
 * árvore, o que quebra a hidratação justamente na barra que tem o botão de
 * comprar. Então o `<p>` vai DENTRO da variante, um por preço.
 */
export function PrecoCurto({
  locale,
  descontado,
  className,
  porcento,
}: {
  locale: Locale;
  descontado: Cupom | null;
  porcento?: number;
  className: string;
}) {
  if (descontado) {
    return <p className={className}><NaMoeda texto={descontado.por} /></p>;
  }
  return (
    <>
      {variantesComPlano(locale).map((v) => (
        <Variante key={v} exp={EXP_PRECO} v={v}>
          <p className={className}><NaMoeda texto={planoCobravelDe(locale, v).texto} porcento={porcento} /></p>
        </Variante>
      ))}
    </>
  );
}

/**
 * "A partir de R$ 38", na revelação — o primeiro preço que a pessoa lê.
 *
 * Aparece logo depois dela ouvir o trecho cantado, que é o pico emocional do
 * funil e, por isso mesmo, o pior lugar possível pra um número que não seja o
 * que ela vai pagar. Varia junto com a oferta, pela mesma máquina.
 */
export function APartirDe({
  locale,
  frase,
  className,
}: {
  locale: Locale;
  /** `T.aPartirDe`, que recebe o preço já formatado. */
  frase: (preco: string) => string;
  className: string;
}) {
  return (
    <>
      <ExpostoAoPrecoLocal />
      {variantesComPlano(locale).map((v) => (
        <Variante key={v} exp={EXP_PRECO} v={v}>
          <p className={className}><NaMoeda texto={planoCobravelDe(locale, v).texto} como={frase} /></p>
        </Variante>
      ))}
    </>
  );
}
