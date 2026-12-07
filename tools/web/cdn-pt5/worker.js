const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
  "Access-Control-Allow-Headers": "Range, Content-Type, If-Range",
  "Access-Control-Expose-Headers": "Accept-Ranges, Content-Length, Content-Range, ETag, Last-Modified",
  "Access-Control-Max-Age": "86400",
  "Cross-Origin-Resource-Policy": "cross-origin"
};

const FILE_LIST_PATH = "/.cdn/file-list/GTA-San-Andreas";
const FILE_LIST_ASSET = "/__meta/gta-san-andreas-file-list.json";
const WASM_PATH = "/GTA-San-Andreas/pkg/sa_game_bg.wasm";
const WASM_PARTS = [
  "/GTA-San-Andreas/pkg/sa_game_bg.wasm.part00",
  "/GTA-San-Andreas/pkg/sa_game_bg.wasm.part01"
];
const WASM_SIZE = 32315172;

function withCors(response, overrides = {}) {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(CORS_HEADERS)) headers.set(name, value);
  for (const [name, value] of Object.entries(overrides)) headers.set(name, value);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

async function serveLocalWasm(request, env) {
  const headers = new Headers({
    ...CORS_HEADERS,
    "Content-Type": "application/wasm",
    "Content-Length": String(WASM_SIZE),
    "Cache-Control": "public, max-age=31536000, immutable"
  });

  // Preserve the existing asset worker's behavior: deliver the complete WASM
  // stream, even when a browser sends a Range header.
  if (request.method === "HEAD") return new Response(null, { status: 200, headers });

  const responses = [];
  for (const path of WASM_PARTS) {
    const partUrl = new URL(path, request.url);
    const response = await env.ASSETS.fetch(new Request(partUrl, { method: "GET" }));
    if (!response.ok || !response.body) {
      return new Response("A local San Andreas WASM part is missing: " + path, {
        status: 502,
        headers: { ...CORS_HEADERS, "Cache-Control": "no-store" }
      });
    }
    responses.push(response);
  }

  const body = new ReadableStream({
    async start(controller) {
      try {
        for (const response of responses) {
          const reader = response.body.getReader();
          while (true) {
            const item = await reader.read();
            if (item.done) break;
            controller.enqueue(item.value);
          }
          reader.releaseLock();
        }
        controller.close();
      } catch (error) {
        controller.error(error);
      }
    },
    async cancel(reason) {
      await Promise.all(responses.map(response => response.body?.cancel(reason).catch(() => {})));
    }
  });

  return new Response(body, { status: 200, headers });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method not allowed", {
        status: 405,
        headers: { ...CORS_HEADERS, "Allow": "GET, HEAD, OPTIONS" }
      });
    }

    if (url.pathname === FILE_LIST_PATH) {
      const localListUrl = new URL(FILE_LIST_ASSET, url.origin);
      const response = await env.ASSETS.fetch(new Request(localListUrl, { method: request.method }));
      return withCors(response, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "public, max-age=300"
      });
    }

    if (url.pathname === WASM_PATH) {
      return serveLocalWasm(request, env);
    }

    // ASSETS is this Worker's own static asset bundle. There are no service
    // bindings, external origins, GitHub requests, or fallbacks in this Worker.
    return withCors(await env.ASSETS.fetch(request));
  }
};
