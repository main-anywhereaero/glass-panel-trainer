// SPDX-License-Identifier: GPL-2.0-or-later
// Tecnam P2006T, as a point that banks, climbs and changes speed at believable rates. Not a flight dynamics model.
// Speeds are KIAS from our AFM at 1,230 kg. Rates marked OURS are not from a manual and need a CFI's opinion.
import { clamp, destination, norm180, norm360, type LatLon } from "./geo.ts";

export const SPEEDS = {
  vmc: 62, vr: 65, vyse: 84, vxse: 83, vsse: 70, vx: 72, vy: 84, approach: 90, finalFull: 71,
  vleVlo: 122, vfeTakeoff: 122, vfeFull: 93, va: 122, vno: 138, vne: 171, white: [54, 93], green: [66, 138],
} as const;
const OURS = { climbFpm: 1000, descentFpm: 1500, rollRate: 8, accel: 1.5, decel: 1.5, takeoffAccel: 4, braking: 5, maxBank: 30, vsLag: 1.5, cruiseMax: 135 };

export interface Aircraft extends LatLon {
  alt: number; ias: number; hdg: number; bank: number; vs: number; tas: number; gs: number; track: number;
  ground: number; onGround: boolean;                                    // field elevation, ft
  gearDown: boolean; flaps: "UP" | "T/O" | "FULL";
}
export interface Wind { from: number; kt: number }                       // true
export interface Command { bank: number; vs: number; ias: number }      // what the pilot, bugs or autopilot asks for

export const tasOf = (ias: number, alt: number) => ias / Math.sqrt((1 - 6.8756e-6 * alt) ** 4.2559);

export function place(at: LatLon, alt: number, hdg: number, ias: number): Aircraft {
  const tas = tasOf(ias, alt);
  return { lat: at.lat, lon: at.lon, alt, ias, hdg, bank: 0, vs: 0, tas, gs: tas, track: hdg, ground: 0, onGround: false, gearDown: false, flaps: "UP" };
}
export const onRunway = (at: LatLon, elev: number, hdg: number): Aircraft =>
  ({ ...place(at, elev, hdg, 0), ground: elev, onGround: true, gearDown: true, flaps: "T/O" });
export function step(a: Aircraft, c: Command, wind: Wind, dt: number): Aircraft {
  if (a.onGround) {
    const ias = clamp(a.ias + clamp(c.ias - a.ias, -OURS.braking * dt, OURS.takeoffAccel * dt), 0, Math.max(SPEEDS.vr, a.ias));
    const gs = tasOf(ias, a.alt), fly = ias >= SPEEDS.vr && c.ias >= SPEEDS.vr && c.vs > 0;
    return { ...a, ...destination(a, a.hdg, gs * dt / 3600), ias, tas: gs, gs, track: a.hdg, bank: 0, vs: 0, alt: a.ground, onGround: !fly };
  }
  const bank = a.bank + clamp(clamp(c.bank, -OURS.maxBank, OURS.maxBank) - a.bank, -OURS.rollRate * dt, OURS.rollRate * dt);
  const ias = clamp(a.ias + clamp(clamp(c.ias, SPEEDS.white[0], OURS.cruiseMax) - a.ias, -OURS.decel * dt, OURS.accel * dt), SPEEDS.white[0], SPEEDS.vne);
  const vs = a.vs + (clamp(c.vs, -OURS.descentFpm, OURS.climbFpm) - a.vs) * Math.min(1, dt / OURS.vsLag);
  const alt = a.alt + vs * dt / 60, tas = tasOf(ias, alt);
  const hdg = norm360(a.hdg + 1091 * Math.tan(bank * Math.PI / 180) / tas * dt);
  const r = Math.PI / 180;
  const n = tas * Math.cos(hdg * r) - wind.kt * Math.cos(wind.from * r), e = tas * Math.sin(hdg * r) - wind.kt * Math.sin(wind.from * r);
  const gs = Math.hypot(n, e), track = norm360(Math.atan2(e, n) / r);
  if (alt <= a.ground && vs <= 0) return { ...a, alt: a.ground, vs: 0, bank: 0, onGround: true };
  return { ...a, ...destination(a, track, gs * dt / 3600), alt, ias, hdg, bank, vs, tas, gs, track };
}
/** Limits being broken right now, in the words a student should learn. */
export function exceedances(a: Aircraft): string[] {
  const out: string[] = [];
  if (a.gearDown && a.ias > SPEEDS.vleVlo) out.push("Gear speed: 122");
  if (a.flaps === "T/O" && a.ias > SPEEDS.vfeTakeoff) out.push("Takeoff flap speed: 122");
  if (a.flaps === "FULL" && a.ias > SPEEDS.vfeFull) out.push("Full flap speed: 93");
  if (a.ias > SPEEDS.vne) out.push("Never exceed: 171");
  return out;
}
export const bankToTrack = (a: Aircraft, track: number, limit = 25) => clamp(norm180(track - a.track) * 1.2, -limit, limit);
/** Nose attitude for the picture on the PFD: flight path plus a rough angle of attack. OURS. */
export const pitchOf = (a: Aircraft) => a.onGround ? 0 : Math.atan2(a.vs, Math.max(a.gs, 30) * 101.27) * 180 / Math.PI + clamp(5 * (SPEEDS.vy / a.ias) ** 2 - 2, 0, 10);
export const turnRate = (a: Aircraft) => a.onGround ? 0 : 1091 * Math.tan(a.bank * Math.PI / 180) / a.tas;
