// SPDX-License-Identifier: GPL-2.0-or-later
// The boxes down the left of the MFD. Our Tecnams have no engine strip there; the G950 shows the nearest airport, nearest
// frequencies, destination and time instead. What each box shows, and when, follows Garmin's guide for the P2006T; the
// layout follows our own photo of one of our airplanes. Values we have no FAA data for show as blanks, never as guesses.
import type { NavData } from "./approach.ts";
import type { Cockpit, Point } from "./cockpit.ts";
import { at } from "./approach.ts";
import { inverse, norm360, type LatLon } from "./geo.ts";

export type Mode = "AUTO" | "DEST";
export interface Line { label?: string; value?: string; white?: boolean }                 // no label: centered
export interface Box { title: string; lines: Line[] }
type Field = NavData["airports"][number];
export const BLANK = "____";
const COMPASS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];

/** Where the plan ends, and the miles left to fly to it. The approach's airport counts once the approach is active. */
export function destination(c: Cockpit): { field: Field; nm: number | null } | null {
  const { route, activeLeg, directFrom } = c.s, field = (p?: string | Point) => c.nav.airports.find((f) => f.id === (typeof p === "string" ? p : p?.id));
  const off = directFrom?.offRoute, offField = field(off);
  if (offField) return { field: offField, nm: inverse(c.a, offField).nm };
  const flying = route[activeLeg], start = route.findIndex((r) => typeof r !== "string" && r.approach);
  const onApproach = typeof flying === "object" && !!flying.approach, legs = c.gps?.ap.legs;
  let end = -1;
  if (onApproach) end = c.gps ? c.gps.ap.map : -1;
  else for (let i = (start < 0 ? route.length : start) - 1; i >= 0; i--) if (field(route[i])) { end = i; break; }
  const f = onApproach ? c.nav.airports.find((q) => q.id === c.field.id) : field(route[end]);
  if (!f) return null;
  if (!legs || off || activeLeg < 0 || end < activeLeg) return { field: f, nm: onApproach ? inverse(c.a, f).nm : null };
  let nm = 0, p: LatLon = c.a;
  for (const l of legs.slice(activeLeg, end + 1)) if (l.fix && l.type !== "HM") { nm += inverse(p, at(l)).nm; p = at(l); }
  return { field: f, nm };
}
export function nearest(c: Cockpit): { field: Field; nm: number } | null {
  const all = c.nav.airports.map((field) => ({ field, nm: inverse(c.a, field).nm })).sort((a, b) => a.nm - b.nm);
  return all[0] && all[0].nm <= 200 ? all[0] : null;
}
const hms = (sec: number) => { const s = Math.round(sec); return [s / 3600, s / 60 % 60, s % 60].map((v) => String(Math.floor(v)).padStart(2, "0")).join(":"); };

function airport(c: Cockpit, f: Field, o: { position: boolean; com: boolean; route?: number | null; tpa: boolean; weather?: boolean; runways: number }): Line[] {
  const from = inverse(f, c.a), to = inverse(c.a, f), out: Line[] = [{ value: f.id }, { value: f.name.slice(0, 15).trim() }];
  if (o.position) {
    out.push({ label: "POS", value: `${from.nm.toFixed(1)}NM ${COMPASS[Math.round(norm360(from.course) / 45) % 8]}` });
    const fpm = c.a.onGround || c.a.gs < 30 || to.nm < 0.05 ? NaN : (f.elev - c.a.alt) / (to.nm / c.a.gs * 60);
    out.push({ label: "VSR", value: Math.abs(fpm) <= 5000 ? `${Math.round(fpm / 10) * 10}FPM` : BLANK });
  }
  out.push({ label: "BRG", value: `${String(Math.round(norm360(to.course - c.field.magVar)) || 360).padStart(3, "0")}°` });
  if (o.route !== undefined) out.push({ label: "DIS", value: o.route === null ? BLANK : `${o.route.toFixed(1)}NM` });
  if (o.tpa) out.push({ label: "TPA", value: BLANK });                                   // traffic pattern altitudes are not in the FAA procedure file
  const freqs = (c.s.airports as { id: string; freqs?: { use: string; freq: string }[] }[]).find((q) => q.id === f.id)?.freqs ?? [];
  const get = (use: string) => freqs.find((q) => q.use === use)?.freq;
  if (o.com) out.push({ label: get("TOWER") ? "TWR" : "COM", value: get("TOWER") ?? get("CTAF") ?? BLANK });
  const wx = ["ATIS", "ASOS", "AWOS"].find(get) ?? "ATIS";
  if (o.weather) out.push({ label: wx, value: get(wx) ?? BLANK });
  if (o.runways) out.push({ value: "LONGEST RUNWAY", white: true });
  for (const r of f.runways.slice(0, o.runways)) out.push({ value: r.id }, { value: `${r.length}x${r.width}FT` });
  return out;
}

export function boxes(c: Cockpit, mode: Mode, now: Date): Box[] {
  const near = nearest(c), dest = destination(c), same = !!near && near.field === dest?.field, full = mode === "DEST" || same;
  const out: Box[] = [{ title: "NRST APT", lines: near ? airport(c, near.field, { position: true, com: !same, tpa: !same, runways: same ? 0 : 1 }) : [{ value: "NONE WITHIN 200NM", white: true }] }];
  if (mode === "AUTO") {
    const ids = c.s.airports as { id: string; lat: number; lon: number; freqs?: { use: string; freq: string }[] }[];
    const wx = ids.filter((f) => f.freqs?.some((q) => q.use === "ATIS")).sort((a, b) => inverse(c.a, a).nm - inverse(c.a, b).nm)[0];
    out.push({ title: "NRST FREQ", lines: [{ value: "ARTCC", white: true }, { value: BLANK }, { value: "ATIS", white: true },
      { value: wx ? `${wx.id} ${wx.freqs!.find((q) => q.use === "ATIS")!.freq}` : BLANK }] });
  }
  out.push({ title: "DEST APT", lines: dest ? airport(c, dest.field, { position: full, com: full, route: dest.nm, tpa: full, weather: full, runways: full ? 2 : 1 })
    : [{ value: "NO DESTINATION", white: true }, { value: "AIRPORT", white: true }] });
  const ete = dest?.nm != null && c.a.gs > 30 ? dest.nm / c.a.gs * 3600 : null, time: Line[] = [];
  if (dest) time.push({ label: "ETE", value: ete === null ? BLANK : hms(ete) }, { label: "ETA", value: ete === null ? BLANK : new Date(+now + ete * 1000).toTimeString().slice(0, 5) });
  out.push({ title: "TIME", lines: [...time, { label: "FLT", value: hms(c.flown) }] });
  return out;
}
