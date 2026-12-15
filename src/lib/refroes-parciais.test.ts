import { describe, expect, it } from "vitest";
import { refroesParciais } from "./letra-claude";

// O QUE ESTE TESTE SEGURA (15/12, teste `espera_viva`)
//
// No braço B a espera mostra os dois refrões NASCENDO. Cada pedaço que chega
// do modelo é JSON quebrado no meio do array `refroes`; a leitura tem que
// devolver só o texto já escrito de cada refrão, sem aspas, vírgulas nem
// escapadas cruas, e nunca inventar um refrão que não começou.
// "\\n" no código é UMA barra seguida de n: a quebra de linha dentro do JSON.
describe("refroesParciais", () => {
  it("vazio enquanto o array não começou", () => {
    expect(refroesParciais("")).toEqual([]);
    expect(refroesParciais('{"titulo": "Vira')).toEqual([]);
    expect(refroesParciais('{"titulo": "Viradinho", "estilo_suno": "sertanejo", "refroes": [')).toEqual([]);
  });

  it("lê o primeiro refrão com a string ainda aberta, com a quebra de linha desfeita", () => {
    expect(refroesParciais('{"titulo": "X", "refroes": ["Você chegou\\ndevagar')).toEqual(["Você chegou\ndevagar"]);
  });

  it("não devolve escapada cortada no fim do pedaço", () => {
    expect(refroesParciais('{"refroes": ["Você chegou\\')).toEqual(["Você chegou"]);
  });

  it("lê o segundo refrão quando ele começa", () => {
    const bruto = '{"refroes": ["Linha um\\nLinha dois", "Outra lin';
    expect(refroesParciais(bruto)).toEqual(["Linha um\nLinha dois", "Outra lin"]);
  });

  it("aspas escapadas dentro do refrão não fecham a string", () => {
    expect(refroesParciais('{"refroes": ["Ela disse \\"fica\\" e eu fiquei", "B')).toEqual([
      'Ela disse "fica" e eu fiquei',
      "B",
    ]);
  });

  it("com o array fechado devolve os dois e ignora o que vem depois", () => {
    const bruto = '{"titulo":"T","refroes":["um","dois"],"estilo_suno":"pagode, \\"voz\\""}';
    expect(refroesParciais(bruto)).toEqual(["um", "dois"]);
  });

  it("aceita o array antes do título e espaços entre os itens", () => {
    expect(refroesParciais('{"refroes" : [ "a" ,\n "b')).toEqual(["a", "b"]);
  });

  it("nunca passa de dois", () => {
    expect(refroesParciais('{"refroes":["a","b","c"]}')).toEqual(["a", "b"]);
  });
});
