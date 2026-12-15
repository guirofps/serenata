import { describe, expect, it } from "vitest";
import { letraParaIA, letraParaPessoa, rotuloSecao } from "./secoes-letra";

const ORIGINAL = `[Short Intro - máx 8s]
Barbara, essa é pra você

[Verse 1]
Eu podia escrever sobre o começo

[Chorus]
Barbara, eu quero te dizer de novo

[Verse 2]
Tem coisa que você faz

[Bridge]
E se um dia

[Chorus]
Barbara, eu quero te dizer de novo

[Outro]
Fica comigo`;

describe("rotuloSecao", () => {
  it("traduz as seções pro português", () => {
    expect(rotuloSecao("[Short Intro - máx 8s]", "pt")).toBe("Introdução");
    expect(rotuloSecao("[Verse 2]", "pt")).toBe("Estrofe 2");
    expect(rotuloSecao("[Chorus]", "pt")).toBe("Refrão");
    expect(rotuloSecao("[Pre-Chorus]", "pt")).toBe("Pré-refrão");
    expect(rotuloSecao("[Final Chorus]", "pt")).toBe("Refrão final");
    expect(rotuloSecao("[Bridge]", "pt")).toBe("Ponte");
    expect(rotuloSecao("[Outro]", "pt")).toBe("Final");
  });

  it("traduz pro espanhol e limpa o inglês", () => {
    expect(rotuloSecao("[Verse 1]", "es")).toBe("Estrofa 1");
    expect(rotuloSecao("[Chorus]", "es")).toBe("Coro");
    expect(rotuloSecao("[Short Intro - max 8s]", "en")).toBe("Intro");
    expect(rotuloSecao("[Verse 1]", "en")).toBe("Verse 1");
  });

  it("seção desconhecida sai sem a instrução depois do hífen", () => {
    expect(rotuloSecao("[Rap - rápido]", "pt")).toBe("Rap");
  });
});

describe("letraParaPessoa / letraParaIA", () => {
  it("só troca as linhas de seção, o resto fica igual", () => {
    const tela = letraParaPessoa(ORIGINAL, "pt");
    expect(tela).toContain("[Introdução]\nBarbara, essa é pra você");
    expect(tela).toContain("[Estrofe 1]");
    expect(tela).toContain("[Refrão]");
    expect(tela).not.toMatch(/Verse|Chorus|Bridge|Outro|Short Intro/);
  });

  it("volta exatamente ao original, com a instrução da intro", () => {
    expect(letraParaIA(letraParaPessoa(ORIGINAL, "pt"), ORIGINAL, "pt")).toBe(ORIGINAL);
    expect(letraParaIA(letraParaPessoa(ORIGINAL, "es"), ORIGINAL, "es")).toBe(ORIGINAL);
  });

  it("mantém a edição da pessoa e devolve as seções em inglês", () => {
    const editada = letraParaPessoa(ORIGINAL, "pt").replace("Fica comigo", "Fica comigo pra sempre");
    const ia = letraParaIA(editada, ORIGINAL, "pt");
    expect(ia).toContain("[Outro]\nFica comigo pra sempre");
    expect(ia).toContain("[Short Intro - máx 8s]");
  });

  it("seção que a pessoa acrescentou também volta pro inglês", () => {
    const editada = `${letraParaPessoa(ORIGINAL, "pt")}\n\n[Estrofe 3]\nMais um verso\n\n[Refrão final]\nÚltimo`;
    const ia = letraParaIA(editada, ORIGINAL, "pt");
    expect(ia).toContain("[Verse 3]\nMais um verso");
    expect(ia).toContain("[Final Chorus]\nÚltimo");
  });

  it("colchete que não é seção conhecida fica como a pessoa escreveu", () => {
    const ia = letraParaIA("[Assobio]\nfiu fiu", "", "pt");
    expect(ia).toBe("[Assobio]\nfiu fiu");
  });
});
