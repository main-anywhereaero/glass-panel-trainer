// SPDX-License-Identifier: GPL-2.0-or-later
// A steady pilot that flies the needles. Used by the tests, and later for demos. Not a model of any autopilot.
import { bankToTrack, SPEEDS, type Aircraft, type Command } from "./aircraft.ts";
import { clamp, norm180, norm360 } from "./geo.ts";
import type { Guidance } from "./gps.ts";

/** What the pilot needs from the GPS or a radio to fly a course. */
export type Path = Pick<Guidance, "dtk" | "xtk" | "gp"> & Partial<Pick<Guidance, "hold" | "heading" | "turn">> & { mode?: Guidance["mode"] | "ILS" };
const intercept = (dtk: number, xtk: number) => dtk - clamp(xtk * 60, -45, 45);
export function follow(a: Aircraft, g: Path, want: { alt: number; ias: number; glide: boolean }): Command {
  let bank: number;
  const h = g.hold, s = h?.turn === "L" ? -1 : 1;
  if (h && h.stage !== "INBOUND") {
    // Teardrop is flown 30 degrees to the holding side. Later laps turn the published way until nearly outbound.
    const out = norm360(h.inbound + 180 - (h.stage === "ENTRY" && h.entry === "TEARDROP" ? 30 * s : 0));
    const left = norm180(out - a.track);
    bank = h.stage === "OUTBOUND" && Math.abs(left) > 90 ? 25 * s : bankToTrack(a, out);
    if (h.stage === "ENTRY" && h.entry === "DIRECT" && Math.abs(left) > 90) bank = 25 * s;
  } else if (h) {
    const off = norm180(h.inbound - a.track), entryTurn = h.laps === 0 && h.entry === "PARALLEL" ? -s : s;
    bank = Math.abs(off) > 90 ? 25 * entryTurn : bankToTrack(a, intercept(h.inbound, g.xtk));
  } else if (g.heading) {                                                // turn the published way until the short way agrees
    const left = norm180(g.dtk - a.hdg), way = g.turn === "R" ? 1 : g.turn === "L" ? -1 : 0;
    bank = way && Math.abs(left) > 90 ? 25 * way : clamp(left * 1.2, -25, 25);
  } else bank = bankToTrack(a, intercept(g.dtk, g.xtk));
  const vs = want.glide && g.gp && g.gp.vdi < 0.95
    ? Math.min(0, -a.gs * 101.27 * Math.tan(3 * Math.PI / 180) - g.gp.feet * 6)   // below the path: stay level, never climb to it
    : clamp((want.alt - a.alt) * 5, -700, a.ias >= SPEEDS.vx ? 1000 : 300);
  return { bank, vs, ias: want.ias };
}
