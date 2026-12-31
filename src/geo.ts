// SPDX-License-Identifier: GPL-2.0-or-later
// Shortest-path math on the WGS84 earth, the shape GPS and the FAA's published courses use (Vincenty 1975). Degrees, nautical
// miles, feet, true north. A round earth is up to 0.16 degrees out near Fresno, enough to show 293 where the chart says 292.
export interface LatLon { lat: number; lon: number }
const A = 6378137 / 1852, F = 1 / 298.257223563, B = A * (1 - F), R = 3440.065, D = Math.PI / 180;
export const FT_PER_NM = 6076.12;
export const norm360 = (a: number) => ((a % 360) + 360) % 360;
/** Signed smallest angle, -180..180. */
export const norm180 = (a: number) => norm360(a + 180) - 180;
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Distance and true course from a to b. */
export function inverse(a: LatLon, b: LatLon): { nm: number; course: number } {
  const L = (b.lon - a.lon) * D, u1 = Math.atan((1 - F) * Math.tan(a.lat * D)), u2 = Math.atan((1 - F) * Math.tan(b.lat * D));
  const s1 = Math.sin(u1), c1 = Math.cos(u1), s2 = Math.sin(u2), c2 = Math.cos(u2);
  let l = L, ss = 0, cs = 1, sg = 0, ca = 1, cm = 0, x = 0, y = 1;
  for (let i = 0; i < 20; i++) {
    x = c2 * Math.sin(l); y = c1 * s2 - s1 * c2 * Math.cos(l);
    ss = Math.hypot(x, y); if (ss < 1e-15) return { nm: 0, course: 0 };
    cs = s1 * s2 + c1 * c2 * Math.cos(l); sg = Math.atan2(ss, cs);
    const sa = c1 * x / ss; ca = 1 - sa * sa; cm = ca ? cs - 2 * s1 * s2 / ca : 0;
    const C = F / 16 * ca * (4 + F * (4 - 3 * ca)), was = l;
    l = L + (1 - C) * F * sa * (sg + C * ss * (cm + C * cs * (2 * cm * cm - 1)));
    if (Math.abs(l - was) < 1e-12) break;
  }
  const [k, ds] = series(ca, ss, cs, cm);
  return { nm: B * k * (sg - ds), course: norm360(Math.atan2(x, y) / D) };
}
/** Vincenty's correction terms, shared by both directions. */
function series(ca: number, ss: number, cs: number, cm: number): [number, number] {
  const u = ca * (A * A - B * B) / (B * B), k = 1 + u / 16384 * (4096 + u * (-768 + u * (320 - 175 * u))), q = u / 1024 * (256 + u * (-128 + u * (74 - 47 * u)));
  return [k, q * ss * (cm + q / 4 * (cs * (2 * cm * cm - 1) - q / 6 * cm * (4 * ss * ss - 3) * (4 * cm * cm - 3)))];
}
export const distance = (a: LatLon, b: LatLon) => inverse(a, b).nm;
export const bearing = (a: LatLon, b: LatLon) => inverse(a, b).course;
export function destination(a: LatLon, brg: number, nm: number): LatLon {
  const sb = Math.sin(brg * D), cb = Math.cos(brg * D), t1 = (1 - F) * Math.tan(a.lat * D), c1 = 1 / Math.hypot(1, t1), s1 = t1 * c1;
  const s0 = Math.atan2(t1, cb), sa = c1 * sb, ca = 1 - sa * sa;
  let sg = nm / B, ss = 0, cs = 1, cm = 1;
  for (let i = 0; i < 20; i++) {
    ss = Math.sin(sg); cs = Math.cos(sg); cm = Math.cos(2 * s0 + sg);
    const [k, ds] = series(ca, ss, cs, cm), was = sg;
    sg = nm / (B * k) + ds;
    if (Math.abs(sg - was) < 1e-13) break;
  }
  ss = Math.sin(sg); cs = Math.cos(sg); cm = Math.cos(2 * s0 + sg);
  const lat = Math.atan2(s1 * cs + c1 * ss * cb, (1 - F) * Math.hypot(sa, s1 * ss - c1 * cs * cb));
  const l = Math.atan2(ss * sb, c1 * cs - s1 * ss * cb), C = F / 16 * ca * (4 + F * (4 - 3 * ca));
  return { lat: lat / D, lon: a.lon + (l - (1 - C) * F * sa * (sg + C * ss * (cm + C * cs * (2 * cm * cm - 1)))) / D };
}
/** Where p sits against the line through `at` on `course`: along (nm past `at`) and cross (nm, right of course is positive). */
export function offset(at: LatLon, course: number, p: LatLon): { along: number; cross: number } {
  const v = inverse(at, p), d = v.nm / R, a = (v.course - course) * D;
  const cross = Math.asin(Math.sin(d) * Math.sin(a));
  return { along: Math.atan2(Math.sin(d) * Math.cos(a), Math.cos(d)) * R, cross: cross * R };
}
