// Runs the website on this computer:  node tools/dev.js
// Add --wifi to let a phone on the same Wi-Fi scan the tags.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { networkInterfaces } from "node:os";
import { extname, join, normalize } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Readable } from "node:stream";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const port = Number(process.env.PORT ?? 8790);
const wifi = process.argv.includes("--wifi");
const address = Object.values(networkInterfaces()).flat().find((n) => n.family === "IPv4" && !n.internal)?.address;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".m4a": "audio/mp4", ".jpg": "image/jpeg", ".webmanifest": "application/json" };
process.loadEnvFile(join(root, ".env"));

// Stands in for Cloudflare's database. It lives in memory, so it is empty after each restart.
const sqlite = new DatabaseSync(":memory:");
const prepare = (sql, values = []) => ({
  bind: (...given) => prepare(sql, given),
  all: async () => ({ results: sqlite.prepare(sql).all(...values) }),
  run: async () => sqlite.prepare(sql).run(...values),
});
const DB = { prepare, batch: async (all) => { for (const one of all) await one.run(); } };

async function answer(request, path) {
  if (path === "/api/address") return Response.json({ address: wifi && address ? `http://${address}:${port}` : "" });
  const name = path.match(/^\/api\/([a-z]+)$/)?.[1];
  if (name) {
    if (request.method !== "POST") return new Response("Use POST", { status: 405 });
    const started = Date.now();
    const module = await import(`../functions/api/${name}.js`);
    const response = await module.onRequestPost({ request, env: { ...process.env, LOCAL: "yes", DB } });
    console.log(`${name} ${response.status} ${Date.now() - started} ms`);
    return response;
  }
  const file = normalize(path === "/" ? "/index.html" : extname(path) ? path : `${path}.html`);
  return new Response(await readFile(join(root, "site", file)), {
    headers: { "Content-Type": `${TYPES[extname(file)] ?? "application/octet-stream"}; charset=utf-8`, "Cache-Control": "no-store" },
  });
}

createServer(async (incoming, outgoing) => {
  const url = new URL(incoming.url, `http://localhost:${port}`);
  const hasBody = incoming.method === "POST";
  const request = new Request(url, {
    method: incoming.method,
    headers: { "Content-Type": incoming.headers["content-type"] ?? "" },
    ...(hasBody ? { body: Readable.toWeb(incoming), duplex: "half" } : {}),
  });
  const response = await answer(request, url.pathname).catch((error) => {
    if (!["ENOENT", "ERR_MODULE_NOT_FOUND"].includes(error.code)) console.error(error);
    return new Response("Not found", { status: 404 });
  });
  outgoing.writeHead(response.status, Object.fromEntries(response.headers));
  outgoing.end(Buffer.from(await response.arrayBuffer()));
}).listen(port, wifi ? "0.0.0.0" : "127.0.0.1", () => {
  console.log(`Open http://localhost:${port}`);
  if (wifi) console.log(`Phones on this Wi-Fi use http://${address}:${port}`);
});
