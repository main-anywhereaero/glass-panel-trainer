// SPDX-License-Identifier: GPL-2.0-or-later
// The check rides: one approach from clearance to hold, no hints, graded as it is flown. DRAFT until a CFI has flown them.
// The limits are the FAA's instrument rating test standards (FAA-S-ACS-8C): 100 feet, 10 knots, three-quarter needle. Limits marked OURS are not.
// Minimums and missed approach altitudes are from the FAA charts, cycle 2613 (good to 21 Jan 2027). No page code, so the tests can fly them.
import { at } from "../src/approach.ts";
import { exceedances } from "../src/aircraft.ts";
import type { Cockpit } from "../src/cockpit.ts";
import type { Controls } from "../src/controls.ts";
import { distance } from "../src/geo.ts";
import { fmt, inApproach, plan } from "./lessons.ts";
import type { Start } from "./starts.ts";

export interface Ride {
  id: string; title: string; about: string; place: string; start: Start; approach: string; via: string; /** The fix to cross first. */ first: string; floor: number;
  da: number; missed: number; hold: string; altimeter: number; clearance: string[]; /** What the student would read off the chart. */ chart: string[]; ready?: (c: Cockpit, k: Controls) => void;
}
/** The altimeter starts wrong, so setting it counts. */
const ready = (c: Cockpit) => { c.s.baro = 29.92; };
export const RIDES: Ride[] = [
  { id: "check-fat", title: "Check: Fresno RNAV 29R", about: "Clearance to hold, with a glidepath from the GPS.", place: "KFAT", start: { label: "", before: ["KFAT/R29R", "ALTTA"], alt: 4000 },
    approach: "KFAT/R29R", via: "ALTTA", first: "ALTTA", floor: 4000, da: 533, missed: 2000, hold: "MORLA", altimeter: 30.02, ready,
    clearance: ["Fresno altimeter 30.02.", "8 miles from ALTTA. Proceed direct ALTTA, cross it at or above 4,000. Cleared RNAV runway 29R approach."],
    chart: ["SANGO 2,600. STORI, the final approach fix, 1,800.", "LPV minimums 533.", "Missed approach: climb to 2,000 direct MORLA and hold."] },
  { id: "check-pvg", title: "Check: Hampton Roads ILS 10", about: "Direct to a fix inside the approach, an ILS, then GPS for the missed approach.", place: "KPVG", start: { label: "", before: ["KPVG/I10", "JIVED"], alt: 3000 },
    approach: "KPVG/I10", via: "HPW", first: "JIVED", floor: 2100, da: 228, missed: 2500, hold: "PSALM", altimeter: 30.02, ready,
    clearance: ["Hampton Roads altimeter 30.02.", "8 miles from JIVED. Proceed direct JIVED, cross it at or above 2,100. Cleared ILS runway 10 approach."],
    chart: ["Localizer 110.75. UBKUC 2,100. YIBUV, the final approach fix, 1,600.", "ILS minimums 228.", "Missed approach: climb to 1,600, then a climbing right turn to 2,500 to PSALM and hold."] },
];
export interface Item { what: string; ok: boolean; saw: string }
/** Seconds a limit may be broken before it counts. OURS. */
const GRACE = 3;

export class Check {
  /** Why it ended, once it has. */ over?: string;
  private t = 0; private firstSeen?: { loaded: boolean; direct: boolean; alt: number }; private faf?: { baro: boolean; cdi: string; mode: string; right: boolean; gear: boolean };
  private low = { by: 0, fix: "" }; private lateral = 0; private vertical = 0; private speed = 0; private worst = { lat: 0, vert: 0, slow: 999, fast: 0 };
  private bottom = Infinity; private up?: number; private climbed?: number; private gearUp?: { climbing: boolean }; private susp?: number; private onward?: { after: number; at: number; green: number };
  private setMissed = false; private holdAlt = { by: 0 }; private entered = false; private limits = new Set<string>(); private wasActive = -1; private closest = Infinity;
  ride: Ride; private name: string; private loc?: string;
  constructor(c: Cockpit, ride: Ride) { this.ride = ride; const p = c.nav.procedures[ride.approach]; this.name = p.name; this.loc = p.localizer; }

  private right(c: Cockpit) { return c.s.route.some((r) => typeof r !== "string" && r.approach === this.name) && plan(c).includes(this.ride.via); }
  tick(c: Cockpit, dt: number) {
    if (this.over) return;
    this.t += dt;
    const { ride: r } = this, a = c.a, g = c.gps, ap = g?.ap, on = !!g && inApproach(c) && ap!.map >= 0 && this.right(c), i = g?.active ?? -1, s = c.state();
    for (const e of exceedances(a)) this.limits.add(e);
    if (a.onGround) return void (this.over = "You landed. There was no runway in sight.");
    // The fix the clearance starts at, passed or missed.
    const first = c.nav.procedures[r.approach].transitions[r.via].find((l) => l.fix === r.first)!, off = distance(a, at(first));
    if (!this.firstSeen) {
      this.closest = Math.min(this.closest, off);
      const flying = on && ap!.legs[i]?.fix === r.first, next = on && i > ap!.legs.findIndex((l) => l.fix === r.first);
      if (next || off > this.closest + 1) this.firstSeen = { loaded: this.right(c), direct: next || flying, alt: a.alt };
    }
    // Never below the altitude published for the fix ahead, up to the final approach fix.
    if (on && i <= ap!.faf && !g!.missed) {
      const l = ap!.legs[i], floor = l.fix === r.first ? r.floor : l.alt;
      if (floor !== undefined && floor - a.alt > this.low.by) this.low = { by: floor - a.alt, fix: l.fix ?? "" };
    }
    if (on && this.wasActive === ap!.faf && i > ap!.faf && !this.faf) {
      const src = c.s.cdiSource, h = src === "NAV1" || src === "NAV2" ? c.heard[src] : null;
      this.faf = { baro: Math.abs(c.s.baro - r.altimeter) < 0.005, cdi: src, mode: s.gpsMode, right: this.loc ? h?.id === this.loc : src === "GPS" && c.g!.mode === ap!.service, gear: a.gearDown };
    }
    this.wasActive = on ? i : -1;
    if (this.faf && this.up === undefined) {                             // on final, until the climb
      this.bottom = Math.min(this.bottom, a.alt);
      const lat = Math.abs(s.cdiDots) / 2, vert = s.gs === null ? 1 : Math.abs(s.gs), final = a.alt > r.da + 20 && !g?.susp;
      if (final) {
        if (!s.cdiValid || lat > 0.75) this.lateral += dt; if (vert > 0.75) this.vertical += dt; if (Math.abs(a.ias - 90) > 10) this.speed += dt;
        this.worst = { lat: Math.max(this.worst.lat, s.cdiValid ? lat : 1), vert: Math.max(this.worst.vert, vert), slow: Math.min(this.worst.slow, a.ias), fast: Math.max(this.worst.fast, a.ias) };
      }
      if (a.vs > 200) { this.up = a.ias; this.climbed = this.t; }
    }
    if (this.up !== undefined) {
      this.bottom = Math.min(this.bottom, a.alt);
      if (!a.gearDown && !this.gearUp) this.gearUp = { climbing: a.vs > 0 };
      if (g?.susp && !g.missed && this.susp === undefined) this.susp = this.t;
      if (g?.missed && !this.onward) this.onward = { after: this.t - (this.susp ?? this.t), at: this.t, green: 0 };
      if (this.onward && c.s.cdiSource !== "GPS") this.onward.green += dt;
      if (this.onward && !g?.hold && this.t - this.onward.at > 1200) this.over = `You did not get to the hold at ${r.hold}.`;
      if (c.s.selectedAlt === r.missed) this.setMissed = true;
      if (this.susp === undefined && !g?.missed && this.t - this.climbed! > 600) this.over = "You climbed away without the missed approach.";
      if (this.susp !== undefined && !g?.missed && this.t - this.susp > 300) this.over = "The missed approach was never started on the box.";
    }
    if (g?.hold && g.missed && g.hold.name === r.hold) {
      this.entered = true; this.holdAlt.by = Math.max(this.holdAlt.by, Math.abs(a.alt - r.missed));
      if (g.hold.laps >= 1) this.over = "You are in the hold.";
    }
    if (!this.faf && this.t > 2400) this.over = "The approach was never flown.";
  }
  /** The score sheet. Anything never reached counts as not done. */
  items(): Item[] {
    const { ride: r, faf: f, worst: w } = this, n = (x: number) => fmt(Math.round(x)), label = (s: string) => s === "NAV1" ? "LOC1" : s === "NAV2" ? "LOC2" : s, item = (what: string, ok: boolean, saw: string): Item => ({ what, ok, saw });
    const flown = !!f && w.fast > 0, never = "Not reached";
    return [
      item(`${this.name} loaded from ${r.via}, and flying to ${r.first}, before you passed it`, !!this.firstSeen?.loaded && this.firstSeen.direct, !this.firstSeen ? never : !this.firstSeen.loaded ? `Not loaded that way at ${r.first}` : this.firstSeen.direct ? "Yes" : `Loaded, but not going to ${r.first}`),
      item(`Altimeter ${r.altimeter.toFixed(2)} by the final approach fix`, !!f?.baro, !f ? never : f.baro ? "Yes" : "Not set"),
      item("No more than 100 feet below a published altitude before the final approach fix", !!f && this.low.by <= 100, !f ? never : this.low.by <= 0 ? "Never below" : `${n(this.low.by)} feet low going to ${this.low.fix}`),
      item(this.loc ? "Localizer on the needle at the final approach fix" : "GPS on the needle, and LPV, at the final approach fix", !!f?.right, !f ? never : this.loc ? label(f.cdi) : f.cdi === "GPS" ? `GPS, ${f.mode}` : label(f.cdi)),
      item("Gear down by the final approach fix", !!f?.gear, !f ? never : f.gear ? "Yes" : "Up"),
      item("Course needle within three-quarter scale to minimums", flown && this.lateral <= GRACE, !flown ? never : `Worst ${Math.round(w.lat * 100)}% of full scale`),
      item("Glidepath within three-quarter scale to minimums", flown && this.vertical <= GRACE, !flown ? never : `Worst ${Math.round(w.vert * 100)}% of full scale`),
      item("80 to 100 knots to minimums", flown && this.speed <= GRACE, !flown ? never : `${n(w.slow)} to ${n(w.fast)} knots`),
      item(`Missed approach started at ${r.da}`, this.up !== undefined && this.bottom >= r.da - 50 && this.bottom <= r.da + 100, this.up === undefined ? never : `Lowest ${n(this.bottom)} feet`),            // 50 below, 100 above: OURS
      item("Gear up, once climbing", !!this.gearUp?.climbing, this.up === undefined ? never : !this.gearUp ? "Left down" : this.gearUp.climbing ? "Yes" : "Raised before the climb"),
      item("SUSP pressed within a minute of passing the runway", !!this.onward && this.onward.after <= 60, !this.onward ? (this.susp === undefined ? never : "Not pressed") : `${n(this.onward.after)} seconds`),            // a minute: OURS
      item("GPS on the needle within a minute of starting the missed approach", !!this.onward && this.onward.green <= 60, !this.onward ? never : this.onward.green < 1 ? "Yes" : `Off GPS for ${n(this.onward.green)} seconds`),            // a minute: OURS
      item(`Selected altitude set to ${fmt(r.missed)}`, this.setMissed, this.up === undefined ? never : this.setMissed ? "Yes" : "Not set"),
      item(`Into the hold at ${r.hold}, and back to it once`, this.over === "You are in the hold.", !this.entered ? never : this.over === "You are in the hold." ? "Yes" : "Entered, not finished"),
      item(`Hold flown at ${fmt(r.missed)}, within 100 feet`, this.entered && this.holdAlt.by <= 100, !this.entered ? never : `Off by ${n(this.holdAlt.by)} feet at most`),
      item("No airplane limit broken", !this.limits.size, this.limits.size ? [...this.limits].join(". ") : "None"),
    ];
  }
}
