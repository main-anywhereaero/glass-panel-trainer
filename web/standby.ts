// SPDX-License-Identifier: GPL-2.0-or-later
// The three standby instruments and gear lights under the screens, as in our Tecnams. Our own drawing; the airspeed marks are
// the AFM's at 1,230 kg. Standby instruments in the airplane read a little differently from the PFD; these read the same.
import { pitchOf, SPEEDS, type Aircraft } from "../src/aircraft.ts";
import { clamp } from "../src/geo.ts";
const D = Math.PI / 180, pt = (r: number, a: number) => `${(100 + r * Math.sin(a * D)).toFixed(1)} ${(100 - r * Math.cos(a * D)).toFixed(1)}`;
const FACE = `<circle cx="100" cy="100" r="96" fill="#111314" stroke="#050606" stroke-width="7"/><circle cx="100" cy="100" r="91" fill="none" stroke="#3c4146" stroke-width="1.5"/>`;
const T = `font-family="'Helvetica Neue',Arial,sans-serif" fill="#f2f4f5" text-anchor="middle"`;
/** 40 kt at the top right, 180 kt nearly back round to the top. */
const kt = (v: number) => 30 + (clamp(v, 30, 180) - 40) * 2.15;
const arc = (r: number, a: number, b: number, color: string, w: number) => `<path d="M${pt(r, kt(a))}A${r} ${r} 0 ${kt(b) - kt(a) > 180 ? 1 : 0} 1 ${pt(r, kt(b))}" fill="none" stroke="${color}" stroke-width="${w}"/>`;
const needle = (a: number, r: number, w: number) => `<path d="M${pt(18, a + 180)}L${pt(w, a - 90)}L${pt(r, a)}L${pt(w, a + 90)}Z" fill="#fff"/>`;

function airspeed(): string {
  let s = FACE + arc(84, SPEEDS.green[0], SPEEDS.green[1], "#27b04a", 6) + arc(84, SPEEDS.vno, SPEEDS.vne, "#f0c419", 6) + arc(77, SPEEDS.white[0], SPEEDS.white[1], "#fff", 4);
  for (const [v, c] of [[SPEEDS.vmc, "#e5322d"], [SPEEDS.vyse, "#3f8cff"], [SPEEDS.vne, "#e5322d"]] as const) s += `<path d="M${pt(72, kt(v))}L${pt(90, kt(v))}" stroke="${c}" stroke-width="4"/>`;
  for (let v = 40; v <= 180; v += 10) { s += `<path d="M${pt(v % 20 ? 80 : 74, kt(v))}L${pt(88, kt(v))}" stroke="#fff" stroke-width="2"/>`; if (v % 20 === 0) { const [x, y] = pt(58, kt(v)).split(" "); s += `<text x="${x}" y="${Number(y) + 6}" ${T} font-size="17">${v}</text>`; } }
  return s + `<text x="100" y="138" ${T} font-size="12">KNOTS</text><g data-n="ias"></g><circle cx="100" cy="100" r="8" fill="#2b2f33"/>`;
}
function altimeter(): string {
  let s = FACE;
  for (let i = 0; i < 50; i++) s += `<path d="M${pt(i % 5 ? 82 : 75, i * 7.2)}L${pt(88, i * 7.2)}" stroke="#fff" stroke-width="${i % 5 ? 1 : 2.4}"/>`;
  for (let i = 0; i < 10; i++) { const [x, y] = pt(62, i * 36).split(" "); s += `<text x="${x}" y="${Number(y) + 7}" ${T} font-size="19">${i}</text>`; }
  return s + `<text x="100" y="70" ${T} font-size="12">ALT</text><rect x="118" y="90" width="42" height="19" fill="#000" stroke="#555"/><text data-n="baro" x="139" y="104.5" ${T} font-size="13"></text><g data-n="alt"></g><circle cx="100" cy="100" r="8" fill="#2b2f33"/>`;
}
const attitude = (id: string) => `${FACE}<clipPath id="${id}"><circle cx="100" cy="100" r="76"/></clipPath><g clip-path="url(#${id})"><g data-n="ball"><rect x="-100" y="-200" width="400" height="300" fill="#2f86d6"/><rect x="-100" y="100" width="400" height="300" fill="#7a4a22"/><path d="M-100 100H300" stroke="#fff" stroke-width="2.5"/>` +
  [-20, -10, 10, 20].map((p) => `<path d="M${Math.abs(p) === 20 ? 72 : 80} ${100 - p * 2.4}H${Math.abs(p) === 20 ? 128 : 120}" stroke="#fff" stroke-width="2"/>`).join("") +
  `</g></g><path d="M52 100h28l8 9M148 100h-28l-8 9" fill="none" stroke="#ff9d1e" stroke-width="5"/><circle cx="100" cy="100" r="3.5" fill="#ff9d1e"/><path d="M100 26l-6 11h12z" fill="#fff"/>`;

export function standby(root: HTMLElement) {
  const dial = (name: string, art: string) => `<svg viewBox="0 0 200 200" role="img" aria-label="${name}">${art}</svg>`;
  root.innerHTML = dial("Standby airspeed", airspeed()) + dial("Standby attitude", attitude("gt-att")) + dial("Standby altimeter", altimeter()) +
    `<div id="gearlights"><i></i><i></i><i></i><span></span></div>`;
  const q = (n: string) => root.querySelector(`[data-n=${n}]`)!, lights = [...root.querySelectorAll("#gearlights i")], label = root.querySelector("#gearlights span")!;
  return (a: Aircraft, baro: number, alt: number) => {
    q("ias").innerHTML = needle(kt(a.ias), 78, 5);
    q("alt").innerHTML = needle(alt / 10000 * 360 % 360, 46, 8) + needle(alt % 1000 * 0.36, 80, 4.5);
    q("baro").textContent = baro.toFixed(2);
    q("ball").setAttribute("transform", `rotate(${-a.bank} 100 100) translate(0 ${clamp(pitchOf(a), -25, 25) * 2.4})`);
    for (const l of lights) l.className = a.gearDown ? "on" : "";
    const words = a.gearDown ? "Gear down, three green" : "Gear up, no lights"; if (label.textContent !== words) label.textContent = words;
  };
}
