// SPDX-License-Identifier: GPL-2.0-or-later
// Typing instead of turning. What a typed number means, which key does what, and where a typed letter goes on the displays.
// The knobs and buttons always work too; nothing here replaces them. No page code, so the tests can run it.

export interface Input { control: string; value: number }
/** One display's controller, as WebGlass makes it. */
export interface Screen { input(i: Input): void; set(p: object): void; state: any; ui: any; [k: string]: any }
export type Side = "pfd" | "mfd";
export type Field = "heading" | "course" | "altitude" | "altimeter" | "com" | "nav";
export type Typed = { value: number; note?: string } | { error: string };

/** 121.35, 12135 and 121350 are the same frequency. A dropped last 5 comes back: 118.37 is 118.375. Works in whole kHz. */
function frequency(t: string, lo: number, hi: number, step: number, name: string): Typed {
  const m = /^(\d{3})\.?(\d{0,3})$/.exec(t); if (!m) return { error: `Type a ${name} frequency, like ${name === "COM" ? "121.35" : "111.30"}.` };
  const khz = Number(m[1]) * 1000 + Number(m[2].padEnd(3, "0")), all = [khz, ...(m[2].length === 2 ? [khz + 5] : [])];
  const ok = all.find((k) => k >= lo && k <= hi && k % step === 0);
  return ok !== undefined ? { value: ok / 1000 } : khz < lo || khz > hi ? { error: `${name} runs from ${(lo / 1000).toFixed(3)} to ${(hi / 1000).toFixed(3)}.` } : { error: `${t} is not a ${name} channel.` };
}
export function typed(field: Field, text: string): Typed {
  const t = text.trim().replace(/,/g, ""), n = Number(t), number = t !== "" && Number.isFinite(n);
  if (field === "com") return frequency(t, 118000, 136975, 25, "COM");
  if (field === "nav") return frequency(t, 108000, 117950, 50, "NAV");
  if (field === "altimeter") {
    const v = Math.round((/^\d{4}$/.test(t) ? n / 100 : n) * 100) / 100;
    return number && v >= 28 && v <= 31 ? { value: v } : { error: "Type an altimeter setting from 28.00 to 31.00." };
  }
  if (field === "altitude") {
    const v = Math.round(n / 100) * 100;
    return !number || n < 0 || n > 20000 ? { error: "Type an altitude from 0 to 20,000 feet." } : v === n ? { value: v } : { value: v, note: `Set to ${v.toLocaleString("en-US")}. The knob works in hundreds.` };
  }
  return number && Number.isInteger(n) && n >= 0 && n <= 360 ? { value: n % 360 } : { error: `Type a ${field} from 1 to 360.` };
}
/** The change to the displays for a typed value: the same one the knob makes. `sel` is the radio in the blue tuning box. */
export function patchFor(field: Field, value: number, radios: any, sel: { nav: 1 | 2; com: 1 | 2 }): object {
  if (field === "com" || field === "nav") { const k = `${field}${sel[field]}`; return { radios: { ...radios, [k]: { ...radios[k], standby: value } } }; }
  return { [{ heading: "headingBug", course: "course", altitude: "selectedAlt", altimeter: "baro" }[field]]: value };
}

export type Key = { side: Side } | { input: Input } | { char: string } | null;
const ALT: Record<string, string> = { KeyD: "DTO", KeyF: "FPL", KeyP: "PROC", KeyM: "MENU", KeyC: "FMS_CRSR" };
const SOFT = ["Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "Digit6", "Digit7", "Digit8", "Digit9", "Digit0", "Minus", "Equal"];
const PLAIN: Record<string, Input> = {
  Enter: { control: "ENT", value: 1 }, Escape: { control: "CLR", value: 1 }, ArrowRight: { control: "FMS_OUTER", value: 1 }, ArrowLeft: { control: "FMS_OUTER", value: -1 },
  ArrowDown: { control: "FMS_INNER", value: 1 }, ArrowUp: { control: "FMS_INNER", value: -1 }, "-": { control: "RANGE", value: 1 }, "+": { control: "RANGE", value: -1 }, "=": { control: "RANGE", value: -1 },
};
/** Option (Alt) with a letter presses a button, because plain letters spell. `code` is the key's place on the keyboard, so a Mac's Option symbols don't matter. */
export function keyFor(e: { key: string; code: string; altKey?: boolean; ctrlKey?: boolean; metaKey?: boolean; repeat?: boolean }): Key {
  if (e.ctrlKey || e.metaKey) return null;
  if (e.altKey) {
    const s = SOFT.indexOf(e.code), control = ALT[e.code];
    return e.repeat ? null : s >= 0 ? { input: { control: "SOFTKEY", value: s + 1 } } : control ? { input: { control, value: 1 } } : null;
  }
  if (e.key === "[" || e.key === "]") return { side: e.key === "[" ? "pfd" : "mfd" };
  if (/^[a-z0-9]$/i.test(e.key)) return { char: e.key.toUpperCase() };
  if (e.key === "Backspace") return { char: "" };
  return e.repeat && (e.key === "Enter" || e.key === "Escape") ? null : PLAIN[e.key] ? { input: PLAIN[e.key] } : null;
}

const planPage = (s: Screen, side: Side): boolean => side === "pfd" ? s.ui.fpl && !s.ui.window : !s.window && s.current?.name === "ActiveFlightPlanNarrow";
/** A window or cursor is open, so the FMS knob has something to move. */
export const busy = (s: Screen, side: Side): boolean => side === "pfd" ? !!s.ui.window || !!s.ui.fpl : !!s.window || !!s.current?.crsr || planPage(s, side);
/** Sends a key that is not a letter. In the flight plan, up and down move by line, which is the large knob's job there. */
export function press(s: Screen, side: Side, i: Input, arrow = false) {
  s.input(arrow && i.control === "FMS_INNER" && planPage(s, side) ? { ...i, control: "FMS_OUTER" } : i);
}
/** Types a letter, a digit or a backspace ("") where the display takes one. Moves the cursor there first when the pilot would have to:
 *  off ACTIVATE? in Direct-To, and on in the flight plan. False when the display has no place for it. */
export function type(s: Screen, side: Side, ch: string): boolean {
  const send = () => { s.input({ control: "CHAR", value: ch === "" ? 8 : ch.charCodeAt(0) }); return true; };
  if (side === "pfd") {
    const u = s.ui;
    if (u.menu === "code" && /^[0-7]?$/.test(ch)) { s.xpdrDigit(ch || "BKSP"); s.set({}); return true; }
    if (u.window === "DTO") { if (u.dto.act && !s.dtoEntry.editing) s.input({ control: "FMS_OUTER", value: -1 }); return send(); }
    if (u.window === "PROC") return s.proc.typing() && send();
    if (u.window === "ENTRY") return s.waypoint.typing() && send();
    if (u.window === "TOOL") return s.tool.typing() && send();
    if (!planPage(s, side) || ch === "") return false;
    if (!u.fplCrsr) s.input({ control: "FMS_CRSR", value: 1 });
    return send();
  }
  if (s.window && s.window === s.windows.directTo && !s.window.typing()) s.input({ control: "FMS_OUTER", value: -1 });
  if (planPage(s, side)) { if (ch === "") return false; if (!s.current.crsr) s.input({ control: "FMS_CRSR", value: 1 }); }
  return !!s.current?.crsr && s.current.typing() && send();
}
