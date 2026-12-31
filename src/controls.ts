// SPDX-License-Identifier: GPL-2.0-or-later
// How the student flies: follow the bugs, follow the needles, or by hand. This is a practice aid, not a model of any autopilot.
import { bankToTrack, SPEEDS, type Aircraft, type Command } from "./aircraft.ts";
import { clamp, norm180 } from "./geo.ts";
import { follow, type Path } from "./pilot.ts";

/** An error made on purpose while following the needles, for the demonstrations: degrees off the course, feet per minute off the glidepath's own rate, knots off the target. */
export interface Slip { track?: number; fpm?: number; kt?: number }
export interface Controls { slip?: Slip;  lateral: "HDG" | "NAV" | "HAND"; vertical: "ALT" | "GP" | "HAND"; ias: number; bank: number; vs: number }
export const START: Controls = { lateral: "HDG", vertical: "ALT", ias: 0, bank: 0, vs: 0 };
/** `bug` is true heading, `alt` feet MSL. With no course to follow, NAV falls back to the heading bug. */
export function command(a: Aircraft, g: Path | null, c: Controls, bug: number, alt: number): Command {
  const hdg = clamp(norm180(bug - a.hdg) * 1.2, -25, 25);
  const level = clamp((alt - a.alt) * 5, -700, a.ias >= SPEEDS.vx ? 1000 : 300);
  // The path ends at the threshold. Keep going down to the runway: going around is the student's decision.
  const agl = a.alt - a.ground, landing = c.vertical === "GP" && ((g?.mode === "LPV" || g?.mode === "LNAV+V") && !g.gp && agl < 200 || g?.mode === "ILS" && (agl < 50 || !g.gp && agl < 200));
  const needles = g ? follow(a, g, { alt, ias: c.ias, glide: c.vertical === "GP" }) : { bank: hdg, vs: level };
  const slip = g && !g.hold && !g.heading ? c.slip : undefined, ias = c.ias + (slip?.kt ?? 0);
  if (slip?.track !== undefined && c.lateral === "NAV") needles.bank = bankToTrack(a, g!.dtk + slip.track, 12);
  if (slip?.fpm !== undefined && g!.gp) needles.vs = Math.min(0, -a.gs * 101.27 * Math.tan(3 * Math.PI / 180) + slip.fpm);
  return {
    bank: c.lateral === "HAND" ? c.bank : c.lateral === "NAV" ? needles.bank : hdg,
    vs: c.vertical === "HAND" ? c.vs : landing ? -300 : c.vertical === "GP" ? needles.vs : level, ias,
  };
}
