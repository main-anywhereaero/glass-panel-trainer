// SPDX-License-Identifier: GPL-2.0-or-later
// On a phone or tablet the frame's knobs are too small for a finger. This shows one screen at a time, as big as it fits, and puts the
// same knobs, keys and softkeys on finger-size buttons below it. They go through the displays' own inputs, as the frame's do.
// A computer with a mouse and a wide window never sees any of this.
import type { Input, Screen, Side } from "../src/entry.ts";
import type { Show } from "./lessons.ts";

type Tab = "keys" | "fly" | "more";
type Ring = [control: string, says: string];
interface Knob { name: string; large?: Ring; small: Ring; push?: Ring; swap?: string }
/** What each ring and push does, as printed on the frame. */
export const KNOBS: Record<string, Knob> = {
  FMS: { name: "FMS", large: ["FMS_OUTER", "large"], small: ["FMS_INNER", "small"], push: ["FMS_CRSR", "CRSR"] },
  ALT: { name: "ALT", large: ["ALT_OUTER", "1,000"], small: ["ALT_INNER", "100"] },
  HDG: { name: "HDG", small: ["HEADING", "1\u00b0"], push: ["HEADING_PRESS", "sync"] },
  CRS: { name: "CRS BARO", large: ["BARO", "BARO"], small: ["CRS", "CRS"], push: ["CRS_CENTER", "center"] },
  NAV: { name: "NAV", large: ["NAV_OUTER", "MHz"], small: ["NAV_INNER", "kHz"], push: ["NAV_TOGGLE", "1-2"], swap: "NAV_FREQ_TRANSFER" },
  COM: { name: "COM", large: ["COM_OUTER", "MHz"], small: ["COM_INNER", "kHz"], push: ["COM_TOGGLE", "1-2"], swap: "COM_FREQ_TRANSFER" },
  RANGE: { name: "RANGE", small: ["RANGE", ""] },
};
/** In the airplane's order, left to right and down. */
export const KEYS: [control: string, label: string, name: string][] = [["DTO", "D\u2192", "Direct-To"], ["MENU", "MENU", "Menu"], ["FPL", "FPL", "Flight plan"], ["PROC", "PROC", "Procedures"], ["CLR", "CLR", "Clear"], ["ENT", "ENT", "Enter"]];
/** The knob a control belongs to. */
export const knobOf = (control: string) => Object.keys(KNOBS).find((k) => { const q = KNOBS[k]; return [q.large?.[0], q.small[0], q.push?.[0], q.swap].includes(control); });

const X = 187, Y = 177, W = 1024, H = 768, ZOOM = 1.6, HOLD = 420, EVERY = 65;
export interface Phone {
  /** This layout is in use. */ readonly on: boolean; readonly side: Side; readonly tab: Tab;
  show(side: Side): void; /** Brings up the button for a control and lights it. `turn`: which way. */ light(show: Show, turn?: number): void;
  /** Nothing to press for now: the words get the room. */ rest(on: boolean): void; /** The softkeys' labels, as they are now. */ paint(): void; /** As when the page opened. */ reset(): void;
}

export function phone(d: Record<Side, { c: Screen; svg: SVGSVGElement }>, hooks: { press(side: Side, i: Input): void; side(s: Side): void }): Phone {
  const $ = <T extends HTMLElement = HTMLElement>(q: string) => document.querySelector<T>(q)!, root = document.documentElement;
  const want = matchMedia("(max-width: 900px), (hover: none) and (pointer: coarse)"), frame = d.pfd.svg.getAttribute("viewBox")!;
  let on = false, side: Side = "pfd", tab: Tab = "keys", knob = "FMS", zoomed = false, x = 0, y = 0, resting = false;
  const make = (html: string, name: string, act: (e: MouseEvent) => void, className = "") => { const b = Object.assign(document.createElement("button"), { type: "button", innerHTML: html, className, onclick: act }); b.setAttribute("aria-label", name); return b; };
  const send = (control: string, value = 1) => hooks.press(side, { control, value });

  /** A tap is one click of the knob. Held down, it keeps turning, and then turns faster. */
  function ring(way: -1 | 1) {
    let timer = 0, turned = 0;
    const b = make("", "", () => { if (turned) turned = 0; else send(b.dataset.control!, way); }), stop = () => { clearTimeout(timer); timer = 0; }; b.className = "ring";
    b.addEventListener("pointerdown", (e) => {
      if (e.button) return; turned = 0; stop();
      const again = () => { if (b.disabled || !b.isConnected) return; turned++; for (let i = turned > 25 ? 3 : 1; i; i--) send(b.dataset.control!, way); timer = window.setTimeout(again, EVERY); };
      timer = window.setTimeout(again, HOLD);
    });
    for (const q of ["pointerup", "pointercancel", "pointerleave"]) b.addEventListener(q, stop);
    b.addEventListener("contextmenu", (e) => e.preventDefault()); window.addEventListener("blur", stop); return b;
  }
  const rings = { large: [ring(-1), ring(1)], small: [ring(-1), ring(1)] }, push = make("", "", () => send(KNOBS[knob].push![0]), "push"), swap = make("\u21c4", "Swap", () => send(KNOBS[knob].swap!), "swap");
  const pick = Object.entries(KNOBS).map(([id, q]) => make(q.name.replace(" ", "<br>"), `${q.name} knob`, () => choose(id)));
  const soft = Array.from({ length: 12 }, (_, i) => make("", "", () => send("SOFTKEY", i + 1)));
  const keys = KEYS.map(([control, label, name]) => { const b = make(label, name, () => { if (b.dataset.held) delete b.dataset.held; else send(control); }); b.dataset.control = control; return b; });
  // CLR held down goes back to the map, as on the frame.
  const clr = keys[4]; let clrTimer = 0;
  clr.addEventListener("pointerdown", () => { delete clr.dataset.held; clrTimer = window.setTimeout(() => { clr.dataset.held = "1"; send("CLR_HOLD"); }, 900); });
  for (const q of ["pointerup", "pointercancel", "pointerleave"]) clr.addEventListener(q, () => clearTimeout(clrTimer));
  function choose(id: string) {
    knob = id; const q = KNOBS[id]; pick.forEach((b, i) => b.setAttribute("aria-pressed", String(Object.keys(KNOBS)[i] === id)));
    for (const size of ["large", "small"] as const) rings[size].forEach((b, i) => {
      const r = q[size], way = i ? "right" : "left"; b.classList.toggle("none", !r); b.disabled = !r; if (!r) return;
      b.dataset.control = r[0]; b.innerHTML = id === "RANGE" ? i ? "Wider" : "Closer" : `${i ? "\u21bb" : "\u21ba"}<small>${r[1]}</small>`;
      b.setAttribute("aria-label", id === "RANGE" ? i ? "Map wider" : "Map closer" : `${q.name}, ${size} ring ${way}, ${r[1]}`);
    });
    push.classList.toggle("none", !q.push); push.disabled = !q.push; push.innerHTML = `PUSH<small>${q.push?.[1] ?? ""}</small>`; push.setAttribute("aria-label", `Push the ${q.name} knob, ${q.push?.[1] ?? ""}`);
    swap.classList.toggle("none", !q.swap); swap.disabled = !q.swap; swap.setAttribute("aria-label", `Swap ${q.name} frequencies`);
  }

  const sides = (["pfd", "mfd"] as const).map((s) => make(s === "pfd" ? "Left" : "Right", s === "pfd" ? "Left screen" : "Right screen", () => show(s)));
  const zoom = make("Zoom", "Zoom in on the screen", () => { zoomed = !zoomed; aim(); view(); });
  const TABS: [Tab, string, string][] = [["keys", "Knobs", "Knobs and keys"], ["fly", "Fly", "Fly the airplane"], ["more", "More", "Type it in, wind, other places, and the notices"]];
  const tabs = TABS.map(([t, label, name]) => make(label, name, () => { resting = false; open(t); }));
  const group = (className: string, ...kids: Node[]) => { const g = document.createElement("div"); g.className = className; g.append(...kids); return g; };
  $("#bar").append(group("pick", ...sides, zoom), group("pick", ...tabs));
  $("#pad").append(group("soft", ...soft), group("knobs", ...pick, swap, rings.large[0], rings.large[1], push, rings.small[0], rings.small[1]), group("keys6", ...keys));

  /** Zoomed in, start where there is something to read: an open window sits at the bottom right. */
  function aim() { const q = d[side].c, open = side === "pfd" ? q.ui.window || q.ui.fpl : q.window; x = (W - W / ZOOM) * (open ? 1 : 0.5); y = (H - H / ZOOM) * (open ? 1 : side === "pfd" ? 0.8 : 0.5); }
  function view() {
    const w = zoomed ? W / ZOOM : W, h = zoomed ? H / ZOOM : H; x = zoomed ? Math.max(0, Math.min(W - w, x)) : 0; y = zoomed ? Math.max(0, Math.min(H - h, y)) : 0;
    for (const s of ["pfd", "mfd"] as const) { d[s].svg.setAttribute("viewBox", on ? `${X + x} ${Y + y} ${w} ${h}` : frame); $(`#${s}`).classList.toggle("away", on && s !== side); }
    sides.forEach((b, i) => b.setAttribute("aria-pressed", String(side === (i ? "mfd" : "pfd")))); zoom.setAttribute("aria-pressed", String(zoomed));
  }
  // Zoomed in, a finger moves the picture.
  for (const s of ["pfd", "mfd"] as const) {
    let from: { id: number; px: number; py: number; x: number; y: number } | undefined; const svg = d[s].svg;
    svg.addEventListener("pointerdown", (e) => { if (on && zoomed) from = { id: e.pointerId, px: e.clientX, py: e.clientY, x, y }; });
    svg.addEventListener("pointermove", (e) => { if (!from || e.pointerId !== from.id) return; const k = W / ZOOM / svg.getBoundingClientRect().width; x = from.x - (e.clientX - from.px) * k; y = from.y - (e.clientY - from.py) * k; view(); });
    for (const q of ["pointerup", "pointercancel", "pointerleave"]) svg.addEventListener(q, () => { from = undefined; });
  }
  function show(s: Side) { if (s === side) return; side = s; if (zoomed) aim(); view(); paint(); hooks.side(s); }
  function open(t: Tab) { tab = t; root.dataset.tab = t; root.classList.toggle("resting", on && resting); tabs.forEach((b, i) => b.setAttribute("aria-pressed", String(TABS[i][0] === t))); paint(); }
  function paint() {
    if (!on || tab !== "keys" || resting) return;
    const now = d[side].c.softkeys() as { label: string; lit?: boolean; dim?: boolean }[];
    soft.forEach((b, i) => {
      const q = now[i] ?? { label: "" }, text = q.label.trim(); if (b.textContent !== text) { b.textContent = text; b.setAttribute("aria-label", text ? `Softkey ${i + 1}, ${text}` : `Softkey ${i + 1}, not used now`); }
      b.classList.toggle("lit", !!q.lit); b.classList.toggle("dim", !text || !!q.dim);
    });
  }
  function layout() { on = want.matches; root.classList.toggle("phone", on); zoomed = false; view(); open(tab); if (on) hooks.side(side); }
  choose("FMS"); want.addEventListener("change", layout); layout();
  return {
    get on() { return on; }, get side() { return side; }, get tab() { return tab; }, show, paint,
    rest(now) { if (resting !== now) { resting = now; open(tab); } },
    reset() { zoomed = false; resting = false; choose("FMS"); show("pfd"); view(); open("keys"); },
    light(q, turn) {
      resting = false; if (zoomed) { zoomed = false; view(); }
      if ("page" in q) { const e = $(q.page); open(e.closest(".fly") ? "fly" : "more"); e.classList.add("showthis"); e.scrollIntoView({ block: "nearest" }); return; }
      if (q.screen !== "both") show(q.screen); open("keys");
      if (q.control === "SOFTKEY") return soft[q.value! - 1].classList.add("showthis");
      const key = keys.find((b) => b.dataset.control === q.control); if (key) return key.classList.add("showthis");
      const id = knobOf(q.control); if (!id) return; choose(id);
      for (const b of [...rings.large, ...rings.small].filter((b, i) => b.dataset.control === q.control && !b.disabled && (!turn || (i % 2 ? 1 : -1) === Math.sign(turn)))) b.classList.add("showthis");
      if (KNOBS[id].push?.[0] === q.control) push.classList.add("showthis"); if (KNOBS[id].swap === q.control) swap.classList.add("showthis");
    },
  };
}
