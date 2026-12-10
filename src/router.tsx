import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import { protegerContraTradutor } from "@/lib/guarda-tradutor";
import { trackEvent } from "@/lib/track";

export const getRouter = () => {
  // ANTES da hidratação: o tradutor do Chrome derrubava o caixa (ver
  // `guarda-tradutor.ts`). O evento sai uma vez por página, pra medir.
  if (typeof window !== "undefined" && typeof Node !== "undefined") {
    let contou = false;
    protegerContraTradutor(Node.prototype as never, (operacao) => {
      if (contou) return;
      contou = true;
      void trackEvent("tradutor_desviado", { operacao, lang: document.documentElement.lang });
    });
  }

  const queryClient = new QueryClient();

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    defaultPreloadStaleTime: 0,
  });

  return router;
};
