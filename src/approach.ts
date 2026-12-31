// SPDX-License-Identifier: GPL-2.0-or-later
// One approach as the GPS navigator sees it. Every published leg is kept, including climb legs, heading legs and holds.
import { bearing, norm360, type LatLon } from "./geo.ts";
export interface NavLeg {
  type: "IF" | "TF" | "CF" | "CA" | "VI" | "DF" | "HM" | "HF"; fix?: string; lat?: number; lon?: number;
  course?: number;                                                      // magnetic, as published
  magVar?: number;                                                      // when the course is measured from a VOR's own north
  alt?: number; altKind?: "above" | "at" | "below"; pathAlt?: number; gpa?: number;
  distance?: number; minutes?: number; turn?: "L" | "R"; role?: "IF" | "FAF" | "STEP" | "MAP" | "MISSED";
}
export interface Runway { lat: number; lon: number; length: number; course: number; elev: number; displaced: number; tch: number;
  /** FAA path points: threshold and alignment points, course width each side at the threshold (m), crossing height (ft). */
  fas?: { ltp: [number, number]; fpap: [number, number]; gpa: number; width: number; tch: number } }
export interface Base { id: string; name: string; lat: number; lon: number; elev: number; magVar: number }
/** What Garmin's P2006T guide calls the approach (p. 64). It has no LP mode, so an LP approach is flown as LNAV+V. */
export type Service = "LPV" | "LNAV+V" | "LNAV";
/** One area: the airports whose approaches are loaded, and the map around them. Runways and procedures go by "KFAT/RW29R" and "KFAT/R29R". */
export interface NavData {
  source: string; cycle: string; effective: string; expires: string;
  bases: Record<string, Base>;
  runways: Record<string, Runway>;
  localizers: Record<string, { airport: string; freq: number; runway: string; lat: number; lon: number; course: number; magVar: number; width: number;
    gs?: { lat: number; lon: number; angle: number; tch: number; elev: number } }>;
  procedures: Record<string, { airport: string; name: string; runway: string; localizer?: string; service?: Service; transitions: Record<string, NavLeg[]>; legs: NavLeg[] }>;
  points: { id: string; type: "FIX" | "VOR"; lat: number; lon: number; freq?: string; magVar?: number; elev?: number; cls?: string }[];
  airports: { id: string; name: string; lat: number; lon: number; elev: number; runways: { id: string; length: number; width: number; surface: string; ends: [number, number][] }[] }[];
  airspaces: { cls: "B" | "C" | "D"; id: string; floor: number; top: number; rings: [number, number][][] }[];
  airways: { id: string; type: "LO" | "HI"; points: string[] }[];
}
/** What the navigator flies: a flight plan, with an approach in it or not (faf and map are then -1). */
export interface Approach {
  name: string; airport: Base; runway: Runway; legs: NavLeg[]; faf: number; map: number;
  service?: Service;
  gps: boolean;                                                         // false when a ground station, not the GPS, guides the final approach
  finalCourse: number;                                                  // true
  crossing: number; gpa: number;                                        // glidepath height over the threshold (ft MSL), angle
}
export const at = (l: NavLeg): LatLon => ({ lat: l.lat!, lon: l.lon! });
/** Climb and heading legs have no fix, so they go by what they ask for. */
export const legName = (l: NavLeg): string => l.fix ?? (l.type === "VI" ? `HDG ${Math.round(l.course!)}°` : `${l.alt}FT`);
/** The FAA file gives the tenth. Every hold it lists at exactly a half (292.5 at Fresno) is printed one lower on the chart (292), like the final course it sits on, so a half goes down. */
const half = (l: NavLeg) => /^H/.test(l.type) && l.course! % 1 === 0.5 ? 0.05 : 0;
export const trueCourse = (l: NavLeg, airport: { magVar: number }): number => norm360(l.course! - half(l) + (l.magVar ?? airport.magVar));

/** Load an approach, from its first fix or by a named transition. */
export function loadApproach(nav: NavData, id: string, transition?: string): Approach {
  const p = nav.procedures[id];
  if (!p) throw new Error(`No procedure ${id}`);
  const t = transition ? p.transitions[transition] : undefined;
  if (transition && !t) throw new Error(`No transition ${transition} on ${p.name}`);
  // The transition ends at the approach's first fix, so that fix is listed once. A course reversal (HF) there is kept.
  const legs = t ? [...t, ...p.legs.slice(1)] : [...p.legs];
  const ap = asPlan(nav, legs, nav.bases[p.airport], id);
  if (ap.map < 0) throw new Error(`${p.name}: no FAF or MAP in the data`);
  return ap;
}
/** Legs in flying order as a plan. With both the FAF and MAP present, `id` names the approach they belong to. `home` is
 *  the airport when there is no approach. */
export function asPlan(nav: NavData, legs: NavLeg[], home: Base, id?: string): Approach {
  const p = id ? nav.procedures[id] : undefined;
  let faf = p ? legs.findIndex((l) => l.role === "FAF") : -1, map = p ? legs.findIndex((l) => l.role === "MAP") : -1;
  if (faf < 0 || map < faf) faf = map = -1;
  const runway = nav.runways[p?.runway ?? Object.keys(nav.runways)[0]];
  return {
    name: p?.name ?? "", airport: p ? nav.bases[p.airport] : home, runway, legs, faf, map, gps: !p?.localizer, service: p?.service,
    finalCourse: map < 0 ? 0 : norm360(bearing(at(legs[faf]), at(legs[map]))),
    crossing: map < 0 ? 0 : runway.fas ? runway.elev + runway.fas.tch : legs[map].alt!, gpa: map < 0 ? 3 : legs[map].gpa!,
  };
}
