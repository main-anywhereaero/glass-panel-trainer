// SPDX-License-Identifier: GPL-2.0-or-later
// Joins the WebGlass displays to our navigator. The displays own what the pilot enters (flight plan, Direct-To, knobs);
// the navigator owns which leg is active, SUSP and the needles. No page code here, so the tests can run it.
import { onRunway, pitchOf, step, turnRate, type Aircraft, type Command, type Wind } from "./aircraft.ts";
import { asPlan, at, legName as label, loadApproach, trueCourse, type Base, type NavData, type NavLeg } from "./approach.ts";
import { bearing, clamp, destination, distance, norm180, norm360, offset, type LatLon } from "./geo.ts";
import { Gps, type Guidance } from "./gps.ts";
import type { Path } from "./pilot.ts";
import { receive, type Signal } from "./radio.ts";

export interface HoldAt { course: number; turn: "L" | "R"; time?: number; distance?: number; chart?: number }          // magnetic, inbound; `chart` when the plate prints another number
export interface Point extends LatLon { id: string; type: string; alt?: string | null; role?: string; approach?: string; hold?: HoldAt }
export type Direct = LatLon & { offRoute?: Point; resume?: Point };
/** The part of the displays' state we read or write. The rest is passed through untouched. */
export interface Shared {
  route: (string | Point)[]; activeLeg: number; directFrom: Direct | null; vtf: boolean; susp: boolean; obs: boolean;
  course: number; cdiSource: string; headingBug: number; selectedAlt: number | null; baro: number;
  radios: { nav1: Nav; nav2: Nav; [k: string]: unknown };
  points: Point[]; airports: { id: string; lat: number; lon: number }[]; [k: string]: unknown;
}
interface Nav { active: number; standby: number; id?: string }
type Source = "GPS" | "NAV1" | "NAV2";
const ACTUAL_BARO = 30.02, same = (a: number, b: number) => Math.abs(a - b) < 0.005;
/** Frequencies the FAA procedure file doesn't carry, typed in from the approach charts, cycle 2613. Other airports have none yet. */
const CHART_FREQS: Record<string, { use: string; freq: string }[]> = Object.fromEntries(Object.entries({
  KFAT: "ATIS 121.350 APPROACH 119.600 TOWER 118.200 GROUND 121.700", KHJO: "ASOS 134.750 APPROACH 123.900 CTAF 122.800",
  KPVG: "AWOS 118.375 APPROACH 118.900 CTAF 122.725", KSFQ: "AWOS 119.375 APPROACH 127.900 CTAF 122.700", KCPK: "AWOS 123.675 APPROACH 118.900 CTAF 123.075",
  KORF: "ATIS 127.150 APPROACH 118.900 TOWER 120.800 GROUND 121.900", KPHF: "ATIS 128.650 APPROACH 125.700 TOWER 118.700 GROUND 121.900 UNICOM 122.950",
  KFKN: "AWOS 124.675 APPROACH 127.900 CTAF 122.800", KAKQ: "ASOS 128.325 APPROACH 127.900 CTAF 122.800", KJGG: "AWOS 120.625 APPROACH 119.450 CTAF 122.800",
  KONX: "AWOS 119.775 APPROACH 123.900 CTAF 122.900", KECG: "ASOS 124.375 APPROACH 119.550 TOWER 120.500 GROUND 121.900 UNICOM 122.950",
}).map(([id, s]) => [id, s.match(/\S+ \S+/g)!.map((q) => ({ use: q.split(" ")[0], freq: q.split(" ")[1] }))]));
/** What the radios start on: tower or CTAF and approach, weather and ground, the airport's localizer, and the nearest VORs. */
function presets(nav: NavData, home: Base) {
  const f = (...uses: string[]) => Number(uses.map((u) => CHART_FREQS[home.id]?.find((q) => q.use === u)?.freq).find(Boolean) ?? 121.5);
  const vors = nav.points.filter((p) => p.type === "VOR" && p.freq && p.magVar !== undefined).sort((a, b) => distance(home, a) - distance(home, b)).map((p) => Number(p.freq));
  const loc = Object.values(nav.localizers).filter((l) => l.airport === home.id).sort((a, b) => Number(!!b.gs) - Number(!!a.gs))[0]?.freq;
  return { nav1: { active: loc ?? vors[0], standby: loc ? vors[1] : vors[2], id: "" }, nav2: { active: loc ? vors[0] : vors[1], standby: loc ? vors[2] : vors[3], id: "" },
    com1: { active: f("TOWER", "CTAF"), standby: f("APPROACH") }, com2: { active: f("ATIS", "ASOS", "AWOS"), standby: f("GROUND", "CTAF") } };
}
const isHoldLeg = (l: NavLeg) => l.type === "HM" || l.type === "HF";
/** Climb and heading legs have no fix, so the displays get stand-in points: 400 ft per nm up the climb course, then where the heading
 *  meets the next published course. */
function spot(airport: Base, legs: NavLeg[], i: number): LatLon {
  const l = legs[i], next = legs[i + 1];
  if (l.fix) return at(l);
  const from = spot(airport, legs, i - 1), course = trueCourse(l, airport);
  if (l.type === "CA") return destination(from, course, clamp((l.alt! - (legs[i - 1].alt ?? 0)) / 400, 0.3, 5));
  const into = trueCourse(next, airport), closing = Math.sin((into - course) * Math.PI / 180);
  return destination(from, course, clamp(offset(at(next), into, from).cross / closing, 1, 10));
}
const altText = (l: NavLeg) => l.alt === undefined ? null : l.alt + (l.altKind === "above" ? "+" : l.altKind === "below" ? "-" : "");

/** Our approaches in the form the displays' PROC pages load. */
export function procedures(nav: NavData) {
  return Object.values(nav.procedures).map((p) => {
    const map = p.legs.findIndex((l) => l.role === "MAP");
    const out = (legs: NavLeg[], own: boolean) => legs.map((l, i) => ({
      fix: label(l), ...spot(nav.bases[p.airport], legs, i), type: l.type, alt: altText(l),
      role: own && i > map ? "MISSED" : own && l.role !== "STEP" ? l.role : undefined }));
    return { airport: p.airport, name: p.name, legs: out(p.legs, true),
      transitions: { VECTORS: [], ...Object.fromEntries(Object.entries(p.transitions).map(([k, v]) => [k, out(v, false)])) } };
  });
}

export class Cockpit {
  /** Seconds in the air since the last takeoff or start. */ flown = 0;
  nav: NavData; a: Aircraft; wind: Wind; s: Shared; g: Guidance | null = null;
  gps: Gps | null = null; private direct: Direct | null = null;
  /** What each NAV radio receives. */ heard: { NAV1: Signal | null; NAV2: Signal | null } = { NAV1: null, NAV2: null };
  /** Selected course (CRS knob) for each source, magnetic. GPS uses its own only in OBS. */ private courses: Record<string, number>;
  /** The display changed itself from GPS to the localizer, once per final approach fix. */ private switched = false;
  /** The airport the student started at. */ home: Base;
  /** The approach in the flight plan, by its key in the data. */ private approach?: string;
  /** Starts on a runway of the first airport, or in the air at `a` with `home` as its airport. */
  constructor(nav: NavData, a?: Aircraft, home = Object.keys(nav.bases)[0], runway?: string) {
    this.nav = nav; const base = this.home = nav.bases[home];
    const r = nav.runways[runway ?? Object.keys(nav.runways).filter((k) => k.startsWith(home)).sort((x, y) => nav.runways[y].length - nav.runways[x].length || (x < y ? 1 : -1))[0]], crs = Math.round(r.course);
    this.a = a ?? onRunway(r, base.elev, r.course + base.magVar);
    this.wind = { from: Math.round(norm360(r.course + base.magVar)), kt: 0 }; this.courses = { GPS: crs, NAV1: crs, NAV2: crs };
    this.s = { route: [], activeLeg: -1, directFrom: null, vtf: false, susp: false, obs: false, course: crs, cdiSource: "GPS",
      headingBug: crs, selectedAlt: 3000, baro: ACTUAL_BARO, points: [...nav.airports.map(({ id, name, lat, lon }) => ({ id, name, type: "APT", lat, lon, towered: nav.airspaces.some((s) => s.id === id) })), ...nav.points],
      airports: nav.airports.map((f) => ({ ...f, freqs: CHART_FREQS[f.id] ?? [], approaches: Object.values(nav.procedures).filter((p) => p.airport === f.id).map((p) => p.name) })),
      procedures: procedures(nav), airspaces: nav.airspaces, airways: nav.airways, runways: nav.airports.flatMap((f) => f.runways.filter((q) => q.ends.length === 2)), magVar: base.magVar,
      radios: presets(nav, base) };
  }
  private get crs() { return this.courses[this.s.cdiSource]; }
  private set crs(v: number) { this.courses[this.s.cdiSource] = v; }
  /** The localizer that guides the approach in the flight plan, if one does. */
  private get localizer() {
    const id = this.gps?.ap.map !== -1 ? this.approach : undefined, key = id && this.nav.procedures[id].localizer;
    return key ? { id: key, ...this.nav.localizers[key] } : undefined;
  }
  /** The displays mark an approach's fixes with its name only, and two airports can have the same one. The fixes tell them apart. */
  private approachIn(route: Shared["route"]): string | undefined {
    const mine = route.filter((r) => typeof r !== "string" && r.approach) as Point[], all = this.nav.procedures;
    const hits = (k: string) => mine.filter((w) => all[k].legs.some((l) => l.fix === w.id && l.lat === w.lat && l.lon === w.lon)).length;
    return Object.keys(all).filter((k) => all[k].name === mine[0]?.approach).sort((a, b) => hits(b) - hits(a))[0];
  }
  /** The airport whose magnetic variation we use: the loaded approach's, so courses read as its chart prints them, or the one started at. */
  get field(): Base { return this.approach ? this.nav.bases[this.nav.procedures[this.approach].airport] : this.home; }
  private mag = (t: number) => norm360(t - this.field.magVar);
  private true = (m: number) => norm360(m + this.field.magVar);

  /** Something the pilot changed on either display. */
  change(patch: Partial<Shared>) {
    const was = this.s, { range: _r, aligning: _a, susp: _s, course, ...rest } = patch;   // SUSP is ours to decide
    this.s = { ...was, ...rest }; if (rest.route) this.approach = this.approachIn(rest.route);
    if (course !== undefined) this.crs = course;
    if (rest.obs && !was.obs && course === undefined) this.crs = was.course;             // OBS starts on the present course
    if (was.obs && rest.obs === false) this.gps?.holdCourse(this.true(this.crs), this.a);
    if (["route", "activeLeg", "directFrom", "vtf"].some((k) => k in patch)) {
      if (rest.route) this.addHolds(was.route);
      this.replan(); this.autoTune(was);
    }
    if (rest.cdiSource && rest.cdiSource !== was.cdiSource) this.setCourse();
  }
  /** Garmin's P2006T guide, p. 100: loading or activating an ILS or localizer approach puts its frequency in a NAV radio. With GPS on
   *  the CDI it goes active; with a NAV radio on the CDI it goes to that radio's standby. */
  private autoTune(was: Shared) {
    const id = this.approach, key = id && this.nav.procedures[id].localizer, flying = (s: Shared) => typeof s.route[s.activeLeg] === "object" && !!(s.route[s.activeLeg] as Point).approach;
    if (!key || id === this.approachIn(was.route) && flying(was) === flying(this.s)) return;
    const f = this.nav.localizers[key].freq, { nav1, nav2 } = this.s.radios, swap = (r: Nav): Nav => ({ ...r, active: f, standby: r.active });
    if (this.s.cdiSource === "GPS") {
      if (same(nav1.active, f) || same(nav2.active, f)) return;
      const second = same(nav2.standby, f) && !same(nav1.standby, f);
      this.s = { ...this.s, radios: { ...this.s.radios, ...(second ? { nav2: swap(nav2) } : { nav1: swap(nav1) }) } };
    } else {
      const k = this.s.cdiSource === "NAV2" ? "nav2" : "nav1", r = this.s.radios[k];
      if (!same(r.active, f)) this.s = { ...this.s, radios: { ...this.s.radios, [k]: { ...r, standby: f } } };
    }
  }
  /** Point the course arrow down the localizer when the CDI comes to it for the loaded approach. */
  private setCourse() {
    const loc = this.localizer, r = this.s.cdiSource === "NAV1" ? this.s.radios.nav1 : this.s.cdiSource === "NAV2" ? this.s.radios.nav2 : null;
    if (loc && r && same(r.active, loc.freq)) this.crs = Math.round(loc.course);
  }
  /** Same guide, p. 61: GPS changes to LOC by itself when the FAF is the active leg, less than 15 nm ahead and being flown toward, the
   *  localizer is tuned, and the GPS needle is within 1.2 of full scale. Vectors to final changes it at once. */
  private autoSwitch() {
    const { g, gps, a, s } = this, loc = this.localizer;
    if (!g || !gps || !loc || gps.active !== gps.ap.faf || s.directFrom?.offRoute) { this.switched = false; return; }
    if (this.switched || s.cdiSource !== "GPS" || s.obs) return;
    const faf = at(gps.ap.legs[gps.ap.faf]), source: Source | null = same(s.radios.nav1.active, loc.freq) ? "NAV1" : same(s.radios.nav2.active, loc.freq) ? "NAV2" : null;
    if (!source) return;
    if (!s.vtf && (this.heard[source as "NAV1" | "NAV2"]?.id !== loc.id || distance(a, faf) >= 15 || Math.abs(norm180(a.track - bearing(a, faf))) >= 90 || Math.abs(g.xtk) >= 1.2 * g.scale)) return;
    this.switched = true; this.s = { ...this.s, cdiSource: source }; this.setCourse();
  }
  /** What "Follow needle" and "Follow glidepath" fly: the source on the CDI. No signal gives null, and the heading bug takes over. */
  guide(): Path | null {
    const src = this.s.cdiSource; if (src === "GPS") return this.g;
    const h = this.heard[src as "NAV1" | "NAV2"]; if (!h) return null;
    if (h.kind === "LOC" && this.switched && !this.s.vtf && this.g && Math.abs(h.cdi) > 1) return this.g;     // GPS steers until the localizer is captured
    return { dtk: h.dtk, xtk: h.overhead ? 0 : h.xtk, gp: h.gs, ...(h.kind === "LOC" && this.nav.localizers[h.id].gs ? { mode: "ILS" as const } : {}) };
  }
  /** The displays drop published holds when they load an approach. Put them back as each approach is loaded. */
  private addHolds(old: Shared["route"]) {
    const { route, activeLeg } = this.s, start = route.findIndex((r) => typeof r !== "string" && r.approach);
    if (start < 0) return;
    const fresh = route.slice(start) as Point[];
    if (old.includes(fresh[0]) || fresh.some((p) => p.hold)) return;                     // an edit, not a load
    const id = this.approach;
    if (!id) return;
    const names = fresh.map((p) => p.id).join();
    // Vectors and a transition that is only a course reversal at the first fix have the same names. Fixes from a transition carry no role.
    for (const t of fresh[0].role ? [undefined] : Object.keys(this.nav.procedures[id].transitions)) {
      const legs = loadApproach(this.nav, id, t).legs;
      if (legs.map(label).filter((f, i, all) => f !== all[i - 1]).join() !== names) continue;
      const out: Point[] = []; let n = 0, active = activeLeg;
      for (const l of legs) {
        if (out.at(-1)?.id !== label(l)) out.push(fresh[n++]);
        if (!isHoldLeg(l)) continue;
        if (activeLeg >= start + n) active++;
        out.push({ ...out.at(-1)!, hold: { course: this.mag(trueCourse(l, this.field)), ...(Math.abs(norm180(this.mag(trueCourse(l, this.field)) - l.course!)) >= 0.5 ? { chart: l.course } : {}), turn: l.turn ?? "R", ...(l.distance ? { distance: l.distance } : { time: l.minutes ?? 1 }) } });
      }
      this.s = { ...this.s, route: [...route.slice(0, start), ...out], activeLeg: active };
      return;
    }
  }
  private legs(route: Shared["route"]): { legs: NavLeg[]; id?: string } {
    const id = this.approach, p = id ? this.nav.procedures[id] : undefined;
    const map = p?.legs.findIndex((l) => l.role === "MAP") ?? -1;
    return { id, legs: route.map((r, i): NavLeg => {
      const w = typeof r === "string" ? [...this.s.points, ...this.s.airports].find((q) => q.id === r) as Point | undefined : r;
      if (!w) throw new Error(`${r} is not in the database`);
      if (w.hold) {                                                    // a published course reversal is flown once; any other hold waits for SUSP
        const once = p && w.approach && w.role !== "MISSED" && Object.values(p.transitions).some((t) => t.some((l) => l.type === "HF" && l.fix === w.id));
        return { type: once ? "HF" : "HM", fix: w.id, lat: w.lat, lon: w.lon, course: w.hold.course, turn: w.hold.turn, distance: w.hold.distance, minutes: w.hold.time };
      }
      const own = p && w.approach ? p.legs.find((l, k) => !isHoldLeg(l) && label(l) === w.id && k > map === (w.role === "MISSED")) : undefined;
      if (own) return i > 0 && own.type === "IF" ? { ...own, type: "TF" } : own;
      return { type: i ? "TF" : "IF", fix: w.id, lat: w.lat, lon: w.lon };
    }) };
  }
  private replan() {
    const { route, activeLeg, directFrom } = this.s, off = directFrom?.offRoute;
    if (!off && (activeLeg < 0 || !route[activeLeg])) { this.gps = null; this.g = null; this.direct = null; return; }
    const { legs, id } = this.legs(off ? [off] : route), ap = asPlan(this.nav, legs, this.home, id), i = off ? 0 : activeLeg;
    if (!this.gps) { this.gps = new Gps(ap); this.gps.active = -1; }
    this.gps.fly(ap, i, directFrom, this.a, !!this.direct && !directFrom);
    this.direct = directFrom;
  }
  /** Move the airplane and the navigator on by dt seconds. */
  tick(dt: number, c: Command) {
    const down = this.a.onGround, near = Object.values(this.nav.bases).reduce((x, y) => distance(this.a, y) < distance(this.a, x) ? y : x);
    this.a = step({ ...this.a, ground: near.elev }, c, this.wind, dt);
    this.flown = this.a.onGround ? this.flown : down ? dt : this.flown + dt;
    this.read();
  }
  read() {
    const { nav1, nav2 } = this.s.radios, loaded = this.localizer?.id, hear = (r: Nav, k: string) => receive(this.nav, r.active, this.a, this.courses[k], this.wind, loaded);
    this.heard = { NAV1: hear(nav1, "NAV1"), NAV2: hear(nav2, "NAV2") };
    this.navigate(); this.autoSwitch();
  }
  private navigate() {
    if (!this.gps) { this.g = null; this.s = { ...this.s, susp: false }; return; }
    const before = this.gps.active, off = this.s.directFrom?.offRoute;
    this.g = this.gps.update(this.a, this.s.obs ? this.true(this.crs) : null);
    this.s = { ...this.s, susp: this.gps.susp };
    if (!off && this.gps.active !== before) {                          // the navigator moved to the next leg
      this.s = { ...this.s, activeLeg: this.gps.active, directFrom: null, vtf: false }; this.direct = null;
    }
  }
  /** Everything both displays need for one frame. */
  state() {
    const { a, g, s } = this, onGps = s.cdiSource === "GPS", inPlan = !s.directFrom?.offRoute;
    const target = this.gps?.ap.legs[this.gps.active], prev = inPlan ? s.route[s.activeLeg - 1] : undefined, now = inPlan ? s.route[s.activeLeg] : s.directFrom!.offRoute;
    const to = now === undefined ? undefined : typeof now === "string" ? now : now.id;
    const fix = target?.fix ? at(target) : typeof now === "object" ? now : undefined;
    const dis = g ? g.dist ?? (fix ? distance(a, fix) : 0) : 0, dtk = g ? this.mag(g.dtk) : null;
    const h = onGps ? null : this.heard[s.cdiSource as "NAV1" | "NAV2"], pointers: Record<string, { id: string; bearing: number; distance: number }> = {};
    for (const k of ["NAV1", "NAV2"] as const) { const v = this.heard[k]; if (v?.bearing != null) pointers[k] = { id: v.id, bearing: v.bearing, distance: v.distance }; }
    if (g && to && fix) pointers.GPS = { id: to, bearing: this.mag(bearing(a, fix)), distance: dis };
    const course = onGps && !s.obs && dtk !== null ? dtk : this.crs;
    return {
      ...s, course, magVar: this.field.magVar, lat: a.lat, lon: a.lon, alt: a.alt + (s.baro - ACTUAL_BARO) * 1000, ias: a.ias, tas: a.tas, groundspeed: a.gs,
      heading: this.mag(a.hdg), track: this.mag(a.track), pitch: pitchOf(a), roll: a.bank, vsi: a.vs, altTrend: a.vs / 10, turnRate: turnRate(a),
      wind: { direction: this.wind.from, speed: this.wind.kt }, oat: 15 - a.alt * 0.00198,
      cdiValid: onGps ? !!g : !!h && !h.overhead, cdiDots: h ? clamp(h.cdi * 2, -2.4, 2.4) : onGps && g && !g.heading ? clamp(-g.xtk / g.scale * 2, -2.4, 2.4) : 0, from: onGps ? !!g && !g.to : !!h && !h.to, xtk: g?.xtk ?? 0,
      gpsMode: g?.heading ? "HDG LEG" : g?.mode ?? "ENR", gs: onGps ? g?.gp && !s.obs ? g.gp.vdi : null : h?.gs ? h.gs.vdi : null, dtk,
      radios: { ...s.radios, nav1: { ...s.radios.nav1, id: this.heard.NAV1?.id ?? "" }, nav2: { ...s.radios.nav2, id: this.heard.NAV2?.id ?? "" } },
      ete: g && a.gs > 30 ? dis / a.gs * 3600 : null,
      leg: g && to ? { from: s.directFrom && !s.vtf ? null : prev === undefined ? null : typeof prev === "string" ? prev : prev.id, to, dis, brg: this.mag(fix ? bearing(a, fix) : g.dtk) } : null,
      bearings: pointers,
      fd: null, afcs: null,
    };
  }
}
