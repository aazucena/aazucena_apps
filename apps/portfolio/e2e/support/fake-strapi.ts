import { createServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * A tiny fake Strapi for E2E. `GET /api/<path>` serves
 * `fixtures/strapi/<path with "/" as "__">.json` (query string ignored).
 * Unknown paths answer 404 and log one `fake-strapi: miss` line, so the app's
 * fallbacks still work and every miss is visible.
 */
const PORT = Number(process.env.FAKE_STRAPI_PORT ?? 1339);
const FIXTURES = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "fixtures",
  "strapi",
);

const JSON_HEADERS = { "content-type": "application/json" };

const server = createServer((req, res) => {
  const url = new URL(req.url ?? "/", `http://127.0.0.1:${PORT}`);

  if (url.pathname === "/__health") {
    res.writeHead(200, JSON_HEADERS).end('{"ok":true}');
    return;
  }

  if (req.method === "GET" && url.pathname.startsWith("/api/")) {
    const path = url.pathname.slice("/api/".length).replace(/\/+$/, "");
    const file = join(FIXTURES, `${path.replaceAll("/", "__")}.json`);
    // Reject anything that could leave the fixtures folder.
    if (!path.includes("..") && existsSync(file)) {
      res.writeHead(200, JSON_HEADERS).end(readFileSync(file));
      return;
    }
    console.log(`fake-strapi: miss /api/${path}`);
  }

  res.writeHead(404, JSON_HEADERS).end('{"data":null,"error":{"status":404}}');
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`fake-strapi: listening on ${PORT}`);
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
