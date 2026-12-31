// SPDX-License-Identifier: GPL-2.0-or-later
// Local preview only: serves this folder on this computer and strips the types from src/*.ts on the way out. No dependencies.
// Only this computer can open it, unless it is started with --phone: then any device on the same Wi-Fi can, until it is stopped.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import { networkInterfaces } from "node:os";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("..", import.meta.url)), phone = process.argv.includes("--phone"), port = Number(process.env.PORT ?? (phone ? 3072 : 3071));
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".ts": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".ttf": "font/ttf", ".txt": "text/plain; charset=utf-8", ".md": "text/plain; charset=utf-8" };
const open = /^\/(web|src|data|vendor\/webglass)\/|^\/(LICENSE|LICENSING\.md)$/;
createServer(async (req, res) => {
  try {
    const path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname));
    if (path === "/") return res.writeHead(302, { location: "/web/" }).end();
    if (!open.test(path)) throw 0;
    const file = join(root, path.endsWith("/") ? path + "index.html" : path);
    let body = await readFile(file);
    if (file.endsWith(".ts")) body = stripTypeScriptTypes(body.toString());
    res.writeHead(200, { "content-type": types[extname(file)] ?? "text/plain", "cache-control": "no-store" }).end(body);
  } catch { res.writeHead(404).end("Not found"); }
}).listen(port, phone ? "0.0.0.0" : "127.0.0.1", () => {
  if (!phone) return console.log(`http://localhost:${port}/web/`);
  const mine = Object.values(networkInterfaces()).flat().filter((n) => n.family === "IPv4" && !n.internal && /^(192\.168|10|172\.(1[6-9]|2\d|3[01]))\./.test(n.address));
  console.log(["On a phone on the same Wi-Fi, open:", ...mine.map((n) => `  http://${n.address}:${port}/web/`), "Anyone on this Wi-Fi can open it until you press Control-C here."].join("\n"));
});
