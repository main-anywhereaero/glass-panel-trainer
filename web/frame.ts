// SPDX-License-Identifier: GPL-2.0-or-later
// Our own drawing of the display frame and the strip. No maker's logo, artwork or name. Controls sit where they are in the
// airplane, so a student reaches for the right place. Coordinates are the displays' own: the screen is 1024x768 at (187, 177).
import type { Box } from "../src/strip.ts";

const FONT = `font-family="'Helvetica Neue',Arial,sans-serif"`, INK = "#dfe3e6";
const text = (x: number, y: number, s: string, size = 13, extra = "") => `<text x="${x}" y="${y}" text-anchor="middle" ${FONT} font-size="${size}" font-weight="600" letter-spacing=".4" fill="${INK}" ${extra}>${s}</text>`;
const knob = (x: number, y: number, r: number, inner = 0) =>
  `<circle cx="${x}" cy="${y + 3}" r="${r + 3}" fill="#000" opacity=".45"/><circle cx="${x}" cy="${y}" r="${r}" fill="url(#gt-knob)" stroke="#0a0b0c" stroke-width="1.5"/>` +
  `<circle cx="${x}" cy="${y}" r="${r - 2.5}" fill="none" stroke="#6d747a" stroke-width="3" stroke-dasharray="1.6 3.1" opacity=".55"/>` +
  (inner ? `<circle cx="${x}" cy="${y + 2}" r="${inner + 2}" fill="#000" opacity=".4"/><circle cx="${x}" cy="${y}" r="${inner}" fill="url(#gt-knob2)" stroke="#0a0b0c"/>` : "") +
  `<circle cx="${x}" cy="${y}" r="${(inner || r) * 0.5}" fill="#202427" opacity=".55"/>`;
const key = (x: number, y: number, label: string, w = 48, h = 32) =>
  `<rect x="${x - w / 2}" y="${y - h / 2 + 2}" width="${w}" height="${h}" rx="6" fill="#000" opacity=".5"/><rect x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx="6" fill="url(#gt-key)" stroke="#0b0c0d"/>` + label;
const swap = (x: number, y: number) => key(x, y, `<path d="M${x - 14} ${y}l7 -5v10zM${x + 14} ${y}l-7 -5v10zM${x - 8} ${y}h16" fill="${INK}" stroke="${INK}" stroke-width="2"/>`, 44, 28);
const word = (x: number, y: number, s: string) => key(x, y, text(x, y + 4.5, s, 13));
const tri = (x: number, y: number, dir: number) => `<path d="M7 0L-5 -6V6Z" transform="translate(${x} ${y}) rotate(${dir})" fill="${INK}"/>`;

/** x and y below are in button coordinates; the group moves them onto the drawing. */
function controls(): string {
  const L = 90, R = 1315, soft = [205, 290, 375, 460, 545, 630, 715, 800, 885, 970, 1055, 1145].map((x) => x + 30);
  return [
    text(L - 2, 34, "NAV VOL", 11), knob(88, 68, 19), text(56, 112, "PUSH", 9), text(56, 123, "ID", 9), swap(125, 120), text(L, 158, "NAV", 15), knob(L, 209, 32, 19), text(L, 264, "PUSH 1-2", 9.5),
    text(L, 326, "HDG", 15), knob(L, 375, 27), text(L, 424, "PUSH HDG SYNC", 9.5), text(L, 788, "ALT", 15), knob(L, 840, 32, 19),
    text(R, 34, "COM VOL", 11), knob(R, 68, 19), text(1346, 112, "PUSH", 9), text(1346, 123, "SQ", 9), swap(1275, 120), text(R, 158, "COM", 15), knob(R, 208, 32, 19), text(R, 263, "PUSH 1-2", 9.5),
    text(R, 319, "CRS / BARO", 13), knob(R, 371, 32, 19), text(R, 425, "PUSH CRS CTR", 9.5),
    text(1314, 455, "RANGE", 14), knob(1314, 526, 23), tri(1314, 480, -90), tri(1314, 572, 90), tri(1271, 526, 180), tri(1357, 526, 0), text(1274, 510, "&#8722;", 20), text(1358, 510, "+", 20), text(1314, 598, "PUSH PAN", 9.5),
    key(1280, 640, `<path d="M1268 640h22M1283 632l9 8l-9 8" fill="none" stroke="${INK}" stroke-width="2.4"/><text x="1277" y="645" ${FONT} font-size="15" font-weight="700" text-anchor="middle" fill="${INK}">D</text>`),
    word(1352, 640, "MENU"), word(1280, 690, "FPL"), word(1352, 690, "PROC"), word(1280, 740, "CLR"), word(1352, 740, "ENT"), text(1280, 768, "HOLD: MAP", 8.5),
    text(R, 790, "FMS", 15), knob(R, 840, 32, 19), text(R, 897, "PUSH CRSR", 9.5),
    ...soft.map((x) => key(x, 853, `<path d="M${x} 846l8 12h-16z" fill="${INK}"/>`, 56, 30)),
  ].join("");
}
/** Take out the art that came with the displays and put ours behind the screen. The buttons' own click areas stay. */
export function frame(svg: SVGSVGElement, name: string) {
  const screen = svg.querySelector(".webglass-screen")!;
  while (svg.firstElementChild && svg.firstElementChild !== screen && svg.firstElementChild.tagName !== "style") svg.firstElementChild.remove();
  const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
  g.innerHTML = `<defs><linearGradient id="gt-body" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2c3033"/><stop offset=".5" stop-color="#1f2325"/><stop offset="1" stop-color="#181b1d"/></linearGradient>
    <linearGradient id="gt-key" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4a5055"/><stop offset="1" stop-color="#2b2f33"/></linearGradient>
    <radialGradient id="gt-knob" cx=".4" cy=".3"><stop offset="0" stop-color="#5b6167"/><stop offset="1" stop-color="#23272a"/></radialGradient>
    <radialGradient id="gt-knob2" cx=".4" cy=".3"><stop offset="0" stop-color="#868d93"/><stop offset="1" stop-color="#3a3f43"/></radialGradient></defs>
    <rect x="3" y="134" width="1403" height="914" rx="20" fill="url(#gt-body)" stroke="#050606" stroke-width="3"/><rect x="7" y="138" width="1395" height="906" rx="17" fill="none" stroke="#4a5054" stroke-width="1"/>
    <rect x="175" y="165" width="1048" height="792" rx="8" fill="#0a0b0c"/><g transform="translate(1 132)">${controls()}</g>`;
  g.setAttribute("aria-hidden", "true");
  svg.prepend(g); svg.setAttribute("aria-label", name);
}

const CYAN = "#00e5ff";
/** The strip, in the 150 px at the left of the MFD's screen. */
export function drawStrip(g: Element, boxes: Box[]) {
  let y = 64, out = `<rect x="0" y="56" width="150" height="687" fill="#000"/><path d="M149 56V743" stroke="#8b9094" stroke-width="2"/>`;
  for (const b of boxes) {
    const h = b.lines.length * 18.5 + 17;
    out += `<rect x="4" y="${y + 6}" width="141" height="${h}" rx="7" fill="none" stroke="#8b9094" stroke-width="1.3"/><rect x="13" y="${y - 2}" width="${b.title.length * 8.6 + 8}" height="16" fill="#000"/><text x="17" y="${y + 11}" font-size="15" fill="#fff">${b.title}</text>`;
    b.lines.forEach((l, i) => {
      const ty = y + 30 + i * 18.5, v = (l.value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;");
      out += l.label ? `<text x="44" y="${ty}" font-size="15" fill="#fff" text-anchor="end">${l.label}</text><text x="50" y="${ty}" font-size="16.5" fill="${CYAN}">${v}</text>`
        : `<text x="75" y="${ty}" font-size="${l.white ? 15 : v.length > 12 ? 14 : 16.5}" fill="${l.white ? "#fff" : CYAN}" text-anchor="middle">${v}</text>`;
    });
    y += h + 12;
  }
  if (g.innerHTML !== out && (g as any).last !== out) { g.innerHTML = out; (g as any).last = out; }
}
