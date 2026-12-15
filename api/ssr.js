// Glue Vercel -> TanStack Start: converte a req Node em Request web, delega ao
// server buildado e devolve a Response. Importa de dist/, então fica fora do
// type-check (é o único .js do backend, de propósito).
import server from "../dist/server/server.js";

export default async function handler(req, res) {
  const protocol = req.headers["x-forwarded-proto"] ?? "https";
  const host = req.headers["x-forwarded-host"] ?? req.headers.host;
  const url = `${protocol}://${host}${req.url}`;

  const headers = new Headers();
  for (const [key, val] of Object.entries(req.headers)) {
    if (val == null) continue;
    for (const v of Array.isArray(val) ? val : [val]) headers.append(key, v);
  }

  const hasBody = req.method !== "GET" && req.method !== "HEAD";
  let body;
  if (hasBody) {
    body = await new Promise((resolve, reject) => {
      const chunks = [];
      req.on("data", (c) => chunks.push(Buffer.from(c)));
      req.on("end", () => resolve(Buffer.concat(chunks)));
      req.on("error", reject);
    });
  }

  const webReq = new Request(url, {
    method: req.method ?? "GET",
    headers,
    body: body?.length ? body : undefined,
  });

  const webRes = await server.fetch(webReq);

  res.statusCode = webRes.status;
  webRes.headers.forEach((val, key) => res.setHeader(key, val));

  // ── STREAMING PASSA EM PEDAÇOS (15/12) ─────────────────────────
  // Até aqui TODA resposta era lida inteira (`arrayBuffer`) antes de sair. Pras
  // páginas não faz diferença, mas a letra e os refrões "ao vivo" vêm em
  // pedaços (`application/x-ndjson`) e chegavam ao navegador de uma vez só, no
  // fim: 16s de tela parada e a letra inteira de uma vez (medido no site
  // publicado). Só o que é stream passa pedaço a pedaço; o resto continua
  // exatamente como era, de propósito (este arquivo serve as DUAS marcas).
  const tipo = webRes.headers.get("content-type") ?? "";
  if (webRes.body && /ndjson|event-stream/i.test(tipo)) {
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();
    const leitor = webRes.body.getReader();
    try {
      for (;;) {
        const { done, value } = await leitor.read();
        if (done) break;
        res.write(Buffer.from(value));
      }
    } finally {
      res.end();
    }
    return;
  }

  res.end(Buffer.from(await webRes.arrayBuffer()));
}
