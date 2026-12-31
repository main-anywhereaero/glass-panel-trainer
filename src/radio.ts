// SPDX-License-Identifier: GPL-2.0-or-later
// What a NAV radio receives from the ground: localizer, glideslope and VOR signals, from the FAA's station records.
// Coverage is the FAA's standard service volume (AIM 1-1-8 and 1-1-9). Terrain is not modeled: only the curve of the earth.
import type { NavData } from "./approach.ts";
import { bearing, distance, FT_PER_NM, norm180, norm360, offset, type LatLon } from "./geo.ts";

export interface Signal {
  id: string; kind: "LOC" | "VOR";
  cdi: number;                                                          // +1 is full scale (two dots), course to the right. Not limited to 1
  to: boolean;
  dtk: number; xtk: number;                                             // true course and nm right of it, for steering
  bearing: number | null;                                               // to a VOR, from the station's own north, as its radials are numbered
  distance: number;
  gs: { vdi: number; feet: number } | null;                             // +1 is full scale with the glideslope above
  overhead?: boolean;                                                   // in the cone above a VOR: no usable signal
}
const DEG = 180 / Math.PI, VOR_FULL = 10, GS_FULL = 0.7;                // degrees each side: AIM 1-1-9 gives a 1.4 degree glideslope beam
type Position = LatLon & { alt: number };
type Localizer = NavData["localizers"][string];

/** Radio line of sight, nm, from a height above the station. */
const horizon = (feet: number) => 1.23 * Math.sqrt(Math.max(0, feet));

/** 35 degrees either side to 10 nm, 10 degrees to 18 nm, ahead of the antenna or behind it. */
function localizer(id: string, L: Localizer, p: Position): Signal | null {
  const course = norm360(L.course + L.magVar), o = offset(L, course, p), d = distance(p, L), off = Math.atan2(Math.abs(o.cross), Math.abs(o.along)) * DEG;
  if (d > 18 || off > (d <= 10 ? 35 : 10)) return null;
  const angle = Math.asin(Math.max(-1, Math.min(1, o.cross / Math.max(d, 0.001)))) * DEG;
  return { id, kind: "LOC", cdi: -angle / (L.width / 2), to: true, dtk: course, xtk: o.cross, bearing: null, distance: d, gs: glideslope(L, course, p, o.cross) };
}
/** The slope is a cone around its antenna beside the runway. Usable to 10 nm and 8 degrees either side of the course. */
function glideslope(L: Localizer, course: number, p: Position, cross: number): Signal["gs"] {
  if (!L.gs) return null;
  const d = distance(p, L.gs), ahead = -offset(L.gs, course, p).along;
  if (ahead <= 0 || d > 10 || Math.atan2(Math.abs(cross), ahead) * DEG > 8) return null;
  const up = p.alt - L.gs.elev - 0.883 * d * d;                          // the beam is straight, the earth falls away under it
  return { vdi: (L.gs.angle - Math.atan2(up, d * FT_PER_NM) * DEG) / GS_FULL, feet: up - Math.tan(L.gs.angle / DEG) * d * FT_PER_NM };
}
function vor(v: NavData["points"][number], elev: number, p: Position, crs: number): Signal | null {
  const up = p.alt - elev, d = distance(p, v), most = v.cls === "T" ? 25 : v.cls === "H" && up > 14500 ? 100 : 40;
  if (d > Math.min(most, horizon(up))) return null;
  const inbound = norm360(bearing(v, p) - v.magVar! + 180), off = norm180(inbound - crs), to = Math.abs(off) < 90;
  const dev = to ? off : -norm180(off + 180);                           // degrees to the right that the course lies
  return { id: v.id, kind: "VOR", cdi: dev / VOR_FULL, to, dtk: norm360(crs + v.magVar!), xtk: -Math.sin(dev / DEG) * d, bearing: inbound, distance: d, gs: null,
    ...(Math.atan2(up, d * FT_PER_NM) * DEG > 60 ? { overhead: true } : {}) };
}

/** Localizers that share a frequency at opposite ends of a runway are never on together. The one for the loaded approach is
 *  on; otherwise the end facing the wind; in calm, the one with a glideslope (or the first in the FAA's list, if both have one). */
export function onAir(nav: NavData, freq: number, wind: { from: number; kt: number }, loaded?: string): string | undefined {
  const all = Object.entries(nav.localizers).filter(([, L]) => Math.abs(L.freq - freq) < 0.005);
  if (loaded && all.some(([id]) => id === loaded)) return loaded;
  const into = (L: Localizer) => wind.kt < 3 ? (L.gs ? 1 : 0) : Math.cos((wind.from - L.course - L.magVar) / DEG);
  return all.sort((a, b) => into(b[1]) - into(a[1]))[0]?.[0];
}
/** `crs` is the selected course, magnetic. It moves a VOR needle; a localizer ignores it. */
export function receive(nav: NavData, freq: number, p: Position, crs: number, wind: { from: number; kt: number }, loaded?: string): Signal | null {
  const loc = onAir(nav, freq, wind, loaded);
  if (loc) return localizer(loc, nav.localizers[loc], p);
  const near = nav.points.filter((v) => v.type === "VOR" && v.magVar !== undefined && Math.abs(Number(v.freq) - freq) < 0.005)
    .sort((a, b) => distance(p, a) - distance(p, b))[0];
  return near ? vor(near, near.elev ?? Object.values(nav.bases)[0].elev, p, crs) : null;
}
