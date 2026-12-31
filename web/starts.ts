// SPDX-License-Identifier: GPL-2.0-or-later
// Where a session can begin.
import { place, type Aircraft } from "../src/aircraft.ts";
import { at, type NavData } from "../src/approach.ts";
import { bearing, destination, norm360 } from "../src/geo.ts";

/** An approach key starts 5 nm before its final approach fix with it loaded and active. `before` starts 8 nm before a fix of an approach or of one of its
 *  transitions, nothing loaded; `alt` for a fix with no published altitude. `from` starts off a fix: true bearing from it, nm, feet, magnetic heading. */
export interface Start { label: string; runway?: string; approach?: string; before?: [approach: string, fix: string]; alt?: number; from?: [approach: string, fix: string, bearing: number, nm: number, alt: number, hdg: number] }
export const PLACES: { id: string; data: string; starts: Start[] }[] = [
  { id: "KFAT", data: "fresno", starts: [{ label: "Runway 29R", runway: "KFAT/RW29R" }, { label: "Air, 8 nm before SANGO", before: ["KFAT/R29R", "SANGO"] },
    { label: "RNAV 29R loaded, before STORI", approach: "KFAT/R29R" }, { label: "ILS 29R loaded, before STORI", approach: "KFAT/I29RY" }, { label: "LOC 11L loaded, before SLACK", approach: "KFAT/L11LY" }, { label: "Air, 8 nm before MORLA", before: ["KFAT/R11L", "MORLA"] }] },
  { id: "KHJO", data: "fresno", starts: [{ label: "Runway 32", runway: "KHJO/RW32" }, { label: "Air, 8 nm before NOVIC", before: ["KHJO/R32", "NOVIC"] },
    { label: "RNAV 32 loaded, before MAXKA", approach: "KHJO/R32" }, { label: "RNAV-B loaded, before WANUS", approach: "KHJO/RNV-B" }] },
  { id: "KPVG", data: "norfolk", starts: [{ label: "Runway 10", runway: "KPVG/RW10" }, { label: "Air, 8 nm before UBKUC", before: ["KPVG/I10", "UBKUC"] },
    { label: "ILS 10 loaded, before YIBUV", approach: "KPVG/I10" }, { label: "RNAV 10 loaded, before PEFOC", approach: "KPVG/R10" }, { label: "RNAV 28 loaded, before JAJAE", approach: "KPVG/R28" }] },
];
/** Every leg that leads to or along an approach, the transition with this fix first. */
const legsWith = (nav: NavData, id: string, fix: string) => {
  const p = nav.procedures[id], t = Object.values(p.transitions).find((q) => q.some((l) => l.fix === fix));
  return p.legs.some((l) => l.fix === fix) ? p.legs : t!;
};
/** Where the airplane is, and the approach to load, if any. No airplane: it starts on the runway. */
export function begin(nav: NavData, s: Start): { a?: Aircraft; approach?: string; airport: string } {
  const id = s.approach ?? s.before?.[0] ?? s.from?.[0] ?? s.runway!, airport = id.split("/")[0]; if (s.runway) return { airport };
  const { elev, magVar } = nav.bases[airport];
  if (s.from) {
    const [, fix, brg, nm, alt, hdg] = s.from;
    return { a: { ...place(destination(at(legsWith(nav, id, fix).find((l) => l.fix === fix)!), brg, nm), alt, norm360(hdg + magVar), 110), ground: elev }, airport };
  }
  // On the course into the fix, at the altitude published for it, or before a final approach fix for the fix ahead of it.
  const legs = s.before ? legsWith(nav, id, s.before[1]) : nav.procedures[id].legs, i = legs.findIndex((l) => s.before ? l.fix === s.before[1] : l.role === "FAF");
  const next = i || 1, course = bearing(at(legs[next - 1]), at(legs[next])), alt = s.alt ?? legs[s.before ? i : i - 1].alt!;
  const a = { ...place(destination(at(legs[i]), course + 180, s.before ? 8 : 5), alt, norm360(course), 110), ground: elev };
  return s.before ? { a, airport } : { a, approach: id, airport };
}
