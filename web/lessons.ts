// SPDX-License-Identifier: GPL-2.0-or-later
// The lessons: what each step asks, a hint, which control to point at, and how the page knows it was done. DRAFT until a CFI has
// flown them. Each step looks at the result, never at which knob or key made it. No page code, so the tests can take every lesson.
// Minimums and missed approach altitudes are from the FAA charts, cycle 2613 (good to 21 Jan 2027).
import type { Cockpit, Point } from "../src/cockpit.ts";
import { command, type Controls } from "../src/controls.ts";
import type { Screen, Side } from "../src/entry.ts";
import { at } from "../src/approach.ts";
import { bearing, distance, norm180, norm360, offset } from "../src/geo.ts";
import type { Start } from "./starts.ts";
// @ts-ignore plain JavaScript
import { approachPatch, approachPoints } from "../vendor/webglass/dist/nav.js";

export interface Look { c: Cockpit; k: Controls; pfd: Screen; mfd: Screen }
/** A control on a display's frame, or one of ours below the screens (a CSS selector). */
export type Show = { screen: Side | "both"; control: string; value?: number } | { page: string };
/** A place on a screen to click, in the display's own 1024 x 768 coordinates. */
export interface Find { screen: Side; box: [number, number, number, number] }
export interface Step {
  say: string; hint: string; show?: Show; find?: Find;
  /** Done when true. With `find`, the click counts only while this is true. */ done?: (l: Look) => boolean;
  /** Still true later, so doing it early counts and the steps before it are skipped. */ goal?: boolean;
  /** One line on why it matters, shown once it is done. */ why?: string;
  /** Start the clock when the step begins. */ run?: boolean; /** The controller is talking: back to normal speed, so there is time to do it. */ call?: boolean;
}
export interface Lesson { id: string; title: string; about: string; place: string; start: Start; ready?: (c: Cockpit, k: Controls) => void; steps: Step[]; /** Keep both maps framed for the student too. */ maps?: boolean; /** Why the lesson can no longer be finished. */ lost?: (l: Look) => string | undefined }

const fmt = (n: number) => n.toLocaleString("en-US");
const plan = (c: Cockpit) => c.s.route.map((r) => typeof r === "string" ? r : r.id + (r.hold ? "*" : ""));
const inApproach = (c: Cockpit) => { const r = c.s.route[c.s.activeLeg]; return !c.s.directFrom?.offRoute && typeof r === "object" && !!(r as Point).approach; };
export const active = (c: Cockpit) => c.g?.active;
const open = (l: Look, w: "DTO" | "PROC") => l.pfd.ui.window === w || !!l.mfd.window && l.mfd.window === l.mfd.windows[w === "DTO" ? "directTo" : "procedures"];
const planOpen = (l: Look) => !!l.pfd.ui.fpl || l.mfd.groupPage.name === "ActiveFlightPlanNarrow";
/** The procedure windows open on either display. */
const flows = (l: Look): any[] => [...(l.pfd.ui.window === "PROC" ? [l.pfd.proc] : []), ...(l.mfd.window && l.mfd.window === l.mfd.windows.procedures ? [l.mfd.window.flow] : [])];
const selecting = (l: Look, name: string, past: string[], also: (f: any) => boolean = () => true) =>
  flows(l).some((f) => f.view === "select" && f.procs()[f.apr]?.name === name && !past.includes(f.grp) && also(f));
/** The fix entered in Direct-To, waiting on ACTIVATE?. */
const chosen = (l: Look, id: string) => l.pfd.ui.window === "DTO" && !l.pfd.dtoEntry.editing && l.pfd.ui.dto.id === id
  || l.mfd.window === l.mfd.windows.directTo && !l.mfd.window.entry.editing && l.mfd.window.view().id === id;
const loaded = (c: Cockpit, name: string, via?: string) => c.s.route.some((r) => typeof r !== "string" && r.approach === name) && (!via || plan(c).includes(via));
/** Fly on by itself until something is true: to begin a lesson part way down an approach. */
export function forward(c: Cockpit, k: Controls, until: () => boolean) {
  for (let t = 0; t < 1800 && !until(); t += 0.25) c.tick(0.25, command(c.a, c.guide(), k, c.s.headingBug + c.field.magVar, c.s.selectedAlt!));
}
const toFix = (c: Cockpit, id: string) => { const l = c.gps?.ap.legs.find((q) => q.fix === id); return l ? distance(c.a, at(l)) : Infinity; };
const landed = (l: Look) => l.c.a.onGround ? "You are on the runway." : undefined;

/** The speed in the hold, once level. An example, like every speed here: the school picks its own. */
export const HOLDING = 100;
const HOLD = { page: `[data-ias] button[value='${HOLDING}']` };
const knob = (screen: Side | "both", control: string): Show => ({ screen, control }), soft = (screen: Side, value: number): Show => ({ screen, control: "SOFTKEY", value });
const RNAV = "RNAV (GPS) RWY 29R", ILS = "ILS Y RWY 29R";
const CLOCK = { page: "[data-rate] button[value='1']" };

export const LESSONS: Lesson[] = [
  { id: "look", title: "Where to look", about: "Find the numbers that matter. Click each one on the screens.", place: "KFAT", start: { label: "", approach: "KFAT/R29R" },
    ready: (c, k) => { Object.assign(k, { ias: 90, vertical: "ALT" }); c.s.selectedAlt = 1800; c.a.gearDown = true; forward(c, k, () => toFix(c, "STORI") < 1.2); },
    steps: [
      { say: "You are on the RNAV 29R approach at Fresno, just before STORI. The airplane is paused. Click your airspeed.", hint: "The tall tape on the left side of the left screen.", find: { screen: "pfd", box: [150, 105, 245, 490] }, why: "Airspeed is the left tape. We fly approaches at 90." },
      { say: "Click your altitude.", hint: "The tall tape on the right side of the left screen.", find: { screen: "pfd", box: [698, 118, 812, 458] }, why: "Altitude is the right tape. The strip beside it is how fast you climb or descend." },
      { say: "Click the altitude you have told the airplane you want.", hint: "The small box on top of the altitude tape.", find: { screen: "pfd", box: [698, 82, 812, 118] }, why: "That is the selected altitude. The ALT knob sets it." },
      { say: "Click the altimeter setting.", hint: "The small box under the altitude tape.", find: { screen: "pfd", box: [698, 456, 812, 488] }, why: "Set it from the weather with the outer ring of the CRS / BARO knob." },
      { say: "How far is it to the next fix? Click where you read it.", hint: "Top of the left screen, in the middle. DIS is distance, BRG is the bearing to fly.", find: { screen: "pfd", box: [262, 0, 760, 32] }, why: "The top box shows the leg you are on, the distance to go and the bearing. Look here after every change." },
      { say: "What is the needle following, GPS or a radio? Click the label.", hint: "Inside the compass, left of the little airplane.", find: { screen: "pfd", box: [365, 532, 455, 582] }, why: "Magenta GPS means satellites. Green LOC or VOR means a radio. Check it before every approach." },
      { say: "Which kind of approach guidance do you have? Click the label.", hint: "Inside the compass, right of the little airplane. It should say LPV.", find: { screen: "pfd", box: [455, 532, 545, 582] }, why: "LPV gives you a glidepath and lower minimums. If it says something else, you fly different minimums." },
      { say: "Click the glidepath.", hint: "The narrow scale just left of the altitude tape, with a magenta diamond.", find: { screen: "pfd", box: [664, 145, 708, 412] }, why: "Diamond above center: the path is above you. Below center: it is below you." },
      { say: "Click the navigation radio frequencies.", hint: "Top left corner of either screen.", find: { screen: "pfd", box: [0, 0, 262, 58] }, why: "NAV is top left, COM is top right. The blue box is the one the knob tunes." },
      { say: "Now the right screen. Click your ground speed.", hint: "Top of the right screen. GS is the first number.", find: { screen: "mfd", box: [262, 0, 385, 32] }, why: "The right screen's top bar has ground speed, the track you want, the track you have, and time to the next fix." },
      { say: "Last one. How much ground does the map cover? Click it.", hint: "Bottom right corner of the map.", find: { screen: "mfd", box: [930, 690, 1024, 748] }, why: "The RANGE knob changes it. Zoom in until you can see the next two fixes." },
    ] },

  { id: "setup", title: "Set up the screens", about: "Radios, altimeter, bugs and maps, before you go.", place: "KFAT", start: { label: "", runway: "KFAT/RW29R" },
    ready: (c) => { c.s.baro = 29.92; c.s.headingBug = 0; c.s.radios = { ...c.s.radios, com1: { active: 118.2, standby: 119.6 } } as any; c.read(); },
    steps: [
      { say: "You are on runway 29R at Fresno. Get the weather first: put ATIS, 121.35, in COM1's standby box.", hint: "Turn the COM knob on the right side: large ring for the first three digits, small ring for the rest. Or type 121.35 in COM standby below.", show: knob("pfd", "COM_INNER"), done: ({ c }) => [(c.s.radios as any).com1.standby, (c.s.radios as any).com1.active].some((f) => Math.abs(f - 121.35) < 0.001), why: "You always tune the standby box. Nothing changes on the radio until you swap." },
      { say: "Swap it so ATIS is active.", hint: "The key with two arrows above the COM knob.", show: knob("pfd", "COM_FREQ_TRANSFER"), goal: true, done: ({ c }) => Math.abs((c.s.radios as any).com1.active - 121.35) < 0.001, why: "The active frequency is green." },
      { say: "ATIS says altimeter 30.02. Set it.", hint: "Turn the outer ring of the CRS / BARO knob. Or type 30.02 in Altimeter below.", show: knob("pfd", "BARO"), goal: true, done: ({ c }) => Math.abs(c.s.baro - 30.02) < 0.004, why: "It was 0.10 low, so you were reading 100 feet low." },
      { say: "Set the heading bug to the runway, 292.", hint: "Turn the HDG knob, or push it to put the bug on your present heading. Or type 292 in Heading bug below.", show: knob("pfd", "HEADING"), goal: true, done: ({ c }) => Math.round(c.s.headingBug) === 292, why: "Pushing the HDG knob is the quick way: it puts the bug where the nose points." },
      { say: "Set the selected altitude to 2,000.", hint: "The ALT knob: large ring for thousands, small ring for hundreds. Or type 2000 in Selected altitude below.", show: knob("pfd", "ALT_OUTER"), goal: true, done: ({ c }) => c.s.selectedAlt === 2000 },
      { say: "Put Friant VOR, 115.60, in NAV1 and make it active.", hint: "The NAV knob on the left side tunes standby. Then press the two-arrow key above it. Or type 115.6 in NAV standby below and press Swap.", show: knob("pfd", "NAV_INNER"), goal: true, done: ({ c }) => Math.abs(c.s.radios.nav1.active - 115.6) < 0.001, why: "Once it is received, FRA shows beside the frequency. That is how you know it is the right station." },
      { say: "Zoom the big map to 10 nm.", hint: "Turn the RANGE knob on the right screen. Or press + and - on the keyboard.", show: knob("mfd", "RANGE"), done: (l) => l.mfd.state.range === 10 },
      { say: "Put the small map on the left screen.", hint: "The INSET softkey, second from the left under the left screen.", show: soft("pfd", 2), done: (l) => l.pfd.ui.inset, why: "It keeps your position in view while you look at the needles." },
    ] },

  { id: "direct", title: "Direct-To", about: "Go straight to a fix, two ways.", place: "KFAT", start: { label: "", before: ["KFAT/R29R", "SANGO"], alt: 5000 },
    steps: [
      { say: "You are southeast of Fresno at 5,000 feet. Approach says: proceed direct Friant. Open Direct-To.", hint: "The D-with-an-arrow key on the right side of either screen. On the keyboard, Option and D (Alt and D on Windows).", show: knob("both", "DTO"), done: (l) => open(l, "DTO") },
      { say: "Enter Friant's identifier, FRA, and press ENT once.", hint: "Turn the FMS knob's large ring left to reach the name. Then spell: small ring changes the letter, large ring moves over. Or just type FRA and press Enter.", show: knob("both", "FMS_INNER"), done: (l) => chosen(l, "FRA"), why: "Read the name and distance before you accept it. Many identifiers look alike." },
      { say: "The box now asks ACTIVATE? Press ENT again.", hint: "ENT, bottom right of the keys. Enter on the keyboard.", show: knob("both", "ENT"), goal: true, done: ({ c }) => active(c) === "FRA", why: "Nothing changes until this second ENT." },
      { say: "Check it. Click the box that shows where you are going.", hint: "Top of the left screen, in the middle.", find: { screen: "pfd", box: [262, 0, 760, 32] }, why: "An arrow and FRA, with nothing before the arrow: direct." },
      { say: "Turn to it. Press Follow needle and watch the turn on the map.", hint: "Under Steer, below the screens. The airplane follows the magenta needle.", show: { page: "[data-set=lateral] button[value=NAV]" }, run: true, done: ({ c, k }) => active(c) === "FRA" && k.lateral === "NAV" && Math.abs(norm180(c.a.track - (c.g?.dtk ?? 0))) < 4 },
      { say: "Change of plan: direct SANGO. Do it all again.", hint: "Direct-To, SANGO, ENT, ENT. With FRA already filled in, turn the large ring left first. Typing does that for you.", show: knob("both", "DTO"), goal: true, done: ({ c }) => active(c) === "SANGO", why: "Same three moves every time: Direct-To, name, ENT twice." },
    ] },

  { id: "plan", title: "Build a flight plan", about: "Add, remove and check waypoints.", place: "KFAT", start: { label: "", runway: "KFAT/RW29R" },
    steps: [
      { say: "Plan Fresno, Friant, Hanford. Open the flight plan.", hint: "The FPL key on either screen. On the keyboard, Option and F (Alt and F on Windows).", show: knob("both", "FPL"), done: planOpen },
      { say: "Enter KFAT and press ENT.", hint: "Push the FMS knob for a cursor. The first turn of the small ring opens a window, then spell: small ring changes the letter, large ring moves over. Or just type KFAT and press Enter.", show: knob("both", "FMS_CRSR"), goal: true, done: ({ c }) => plan(c)[0] === "KFAT", why: "The cursor moves to the next empty line by itself." },
      { say: "Add Friant, FRA.", hint: "With the cursor on the empty line, spell FRA and press ENT.", show: knob("both", "FMS_INNER"), goal: true, done: ({ c }) => plan(c).join(" ") === "KFAT FRA" },
      { say: "Add Hanford, KHJO.", hint: "Same again on the next empty line.", show: knob("both", "FMS_INNER"), goal: true, done: ({ c }) => plan(c).join(" ") === "KFAT FRA KHJO", why: "Read the plan back from the top, and look at the line on the map. A wrong fix usually shows as an odd bend." },
      { say: "Friant is no longer needed. Take it out.", hint: "Turn the large ring to put the cursor on FRA. Press CLR, then ENT to confirm. On the keyboard: arrow keys, Escape, Enter.", show: knob("both", "CLR"), goal: true, done: ({ c }) => plan(c).join(" ") === "KFAT KHJO", why: "New waypoints go in above the cursor. CLR takes out the one under it." },
      { say: "Close the flight plan.", hint: "Press FPL again.", show: knob("both", "FPL"), done: (l) => !planOpen(l) },
    ] },

  { id: "load", title: "Load an approach", about: "Pick the approach and transition, load it, then activate it.", place: "KFAT", start: { label: "", before: ["KFAT/R29R", "ALTTA"], alt: 4000 },
    steps: [
      { say: "Approach says: cross ALTTA at or above 4,000, cleared RNAV runway 29R approach. Open the procedures window.", hint: "The PROC key on either screen. On the keyboard, Option and P (Alt and P on Windows).", show: knob("both", "PROC"), done: (l) => open(l, "PROC") },
      { say: "Choose SELECT APPROACH.", hint: "It is already highlighted. Press ENT.", show: knob("both", "ENT"), done: (l) => flows(l).some((f) => f.view === "select") },
      { say: "Find RNAV (GPS) RWY 29R in the list and press ENT.", hint: "The small FMS ring moves through the list. Up and down arrows do the same.", show: knob("both", "FMS_INNER"), done: (l) => selecting(l, RNAV, ["APT", "APR"]), why: "Read the runway out loud. 29L and 29R sit next to each other in the list." },
      { say: "Choose the transition: ALTTA. Press ENT.", hint: "Small ring to ALTTA, then ENT. The transition is where you join the approach.", show: knob("both", "FMS_INNER"), done: (l) => selecting(l, RNAV, ["APT", "APR", "TRANS"], (f) => f.transitions()[f.trans] === "ALTTA"), why: "VECTORS is for when the controller gives you headings. You were cleared over ALTTA." },
      { say: "Set minimums. The LPV line on the chart says 533, so use 540.", hint: "Small ring turns BARO on. Press ENT, then small ring to 540FT. It moves in tens, so round up.", show: knob("both", "FMS_INNER"), done: (l) => selecting(l, RNAV, [], (f) => f.baro === 540 && f.transitions()[f.trans] === "ALTTA"), why: "The number now shows beside your altitude, where you will be looking." },
      { say: "Load it: move to LOAD? and press ENT.", hint: "Press ENT until LOAD? is lit, then once more. If ACTIVATE? is lit, turn the small ring left.", show: knob("both", "ENT"), goal: true, done: ({ c }) => loaded(c, RNAV, "ALTTA"), why: "Loaded only means it is in the flight plan. The needle still follows what it did before." },
      { say: "Make it active: PROC, ACTIVATE APPROACH, ENT.", hint: "Press PROC again. ACTIVATE APPROACH should already be highlighted.", show: knob("both", "PROC"), goal: true, done: ({ c }) => active(c) === "ALTTA" && inApproach(c), why: "It is easy to load and forget to activate. Check the top box next, every time." },
      { say: "Check it. Click the box that shows where you are going.", hint: "Top of the left screen, in the middle. It should say ALTTA.", find: { screen: "pfd", box: [262, 0, 760, 32] } },
      { say: "Check the source too. Click the label that says what the needle follows.", hint: "Inside the compass, left of the little airplane. It should be magenta GPS.", find: { screen: "pfd", box: [365, 532, 455, 582] }, why: "Loaded, active, right source. Check all three, every time." },
    ] },

  { id: "vectors", title: "Vectors to final", about: "The controller turns you on. You make the needle ready.", place: "KFAT", start: { label: "", from: ["KFAT/R29R", "SANGO", 168, 4.3, 2600, 292] },
    ready: (c) => { const p = (c.s.procedures as any[]).find((q) => q.airport === "KFAT" && q.name === RNAV); c.change(approachPatch(c.s.route, approachPoints(p, "VECTORS"), "load", { lat: c.a.lat, lon: c.a.lon }, c.s.activeLeg)); c.s.selectedAlt = 2600; c.read(); },
    lost: (l) => landed(l) ?? (toFix(l.c, "RW29R") < 3 && !l.c.s.vtf && active(l.c) !== "WILAB" ? "You are past the final approach fix without the needle." : undefined),
    steps: [
      { say: "RNAV 29R is loaded. Approach says: turn right heading 320, vectors to final. Set the heading bug to 320.", hint: "HDG knob, or type 320 in Heading bug below.", show: knob("pfd", "HEADING"), goal: true, done: ({ c }) => Math.round(c.s.headingBug) === 320 },
      { say: "Tell the box you are on vectors: PROC, ACTIVATE VECTOR-TO-FINAL, ENT.", hint: "Press PROC, then turn the FMS knob left (up arrow) to ACTIVATE VECTOR-TO-FINAL, then ENT.", show: knob("both", "PROC"), goal: true, done: ({ c }) => c.s.vtf && active(c) === "STORI", why: "It draws the final course out past STORI, so you have a line to join from any heading." },
      { say: "The needle is off to the right: the course is to your right. Fly the heading and wait. When the needle comes off its stop, press Follow needle.", hint: "Press 1x under Wind and time if the airplane is paused. Heading bug should be on until the needle moves.", show: { page: "[data-set=lateral] button[value=NAV]" }, run: true, done: ({ c, k }) => k.lateral === "NAV" && c.s.vtf && Math.abs(c.g?.cdi ?? 1) < 1, why: "A heading keeps you where the controller wants you. The needle takes over only when it is alive." },
      { say: "Let it settle in the center.", hint: "Nothing to press. 2x makes it quicker.", show: CLOCK, done: ({ c, k }) => k.lateral === "NAV" && c.s.vtf && Math.abs(c.g?.cdi ?? 1) < 0.15 && Math.abs(norm180(c.a.track - c.g!.dtk)) < 5, why: "You are established. Now you may go down to 1,800, the altitude at STORI." },
    ] },

  { id: "lpv", title: "Fly it to minimums", about: "RNAV 29R with a glidepath, down to 533 feet.", place: "KFAT", start: { label: "", approach: "KFAT/R29R" },
    ready: (c, k) => { k.lateral = "HDG"; c.s.selectedAlt = 2600; c.change({ minimums: 540 } as any); },
    lost: (l) => landed(l) ?? (l.c.s.susp ? "You are past the runway." : undefined),
    steps: [
      { say: "You are 5 miles from STORI at 2,600 feet with the approach active. Press Follow needle.", hint: "Under Steer, below the screens.", show: { page: "[data-set=lateral] button[value=NAV]" }, goal: true, run: true, done: ({ k }) => k.lateral === "NAV" },
      { say: "Go down to 1,800, the lowest altitude before STORI.", hint: "Set the selected altitude to 1,800 with the ALT knob or by typing it.", show: knob("pfd", "ALT_INNER"), goal: true, done: ({ c, k }) => c.s.selectedAlt === 1800 || k.vertical === "GP" && c.s.selectedAlt === 2000, why: "On this approach 1,800 is also where the glidepath meets STORI." },
      { say: "Slow to 90.", hint: "Under Speed, below the screens.", show: { page: "[data-ias] button[value='90']" }, goal: true, done: ({ k }) => Math.abs(k.ias - 90) <= 3 },
      { say: "Gear down before STORI.", hint: "Under Airplane, below the screens. Below 122 knots.", show: { page: "#gear" }, goal: true, done: ({ c }) => c.a.gearDown, why: "Three green lights. Say it out loud." },
      { say: "About 2 miles before STORI the label in the compass changes to LPV. Click it when it does.", hint: "Right of the little airplane, inside the compass. It says TERM until then.", find: { screen: "pfd", box: [455, 532, 545, 582] }, done: ({ c }) => c.g?.mode === "LPV", why: "No LPV by STORI means no glidepath to those minimums. Use the LNAV line on the chart, or go around." },
      { say: "Watch the glidepath diamond come down. As it nears the center, press Follow glidepath.", hint: "Under Climb and descend. The airplane stays level until the diamond comes alive.", show: { page: "[data-set=vertical] button[value=GP]" }, goal: true, done: ({ c, k }) => k.vertical === "GP" && !!c.g?.gp && Math.abs(c.g.gp.vdi) < 0.5 },
      { say: "Going down. Set the missed approach altitude now: 2,000.", hint: "Set the selected altitude to 2,000. The airplane keeps following the glidepath.", show: knob("pfd", "ALT_INNER"), goal: true, done: ({ c, k }) => c.s.selectedAlt === 2000 && k.vertical === "GP", why: "If you go missed, the number you need is already set." },
      { say: "Keep both needles in the center down to 533.", hint: "Nothing to press. Look at the needles, then altitude, then airspeed. MINIMUMS shows when you get there.", done: ({ c }) => c.a.alt <= 545 && !c.a.onGround && !!c.g?.gp, why: "At 533 with no runway in sight you go missed, right away. That is the next lesson." },
    ] },

  { id: "missed", title: "Go missed and hold", about: "From minimums, up, and into the hold at MORLA.", place: "KFAT", start: { label: "", approach: "KFAT/R29R" },
    ready: (c, k) => { Object.assign(k, { ias: 90, vertical: "GP" }); c.s.selectedAlt = 1800; c.a.gearDown = true; c.a.flaps = "T/O"; c.change({ minimums: 540 } as any); forward(c, k, () => c.a.alt < 700); c.s.selectedAlt = 2000; },
    lost: landed,
    steps: [
      { say: "You are at 700 feet on the glidepath. The missed approach altitude, 2,000, is set. At 533 there is no runway: press 84 climb, then Selected altitude.", hint: "84 climb is under Speed. Selected altitude is under Climb and descend. Do both.", show: { page: "[data-set=vertical] button[value=ALT]" }, run: true, goal: true, done: ({ c, k }) => k.vertical === "ALT" && c.s.selectedAlt! >= 2000 && Math.abs(k.ias - 84) <= 5 && c.a.vs > 200, why: "Power and climb first. The screens can wait a few seconds." },
      { say: "You are climbing. Gear up.", hint: "Under Airplane, below the screens.", show: { page: "#gear" }, goal: true, done: ({ c }) => !c.a.gearDown && c.a.vs > 0, why: "Only after the airplane is climbing." },
      { say: "Flaps up.", hint: "Under Airplane, below the screens.", show: { page: "[data-flaps] button[value=UP]" }, goal: true, done: ({ c }) => c.a.flaps === "UP" },
      { say: "Stay on the needle. When you pass the runway, the fifth softkey changes to SUSP and lights up. Wait for it.", hint: "Under the left screen, fifth from the left. The box has stopped at the runway and is waiting for you.", show: soft("pfd", 5), done: ({ c }) => c.s.susp || !!c.gps?.missed, why: "SUSP means the box will not go on by itself. It doesn't know you went missed." },
      { say: "Press SUSP to start the missed approach.", hint: "Fifth softkey under the left screen. On the keyboard, Option and 5 (Alt and 5 on Windows), after clicking the left screen.", show: soft("pfd", 5), goal: true, done: ({ c }) => !!c.gps?.missed, why: "Now the needle leads to MORLA. Forget this press and it keeps pointing down the runway." },
      { say: "Climb to 2,000 and level off.", hint: "Nothing to press if the selected altitude is 2,000. 4x makes it quicker.", show: { page: "[data-rate] button[value='4']" }, done: ({ c }) => c.a.alt > 1950 && active(c) === "MORLA" },
      { say: "Level at 2,000. Now speed up to 100 knots for the hold.", hint: "100 hold is under Speed, below the screens.", show: HOLD, goal: true, done: ({ c, k }) => Math.abs(k.ias - 100) <= 5 && c.a.ias > 95, why: "84 is for climbing. Level off first, then let it speed up, then set the power." },
      { say: "Next is the hold at MORLA. Look at it on the map and decide how you will enter it.", hint: "The line under the screens names the entry as you reach MORLA. 4x makes it quicker.", show: { page: "[data-rate] button[value='4']" }, goal: true, done: ({ c }) => !!c.g?.hold, why: "The missed approach hold keeps going until you tell it to leave." },
      { say: "Fly the entry and come back to MORLA on the inbound course.", hint: "Follow needle flies it for you. Watch the airplane and the racetrack on the map.", show: { page: "[data-rate] button[value='4']" }, goal: true, done: ({ c }) => (c.g?.hold?.laps ?? 0) >= 1, why: "When you are cleared out of the hold, use Direct-To or load the next approach." },
    ] },

  { id: "ils", title: "ILS and back to GPS", about: "Green needles down, magenta needles for the missed approach.", place: "KFAT", start: { label: "", approach: "KFAT/I29RY" },
    ready: (c, k) => { k.lateral = "HDG"; c.s.selectedAlt = 2800; c.read(); }, lost: landed,
    steps: [
      { say: "ILS 29R is active, 5 miles from STORI. Loading it tuned the localizer for you. Click it.", hint: "Top left corner of the left screen: 111.30 in green, with IFAT beside it.", find: { screen: "pfd", box: [0, 0, 262, 58] }, why: "Check the number against the chart, and the letters beside it. No letters, no signal. When you load an ILS yourself the box says NOT APPROVED FOR GPS. That is normal: press ENT." },
      { say: "The needle changed from GPS to the localizer. Click the label that says so.", hint: "Inside the compass, left of the little airplane. It is green now.", find: { screen: "pfd", box: [365, 532, 455, 582] }, done: ({ c }) => c.s.cdiSource === "NAV1", why: "It changes by itself only if the frequency is right and you are lined up. Never assume it did." },
      { say: "Learn the CDI key: press it until the needle is back on GPS.", hint: "The CDI softkey, sixth from the left under the left screen.", show: soft("pfd", 6), done: ({ c }) => c.s.cdiSource === "GPS" },
      { say: "And back to the localizer, LOC1.", hint: "Press CDI again.", show: soft("pfd", 6), done: ({ c }) => c.s.cdiSource === "NAV1", why: "An ILS is flown on the green needle. Check it again at the final approach fix." },
      { say: "Fly it: Follow needle, 1,800 feet, 90 knots, gear down.", hint: "All four, in any order. The buttons are below the screens.", show: { page: "[data-set=lateral] button[value=NAV]" }, run: true, goal: true, done: ({ c, k }) => k.lateral === "NAV" && c.s.selectedAlt === 1800 && Math.abs(k.ias - 90) <= 3 && c.a.gearDown },
      { say: "When the glideslope diamond nears the center, press Follow glidepath.", hint: "Under Climb and descend. On an ILS the diamond is green.", show: { page: "[data-set=vertical] button[value=GP]" }, goal: true, done: ({ c, k }) => k.vertical === "GP" && c.s.cdiSource === "NAV1" && Math.abs(c.heard.NAV1?.gs?.vdi ?? 1) < 0.5 },
      { say: "Set the missed approach altitude: 5,500.", hint: "The chart says climb to 800, then right turn to 5,500.", show: knob("pfd", "ALT_OUTER"), goal: true, done: ({ c }) => c.s.selectedAlt === 5500 },
      { say: "At 533 there is no runway. Go: 84 climb, Selected altitude, gear up.", hint: "Wait for 533. 84 climb is under Speed, Selected altitude is under Climb and descend.", show: { page: "[data-set=vertical] button[value=ALT]" }, goal: true, done: ({ c, k }) => k.vertical === "ALT" && c.s.selectedAlt! >= 5500 && c.a.vs > 200 && !c.a.gearDown && c.a.alt < 1500 },
      { say: "The localizer cannot take you through the missed approach. Put the needle back on GPS.", hint: "Press CDI until the label is magenta GPS.", show: soft("pfd", 6), done: ({ c }) => c.s.cdiSource === "GPS", why: "The whole missed approach is flown on GPS here." },
      { say: "When SUSP lights, press it.", hint: "Fifth softkey under the left screen. It lights as you pass the runway.", show: soft("pfd", 5), goal: true, done: ({ c }) => !!c.gps?.missed && c.s.cdiSource === "GPS", why: "Climb, CDI to GPS, SUSP. Use the same order every time." },
    ] },
];
export { fmt, plan, inApproach };

/** The three mini lessons that come in from the south. `via` is the fix the clearance starts at, `next` the one after it, `turn` where the final course begins. */
export interface South { city: string; name: string; via: string; next: string; turn: string; faf: string; from: number; floor: number; fafAlt: number; da: number; turnSay: string; viaWhy: string }
const south = (id: string, place: string, start: Start, s: South): Lesson & { south: South } => ({ id, title: `${s.city} from the south`, about: `Find yourself on the map, set up the ${s.name}, and fly it to the glidepath.`, place, start, south: s, maps: true,
  lost: (l) => landed(l) ?? (l.c.s.susp ? "You are past the runway." : undefined),
  steps: [
    { say: `You are south of ${s.city} at ${fmt(s.from)} feet, and the airplane is paused. Zoom the big map out until you can see ${place}.`, hint: "The RANGE knob on the right screen. Or press - on the keyboard. The airplane is in the middle of the map and north is up.", show: knob("mfd", "RANGE"), done: (l) => l.mfd.state.range >= distance(l.c.a, l.c.field), why: "Before you load anything, know which side of the airport you are on. It tells you which way in makes sense." },
    { say: `Approach says: cross ${s.via} at or above ${fmt(s.from)}, cleared ${s.name.replace(" (GPS) RWY", " runway")} approach. Load it with the ${s.via} transition.`, hint: `PROC, SELECT APPROACH, ${s.name}, ${s.via}, minimums ${Math.ceil(s.da / 10) * 10}, LOAD?. ENT moves you to the next line each time.`, show: knob("both", "PROC"), goal: true, done: ({ c }) => loaded(c, s.name, s.via), why: s.viaWhy },
    { say: "Make it active.", hint: "PROC, ACTIVATE APPROACH, ENT.", show: knob("both", "PROC"), goal: true, done: ({ c }) => inApproach(c) && ![place].includes(active(c)!), why: `The top box shows ${s.via}, and the map shows the whole way in.` },
    { say: `Press Follow needle and fly to ${s.via}. Watch the top box as you pass it.`, hint: "Under Steer, below the screens. 4x makes it quicker.", show: { page: "[data-set=lateral] button[value=NAV]" }, run: true, goal: true, done: ({ c, k }) => k.lateral === "NAV" && inApproach(c) && active(c) !== s.via, why: `The box moved on to ${s.next} by itself.` },
    { say: `Past ${s.via} the chart lets you down to ${fmt(s.floor)}. Set it.`, hint: `ALT knob, or type ${s.floor} in Selected altitude below.`, show: knob("pfd", "ALT_INNER"), goal: true, done: ({ c }) => c.s.selectedAlt === s.floor || c.s.selectedAlt === s.fafAlt && active(c) === s.faf },
    { say: s.turnSay, hint: "Nothing to press. 4x makes it quicker.", show: { page: "[data-rate] button[value='4']" }, goal: true, done: ({ c }) => active(c) === s.faf && Math.abs(c.g?.cdi ?? 1) < 0.15 && Math.abs(norm180(c.a.track - c.g!.dtk)) < 5, why: "On the final course, with the needle in the center." },
    { say: `Get ready before ${s.faf}: ${fmt(s.fafAlt)} feet, 90 knots, gear down.`, hint: "All three, in any order. Speed and gear are below the screens.", show: { page: "#gear" }, goal: true, done: ({ c, k }) => c.s.selectedAlt === s.fafAlt && Math.abs(k.ias - 90) <= 3 && c.a.gearDown },
    { say: "Watch the label right of the little airplane. When it changes to LPV, click it.", hint: "Inside the compass, right of the little airplane. It says TERM until about 2 miles before the final approach fix.", find: { screen: "pfd", box: [455, 532, 545, 582] }, done: ({ c }) => c.g?.mode === "LPV", why: "You are set up. From here it is the same as Fly it to minimums." },
  ] });
export const SOUTH = [
  south("south-fat", "KFAT", { label: "", before: ["KFAT/R29R", "LATON"], alt: 4000 }, { city: "Fresno", name: RNAV, via: "LATON", next: "SANGO", turn: "SANGO", faf: "STORI", from: 4000, floor: 2600, fafAlt: 1800, da: 533,
    turnSay: "SANGO is where you turn left onto the final course, 292. Let it fly the turn and settle.", viaWhy: "LATON is the way in from the south. The chart says NoPT on that leg: no turn around the hold at SANGO." }),
  south("south-hjo", "KHJO", { label: "", from: ["KHJO/R32", "PIXEY", 198, 9, 3000, 4] }, { city: "Hanford", name: "RNAV (GPS) RWY 32", via: "PIXEY", next: "NOVIC", turn: "NOVIC", faf: "MAXKA", from: 3000, floor: 2000, fafAlt: 1900, da: 488,
    turnSay: "NOVIC is where you turn right onto the final course, 318. Let it fly the turn and settle.", viaWhy: "PIXEY is the way in from the south. The chart says NoPT on that leg: no turn around the hold at NOVIC." }),
  south("south-pvg", "KPVG", { label: "", before: ["KPVG/R10", "DRONE"], alt: 3000 }, { city: "Hampton Roads", name: "RNAV (GPS) RWY 10", via: "DRONE", next: "RONKE", turn: "SEZJY", faf: "PEFOC", from: 3000, floor: 2100, fafAlt: 1600, da: 228,
    turnSay: "RONKE, then SEZJY, where you turn right onto the final course, 102. Let it fly the turns and settle.", viaWhy: "DRONE is the way in from the south. It leads up through RONKE to SEZJY." }),
];
/** Where the airplane is against Fresno's 29R final course: miles outside STORI, and miles left (southwest) of the course. */
export const final29 = (c: Cockpit) => { const legs = c.nav.procedures["KFAT/R29R"].legs, f = (id: string) => at(legs.find((q) => q.fix === id)!), o = offset(f("STORI"), bearing(f("STORI"), f("RW29R")), c.a); return { out: -o.along, left: -o.cross }; };
/** Miles outside STORI where the controller turns the student to base, and miles from the final course where the last turn comes. Ours. */
export const BASE = 7.5, LAST = 2;
const FN: Find = { screen: "pfd", box: [455, 532, 545, 582] }, NEEDLE = { page: "[data-set=lateral] button[value=NAV]" }, FOUR = { page: "[data-rate] button[value='4']" };
const going = (c: Cockpit) => c.gps?.ap.legs[c.gps.active], reversing = (c: Cockpit) => going(c)?.type === "HF" && !!c.g?.hold, around = (c: Cockpit) => inApproach(c) && ["STORI", "WILAB", "RW29R"].includes(active(c)!);
const climbing = ({ c, k }: Look) => k.vertical === "ALT" && c.s.selectedAlt! >= 2000 && Math.abs(k.ias - 84) <= 5 && c.a.vs > 200;
/** Whole approaches at Fresno, start to finish. */
export const WHOLE: Lesson[] = [
  { id: "full-fat", title: "Full approach, missed and hold", about: "RNAV 29R from FRAME: turn around in the hold at SANGO, down to minimums, missed approach, and a full turn in the hold at MORLA.", place: "KFAT", maps: true,
    start: { label: "", from: ["KFAT/R29R", "FRAME", 248, 4, 3000, 55] }, lost: landed,
    steps: [
      { say: "This time you fly the whole approach yourself. Approach says: cross FRAME at or above 3,000, cleared RNAV runway 29R approach. Load it with the FRAME transition.", hint: `PROC, SELECT APPROACH, ${RNAV}, FRAME, minimums 540, LOAD?. ENT moves you to the next line each time.`, show: knob("both", "PROC"), goal: true, done: ({ c }) => loaded(c, RNAV, "FRAME"), why: "Look at the FRAME leg on the chart. It does not say NoPT, so you must turn around in the hold at SANGO before you go in." },
      { say: "Make it active.", hint: "PROC, ACTIVATE APPROACH, ENT.", show: knob("both", "PROC"), goal: true, done: ({ c }) => inApproach(c) && active(c) !== "KFAT", why: "The racetrack at SANGO is on the map, and in the flight plan." },
      { say: "Press Follow needle and cross FRAME.", hint: "Under Steer, below the screens. 4x makes it quicker.", show: NEEDLE, run: true, goal: true, done: ({ c, k }) => k.lateral === "NAV" && inApproach(c) && active(c) !== "FRAME" },
      { say: "Past FRAME the chart lets you down to 2,700. Set it.", hint: "ALT knob, or type 2700 in Selected altitude below.", show: knob("pfd", "ALT_INNER"), goal: true, done: ({ c }) => c.s.selectedAlt === 2700 || c.s.selectedAlt === 2600 && (reversing(c) || around(c)) || c.s.selectedAlt! <= 2000 && around(c) },
      { say: "Fly to SANGO, and slow to 100 for the hold. Before you get there, decide: which way will you turn to enter it?", hint: "100 hold is under Speed. Inbound is 292, left turns, 4 mile legs. You arrive heading 055. The line under the screens names the entry when you get there.", show: FOUR, goal: true, done: ({ c }) => reversing(c) || around(c), why: "Parallel. Turn to 112, fly out 4 miles, then turn right, back to the inbound course." },
      { say: "In the hold you may go down to 2,600. Set it.", hint: "ALT knob, or type 2600 in Selected altitude below.", show: knob("pfd", "ALT_INNER"), goal: true, done: ({ c }) => c.s.selectedAlt === 2600 || c.s.selectedAlt! <= 2000 && around(c) },
      { say: "Follow it around: out on 112, turn, and back to SANGO on 292.", hint: "Nothing to press. Watch the airplane and the racetrack on the map. 4x makes it quicker.", show: FOUR, goal: true, done: ({ c }) => around(c), why: "One time around, and the box went on to STORI by itself. This hold is only for turning around." },
      { say: "Get ready before STORI: 1,800 feet, 90 knots, gear down.", hint: "All three, in any order. Speed and gear are below the screens.", show: { page: "#gear" }, goal: true, done: ({ c, k }) => (c.s.selectedAlt === 1800 || c.s.selectedAlt === 2000 && k.vertical === "GP") && Math.abs(k.ias - 90) <= 3 && c.a.gearDown },
      { say: "Watch the label right of the little airplane. When it changes to LPV, click it.", hint: "Inside the compass, right of the little airplane. It says TERM until about 2 miles before STORI.", find: FN, done: ({ c }) => c.g?.mode === "LPV", why: "LPV means the 533 minimums on the chart are yours to use." },
      { say: "As the glidepath diamond nears the center, press Follow glidepath.", hint: "Under Climb and descend. The airplane stays level until the diamond comes alive.", show: { page: "[data-set=vertical] button[value=GP]" }, goal: true, done: ({ c, k }) => k.vertical === "GP" && !!c.g?.gp && Math.abs(c.g.gp.vdi) < 0.5 || !!c.gps?.missed },
      { say: "Set the missed approach altitude: 2,000.", hint: "ALT knob, or type 2000 in Selected altitude below. The airplane stays on the glidepath.", show: knob("pfd", "ALT_INNER"), goal: true, done: ({ c, k }) => c.s.selectedAlt === 2000 && (k.vertical === "GP" || !!c.gps?.missed) },
      { say: "Needles in the center down to 533. There is no runway. Go: 84 climb, Selected altitude, and gear up once you are climbing.", hint: "Wait for 533. 84 climb is under Speed, Selected altitude is under Climb and descend, the gear is under Airplane.", show: { page: "[data-set=vertical] button[value=ALT]" }, goal: true, done: (l) => climbing(l) && !l.c.a.gearDown && l.c.a.alt < 1200 || !!l.c.gps?.missed && !l.c.a.gearDown, why: "Power, climb, gear. Then the box." },
      { say: "When SUSP lights, press it.", hint: "Fifth softkey under the left screen. It lights as you pass the runway.", show: soft("pfd", 5), goal: true, done: ({ c }) => !!c.gps?.missed, why: "Now the needle leads to MORLA." },
      { say: "Climb to 2,000. Once you are level, speed up to 100 knots for the hold.", hint: "Nothing to press until you are level. Then 100 hold, under Speed. 4x makes the climb quicker.", show: HOLD, goal: true, done: ({ c, k }) => c.a.alt > 1950 && Math.abs(k.ias - 100) <= 5 && c.a.ias > 95 && !!c.gps?.missed || !!c.gps?.missed && !!c.g?.hold, why: "84 is for climbing. Level off first, then let it speed up, then set the power." },
      { say: "Fly to MORLA. Decide on your entry before you get there.", hint: "Inbound is 112, right turns, 4 mile legs. You arrive on about 292, the opposite way.", show: FOUR, goal: true, done: ({ c }) => !!c.gps?.missed && !!c.g?.hold, why: "The line under the screens names the entry." },
      { say: "Fly the entry, and come back to MORLA on the inbound course, 112.", hint: "Nothing to press. 4x makes it quicker.", show: FOUR, goal: true, done: ({ c }) => (c.g?.hold?.laps ?? 0) >= 1, why: "That was only the entry. Now you are in the hold." },
      { say: "One full turn in the hold: right turn at MORLA, out on 292, right turn again, back on 112.", hint: "Nothing to press. In wind you would fix the outbound heading and time here.", show: FOUR, goal: true, done: ({ c }) => (c.g?.hold?.laps ?? 0) >= 2, why: "This hold does not stop by itself. Go when you are cleared: Direct-To, or load the next approach." },
    ] },
  { id: "radar-fat", title: "Radar vectors to landing", about: "RNAV 29R with a controller: downwind, base, the last turn, the needle, and down to the runway.", place: "KFAT", maps: true,
    start: { label: "", from: ["KFAT/R29R", "STORI", 215, 5, 3000, 112] },
    lost: (l) => landed(l) ?? (final29(l.c).left < -1.2 ? "You flew through the final course." : final29(l.c).out < -1 && !l.c.s.vtf ? "You are past the final approach fix without the needle." : undefined),
    steps: [
      { say: "Approach says: fly heading 112, vectors runway 29R final approach course. Load RNAV 29R with VECTORS.", hint: `PROC, SELECT APPROACH, ${RNAV}, VECTORS, minimums 540, LOAD?. ENT moves you to the next line each time.`, show: knob("both", "PROC"), goal: true, done: ({ c }) => loaded(c, RNAV), why: "You are south of the course, going away from the airport. VECTORS leaves out the way in, because the controller does the steering." },
      { say: "Tell the box you are on vectors: PROC, ACTIVATE VECTOR-TO-FINAL, ENT.", hint: "Press PROC, then turn the FMS knob left (up arrow) to ACTIVATE VECTOR-TO-FINAL, then ENT.", show: knob("both", "PROC"), goal: true, done: ({ c }) => c.s.vtf && active(c) === "STORI", why: "The final course is now a line on the map, out past STORI. That is what you will join." },
      { say: "Downwind. Hold 112 and wait for the next call.", hint: "Nothing to press. 4x makes it quicker. It goes back to 1x when the controller calls.", show: FOUR, run: true, done: ({ c }) => final29(c).out >= BASE, why: "Use the quiet time: altimeter, minimums, missed approach." },
      { say: "Approach says: turn left heading 020.", hint: "HDG knob, or type 20 in Heading bug below.", show: knob("pfd", "HEADING"), call: true, goal: true, done: ({ c }) => [20, 320].includes(Math.round(c.s.headingBug)), why: "Base leg. The course is ahead of you now." },
      { say: "Wait for the last turn. Watch the line come closer on the map.", hint: "Nothing to press. If you ever get to the line without a call, ask.", show: FOUR, run: true, done: ({ c }) => final29(c).left <= LAST && Math.abs(norm180(c.a.hdg - c.field.magVar - 20)) < 30 },
      { say: "Approach says: 8 miles from STORI, turn left heading 320, maintain 2,600 until established, cleared RNAV runway 29R approach.", hint: "Heading bug 320 and selected altitude 2,600. Turn first, then the altitude.", show: knob("pfd", "HEADING"), call: true, goal: true, done: ({ c, k }) => Math.round(c.s.headingBug) === 320 && (c.s.selectedAlt === 2600 || c.s.selectedAlt! < 2600 && k.lateral === "NAV"), why: "Four things in one call: where you are, a turn, an altitude, and the clearance. Read all four back." },
      { say: "Fly the heading. When the needle comes off its stop, press Follow needle.", hint: "Under Steer, below the screens. Heading bug should be on until the needle moves.", show: NEEDLE, run: true, goal: true, done: ({ c, k }) => k.lateral === "NAV" && c.s.vtf && Math.abs(c.g?.cdi ?? 1) < 1 && final29(c).left < 1.5 },
      { say: "Let it settle in the center.", hint: "Nothing to press.", show: CLOCK, goal: true, done: ({ c, k }) => k.lateral === "NAV" && c.s.vtf && Math.abs(c.g?.cdi ?? 1) < 0.15 && Math.abs(norm180(c.a.track - c.g!.dtk)) < 5, why: "Established. Until now 2,600 was the lowest you could go. Now the chart takes over." },
      { say: "Get ready before STORI: 1,800 feet, 90 knots, gear down.", hint: "All three, in any order. Speed and gear are below the screens.", show: { page: "#gear" }, goal: true, done: ({ c, k }) => (c.s.selectedAlt === 1800 || c.s.selectedAlt === 2000 && k.vertical === "GP") && Math.abs(k.ias - 90) <= 3 && c.a.gearDown },
      { say: "Watch the label right of the little airplane. When it changes to LPV, click it.", hint: "Inside the compass, right of the little airplane. It says TERM until about 2 miles before STORI.", find: FN, done: ({ c }) => c.g?.mode === "LPV" },
      { say: "As the glidepath diamond nears the center, press Follow glidepath.", hint: "Under Climb and descend. The airplane stays level until the diamond comes alive.", show: { page: "[data-set=vertical] button[value=GP]" }, goal: true, done: ({ c, k }) => k.vertical === "GP" && !!c.g?.gp && Math.abs(c.g.gp.vdi) < 0.5 },
      { say: "Set the missed approach altitude, 2,000, even if you expect to land.", hint: "ALT knob, or type 2000 in Selected altitude below. The airplane stays on the glidepath.", show: knob("pfd", "ALT_INNER"), goal: true, done: ({ c, k }) => c.s.selectedAlt === 2000 && k.vertical === "GP", why: "You always fly it ready to go missed." },
      { say: "At 533 this time you see the runway. Stay on the glidepath, all the way down.", hint: "Nothing to press. This page has no outside view, so the landing itself is for the airplane.", show: CLOCK, goal: true, done: ({ c }) => c.a.onGround, why: "Down on 29R. If you had not seen it at 533, you would go missed, as in the full approach." },
    ] },
];
/** Everything after the first nine. */
export const MINI: Lesson[] = [...SOUTH, ...WHOLE];
const POINTS = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"];
/** Where the airplane is, in words. Directions are true, like the map and the chart. */
export function where(c: Cockpit, city: string): string {
  if (c.a.onGround) return `On the ground at ${city}.`;
  const nm = distance(c.field, c.a), alt = fmt(Math.round(c.a.alt / 100) * 100), hdg = String(Math.round(norm360(c.a.hdg - c.field.magVar)) || 360).padStart(3, "0");
  return `${nm < 1.5 ? `Over ${city}` : `${Math.round(nm)} miles ${POINTS[Math.round(bearing(c.field, c.a) / 45) % 8]} of ${city}`}, ${alt} feet, heading ${hdg}.`;
}

/** One student taking one lesson. The page and the tests both use it. */
export class Run {
  i = 0; /** Why the last step mattered. */ note = ""; /** Steps where a hint was used, or that were skipped. */ helped = new Set<number>(); skipped = new Set<number>();
  lesson: Lesson; look: Look;
  constructor(lesson: Lesson, look: Look) { this.lesson = lesson; this.look = look; }
  get step(): Step | undefined { return this.lesson.steps[this.i]; }
  get lost() { return this.step && this.lesson.lost?.(this.look); }
  private to(i: number) { this.note = this.lesson.steps[i - 1].why ?? ""; this.i = i; return true; }
  /** Looks at the airplane and the displays. True when a step was finished. A later result counts for the steps before it, but only if
   *  every other lasting result on the way is there too: raising the flaps early does not excuse the climb. */
  poll(): boolean {
    const { steps } = this.lesson, now = this.step; if (!now) return false;
    let end = !now.find && now.done!(this.look) ? this.i + 1 : 0;
    for (let j = this.i; j < steps.length; j++) if (steps[j].goal) { if (!steps[j].done!(this.look)) break; end = j + 1; }
    return end > this.i && this.to(end);
  }
  /** A click on a screen, in its own coordinates. Null when the step does not ask for one. */
  click(screen: Side, x: number, y: number): "yes" | "no" | "early" | null {
    const f = this.step?.find; if (!f) return null;
    const [x1, y1, x2, y2] = f.box;
    if (f.screen !== screen || x < x1 || x > x2 || y < y1 || y > y2) return "no";
    if (this.step!.done && !this.step!.done(this.look)) return "early";
    return this.to(this.i + 1), "yes";
  }
  skip() { this.skipped.add(this.i); this.to(this.i + 1); this.note = ""; }
}
