import { describe, expect, it } from "vitest";
import { MERCADOS, usdDe, valorNaMoeda, valorPagoConfere } from "./mercados";
import { VIDEO_AGORA_USD_CENTAVOS } from "./video-agora";

// O vídeo a US$ 9 do teste `video_agora` na Ballad (15/12): preço de loja em
// cada país, abaixo do vídeo de sempre, e o caixa aceita o que cobrou.
describe("vídeo a US$ 9 em cada país", () => {
  const esperado: Record<string, number> = {
    US: 900,
    MX: 9900,
    ES: 900,
    CO: 1990000,
    CL: 4990,
    PE: 1900,
    AR: 749000,
  };

  it("sai no preço de loja escolhido, abaixo do vídeo de sempre", () => {
    for (const [pais, local] of Object.entries(esperado)) {
      const m = MERCADOS[pais as keyof typeof MERCADOS];
      expect(valorNaMoeda(m, VIDEO_AGORA_USD_CENTAVOS), pais).toBe(local);
      expect(local, pais).toBeLessThan(valorNaMoeda(m, 1200));
    }
  });

  it("o webhook aceita o valor cobrado contra o dólar que o pedido grava", () => {
    for (const pais of Object.keys(esperado)) {
      const m = MERCADOS[pais as keyof typeof MERCADOS];
      const local = valorNaMoeda(m, VIDEO_AGORA_USD_CENTAVOS);
      expect(valorPagoConfere(m.moeda, local, usdDe(m, local)), pais).toBe(true);
    }
  });
});
