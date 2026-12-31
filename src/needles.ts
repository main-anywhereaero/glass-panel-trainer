// SPDX-License-Identifier: GPL-2.0-or-later
// What the CDI and glidepath diamond show. cdi: +1 is full scale with the course to the right. vdi: +1 is full scale with the path above.
import { bearing, clamp, distance, FT_PER_NM, offset, type LatLon } from "./geo.ts";
import { at, type Approach, type Service } from "./approach.ts";

export type Mode = "ENR" | "TERM" | Service | "MAPR";
const DEG = 180 / Math.PI;

/** LPV course width, from the FAA's path-point record for the runway: the published width at the threshold, narrowing to a
 *  point 305 m past the flight path alignment point. */
export function lpvHalfWidth(ap: Approach, toThreshold: number): number {
  const f = ap.runway.fas, M = 1852;
  if (!f) throw new Error(`${ap.name}: no LPV path points`);
  const apex = distance({ lat: f.ltp[0], lon: f.ltp[1] }, { lat: f.fpap[0], lon: f.fpap[1] }) + 305 / M;
  return clamp(f.width / M * (toThreshold + apex) / apex, f.width / M, 1);
}
/** Without LPV: Garmin's P2006T guide, p. 64, "the smaller of 0.3 nm or an angle set by the system", 350 ft at the runway. The guide does
 *  not give the angle. We use 2 degrees. */
export const lnavHalfWidth = (toEnd: number): number => Math.min(0.3, 350 / FT_PER_NM + Math.tan(2 / DEG) * Math.max(0, toEnd));
const finalHalfWidth = (ap: Approach, toEnd: number) => ap.service === "LPV" ? lpvHalfWidth(ap, toEnd) : lnavHalfWidth(toEnd);
/** CDI full scale, nm. Terminal 1.0 narrows to the final approach width over the 2 nm before the FAF. */
export function fullScale(ap: Approach, mode: Mode, p: LatLon, active: number): number {
  if (mode === "ENR") return 2;
  if (mode === "MAPR") return 0.3;
  if (ap.gps && ap.map >= 0 && active === ap.faf) {                      // the mode already reads LPV or LNAV here; the width eases in
    const f = at(ap.legs[ap.faf]), t = clamp(distance(p, f) / 2, 0, 1);
    return t + (1 - t) * finalHalfWidth(ap, distance(f, at(ap.legs[ap.map])));
  }
  if (mode === "TERM") return 1;
  const o = offset(at(ap.legs[ap.map]), ap.finalCourse, p);
  return finalHalfWidth(ap, -o.along);
}
/** Glidepath height (ft MSL) at a distance from the threshold, with the earth's curve. */
export const glidepathAlt = (ap: Approach, nm: number) =>
  ap.crossing + Math.tan(ap.gpa / DEG) * nm * FT_PER_NM + 0.883 * nm * nm;

/** Glidepath needle: full scale is a quarter of the path angle, no wider than 492 ft and no tighter than 49 ft. */
export function glidepath(ap: Approach, p: LatLon & { alt: number }): { vdi: number; feet: number; nm: number } {
  const nm = -offset(at(ap.legs[ap.map]), ap.finalCourse, p).along;
  const feet = p.alt - glidepathAlt(ap, nm);                            // + is above path
  const toAim = nm * FT_PER_NM + (ap.crossing - ap.runway.elev) / Math.tan(ap.gpa / DEG);
  const full = clamp(Math.tan(ap.gpa * 0.25 / DEG) * Math.max(0, toAim), 49, 492);
  return { vdi: clamp(-feet / full, -1, 1), feet, nm };
}
/** True course at the airplane. Great circles bend, so this differs slightly from the course at the start of the leg.
 *  Outside the leg (before it starts, at the fix, or past it) the leg's own course is extended. */
export function legCourse(from: LatLon, to: LatLon, p: LatLon): number {
  const course = bearing(from, to), left = distance(p, to);
  if (left < 0.05 || offset(from, course, p).along < 0 || offset(to, course, p).along >= 0) return course;
  return bearing(p, to) + Math.asin(clamp(offset(from, course, p).cross / left, -1, 1)) * DEG;
}
