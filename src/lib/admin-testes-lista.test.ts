import { describe, expect, it } from "vitest";
import { listaDeTestes } from "./admin-testes-lista";

const t = (id: string, ativo: boolean) => ({ id, ativo });
// A ordem do catálogo no código é a ordem em que os testes nasceram.
const catalogo = ["fluxo", "preco", "roleta_checkout", "quiz_toque", "video_agora"];

describe("listaDeTestes", () => {
  const config = [
    t("fluxo", true),
    t("preco", false),
    t("bump_quadro", true), // linha antiga do banco, fora do catálogo
    t("quiz_toque", true),
    t("video_agora", false),
    t("roleta_checkout", true),
  ];

  it("só ativos, do mais novo pro mais antigo; fora do catálogo vai pro fim", () => {
    expect(listaDeTestes(config, catalogo, "ativos", new Set()).map((e) => e.id)).toEqual([
      "quiz_toque",
      "roleta_checkout",
      "fluxo",
      "bump_quadro",
    ]);
  });

  it("todos, na mesma ordem", () => {
    expect(listaDeTestes(config, catalogo, "todos", new Set()).map((e) => e.id)).toEqual([
      "video_agora",
      "quiz_toque",
      "roleta_checkout",
      "preco",
      "fluxo",
      "bump_quadro",
    ]);
  });

  it("encerrado sai dos ativos (mesmo com a campeã no ar) e vai pros encerrados", () => {
    const enc = new Set(["roleta_checkout", "preco"]);
    expect(listaDeTestes(config, catalogo, "ativos", enc).map((e) => e.id)).toEqual([
      "quiz_toque",
      "fluxo",
      "bump_quadro",
    ]);
    expect(listaDeTestes(config, catalogo, "encerrados", enc).map((e) => e.id)).toEqual([
      "roleta_checkout",
      "preco",
    ]);
  });

  it("não mexe na lista recebida", () => {
    const copia = [...config];
    listaDeTestes(config, catalogo, "todos", new Set());
    expect(config).toEqual(copia);
  });
});
