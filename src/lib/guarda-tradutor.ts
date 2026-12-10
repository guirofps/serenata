// O TRADUTOR DO NAVEGADOR DERRUBAVA O CAIXA (10/12/2026).
//
// O Google Tradutor do Chrome troca cada nó de texto da página por
// `<font><font>texto</font></font>`. O React não sabe disso: quando a tela
// muda (o botão de pagar vira "Abriendo el pago…" e a folha do caixa entra),
// ele tenta tirar o nó de texto ORIGINAL de dentro do botão, e o navegador
// recusa com `NotFoundError: Failed to execute 'removeChild' on 'Node'`. O erro
// sobe até o `ErrorComponent` da raiz ("This page didn't load"), e o "Try
// again" remonta a mesma tela, que quebra de novo no próximo toque em pagar.
//
// Medido na Ballad (05-10/12): quem chegava pelo link do e-mail (`/retomar`)
// e tocava em pagar via a página "recarregar" (é o `ErrorComponent` remontando
// a raiz: `page_view` com `is_landing` e o do roteador no mesmo milissegundo)
// em 60% dos toques, contra 3% de quem entrou pelo `/es`. O `/retomar` e a
// home `/` nascem com `<html lang="en-US">` e texto em inglês ("opening your
// lyrics…"), então o Chrome de quem fala espanhol liga a tradução ali; o
// funil segue pelo roteador do cliente (`/es/criar`) sem recarregar, e a
// tradução continua ligada na aba, mexendo no texto em espanhol. Reproduzido
// no build de produção trocando os textos como o tradutor faz.
//
// A saída: quando o nó já não está onde o React acha que está, fazer o que
// ele queria sem quebrar. `removeChild` de um nó que saiu do lugar: tira de
// onde ele estiver (ou nada, se já está fora). `insertBefore` com referência
// que saiu do lugar: põe no fim do mesmo pai, em vez de não pôr (a folha do
// caixa sumiria). Fora desse caso, o comportamento é o do navegador, intacto.

type NoLike = { parentNode: NoLike | null };
type ProtoLike = {
  removeChild: (this: NoLike, filho: NoLike) => NoLike;
  insertBefore: (this: NoLike, novo: NoLike, referencia: NoLike | null) => NoLike;
};

const MARCA = "__mpGuardaTradutor";

/**
 * Remenda `removeChild` e `insertBefore` do protótipo dado (no navegador,
 * `Node.prototype`). Uma vez só por protótipo. `aoDesviar` é chamado quando o
 * desvio acontece de fato (pra medir). Devolve `true` se remendou agora.
 */
export function protegerContraTradutor(
  proto: ProtoLike,
  aoDesviar?: (operacao: "removeChild" | "insertBefore") => void,
): boolean {
  const marcado = proto as ProtoLike & { [MARCA]?: boolean };
  if (marcado[MARCA]) return false;
  marcado[MARCA] = true;

  const remover = proto.removeChild;
  proto.removeChild = function (this: NoLike, filho: NoLike) {
    if (filho && filho.parentNode !== this) {
      aoDesviar?.("removeChild");
      return filho.parentNode ? remover.call(filho.parentNode, filho) : filho;
    }
    return remover.call(this, filho);
  };

  const inserir = proto.insertBefore;
  proto.insertBefore = function (this: NoLike, novo: NoLike, referencia: NoLike | null) {
    if (referencia && referencia.parentNode !== this) {
      aoDesviar?.("insertBefore");
      return inserir.call(this, novo, null);
    }
    return inserir.call(this, novo, referencia);
  };
  return true;
}
