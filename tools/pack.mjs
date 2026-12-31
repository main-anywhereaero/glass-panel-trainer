// SPDX-License-Identifier: GPL-2.0-or-later
// Packs the whole trainer into one page that needs nothing else: no server, no network. No dependencies.
//   npm run pack              dist/glass-trainer-staff-test.html, marked as a test copy, for people inside the company
//   npm run pack -- --release dist/glass-trainer.html, for students. Refuses unless this exact code is public and the FAA data is current
// What it changes on the way in: types are stripped from the .ts files, each import gets a name in place of a path, and
// the displays' font is put in the page instead of linked. Everything else, comments and notices included, stays readable.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { dirname, join, posix } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url)), REPO = "main-anywhereaero/glass-panel-trainer", ENTRY = "web/app.ts";
const read = (p) => readFileSync(join(root, p), "utf8"), run = (cmd, ...a) => execFileSync(cmd, a, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const html = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** Swaps in text that must be there exactly once, so a changed page stops the build instead of slipping through. */
function swap(text, from, to) { const n = text.split(from).length - 1; if (n !== 1) throw Error(`Expected once, found ${n} times: ${from}`); return text.replace(from, () => to); }

const FONT = 'new URL("../src/fonts/SairaSemiCondensed-Medium.ttf", import.meta.url).href';
/** The page's code: every file app.ts reaches, by name. */
export function modules() {
  const out = new Map(), todo = [ENTRY];
  while (todo.length) {
    const path = todo.pop(); if (out.has(path)) continue;
    let code = read(path); if (path.endsWith(".ts")) code = stripTypeScriptTypes(code);
    if (path.endsWith("webglass/dist/display.js")) code = swap(code, FONT, JSON.stringify(`data:font/ttf;base64,${readFileSync(join(root, "vendor/webglass/src/fonts/SairaSemiCondensed-Medium.ttf")).toString("base64")}`));
    code = code.replace(/\b(from|import)(\s*\(?\s*)(["'])(\.{1,2}\/[^"'\n]+)\3/g, (_, word, gap, q, to) => { const name = posix.join(dirname(path), to); todo.push(name); return `${word}${gap}${q}glass/${name}${q}`; });
    if (/import\.meta/.test(code)) throw Error(`${path} asks where it is, which a packed page cannot answer`);
    if (/<\/?script/i.test(code)) throw Error(`${path} holds a script tag, which would end the page early`);
    out.set(path, code);
  }
  return out;
}

/** The finished page. `v`: version, commit, date, and whether students may have it. */
export function pack(v) {
  const code = modules(), source = `https://github.com/${REPO}/tree/${v.commit}`;
  const data = [...new Set([...read("web/starts.ts").matchAll(/data: "(\w+)"/g)].map((m) => m[1]))]; if (!data.length) throw Error("No FAA data named in web/starts.ts");
  const about = `<p id="version">Glass panel trainer ${html(v.version)}, ${html(v.date)}. ${v.release ? `<a href="${source}" target="_blank" rel="noopener">Source code for this version</a>.` : `<strong>Staff test copy.</strong> Not for students: its source code is not public yet. Built from ${html(v.commit.slice(0, 8))}${v.changed ? " with changes not saved yet" : ""}.`}</p>`;
  const texts = [["GNU GPL version 2", "LICENSE"], ["WebGlass notice", "vendor/webglass/NOTICE.md"], ["Screen font license", "vendor/webglass/src/fonts/OFL.txt"]].map(([t, p]) => `<details><summary>${t}</summary><pre class="license">${html(read(p))}</pre></details>`).join("\n    ");
  let page = read("web/index.html");
  page = swap(page, "<!-- SPDX-License-Identifier: GPL-2.0-or-later -->", `<!-- SPDX-License-Identifier: GPL-2.0-or-later
  Glass panel trainer ${v.version}, commit ${v.commit}, ${v.date}. Copyright 2026 Anywhere Aero. Displays: WebGlass, copyright 2026 Christopher DeFoe,
  ported from FlightGear's FG1000, copyright 2018 Stuart Buchanan. Free software with NO WARRANTY; the license is at the bottom of the page.
  Packed from the source by tools/pack.mjs: types stripped, imports renamed, font put in the page (vendor/webglass/dist/display.js), nothing else changed.
  ${v.release ? `Source: ${source}` : "STAFF TEST COPY. Not for students."} -->`);
  if (!v.release) page = swap(page, "<title>Glass panel trainer</title>", "<title>Glass panel trainer (staff test copy)</title>");
  page = swap(page, '<link rel="stylesheet" href="style.css">', `<style>\n${read("web/style.css")}</style>`);
  page = swap(page, '<a href="/LICENSE">GNU GPL v2 or later</a>', "GNU GPL v2 or later"); page = swap(page, '(<a href="/vendor/webglass/src/fonts/OFL.txt">OFL 1.1</a>)', "(OFL 1.1)");
  page = swap(page, "  </footer>", `    ${about}\n    ${texts}\n  </footer>`);
  const parts = [...data.map((d) => `<script type="application/json" id="data-${d}">${read(`data/${d}.json`).trim().replace(/</g, "\\u003c")}</script>`), ...[...code].map(([p, c]) => `<script type="text/plain" data-file="${p}">\n${c}</script>`)];
  // Each file becomes a module in the browser, under its own name; the names are how they find each other.
  const boot = `<script>
{ const files = document.querySelectorAll("script[data-file]"), map = document.createElement("script"), go = document.createElement("script"), imports = {};
  for (const f of files) imports["glass/" + f.dataset.file] = URL.createObjectURL(new Blob([f.textContent], { type: "text/javascript" }));
  map.type = "importmap"; map.textContent = JSON.stringify({ imports }); go.type = "module"; go.textContent = 'import "glass/${ENTRY}";'; document.body.append(map, go); }
</script>`;
  return swap(page, '<script type="module" src="app.ts"></script>', `${parts.join("\n")}\n${boot}`);
}

/** Why students may not have this copy yet. Empty when they may. */
export function blocked({ changed, visibility, pushed, expires, today }) {
  return [changed && "There are changes that are not saved in git.", visibility !== "PUBLIC" && "The source code is not public. The license needs it to be, from the first day a student opens the trainer.",
    !pushed && "This exact version is not in the public repository yet.", expires < today && `The FAA data expired ${expires}.`].filter(Boolean);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const release = process.argv.includes("--release"), commit = run("git", "rev-parse", "HEAD"), changed = run("git", "status", "--porcelain") !== "";
  if (release) {
    let visibility = "unknown", pushed = false;
    try { visibility = JSON.parse(run("gh", "repo", "view", REPO, "--json", "visibility")).visibility; pushed = JSON.parse(run("gh", "api", `repos/${REPO}/commits/${commit}`)).sha === commit; } catch { /* stays blocked */ }
    const expires = ["fresno", "norfolk"].map((d) => JSON.parse(read(`data/${d}.json`)).expires).sort()[0], why = blocked({ changed, visibility, pushed, expires, today: new Date().toISOString().slice(0, 10) });
    if (why.length) { console.error(["No student copy was made:", ...why.map((w) => `- ${w}`)].join("\n")); process.exit(1); }
  }
  const page = pack({ version: JSON.parse(read("package.json")).version, commit, changed, release, date: run("git", "log", "-1", "--format=%cs") }), out = `dist/glass-trainer${release ? "" : "-staff-test"}.html`;
  mkdirSync(join(root, "dist"), { recursive: true }); writeFileSync(join(root, out), page); console.log(`${out}  ${(Buffer.byteLength(page) / 1e6).toFixed(1)} MB${release ? "" : "  staff test copy, not for students"}`);
}
