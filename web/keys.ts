// SPDX-License-Identifier: GPL-2.0-or-later
// The computer keyboard and the "Type it in" boxes. They work all the time, next to the knobs and buttons; there is no mode to switch.
import { busy, keyFor, patchFor, press, type, typed, type Field, type Screen, type Side } from "../src/entry.ts";

const $ = <T extends HTMLElement = HTMLElement>(q: string) => document.querySelector<T>(q)!;
const MAC = /Mac|iPhone|iPad/.test(navigator.platform), ALT = MAC ? "Option" : "Alt";
const HELP: [string, string][] = [
  ["Letters, numbers, Backspace", "Spell a fix or airport in Direct-To, the flight plan or procedures"], ["Enter", "ENT"], ["Esc", "CLR"],
  ["Left and right arrows", "FMS knob, large ring"], ["Up and down arrows", "FMS knob, small ring. In the flight plan, up and down a line"],
  [`${ALT} + D, F, P, M`, "Direct-To, FPL, PROC, MENU"], [`${ALT} + C`, "Push the FMS knob (cursor)"], [`${ALT} + 1 to 9, 0, - and =`, "The twelve softkeys, left to right"],
  ["+ and -", "Map closer, map wider"], ["[ and ]", "Send keys to the left or right screen. Clicking a screen does the same"],
];
export interface Hooks { change(patch: object): void; after(): void; tell(text: string): void; /** The keys now go to this screen. */ side?(s: Side): void; state(): { headingBug: number; selectedAlt: number | null; course: number; baro: number; radios: any } }

export function keys(d: Record<Side, Screen>, hooks: Hooks) {
  let side: Side = "mfd";
  const other = (s: Side): Side => s === "pfd" ? "mfd" : "pfd", name = (s: Side) => s === "pfd" ? "left" : "right";
  const use = (s: Side) => { side = s; for (const q of ["pfd", "mfd"]) $(`#${q}`).classList.toggle("keys", q === s); $("#side").textContent = name(s); refresh(); hooks.side?.(s); };
  /** The screen that can take it: the one in use, or the other when only that one has something open. */
  const pick = () => { if (!busy(d[side], side) && busy(d[other(side)], other(side))) use(other(side)); return d[side]; };
  const letter = (ch: string) => {
    if (type(pick(), side, ch)) return true;
    hooks.tell(busy(d[side], side) ? `The ${name(side)} screen is not asking for a name here. Use the arrow keys and Enter.` : `Nothing is open to type into. Press Direct-To (${ALT} + D) or FPL (${ALT} + F) first.`);
    return false;
  };
  const field = (e: EventTarget | null) => e instanceof HTMLElement && e.matches("input,select,textarea,summary,a");

  // Before the displays hear it: they have a smaller set of keys of their own.
  window.addEventListener("keydown", (e) => {
    if (field(e.target) || e.target instanceof HTMLButtonElement && (e.key === "Enter" || e.key === " ")) return;
    const q = keyFor(e); if (!q) return;
    const onScreen = e.target instanceof SVGElement;
    if ("input" in q && e.key.startsWith("Arrow") && !onScreen && !busy(d.pfd, "pfd") && !busy(d.mfd, "mfd")) return;   // let the page scroll
    e.preventDefault(); e.stopPropagation(); if (e.target instanceof HTMLButtonElement) e.target.blur();   // the next Enter is ENT, not the button
    if ("side" in q) use(q.side); else if ("char" in q) letter(q.char);
    else press(e.altKey || q.input.control === "RANGE" ? d[side] : pick(), side, q.input, e.key.startsWith("Arrow"));
    hooks.after();
  }, true);
  for (const s of ["pfd", "mfd"] as const) $(`#${s}`).addEventListener("pointerdown", () => use(s), true);

  const boxes = [...document.querySelectorAll<HTMLInputElement>("[data-type]")];
  const shown = (f: Field): string => {
    const s = hooks.state(), sel = d[side].ui.sel;
    return f === "heading" || f === "course" ? String(Math.round(f === "heading" ? s.headingBug : s.course) || 360).padStart(3, "0") : f === "altitude" ? s.selectedAlt === null ? "" : String(s.selectedAlt)
      : f === "altimeter" ? s.baro.toFixed(2) : s.radios[`${f}${sel[f]}`].standby.toFixed(f === "com" ? 3 : 2);
  };
  function refresh() {
    for (const b of boxes) if (b !== document.activeElement) { const v = shown(b.dataset.type as Field); if (b.value !== v) b.value = v; }
    for (const f of ["com", "nav"] as const) { const t = `${f.toUpperCase()}${d[side].ui.sel[f]} standby`; if ($(`#${f}name`).textContent !== t) $(`#${f}name`).textContent = t; }
  }
  for (const b of boxes) {
    b.addEventListener("focus", () => b.select());
    b.addEventListener("change", () => {
      const f = b.dataset.type as Field, v = typed(f, b.value);
      if ("error" in v) { hooks.tell(v.error); b.value = shown(f); return; }
      if (f === "altimeter") d.pfd.ui.stdBaro = false;                    // a number again, not STD, as the knob does
      hooks.change(patchFor(f, v.value, hooks.state().radios, d[side].ui.sel)); if (v.note) hooks.tell(v.note);
    });
  }
  // For a tablet, which has no keys until a box is tapped.
  const fix = $<HTMLInputElement>("#fix"), enter = () => {
    const word = fix.value.trim().toUpperCase(); fix.value = "";
    if (/[^A-Z0-9]/.test(word)) return hooks.tell("Letters and numbers only.");
    if (!word && !busy(pick(), side)) return hooks.tell("Nothing is open to enter.");
    if ([...word].every(letter)) d[side].input({ control: "ENT", value: 1 });
    hooks.after();
  };
  $("#controls").addEventListener("keydown", (e) => {
    // Without this, Enter in any box would press the form's first button and start the flight over.
    if (e.key !== "Enter" || !(e.target instanceof HTMLInputElement)) return;
    e.preventDefault(); if (e.target === fix) enter(); else e.target.blur();
  });
  $("#controls").addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest("button"); if (!b) return;
    if (b.id === "fixgo") enter();
    if (b.dataset.swap) { d[side].input({ control: `${b.dataset.swap}_FREQ_TRANSFER`, value: 1 }); hooks.after(); }
  });
  // A mouse click leaves the button "focused", and Enter would then press it again instead of ENT.
  document.addEventListener("click", (e) => { if (e.detail) (e.target as HTMLElement).closest?.("button")?.blur(); });
  $("#keylist").replaceChildren(...HELP.flatMap(([k, what]) => [Object.assign(document.createElement("dt"), { textContent: k }), Object.assign(document.createElement("dd"), { textContent: what })]));
  use("mfd");
  return { refresh, use };
}
