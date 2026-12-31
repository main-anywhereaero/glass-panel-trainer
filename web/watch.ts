// SPDX-License-Identifier: GPL-2.0-or-later
// Watch: the trainer takes a lesson or a check ride itself, on the real knobs and buttons, with a line for each thing it does.
// The airplane stands still while something is read or pressed, and long quiet legs run faster. DRAFT: how we fly it, until a CFI agrees.
// No page code, so the tests can watch every one to the end.
import { at } from "../src/approach.ts";
import type { Cockpit } from "../src/cockpit.ts";
import type { Side } from "../src/entry.ts";
import { distance, norm180 } from "../src/geo.ts";
import type { Ride } from "./check.ts";
import type { Slip } from "../src/controls.ts";
import { active, BASE, final29, fmt, HOLDING, LAST, SOUTH, type Find, type Look, type Run, type South } from "./lessons.ts";
// @ts-ignore plain JavaScript
import { RANGES } from "../vendor/webglass/dist/map.js";

/** The closest map range that still shows something this far away, with the airplane in the middle. */
export const fit = (nm: number): number => RANGES.find((r: number) => r >= 5 && r >= nm * 1.1) ?? 200;
/** Keeps the maps useful while something is being shown: the big one frames the airplane and the fix it is flying to, the small one the
 *  airplane and the airport. The big one changes only when the leg does, so a student can turn the knob in between. */
export class Zoom {
  private leg = ""; private shows = 0;
  big(c: Cockpit): number | undefined {
    const g = c.g, leg = g ? `${active(c)} ${c.s.activeLeg} ${!!g.hold}` : ""; if (!g) return undefined;
    const want = g.hold ? fit(g.hold.nm + 3) : fit(g.dist ?? 0); if (leg === this.leg && want <= this.shows) return undefined;   // on vectors the fix gets farther away
    this.leg = leg; return this.shows = want;
  }
  small(c: Cockpit, now: number): number { const nm = distance(c.a, c.field), want = fit(nm); return want > now || want < now * 0.6 ? want : now; }
}

/** One thing done, and the line that says so. `fly` presses nothing: the airplane goes until it is true, `pace` times faster than the playback speed. */
export type Move = { now: string } & ({ push: [Side, string, number] } | { press: string } | { click: Find } | { fly: () => boolean; pace: number; /** What to look at meanwhile. */ look?: Find });
export type Script = (l: Look) => Generator<Move>;
export interface Hands { push(side: Side, control: string, value: number): void; press(selector: string): void }
export const SPEEDS = [0.5, 1, 2, 4, 8];
/** Seconds at 1x: a new control lights up, and its caption is read, before it is pressed. Its next clicks come quickly. */
const LEAD = 1, REPEAT = 0.09, SETTLE = 0.7, FASTEST = 60;
const words = (t: string) => t.split(/\s+/).filter(Boolean);
export const reading = (...t: string[]) => 0.8 + words(t.join(" ")).length / 3.5;
/** How long a caption has to stay up. Only its new words count: "turn to R." after "turn to F." is one word to read, not six. */
export const caption = (now: string, before: string[]) => { const old = new Set(before.flatMap(words)); return 0.8 + words(now).filter((w) => !old.has(w)).length / 3.5; };

export class Player {
  i = 0; speed = 1; playing = true; over = false; /** What it is doing. */ now = ""; /** Where. */ at?: Move; /** It could not go on. */ stuck = false;
  private look: Look; private hands: Hands; private steps: { say: string; go: Script }[]; private run?: Run;
  private script: Generator<Move>; private due?: Move; private flying?: Move & { fly: () => boolean; pace: number }; private wait = 0; private flew = 0; private key = ""; /** The last captions, how long this one needs, and how long it has been up. */ private said: string[] = []; private need = 0; private up = 0;
  constructor(look: Look, hands: Hands, steps: { say: string; go: Script }[], run?: Run) { this.look = look; this.hands = hands; this.steps = steps; this.run = run; this.script = this.begin(); }
  get say() { return this.steps[this.i]?.say ?? ""; }
  get length() { return this.steps.length; }
  /** How fast the airplane's clock should run now. */
  get clock() { return this.playing && this.flying ? Math.min(FASTEST, this.speed * this.flying.pace) : 0; }
  get inFlight() { return !!this.flying; }
  private begin() { this.now = ""; this.at = undefined; this.key = ""; this.wait = reading(this.run?.note ?? "", this.say); return this.steps[this.i].go(this.look); }
  /** Real seconds going by. */
  tick(dt: number) {
    if (!this.playing) return;
    this.wait -= dt * this.speed; this.up += dt * this.speed;
    while (this.wait <= 0 && !this.flying && !this.over) this.next();
  }
  private next() {
    if (this.due) {
      const m = this.due; this.due = undefined;
      if ("push" in m) this.hands.push(...m.push); else if ("press" in m) this.hands.press(m.press);
      else if ("click" in m) { const [a, b, c, d] = m.click.box; this.run?.click(m.click.screen, (a + c) / 2, (b + d) / 2); }
      this.wait += "push" in m ? 0 : SETTLE; return;
    }
    const { value: m, done } = this.script.next();
    if (done) return this.finishStep();
    if (m.now !== this.now) { this.now = m.now; this.need = caption(m.now, this.said); this.up = 0; this.said = [...this.said, m.now].slice(-2); }
    if ("fly" in m) { this.at = m.look && m; this.key = ""; if (!m.fly()) { this.flying = m; this.flew = 0; } return; }
    const key = `${m.now} ${"push" in m ? m.push.join(" ") : "press" in m ? m.press : ""}`, again = key === this.key;
    this.key = key; if (!again) this.at = m; this.due = m; this.wait = Math.max(this.wait, 0) + (again ? REPEAT : Math.max(LEAD, this.need - this.up));
  }
  /** Lessons decide for themselves that a step was done; the demonstration gets no favors. */
  private finishStep() {
    if (this.run) { if (this.run.i === this.i) this.run.poll(); if (this.run.i <= this.i) { this.stuck = this.over = true; return; } this.i = this.run.i; } else this.i++;
    if (this.i >= this.steps.length) { this.over = true; this.now = ""; this.at = undefined; } else this.script = this.begin();
  }
  /** The airplane has moved. Ends the wait the moment it is over, not at the next drawing. If that was quicker than anyone can read, the airplane stands still until the words are read. */
  flown(dt: number) {
    if (!this.flying) return;
    this.flew += dt;
    if (this.flying.fly()) { this.flying = undefined; this.wait = Math.max(SETTLE, this.need - this.up); } else if (this.flew > 3600) { this.flying = undefined; this.stuck = this.over = true; }
  }
  /** The check ride is over, so this is too. */
  end() { this.over = true; this.flying = undefined; }
  /** The rest of this step, at once. `fly` moves the airplane that many seconds. */
  finish(fly: (seconds: number) => void) { const from = this.i; while (this.i === from && !this.over) if (this.flying) fly(0.25); else this.next(); }
}

// ---- The moves the scripts are made of
const R: Side = "mfd", L: Side = "pfd";
const push = (side: Side, control: string, now: string, value = 1): Move => ({ push: [side, control, value], now });
const press = (selector: string, now: string): Move => ({ press: selector, now });
const fly = (until: () => boolean, now: string, pace = 1, look?: Find): Move => ({ fly: until, now, pace, look });
function* turn(side: Side, control: string, now: string, until: () => boolean, value = 1): Generator<Move> {
  for (let i = 0; !until(); i++) { if (i > 400) throw new Error(`${control} never got there`); yield push(side, control, now, value); }
}
const NAV = "[data-set=lateral] button[value=NAV]", ALT = "[data-set=vertical] button[value=ALT]", GP = "[data-set=vertical] button[value=GP]", KT = (n: number) => `[data-ias] button[value='${n}']`, GEAR = "#gear", FLAPS_UP = "[data-flaps] button[value=UP]";
const flow = (l: Look) => l.mfd.window?.flow, radio = (l: Look, k: "com1" | "nav1") => (l.c.s.radios as any)[k];
/** Click the place a step asks for; its hint says where that is. */
const point: (i: number) => (run: Run) => Script = (i) => (run) => function* () { const s = run.lesson.steps[i]; yield { click: s.find!, now: s.hint }; };

function* spell(word: string): Generator<Move> {
  for (const [i, ch] of [...word].entries()) {
    if (i) yield push(R, "FMS_OUTER", `Large FMS ring: over to letter ${i + 1}.`);
    for (let n = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789".indexOf(ch) + 1; n > 0; n--) yield push(R, "FMS_INNER", `Small FMS ring: turn to ${ch}.`);
  }
}
function* directTo(word: string): Generator<Move> {
  yield push(R, "DTO", "Press Direct-To."); yield push(R, "FMS_OUTER", "Large FMS ring left, to the name.", -1); yield* spell(word); yield push(R, "ENT", `ENT: ${word} is right.`);
}
function* newPoint(word: string): Generator<Move> { yield push(R, "FMS_INNER", "First turn of the small ring opens the window."); yield* spell(word); yield push(R, "ENT", `ENT: ${word} goes in.`); }
/** Thousands with the large ring, then hundreds with the small one. */
function* altitude(l: Look, to: number): Generator<Move> {
  const off = () => to - l.c.s.selectedAlt!;
  while (Math.abs(off()) >= 1000) yield push(L, "ALT_OUTER", `ALT knob, large ring: thousands, toward ${fmt(to)}.`, Math.sign(off()));
  while (off()) yield push(L, "ALT_INNER", `ALT knob, small ring: hundreds, to ${fmt(to)}.`, Math.sign(off()));
}
function* pickApproach(l: Look, name: string): Generator<Move> { yield* turn(R, "FMS_INNER", `Small FMS ring: down the list to ${name}.`, () => { const f = flow(l); return f.procs()[f.apr].name === name; }); yield push(R, "ENT", `ENT: ${name}.`); }
function* pickVia(l: Look, via: string): Generator<Move> { yield* turn(R, "FMS_INNER", `Small FMS ring: transition ${via}.`, () => { const f = flow(l); return f.transitions()[f.trans] === via; }); yield push(R, "ENT", `ENT: join at ${via}.`); }
function* minimums(l: Look, ft: number): Generator<Move> { yield push(R, "FMS_INNER", "Small FMS ring: minimums from OFF to BARO."); yield push(R, "ENT", "ENT."); yield* turn(R, "FMS_INNER", `Small FMS ring: minimums ${ft}, in tens.`, () => flow(l).baro >= ft); }
function* loadIt(l: Look): Generator<Move> {
  yield* turn(R, "ENT", "ENT, until LOAD? is lit.", () => flow(l).grp === "LOAD"); yield push(R, "ENT", "ENT on LOAD?");
  if (flow(l)?.view === "ask") yield push(R, "ENT", "It says NOT APPROVED FOR GPS, because an ILS is flown on the radio. ENT.");
}
function* loadApproach(l: Look, name: string, via: string, ft: number): Generator<Move> {
  yield push(R, "PROC", "Press PROC."); yield push(R, "ENT", "SELECT APPROACH is lit. ENT."); yield* pickApproach(l, name); yield* pickVia(l, via); yield* minimums(l, ft); yield* loadIt(l);
}
function* activate(): Generator<Move> { yield push(R, "PROC", "Press PROC again."); yield push(R, "ENT", "ACTIVATE APPROACH is lit. ENT."); }

const cdi = (l: Look, want: string, now: string) => turn(L, "SOFTKEY", now, () => l.c.s.cdiSource === want, 6);
const SUSP = push(L, "SOFTKEY", "Press SUSP, the fifth softkey.", 5);
const to = (c: Cockpit, id: string) => { const q = c.gps?.ap.legs.find((x) => x.fix === id); return q ? distance(c.a, at(q)) : Infinity; };
/** Fast along the leg, slower for the last mile and the turn. */
function* pass(l: Look, fix: string, next: string): Generator<Move> { yield fly(() => to(l.c, fix) < 1 || active(l.c) === next, `Flying to ${fix}.`, 20); yield fly(() => active(l.c) === next, `Coming up on ${fix}.`, 4); }
const settled = (c: Cockpit) => Math.abs(c.g?.cdi ?? 1) < 0.1 && Math.abs(norm180(c.a.track - (c.g?.dtk ?? 0))) < 3;
const path = (l: Look) => Math.abs((l.c.s.cdiSource === "GPS" ? l.c.g?.gp?.vdi : l.c.heard.NAV1?.gs?.vdi) ?? 1);
function* capture(l: Look): Generator<Move> {
  yield fly(() => path(l) < 0.9, "Level, waiting for the diamond to come off the top.", 20); yield fly(() => path(l) < 0.2, "The diamond is moving down.", 4); yield press(GP, "Follow glidepath.");
}
const COURSE: Find = { screen: "pfd", box: [384, 505, 534, 665] }, DIAMOND: Find = { screen: "pfd", box: [664, 145, 708, 412] }, SPEED: Find = { screen: "pfd", box: [150, 105, 245, 490] };
/** Down to minimums the way a person flies it: small errors made on purpose, each with its fix, so the symbols move and a student sees what
 *  they mean. About one dot at most, 6 knots at most: inside the instrument rating test standards. All of it is over before the last hundred feet. */
const down = function* (l: Look, da: number): Generator<Move> {
  const { c, k } = l, gps = c.s.cdiSource === "GPS", needle = () => (gps ? c.g?.cdi : c.heard.NAV1?.cdi) ?? 0, diamond = () => (gps ? c.g?.gp?.vdi : c.heard.NAV1?.gs?.vdi) ?? 0;
  const under = (ft: number) => c.a.alt < da + ft, slip = (s?: Slip) => { k.slip = s; };
  yield fly(() => Math.abs(diamond()) < 0.06 || under(1000), "Everything centered. Now watch what small errors look like.", 3);
  slip({ track: 8 }); yield fly(() => needle() <= -0.48 || under(750), "Heading a few degrees too far right. The needle slides left: the course is to your left.", 3, COURSE);
  slip({ track: -9 }); yield fly(() => needle() > -0.1 || under(560), "One dot left. Turn a few degrees left, toward the needle, until it comes back.", 3, COURSE);
  slip({ fpm: 330 }); yield fly(() => diamond() <= -0.48 || under(420), "Not coming down fast enough. The diamond drops: the glidepath is below you.", 3, DIAMOND);
  slip({ fpm: -250 }); yield fly(() => diamond() > -0.08 || under(300), "One dot high. Lower the nose a little until the diamond comes back up.", 3, DIAMOND);
  slip({ kt: -6, fpm: -160 }); yield fly(() => diamond() >= 0.28 || under(230), "Now slow, 84 instead of 90, and sinking. The diamond climbs: you are low.", 3, SPEED);
  slip({ fpm: 260 }); yield fly(() => diamond() < 0.06 || under(110), "Low and slow, fix it right away. Power up, back to 90, nose up a little.", 3, DIAMOND);
  slip(); yield fly(() => c.a.alt <= da + 7, "Centered again. Needles, altitude, airspeed. Nearly at minimums.", 2);
};
const climb = function* (l: Look): Generator<Move> { yield press(KT(84), "No runway. 84 climb."); yield press(ALT, "Selected altitude: stop going down."); yield fly(() => l.c.a.vs > 250, "Wait until it is climbing."); };
/** Level first, then faster: climb speed is for climbing. */
const holdSpeed = function* (l: Look): Generator<Move> { yield press(KT(HOLDING), `Level. ${HOLDING} for the hold.`); yield fly(() => l.c.a.ias > HOLDING - 2, `Speeding up to ${HOLDING}.`, 2, SPEED); };
const waitSusp = (l: Look) => fly(() => l.c.s.susp, "Climbing on the needle. SUSP lights as the runway goes by.", 4);

const RNAV = "RNAV (GPS) RWY 29R";
type Made = (run: Run) => Script;
const does = (go: Script): Made => () => go;
const nm = (l: Look) => distance(l.c.a, l.c.field);

/** The mini lessons in from the south: the same eight steps at each airport. */
const southern = (s: South): Made[] => [
  does((l) => turn(R, "RANGE", "RANGE knob on the right screen: out, until the airport shows.", () => l.mfd.state.range >= nm(l))),
  does((l) => loadApproach(l, s.name, s.via, Math.ceil(s.da / 10) * 10)),
  does(activate),
  does(function* (l) { yield press(NAV, "Follow needle."); yield* pass(l, s.via, s.next); }),
  does((l) => altitude(l, s.floor)),
  does(function* (l) { yield fly(() => to(l.c, s.turn) < 1 || active(l.c) === s.faf, `Flying to ${s.turn}.`, 20); yield fly(() => active(l.c) === s.faf && settled(l.c), "Watch the turn on the map, and the needle.", 4); }),
  does(function* (l) { yield* altitude(l, s.fafAlt); yield press(KT(90), "90 approach."); yield press(GEAR, "Gear down."); yield fly(() => l.c.a.ias < 95, "Slowing down.", 4); }),
  (run) => function* (l) { yield fly(() => to(l.c, s.faf) < 2.4 || l.c.g?.mode === "LPV", `Level to ${s.faf}. The label still says TERM.`, 20); yield fly(() => l.c.g?.mode === "LPV", "It changes about 2 miles before.", 4); yield* point(7)(run)(l); },
];

const laps = (l: Look) => l.c.g?.hold?.laps ?? 0;
/** Along to where the label changes from TERM to LPV, at Fresno. */
function* lpvAt(l: Look): Generator<Move> { yield fly(() => to(l.c, "STORI") < 2.4 || l.c.g?.mode === "LPV", "Down to 1,800 and level. The label still says TERM.", 20); yield fly(() => l.c.g?.mode === "LPV", "Any moment now.", 4); }
function* vectorsOn(l: Look): Generator<Move> { yield push(R, "PROC", "Press PROC."); yield* turn(R, "FMS_INNER", "Small FMS ring left: ACTIVATE VECTOR-TO-FINAL.", () => flow(l).item === 0, -1); yield push(R, "ENT", "ENT."); }

const DEMOS: Record<string, Made[]> = {
  look: Array.from({ length: 11 }, (_, i) => point(i)),
  setup: [
    does(function* (l) { const mhz = () => Math.floor(radio(l, "com1").standby + 1e-6), off = () => Math.round((radio(l, "com1").standby - 121.35) * 1000); yield* turn(L, "COM_OUTER", "COM knob, large ring: 121.", () => mhz() === 121); yield* turn(L, "COM_INNER", "COM knob, small ring: .350.", () => off() === 0, off() > 0 ? -1 : 1); }),
    does(function* () { yield push(L, "COM_FREQ_TRANSFER", "The two-arrow key: swap."); }),
    does((l) => turn(L, "BARO", "CRS / BARO knob, outer ring: 30.02.", () => Math.abs(l.c.s.baro - 30.02) < 0.004)),
    does(function* () { yield push(L, "HEADING_PRESS", "Push the HDG knob: the bug jumps to the nose, 292."); }),
    does((l) => altitude(l, 2000)),
    does(function* (l) { yield* turn(L, "NAV_OUTER", "NAV knob, large ring: 115.", () => Math.floor(radio(l, "nav1").standby + 1e-6) === 115); yield* turn(L, "NAV_INNER", "NAV knob, small ring: .60.", () => Math.abs(radio(l, "nav1").standby - 115.6) < 0.001); yield push(L, "NAV_FREQ_TRANSFER", "Swap it in."); }),
    does((l) => turn(R, "RANGE", "RANGE knob on the right screen: 10 nm.", () => l.mfd.state.range <= 10, -1)),
    does(function* () { yield push(L, "SOFTKEY", "INSET, the second softkey.", 2); }),
  ],
  direct: [
    does(function* () { yield push(R, "DTO", "Press Direct-To."); }),
    does(function* () { yield push(R, "FMS_OUTER", "Large FMS ring left, to the name.", -1); yield* spell("FRA"); yield push(R, "ENT", "ENT: Friant is right."); }),
    does(function* () { yield push(R, "ENT", "ENT on ACTIVATE?"); }), point(3),
    does(function* (l) { yield press(NAV, "Follow needle."); yield fly(() => settled(l.c), "Turning to Friant.", 4); }),
    does(function* () { yield* directTo("SANGO"); yield push(R, "ENT", "ENT on ACTIVATE?"); }),
  ],
  plan: [
    does(function* () { yield push(R, "FPL", "Press FPL."); }),
    does(function* () { yield push(R, "FMS_CRSR", "Push the FMS knob for a cursor."); yield* newPoint("KFAT"); }),
    does(() => newPoint("FRA")), does(() => newPoint("KHJO")),
    does(function* () { for (let i = 0; i < 2; i++) yield push(R, "FMS_OUTER", "Large FMS ring: back up to FRA.", -1); yield push(R, "CLR", "CLR: take it out?"); yield push(R, "ENT", "ENT: yes."); }),
    does(function* () { yield push(R, "FPL", "FPL again closes it."); }),
  ],
  load: [
    does(function* () { yield push(R, "PROC", "Press PROC."); }), does(function* () { yield push(R, "ENT", "SELECT APPROACH is lit. ENT."); }),
    does((l) => pickApproach(l, RNAV)), does((l) => pickVia(l, "ALTTA")), does((l) => minimums(l, 540)), does(loadIt), does(activate), point(7), point(8),
  ],
  vectors: [
    does((l) => turn(L, "HEADING", "HDG knob: 320.", () => Math.round(l.c.s.headingBug) === 320)),
    does(vectorsOn),
    does(function* (l) { yield fly(() => Math.abs(l.c.g?.cdi ?? 1) < 0.95, "On the heading, waiting for the needle to move.", 8); yield press(NAV, "It is alive. Follow needle."); }),
    does(function* (l) { yield fly(() => settled(l.c), "Turning onto the final course.", 4); }),
  ],
  lpv: [
    does(function* () { yield press(NAV, "Follow needle."); }), does((l) => altitude(l, 1800)), does(function* () { yield press(KT(90), "90 approach."); }), does(function* () { yield press(GEAR, "Gear down. Three green."); }),
    (run) => function* (l) { yield* lpvAt(l); yield* point(4)(run)(l); },
    does(capture), does((l) => altitude(l, 2000)), does((l) => down(l, 533)),
  ],
  missed: [
    does(function* (l) { yield fly(() => l.c.a.alt <= 540, "Down to minimums, looking for the runway."); yield* climb(l); }),
    does(function* () { yield press(GEAR, "Climbing, so gear up."); }), does(function* () { yield press(FLAPS_UP, "Flaps up."); }),
    does(function* (l) { yield waitSusp(l); }), does(function* () { yield SUSP; }),
    does(function* (l) { yield fly(() => l.c.a.alt > 1960 && active(l.c) === "MORLA", "Climbing to 2,000 toward MORLA.", 8); }), does(holdSpeed),
    does(function* (l) { yield fly(() => to(l.c, "MORLA") < 1 || !!l.c.g?.hold, "The hold is drawn on the map.", 20); yield fly(() => !!l.c.g?.hold, "Coming up on MORLA.", 4); }),
    does(function* (l) { yield fly(() => (l.c.g?.hold?.laps ?? 0) >= 1, "Around the hold. Follow the airplane on the map.", 12); }),
  ],
  ils: [
    point(0), point(1), does((l) => cdi(l, "GPS", "CDI, the sixth softkey, until the label says GPS.")), does((l) => cdi(l, "NAV1", "CDI again, until it says LOC1.")),
    does(function* (l) { yield press(NAV, "Follow needle."); yield* altitude(l, 1800); yield press(KT(90), "90 approach."); yield press(GEAR, "Gear down."); }),
    does(capture), does((l) => altitude(l, 5500)),
    does(function* (l) { yield* down(l, 533); yield* climb(l); yield press(GEAR, "Climbing, so gear up."); }),
    does((l) => cdi(l, "GPS", "CDI, until the label is magenta GPS.")), does(function* (l) { yield waitSusp(l); yield SUSP; }),
  ],
  "full-fat": [
    does((l) => loadApproach(l, RNAV, "FRAME", 540)), does(activate),
    does(function* (l) { yield press(NAV, "Follow needle."); yield* pass(l, "FRAME", "SANGO"); }), does((l) => altitude(l, 2700)),
    does(function* (l) { yield press(KT(HOLDING), `${HOLDING} for the hold.`); yield fly(() => to(l.c, "SANGO") < 1 || !!l.c.g?.hold, "Flying to SANGO. The racetrack is where you turn around.", 20); yield fly(() => !!l.c.g?.hold, "Coming up on SANGO.", 4); }),
    does((l) => altitude(l, 2600)),
    does(function* (l) { yield fly(() => l.c.g?.hold?.stage === "INBOUND", "Outbound on 112, for 4 miles.", 12); yield fly(() => active(l.c) === "STORI" && settled(l.c), "Turning back to the inbound course, 292.", 8); }),
    does(function* (l) { yield* altitude(l, 1800); yield press(KT(90), "90 approach."); yield press(GEAR, "Gear down. Three green."); yield fly(() => l.c.a.ias < 95, "Slowing down.", 4); }),
    (run) => function* (l) { yield* lpvAt(l); yield* point(8)(run)(l); },
    does(capture), does((l) => altitude(l, 2000)),
    does(function* (l) { yield* down(l, 533); yield* climb(l); yield press(GEAR, "Climbing, so gear up."); }),
    does(function* (l) { yield waitSusp(l); yield SUSP; }),
    does(function* (l) { yield fly(() => l.c.a.alt > 1960, "Climbing to 2,000 toward MORLA.", 8); yield* holdSpeed(l); }),
    does(function* (l) { yield fly(() => to(l.c, "MORLA") < 1 || !!l.c.g?.hold, "The hold is drawn on the map.", 20); yield fly(() => !!l.c.g?.hold, "Coming up on MORLA.", 4); }),
    does(function* (l) { yield fly(() => laps(l) >= 1, "Flying the entry.", 12); }),
    does(function* (l) { yield fly(() => laps(l) >= 2, "Around the hold. Follow the airplane on the map.", 12); }),
  ],
  "radar-fat": [
    does((l) => loadApproach(l, RNAV, "VECTORS", 540)), does(vectorsOn),
    does(function* (l) { yield fly(() => final29(l.c).out >= BASE, "Downwind on 112.", 20); }),
    does((l) => turn(L, "HEADING", "HDG knob, left: 020.", () => Math.round(l.c.s.headingBug) === 20, -1)),
    does(function* (l) { yield fly(() => final29(l.c).left <= LAST && Math.abs(norm180(l.c.a.hdg - l.c.field.magVar - 20)) < 20, "Base leg. The course line is coming closer.", 8); }),
    does(function* (l) { yield* turn(L, "HEADING", "HDG knob, left: 320.", () => Math.round(l.c.s.headingBug) === 320, -1); yield* altitude(l, 2600); }),
    does(function* (l) { yield fly(() => Math.abs(l.c.g?.cdi ?? 1) < 0.95, "On the heading, waiting for the needle to move.", 8); yield press(NAV, "It is alive. Follow needle."); }),
    does(function* (l) { yield fly(() => settled(l.c), "Turning onto the final course.", 4); }),
    does(function* (l) { yield* altitude(l, 1800); yield press(KT(90), "90 approach."); yield press(GEAR, "Gear down. Three green."); yield fly(() => l.c.a.ias < 95, "Slowing down.", 4); }),
    (run) => function* (l) { yield* lpvAt(l); yield* point(9)(run)(l); },
    does(capture), does((l) => altitude(l, 2000)),
    does(function* (l) { yield* down(l, 533); yield fly(() => l.c.a.onGround, "Runway in sight. Staying on the glidepath.", 2); }),
  ],
  ...Object.fromEntries(SOUTH.map((q) => [q.id, southern(q.south)])),
};

/** A check ride, flown to the standard, start to hold. */
function ride(r: Ride): { say: string; go: Script }[] {
  const ils = r.approach.includes("/I"), inside = r.first !== r.via;
  return [
    { say: `Set the altimeter first: ${r.altimeter.toFixed(2)}.`, go: (l) => turn(L, "BARO", `CRS / BARO knob, outer ring: ${r.altimeter.toFixed(2)}.`, () => Math.abs(l.c.s.baro - r.altimeter) < 0.004) },
    { say: `Load the approach. ${inside ? `${r.first} is on the way in from ${r.via}, so that is the transition.` : `The clearance starts at ${r.via}, so that is the transition.`}`, go: (l) => loadApproach(l, l.c.nav.procedures[r.approach].name, r.via, Math.ceil(r.da / 10) * 10) },
    { say: inside ? `Cleared direct ${r.first}, not ${r.via}: use Direct-To.` : `Make it active, so the needle leads to ${r.first}.`, go: function* () { if (inside) { yield* directTo(r.first); yield push(R, "ENT", "ENT on ACTIVATE?"); } else yield* activate(); } },
    { say: "Follow the needle. As each fix goes by, set the altitude the chart gives for the next one, never before.", go: function* (l) {
      yield press(NAV, "Follow needle."); const { legs, faf } = l.c.gps!.ap;
      for (let i = l.c.gps!.active; i <= faf; i = l.c.gps!.active) {
        const q = legs[i], alt = q.fix === r.first ? r.floor : q.alt; if (alt && alt < l.c.s.selectedAlt!) yield* altitude(l, alt);
        if (i === faf) return; yield* pass(l, q.fix!, legs[i + 1].fix!);
      } } },
    { say: `On the final course. 90 knots and gear down before ${r.id === "check-fat" ? "STORI" : "YIBUV"}, and read the label in the compass: ${ils ? "LOC1" : "LPV"}.`, go: function* (l) {
      const { legs, faf } = l.c.gps!.ap, fix = legs[faf].fix!; yield press(KT(90), "90 approach."); yield press(GEAR, "Gear down."); yield fly(() => l.c.a.ias < 95 && settled(l.c), "Slowing down, needle in the center.", 8);
      if (ils) { yield fly(() => l.c.s.cdiSource === "NAV1" || to(l.c, fix) < 2, "The label changes to LOC1 by itself when we are lined up.", 8); yield* cdi(l, "NAV1", "CDI, until the label says LOC1."); }
      else { yield fly(() => l.c.g?.mode === "LPV" || to(l.c, fix) < 0.2, "The label changes to LPV about 2 miles before.", 8); } } },
    { say: "Glidepath next, then the missed approach altitude, so it is ready.", go: function* (l) { const { faf } = l.c.gps!.ap; yield* capture(l); yield fly(() => l.c.gps!.active > faf, "Going down through the final approach fix.", 4); yield* altitude(l, r.missed); } },
    { say: `Down to ${fmt(r.da)}. No runway: climb, then gear up.${ils ? " Then the needle back to GPS." : ""}`, go: function* (l) { yield* down(l, r.da); yield* climb(l); yield press(GEAR, "Climbing, so gear up."); if (ils) yield* cdi(l, "GPS", "CDI, until the label is magenta GPS."); } },
    { say: "Past the runway the box stops and waits. SUSP starts the missed approach.", go: function* (l) { yield waitSusp(l); yield SUSP; } },
    { say: `Up to ${fmt(r.missed)}, level off, speed up to ${HOLDING}, then to ${r.hold} and once around the hold.`, go: function* (l) { yield fly(() => l.c.a.alt > r.missed - 40 || !!l.c.g?.hold, `Climbing to ${fmt(r.missed)}.`, 8); yield* holdSpeed(l); yield fly(() => !!l.c.g?.hold, `On to ${r.hold}.`, 20); yield fly(() => (l.c.g?.hold?.laps ?? 0) >= 1, "Around the hold.", 12); } },
  ];
}
/** What the trainer does, step by step, for a lesson (with the run that keeps score of it) or a check ride. */
export const demo = (q: Run | Ride): { say: string; go: Script }[] => "lesson" in q ? DEMOS[q.lesson.id].map((make, i) => ({ say: q.lesson.steps[i].say, go: make(q) })) : ride(q);
