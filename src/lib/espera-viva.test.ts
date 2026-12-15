import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { EXPERIMENTOS } from "./experimentos";
import {
  ESPERA_TIPICA_S,
  EXP_ESPERA_VIVA,
  ETAPAS,
  TETO_DA_BARRA,
  entraNaEsperaViva,
  esperaVivaLigada,
  etapaDaEspera,
  etapasDa,
  legendaDoVideo,
  progressoDaEspera,
  rotulosDaEspera,
  tituloDaEspera,
} from "./espera-viva";

describe("quem entra no teste espera_viva", () => {
  it("o funil pt da Serenata e os dois funis da Ballad (en e es)", () => {
    expect(entraNaEsperaViva("pt", false)).toBe(true);
    expect(entraNaEsperaViva("es", false)).toBe(false);
    expect(entraNaEsperaViva("en", false)).toBe(false);
    expect(entraNaEsperaViva("pt", true)).toBe(false);
    expect(entraNaEsperaViva("en", true)).toBe(true);
    expect(entraNaEsperaViva("es", true)).toBe(true);
  });

  it("só o B liga, pela inicial, e nunca fora de quem entra", () => {
    expect(esperaVivaLigada("B", "pt", false)).toBe(true);
    expect(esperaVivaLigada("B2", "pt", false)).toBe(true);
    expect(esperaVivaLigada(" b ", "pt", false)).toBe(true);
    expect(esperaVivaLigada("A", "pt", false)).toBe(false);
    expect(esperaVivaLigada("fora", "pt", false)).toBe(false);
    expect(esperaVivaLigada(null, "pt", false)).toBe(false);
    expect(esperaVivaLigada(undefined, "pt", false)).toBe(false);
    expect(esperaVivaLigada("B", "es", false)).toBe(false);
    expect(esperaVivaLigada("B", "pt", true)).toBe(false);
    expect(esperaVivaLigada("B", "en", true)).toBe(true);
    expect(esperaVivaLigada("B", "es", true)).toBe(true);
    expect(esperaVivaLigada("A", "en", true)).toBe(false);
  });
});

describe("a barra da espera é honesta", () => {
  it("começa vazia e só anda pra frente", () => {
    expect(progressoDaEspera(0)).toBe(0);
    let antes = -1;
    for (let s = 0; s <= 600; s += 0.5) {
      const p = progressoDaEspera(s);
      expect(p).toBeGreaterThanOrEqual(antes);
      antes = p;
    }
  });

  it("nunca chega perto do fim sem a resposta: para no teto, bem abaixo de 99%", () => {
    expect(TETO_DA_BARRA).toBeLessThanOrEqual(0.9);
    for (const s of [30, 60, 127, 240, 600, 3600]) {
      expect(progressoDaEspera(s)).toBeLessThanOrEqual(TETO_DA_BARRA);
    }
  });

  it("no tempo típico está no meio do caminho, não quase pronta", () => {
    const p = progressoDaEspera(ESPERA_TIPICA_S);
    expect(p).toBeGreaterThan(0.4);
    expect(p).toBeLessThan(0.75);
  });

  it("tempo inválido vira barra vazia, não NaN", () => {
    expect(progressoDaEspera(-5)).toBe(0);
    expect(progressoDaEspera(Number.NaN)).toBe(0);
  });
});

describe("as frases da espera mudam com o tempo", () => {
  it("seguem a ordem, sem voltar, e a primeira é a da leitura", () => {
    expect(etapaDaEspera(0)).toBe(0);
    expect(ETAPAS[0].texto).toMatch(/hist[óo]ria/i);
    let antes = 0;
    for (let s = 0; s <= 600; s += 1) {
      const e = etapaDaEspera(s);
      expect(e).toBeGreaterThanOrEqual(antes);
      expect(e).toBeLessThan(ETAPAS.length);
      antes = e;
    }
    expect(etapaDaEspera(600)).toBe(ETAPAS.length - 1);
    expect(etapaDaEspera(-1)).toBe(0);
  });

  it("a última só aparece depois do tempo típico e diz a verdade: está demorando", () => {
    const ultima = ETAPAS[ETAPAS.length - 1];
    expect(ultima.desde).toBeGreaterThan(ESPERA_TIPICA_S);
    expect(ultima.texto).toMatch(/demorando/i);
  });

  it("nenhuma frase inventa número, prazo ou depoimento", () => {
    for (const e of ETAPAS) {
      expect(e.texto).not.toMatch(/\d/);
      expect(e.texto).not.toMatch(/—/);
      expect(e.texto).not.toMatch(/segundo|minuto|%/i);
    }
  });
});

describe("os textos do braço B", () => {
  it("usam o nome quando existe e caem num texto neutro sem ele", () => {
    expect(tituloDaEspera("Ana")).toContain("Ana");
    expect(tituloDaEspera("  ")).not.toMatch(/\s{2}|undefined|null/);
    expect(tituloDaEspera(undefined)).toBeTruthy();
    expect(legendaDoVideo()).toMatch(/rea[çc][õo]es/i);
    for (const t of [tituloDaEspera("Ana"), tituloDaEspera(undefined), legendaDoVideo()]) {
      expect(t).not.toMatch(/—/);
    }
  });
});

describe("os textos em inglês e espanhol (Ballad)", () => {
  it("cada idioma tem as mesmas etapas, nos mesmos segundos", () => {
    for (const loc of ["en", "es"] as const) {
      const et = etapasDa(loc);
      expect(et.map((e) => e.desde)).toEqual(ETAPAS.map((e) => e.desde));
      expect(et[0].texto).toMatch(/story|historia/i);
      expect(et[et.length - 1].texto).toMatch(/longer|más de lo normal/i);
      for (const e of et) {
        expect(e.texto).not.toMatch(/\d|—|second|minute|segundo|minuto|%/i);
      }
    }
  });

  it("título, legenda e rótulos no idioma, com o nome", () => {
    expect(tituloDaEspera("Ana", "en")).toBe("While Ana's lyrics are being written");
    expect(tituloDaEspera(undefined, "en")).toBe("While your lyrics are being written");
    expect(tituloDaEspera("Ana", "es")).toBe("Mientras se escribe la letra para Ana");
    expect(legendaDoVideo("en")).toMatch(/reactions/i);
    expect(legendaDoVideo("es")).toMatch(/reacciones/i);
    expect(rotulosDaEspera("es").caminhos).toEqual(["Primer camino", "Segundo camino"]);
    expect(rotulosDaEspera("en").caminhos).toEqual(["First option", "Second option"]);
  });
});

describe("o registro do teste", () => {
  it("existe no código, desligado, A:B 1:1", () => {
    const e = EXPERIMENTOS.find((x) => x.id === EXP_ESPERA_VIVA);
    expect(e).toBeDefined();
    expect(e?.ativo).toBe(false);
    expect(e?.variantes).toEqual(["A", "B"]);
    expect(e?.peso).toEqual([1, 1]);
  });

  it("a migration nasce desligada, A:B 1:1, com a leitura na nota", () => {
    const sql = readFileSync("supabase/migrations/20261215000002_experimento_espera_viva.sql", "utf8");
    expect(sql).toMatch(/'espera_viva',\s*false/);
    expect(sql).toContain('[{"nome":"A","peso":1},{"nome":"B","peso":1}]');
    expect(sql).toContain("coautoria_refroes");
    expect(sql).toContain("coautoria_pedida");
    expect(sql).toContain("espera_viva_exposto");
    expect(sql).toContain("on conflict (id) do nothing");
  });
});
