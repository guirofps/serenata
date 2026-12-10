import { describe, expect, it, vi } from "vitest";
import { protegerContraTradutor } from "./guarda-tradutor";

// Um DOM de mentira, só com o que a guarda usa: pai e filhos.
type No = { nome: string; parentNode: No | null; filhos: No[] };
function no(nome: string): No {
  return { nome, parentNode: null, filhos: [] };
}
function proto() {
  return {
    removeChild(this: No, filho: No) {
      const i = this.filhos.indexOf(filho);
      if (i < 0) throw new Error("NotFoundError: removeChild");
      this.filhos.splice(i, 1);
      filho.parentNode = null;
      return filho;
    },
    insertBefore(this: No, novo: No, ref: No | null) {
      if (ref && !this.filhos.includes(ref)) throw new Error("NotFoundError: insertBefore");
      const i = ref ? this.filhos.indexOf(ref) : this.filhos.length;
      this.filhos.splice(i, 0, novo);
      novo.parentNode = this;
      return novo;
    },
  };
}
function filhoDe(pai: No, filho: No) {
  pai.filhos.push(filho);
  filho.parentNode = pai;
}

describe("protegerContraTradutor", () => {
  it("o tradutor trocou o texto por <font>: remover o texto antigo não quebra", () => {
    const p = proto();
    const aviso = vi.fn();
    protegerContraTradutor(p as never, aviso);
    const botao = no("button");
    const texto = no("#text");
    const font = no("font");
    filhoDe(botao, font); // o tradutor tirou o texto e pôs o <font> no lugar
    expect(() => p.removeChild.call(botao, texto)).not.toThrow();
    expect(aviso).toHaveBeenCalledWith("removeChild");
    expect(botao.filhos).toEqual([font]);
  });

  it("o nó foi parar em outro pai: tira de lá", () => {
    const p = proto();
    protegerContraTradutor(p as never);
    const a = no("a");
    const b = no("b");
    const x = no("x");
    filhoDe(b, x);
    p.removeChild.call(a, x);
    expect(b.filhos).toEqual([]);
    expect(x.parentNode).toBeNull();
  });

  it("referência fora do lugar: insere no fim em vez de quebrar ou sumir", () => {
    const p = proto();
    const aviso = vi.fn();
    protegerContraTradutor(p as never, aviso);
    const div = no("div");
    const irmao = no("button");
    filhoDe(div, irmao);
    const folha = no("folha");
    p.insertBefore.call(div, folha, no("#text-que-saiu"));
    expect(div.filhos).toEqual([irmao, folha]);
    expect(aviso).toHaveBeenCalledWith("insertBefore");
  });

  it("caminho normal fica igual e sem aviso", () => {
    const p = proto();
    const aviso = vi.fn();
    protegerContraTradutor(p as never, aviso);
    const div = no("div");
    const a = no("a");
    const b = no("b");
    filhoDe(div, a);
    p.insertBefore.call(div, b, a);
    expect(div.filhos).toEqual([b, a]);
    p.removeChild.call(div, a);
    expect(div.filhos).toEqual([b]);
    expect(aviso).not.toHaveBeenCalled();
  });

  it("remenda uma vez só", () => {
    const p = proto();
    expect(protegerContraTradutor(p as never)).toBe(true);
    const r = p.removeChild;
    expect(protegerContraTradutor(p as never)).toBe(false);
    expect(p.removeChild).toBe(r);
  });
});
