// SPDX-License-Identifier: GPL-2.0-or-later
// The page: draws both displays from the cockpit and turns the controls into commands.
import { exceedances, SPEEDS } from "../src/aircraft.ts";
import type { NavData } from "../src/approach.ts";
import { Cockpit, type Point } from "../src/cockpit.ts";
import { command, START, type Controls } from "../src/controls.ts";
import { norm360 } from "../src/geo.ts";
import { boxes, type Mode } from "../src/strip.ts";
import { begin, PLACES, type Start } from "./starts.ts";
import { drawStrip, frame as drawFrame } from "./frame.ts";
import { standby } from "./standby.ts";
import { keys } from "./keys.ts";
import { phone } from "./phone.ts";
import { school } from "./school.ts";
// @ts-ignore plain JavaScript
import { GlassMfd, GlassPfd } from "../vendor/webglass/dist/glass-pfd.js";
// @ts-ignore plain JavaScript
import { approachPatch, approachPoints } from "../vendor/webglass/dist/nav.js";

const $ = <T extends HTMLElement = HTMLElement>(q: string) => document.querySelector<T>(q)!;
/** The FAA data: inside the page when it has been packed into one file (tools/pack.mjs), else from the data folder. */
const load = async (name: string): Promise<NavData> => { const packed = document.getElementById(`data-${name}`); return packed ? JSON.parse(packed.textContent!) : (await fetch(`../data/${name}.json`)).json(); };
let site = PLACES[0], nav: NavData, c: Cockpit, k: Controls = { ...START }, rate = 1, desk: ReturnType<typeof school> | undefined, typing: ReturnType<typeof keys> | undefined;

// Garmin's P2006T guide, p. 61: choosing NAV1 or NAV2 with the CDI softkey also moves the blue tuning box to that radio.
const onChange = (patch: any) => { const n = { NAV1: 1, NAV2: 2 }[patch.cdiSource as string]; if (n) for (const d of [pfd, mfd]) d.c.ui.sel.nav = n; c.change(patch); desk?.touched(); queueMicrotask(() => { c.read(); draw(true); }); };
const speeds = { vso: SPEEDS.white[0], vfe: SPEEDS.white[1], vs1: SPEEDS.green[0], vno: SPEEDS.vno, vne: SPEEDS.vne };
const common = { bezel: true, afcsKeys: false, onChange };                // no autopilot keys until we know what each Tecnam has
const pfd = new GlassPfd($("#pfd"), { ...common, startup: 0, vne: SPEEDS.vne, speedRanges: speeds, vspeeds: { Vr: SPEEDS.vr, Vx: SPEEDS.vx, Vy: SPEEDS.vy } });
const mfd = new GlassMfd($("#mfd"), common);
mfd.set({ range: 20 });
drawFrame(pfd.svg, "Primary flight display"); drawFrame(mfd.svg, "Multifunction display");
// Our Tecnams have no engine strip on the MFD (the AFM and Garmin's guide both say so, and our photos show it). The displays
// come with a Cessna one, so hide it, draw the G950's own boxes in its place, and give softkey 1 its AUTO / DEST switch.
let stripMode: Mode = "AUTO";
const stripGroup = document.createElementNS("http://www.w3.org/2000/svg", "g"), eis = mfd.svg.querySelector('[id$="EISGroup"]')!;
eis.before(stripGroup); eis.remove();
mfd.eis = { paint: () => drawStrip(stripGroup, boxes(c, stripMode, new Date())) };
const softkeys = mfd.c.softkeys.bind(mfd.c);
mfd.c.softkeys = () => softkeys().map((q: { label: string }) => q.label === "ENGINE" ? { label: stripMode, act: () => { stripMode = stripMode === "AUTO" ? "DEST" : "AUTO"; } } : q.label === "SHW CHRT" ? { label: "" } : q);
const drawStandby = standby($("#standby"));
const hand = phone({ pfd, mfd }, {
  press: (side, i) => { desk?.hands(); ({ pfd, mfd })[side].c.input(i); desk?.touched(); c.read(); draw(true); },
  side: (s) => { if (c) mfd.set(c.state()); typing?.use(s); },
});
let slow = 0;
/** The small map shows airways, and the fixes along them, only when the AIRWAY key has them on the big one. */
function draw(all = false) {
  const s = c.state(); pfd.set({ ...s, airways: mfd.c.airways() }); drawStandby(c.a, s.baro, s.alt);
  if (all || performance.now() - slow > 200) { mfd.set(s); slow = performance.now(); say(); hand.paint(); }
}

const loaded = () => c.s.route.some((r) => typeof r !== "string" && r.approach);
const three = (n: number) => String(Math.round(n) || 360).padStart(3, "0");
/** The published course of the active leg, when it follows a VOR's radial and so reads differently on the screens. */
const radialLeg = () => { const l = c.gps?.ap.legs[c.gps.active]; return l?.type === "CF" && l.magVar !== undefined && Math.abs(l.magVar - c.field.magVar) >= 1 ? l.course : undefined; };
/** A short answer to something the student typed. It covers the usual line for a few seconds. */
let notice = "", noticeUntil = 0;
const tell = (text: string) => { notice = text; noticeUntil = performance.now() + 6000; say(); };
const flyingIt = () => { const r = c.s.route[c.s.activeLeg]; return typeof r === "object" && !!r.approach; };
function say() {
  const over = exceedances(c.a), g = c.g, h = g?.hold, src = c.s.cdiSource === "NAV1" || c.s.cdiSource === "NAV2" ? c.s.cdiSource : null;
  let hold = "";                                                          // named even while a lesson is being watched: the lessons point at this line
  const at = c.s.route[c.s.activeLeg], plate = typeof at === "object" ? at.hold?.chart : undefined, radial = g ? radialLeg() : undefined;
  const tip = over.length ? `Too fast. ${over.join(". ")}` : c.a.onGround ? c.a.ias < 1 ? "On the runway. Set a speed to take off." : "Rolling."
    : src && !c.heard[src] ? `No signal on ${src}. Check the frequency, or press CDI for GPS.` : src && g?.susp && !h ? "SUSP: past the missed approach point. Climb, press CDI until it reads GPS, then press SUSP for the missed approach."
    : src && c.heard[src]!.overhead ? `Over ${c.heard[src]!.id}. The needle is no use until you are past it.`
    : !src && g?.heading ? `Heading leg: fly ${String(Math.round(norm360(g.dtk - c.field.magVar))).padStart(3, "0")}°. The needle does nothing until the course to ${g.next}.`
    : !src && !h && radial && !c.s.obs ? `The chart calls this course ${three(radial)}°, counted from the VOR's own north. The screens show ${three(norm360(g!.dtk - c.field.magVar))}°.`
    : c.s.obs ? "OBS: the plan will not move to the next fix." : h ? hold = `Holding at ${h.name}: ${h.entry.toLowerCase()} entry, ${String(Math.round(norm360(h.inbound - c.field.magVar))).padStart(3, "0")}° inbound${plate ? ` (${String(Math.round(plate)).padStart(3, "0")}° as published, counted from the VOR's own north)` : ""}, ${h.turn === "R" ? "right" : "left"} turns, ${h.nm.toFixed(0)} nm legs.`
    : g?.susp ? "SUSP: past the missed approach point. Climb, then press SUSP for the missed approach." : !g && c.s.route.length ? "Flight plan loaded, no leg active." : g && loaded() && !flyingIt() ? "Approach loaded, not active. PROC has Activate Approach." : "";
  const text = over.length ? tip : performance.now() < noticeUntil ? notice : desk?.watching ? hold : desk?.quiet ? "" : tip;      // no tips during a check
  if ($("#msg").textContent !== text) $("#msg").textContent = text;
  $("#msg").className = over.length ? "warn" : ""; typing?.refresh();
}
/** Go to an airport: its area's data, its start buttons, and the list of every approach in the area. */
async function open(id: string, first?: Start, ready?: (c: Cockpit, k: Controls) => void) {
  const place = PLACES.find((p) => p.id === id)!, data = place === site && nav ? nav : await load(place.data); site = place; nav = data;
  $<HTMLInputElement>("#wdir").value = String(Math.round(norm360(nav.runways[site.starts[0].runway!].course + nav.bases[id].magVar) / 10) * 10);   // down the runway
  start(first ?? site.starts[0], ready); press("#place", id);
  $("#starts").replaceChildren(...site.starts.map((s, i) => Object.assign(document.createElement("button"), { textContent: s.label, value: String(i) })));
  const groups = Object.values(nav.bases).map((b) => {
    const g = Object.assign(document.createElement("optgroup"), { label: `${b.id} ${b.name}` });
    g.append(...Object.entries(nav.procedures).filter(([, p]) => p.airport === b.id).map(([key, p]) => new Option(`${b.id} ${p.name}`, key))); return g;
  });
  $("#any").replaceChildren(new Option("Choose an approach", ""), ...groups);
  const old = nav.expires < new Date().toISOString().slice(0, 10);
  $("#data").textContent = `Loaded now: ${Object.keys(nav.bases).join(", ")}. FAA CIFP cycle ${nav.cycle}, effective ${nav.effective} to ${nav.expires}${old ? ". This data has expired" : ""}. The FAA does not endorse this product.`;
}
/** Both displays as they are at power-up: no windows, the map page, the first radios, no minimums. */
function tidy() {
  pfd.c.input({ control: "CLR_HOLD", value: 1 }); Object.assign(pfd.c.ui, { window: null, fpl: false, fplCrsr: false, inset: false, insetRange: 10, dcltr: 0, pan: null, menu: "top", stdBaro: false });
  mfd.c.input({ control: "CLR_HOLD", value: 1 }); mfd.c.ui.pan = null; for (const d of [pfd, mfd]) { Object.assign(d.c.ui.sel, { nav: 1, com: 1 }); d.set({ minimums: null }); }
  mfd.set({ range: 20 });
}
function start(s: Start, ready?: (c: Cockpit, k: Controls) => void) {
  const { a, approach, airport } = begin(nav, s), wind = c?.wind;
  c = new Cockpit(nav, a, airport, s.runway); c.wind = { from: Number($<HTMLInputElement>("#wdir").value) || 0, kt: wind?.kt ?? 0 };
  k = { ...START, ias: a?.ias ?? 0 };
  if (a) {
    const here = { lat: a.lat, lon: a.lon }; c.s.selectedAlt = a.alt; c.s.headingBug = Math.round(norm360(a.hdg - c.field.magVar));
    c.change({ route: [airport], activeLeg: 0, directFrom: here });
    if (approach) {
      const { name, legs } = nav.procedures[approach], p = (c.s.procedures as any[]).find((q) => q.airport === airport && q.name === name);
      c.change({ ...approachPatch([airport], approachPoints(p, "VECTORS") as Point[], "activate", here), activeLeg: 1 + legs.findIndex((l) => l.role === "FAF"), directFrom: null });
      k.lateral = "NAV";
    }
  }
  if (ready) { ready(c, k); c.a.ias = k.ias || c.a.ias; }
  tidy(); c.read(); buttons(); draw(true);
}

const press = (group: string, value: string) => document.querySelectorAll<HTMLButtonElement>(`${group} button`).forEach((b) => b.setAttribute("aria-pressed", String(b.value === value)));
function buttons() {
  press("[data-set=lateral]", k.lateral); press("[data-set=vertical]", k.vertical); press("[data-ias]", String(k.ias)); press("[data-flaps]", c.a.flaps); press("[data-rate]", String(rate));
  $("#gear").setAttribute("aria-pressed", String(c.a.gearDown)); $("#gear").textContent = c.a.gearDown ? "Gear down" : "Gear up";
  $<HTMLInputElement>("#ias").value = String(k.ias);
  for (const id of ["bank", "vs"] as const) { $<HTMLInputElement>(`#${id}`).value = String(k[id]); $(`#${id}v`).textContent = String(k[id]); }
}
$("#controls").addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest("button"); if (!b) return;
  const group = b.parentElement!.dataset;
  if ("rate" in group && desk?.rate(Number(b.value))) return;                // a demonstration is running: this is its speed
  if (e.isTrusted && !("rate" in group)) desk?.hands();
  if (b.parentElement!.id === "place") { desk?.stop(); return void open(b.value); }
  if (b.parentElement!.id === "starts") { desk?.stop(); return start(site.starts[Number(b.value)]); }
  if (group.set) { (k as any)[group.set] = b.value; if (b.value === "HAND") group.set === "lateral" ? k.bank = 0 : k.vs = 0; }
  else if ("ias" in group) k.ias = Number(b.value);
  else if ("flaps" in group) c.a.flaps = b.value as typeof c.a.flaps;
  else if ("rate" in group) rate = Number(b.value);
  else if (b.id === "gear" && !c.a.onGround) c.a.gearDown = !c.a.gearDown;
  if (!("rate" in group)) desk?.touched();
  buttons();
});
$("#controls").addEventListener("input", (e) => {
  const i = e.target as HTMLInputElement, v = Number(i.value);
  if (e.isTrusted && i.id !== "wdir" && i.id !== "wkt") desk?.hands();
  if (i.id === "bank") { k.bank = v; k.lateral = "HAND"; } else if (i.id === "vs") { k.vs = v; k.vertical = "HAND"; }
  else if (i.id === "wdir") c.wind.from = norm360(v); else if (i.id === "wkt") c.wind.kt = Math.max(0, Math.min(40, v));
  if (i.id === "bank" || i.id === "vs") buttons();
});
$("#any").addEventListener("change", (e) => { const q = e.target as HTMLSelectElement; if (q.value) { desk?.stop(); start({ label: "", approach: q.value }); } q.value = ""; });
$("#ias").addEventListener("change", (e) => { k.ias = Math.max(0, Math.min(135, Number((e.target as HTMLInputElement).value) || 0)); buttons(); });

let last = performance.now(), due = 0, polled = 0;
function advance(dt: number, step = 0.05) {
  for (let t = dt * rate; t > 1e-6; t -= step) {
    const ground = c.a.onGround;
    c.tick(Math.min(t, step), command(c.a, c.guide(), k, c.s.headingBug + c.field.magVar, c.s.selectedAlt ?? c.a.alt));
    desk?.tick(Math.min(t, step)); if (!rate) return;
    if (c.a.onGround && !ground) { k.ias = 0; buttons(); }                // landed: bring it to a stop
  }
}
function frame(now: number) {
  requestAnimationFrame(frame);
  if (now - due < 33) return;
  due = now; const dt = Math.min((now - last) / 1000, 0.25); last = now;
  desk?.frame(dt);
  if (rate) { advance(dt); draw(); }
  if (now - polled > 100) { polled = now; desk?.poll(); if (!rate) say(); }
}
await open("KFAT");
typing = keys({ pfd: pfd.c, mfd: mfd.c }, { change: onChange, tell, side: (s) => { if (hand.on) hand.show(s); }, state: () => c.s as any, after: () => { desk?.hands(); desk?.touched(); c.read(); draw(true); } });
desk = school($("#school"), {
  look: { get c() { return c; }, get k() { return k; }, pfd: pfd.c, mfd: mfd.c }, svg: { pfd: pfd.svg, mfd: mfd.svg },
  phone: hand, clock: () => rate, setClock: (n) => { rate = n; buttons(); },
  hands: { push: (side, control, value) => { ({ pfd, mfd })[side].c.input({ control, value }); c.read(); draw(true); }, press: (q) => $(q).click() },
  fly: (s) => { rate = 1; advance(s, 0.125); c.read(); const v = c.state(); pfd.c.set({ ...v, airways: mfd.c.airways() }); mfd.c.set(v); },
  zoom: (big, small) => { if (big && mfd.c.state.range !== big) mfd.set({ range: big }); if (small && pfd.c.ui.insetRange !== small) { pfd.c.ui.insetRange = small; draw(true); } },
  begin: async (place, s, ready) => { $<HTMLInputElement>("#wkt").value = "0"; if (c) c.wind.kt = 0; await open(place, s, ready); },
});
const linked = () => desk!.pick(location.hash.slice(1)); linked(); addEventListener("hashchange", linked);
requestAnimationFrame(frame);
Object.assign(window, { trainer: { get c() { return c; }, get k() { return k; }, get nav() { return nav; }, get phone() { return hand; }, advance, draw, start, open, pfd, mfd, get desk() { return desk; } } });
