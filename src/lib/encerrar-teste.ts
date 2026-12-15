// ENCERRAR UM TESTE A/B ESCOLHENDO A CAMPEÃ (15/12, pedido do Ralph).
//
// Como cada desfecho fica no ar, pela regra que esta operação já usa (CLAUDE.md,
// "Zerado pelo PESO, não pelo ativo"):
//
// - Campeã é o CONTROLE (a primeira versão): desliga pelo `ativo`. Sem
//   experimento ligado o <html> não recebe carimbo e todo mundo vê o controle,
//   inclusive quem tinha sido sorteado pro braço que perdeu.
// - Campeã é OUTRA versão: o teste fica LIGADO, com 100% das visitas e peso só
//   na campeã. Desligar publicaria o controle pra todo mundo (foi o que pôs o
//   braço errado no ar em 10/08). Quem já tinha sido sorteado pra uma versão
//   que perdeu continua nela até trocar de aparelho: a cauda seca sozinha.
//
// O arquivo (`encerrado_em`, `campea`) só decide onde o cartão aparece no
// painel; quem decide o que o site mostra são `ativo`, exposição e pesos.

import type { Variante } from "@/lib/experimentos";
import { EXP_PRECO, planoCompleto } from "@/lib/preco";

export type EstadoParaEncerrar = {
  ativo: boolean;
  exposicaoPct: number;
  variantes: Variante[];
} | null;

export type DecisaoEncerramento =
  | { ok: true; ativo: boolean; exposicaoPct: number; variantes: Variante[] }
  | { ok: false; erro: string };

export function decidirEncerramento(
  id: string,
  banco: EstadoParaEncerrar,
  campea: string,
): DecisaoEncerramento {
  if (!banco) return { ok: false, erro: "experimento não existe" };
  const variantes = banco.variantes ?? [];
  const i = variantes.findIndex((v) => v.nome === campea);
  if (i === -1) return { ok: false, erro: `a versão ${campea} não existe neste teste` };

  if (i === 0) {
    return { ok: true, ativo: false, exposicaoPct: banco.exposicaoPct, variantes };
  }

  const campeaV = variantes[i];
  if (id === EXP_PRECO && !(planoCompleto(campeaV.plano) && campeaV.plano.valor > 0)) {
    return { ok: false, erro: `a versão ${campea} está sem preço ou link válido` };
  }
  return {
    ok: true,
    ativo: true,
    exposicaoPct: 100,
    variantes: variantes.map((v, j) => ({ ...v, peso: j === i ? 1 : 0 })),
  };
}

export { controlePromovido } from "@/lib/controle-promovido";
