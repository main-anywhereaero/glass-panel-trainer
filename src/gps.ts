// SPDX-License-Identifier: GPL-2.0-or-later
// The GPS navigator: which leg is active, when it moves on, SUSP, the missed approach and the hold.
import { bearing, clamp, destination, distance, norm180, norm360, offset, type LatLon } from "./geo.ts";
import { at, legName, trueCourse, type Approach, type NavLeg } from "./approach.ts";
import { fullScale, glidepath, legCourse, type Mode } from "./needles.ts";
import type { Aircraft } from "./aircraft.ts";

export type HoldEntry = "DIRECT" | "TEARDROP" | "PARALLEL";
export interface Hold { fix: LatLon; name: string; inbound: number; turn: "L" | "R"; nm: number; entry: HoldEntry; stage: "ENTRY" | "INBOUND" | "OUTBOUND"; laps: number }
export interface Guidance {
  mode: Mode; susp: boolean; active: string; next?: string;
  dtk: number;                 // true course at the airplane
  xtk: number;                 // nm, right of course is positive
  cdi: number;                 // -1..1, course to the right is positive
  dist: number | null;         // nm to the active fix; null on a climb leg
  to: boolean; scale: number;
  gp: { vdi: number; feet: number } | null;
  hold?: Hold; message?: string;
  heading?: boolean; turn?: "L" | "R";                                  // a heading to fly, not a track, and the way to turn to it
}

/** AIM 5-3-8 entry, from the course flown to the fix. */
export function holdEntry(arriving: number, inbound: number, turn: "L" | "R"): HoldEntry {
  const off = norm180(arriving - (inbound + 180)) * (turn === "R" ? 1 : -1);   // + is on the non-holding side
  return off >= 0 && off <= 110 ? "PARALLEL" : off < 0 && off >= -70 ? "TEARDROP" : "DIRECT";
}

export class Gps {
  ap: Approach; active = 1; susp = false; missed = false; hold?: Hold; mode: Mode = "TERM";
  private from: LatLon; private message?: string; private side = 0;
  constructor(ap: Approach) { this.ap = ap; this.from = at(ap.legs[0]); }

  /** The pilot changed the plan or the active leg. The same leg in an edited plan carries on undisturbed. */
  fly(ap: Approach, active: number, direct: LatLon | null, a: Aircraft, restart = false) {
    const was = this.ap.legs[this.active], now = ap.legs[active];
    const same = was && now && was.fix === now.fix && was.type === now.type && was.lat === now.lat && was.lon === now.lon;
    const moved = direct && (direct.lat !== this.from.lat || direct.lon !== this.from.lon);
    this.ap = ap;
    if (same && !moved && !restart) { this.active = active; return; }
    this.active = active; this.susp = false; this.hold = undefined; this.message = undefined;
    const wasMissed = this.missed;
    this.missed = ap.map >= 0 && active > ap.map;
    if (this.missed) this.mode = now.type === "CA" ? "MAPR" : wasMissed ? this.mode : "TERM";
    const here = { lat: a.lat, lon: a.lon }, prev = ap.legs[active - 1];
    this.from = direct ?? this.start(now, prev, here); this.side = 0;
    if (this.isHold(now)) this.enterHold(a);
  }
  /** Leaving OBS keeps the selected course into the active fix. */
  holdCourse(course: number, a: LatLon) {
    const f = at(this.leg()); this.from = destination(f, course + 180, Math.max(1, distance(a, f)));
  }

  /** Where a leg begins. Climb, heading and direct legs start at the airplane; a course into a fix lies along its published course,
   *  and so does one along a VOR's radial, which need not pass exactly through the fix before it. */
  private start(l: NavLeg, prev: NavLeg | undefined, here: LatLon): LatLon {
    if (prev?.fix && !["CA", "VI", "DF"].includes(l.type) && !(l.type === "CF" && l.magVar !== undefined)) return at(prev);
    if (l.type === "CF" && prev) return destination(at(l), trueCourse(l, this.ap.airport) + 180, Math.max(1, distance(here, at(l))));
    return { lat: here.lat, lon: here.lon };
  }
  private leg(i = this.active): NavLeg { return this.ap.legs[i]; }
  private isHold = (l?: NavLeg) => l?.type === "HM" || l?.type === "HF";

  /** Direct-To a fix in the approach; the legs after it stay loaded. */
  directTo(fix: string, p: LatLon) {
    const i = this.ap.legs.findIndex((l) => l.fix === fix && !this.isHold(l));
    if (i < 0) throw new Error(`${fix} is not in ${this.ap.name}`);
    if (i > this.ap.map && !this.missed) this.missed = true;
    Object.assign(this, { active: i, from: { lat: p.lat, lon: p.lon }, susp: false, hold: undefined });
    if (this.missed) this.mode = "TERM";
  }
  /** The SUSP softkey. Past the missed approach point it starts the missed approach; in a hold it leaves the hold. */
  pressSusp(a: Aircraft) {
    if (!this.susp) { this.susp = true; return; }
    this.susp = false;
    if (!this.missed && this.active === this.ap.map && this.passed(a)) {
      this.missed = true; this.mode = "MAPR"; this.go(this.active + 1, a);
    } else if (this.hold && this.active + 1 < this.ap.legs.length) { this.hold = undefined; this.go(this.active + 1, a); }
  }
  /** True course of the active leg as it reaches the fix. Great circles bend, so on a long leg this is not the course it started on. */
  private course(): number {
    const l = this.leg();
    return !l.fix ? trueCourse(l, this.ap.airport)
      : distance(this.from, at(l)) < 0.01 ? bearing(this.from, at(l)) : norm360(bearing(at(l), this.from) + 180);
  }
  private passed(a: LatLon): boolean { return offset(at(this.leg()), this.course(), a).along > 0; }
  private go(i: number, a: LatLon) {
    const prev = this.leg(), l = this.leg(i);
    this.active = i; this.from = this.start(l, prev, a); this.side = 0;
  }
  /** Fly-by turns start early by the turn radius; fixes that must be crossed don't. */
  private lead(a: Aircraft): number {
    const l = this.leg(), n = this.ap.legs[this.active + 1];
    if (!n?.fix || l.role === "MAP" || this.isHold(n) || n.type === "DF") return 0;
    return this.turnLead(a, Math.abs(norm180(bearing(at(l), at(n)) - this.course())));
  }
  private turnLead(a: Aircraft, turn: number): number {
    const radius = a.gs ** 2 / (68625 * Math.tan(20 * Math.PI / 180));
    return turn < 2 ? 0 : clamp(radius * Math.tan(Math.min(turn, 120) * Math.PI / 360), 0, 2);
  }
  /** On a heading leg: has the airplane reached the next leg's course? Turns early enough to roll out on it. A slow airplane can finish the
   *  turn before the course and be left on a heading that leads away from it (Chesapeake ILS 5: heading 190 to join the 216 radial). Then
   *  the course becomes active as soon as the heading is reached, so the needle shows which way to turn to join it. */
  private intercepts(a: Aircraft, next: NavLeg): boolean {
    const course = trueCourse(next, this.ap.airport), o = offset(at(next), course, a), turn = norm180(course - a.track);
    this.side ||= Math.sign(o.cross) || 1;
    if (o.cross * this.side <= 0) return true;                           // crossed it
    const heading = this.course();
    if (Math.abs(norm180(heading - a.hdg)) < 3 && Math.sin((heading - course) * Math.PI / 180) * this.side >= 0) return true;
    const closing = Math.sin((a.track - course) * Math.PI / 180) * this.side < 0;
    return closing && Math.abs(o.cross) <= this.turnLead(a, Math.abs(turn)) * Math.abs(Math.sin(turn * Math.PI / 180));
  }

  /** `obs`: the course (true) the pilot selected in OBS mode, which also stops sequencing. */
  update(a: Aircraft, obs: number | null = null): Guidance {
    this.message = undefined;
    if (!this.susp && !this.hold && obs === null) this.sequence(a);
    if (this.hold) this.flyHold(a);
    if (!this.missed) {
      const near = this.ap.gps && this.ap.map >= 0 && this.active <= this.ap.map && (this.active > this.ap.faf || (this.active === this.ap.faf && distance(a, at(this.leg())) <= 2));
      this.mode = near ? this.ap.service! : distance(a, this.ap.airport) <= 31 ? "TERM" : "ENR";
    }
    return this.read(a, obs);
  }
  private sequence(a: Aircraft) {
    for (let guard = 0; guard < 4; guard++) {
      const l = this.leg(), next = this.leg(this.active + 1);
      if (this.isHold(l)) return this.enterHold(a);
      if (l.type === "CA") { if (a.alt < l.alt!) return; this.go(this.active + 1, a); this.mode = "TERM"; continue; }
      if (l.type === "VI") { if (!next?.fix || !this.intercepts(a, next)) return; this.go(this.active + 1, a); continue; }
      if (offset(at(l), this.course(), a).along < -this.lead(a)) return;
      if (this.active === this.ap.map) { this.susp = true; this.message = "SUSP: past the missed approach point"; return; }
      if (!next) return;                                               // the last fix stays active, FROM
      if (this.isHold(next)) { const c = this.course(); this.go(this.active + 1, a); return this.enterHold(a, c); }
      this.go(this.active + 1, a);
    }
  }
  private enterHold(a: Aircraft, arriving = a.track) {
    const l = this.leg(), inbound = trueCourse(l, this.ap.airport);
    this.hold = { fix: at(l), name: l.fix!, inbound, turn: l.turn ?? "R", nm: l.distance ?? (l.minutes ?? 1) * a.gs / 60,
      entry: holdEntry(arriving, inbound, l.turn ?? "R"), stage: "ENTRY", laps: 0 };
    this.susp = l.type === "HM";                                       // a manual hold waits for the pilot
    this.message = `HOLD ${this.hold.entry}`;
  }
  private flyHold(a: Aircraft) {
    const h = this.hold!, o = offset(h.fix, h.inbound, a);
    if (h.stage !== "INBOUND") { if (-o.along >= h.nm) h.stage = "INBOUND"; return; }
    if (o.along < 0) return;
    h.laps++;
    if (this.leg().type === "HF") { this.hold = undefined; this.susp = false; this.go(this.active + 1, a); return; } // course reversal: once
    h.stage = "OUTBOUND";
  }
  private read(a: Aircraft, obs: number | null): Guidance {
    const l = this.leg(), next = this.ap.legs[this.active + 1];
    let dtk: number, xtk: number, dist: number | null, to: boolean;
    if (this.hold) {
      const o = offset(this.hold.fix, this.hold.inbound, a);
      dtk = this.hold.inbound; xtk = o.cross; dist = distance(a, this.hold.fix); to = o.along <= 0;
    } else if (obs !== null && l.fix) {
      const o = offset(at(l), obs, a); dtk = obs; xtk = o.cross; dist = distance(a, at(l)); to = o.along <= 0;
    } else if (l.type === "VI") {
      dtk = this.course(); xtk = 0; dist = null; to = false;
    } else if (l.type === "CA") {
      dtk = this.course(); xtk = offset(this.from, dtk, a).cross; dist = null; to = false;
    } else {
      const o = offset(at(l), this.course(), a);
      dtk = legCourse(this.from, at(l), a); xtk = o.cross; dist = distance(a, at(l)); to = o.along <= 0;
    }
    const scale = fullScale(this.ap, this.mode, a, this.active);
    const onFinal = this.ap.gps && this.ap.service !== "LNAV" && this.ap.map >= 0 && !this.missed && this.active >= this.ap.faf && this.active <= this.ap.map;
    const g = onFinal ? glidepath(this.ap, a) : null;
    return {
      mode: this.mode, susp: this.susp, active: legName(l), next: next && legName(next), ...(l.type === "VI" ? { heading: true, turn: l.turn } : {}),
      dtk: norm360(dtk), xtk, cdi: clamp(-xtk / scale, -1, 1), dist, to, scale,
      gp: g && g.nm > 0 ? { vdi: g.vdi, feet: g.feet } : null, hold: this.hold, message: this.message,
    };
  }
}
