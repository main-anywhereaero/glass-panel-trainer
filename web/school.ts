// SPDX-License-Identifier: GPL-2.0-or-later
// The panel above the screens: pick a lesson or a check ride, follow it, see how it went. Nothing is saved or sent anywhere.
import type { Side } from "../src/entry.ts";
import type { Cockpit } from "../src/cockpit.ts";
import type { Controls } from "../src/controls.ts";
import { Check, RIDES, type Ride } from "./check.ts";
import { LESSONS, MINI, Run, SOUTH, where, WHOLE, type Find, type Lesson, type Look, type Show } from "./lessons.ts";
import type { Phone } from "./phone.ts";
import type { Start } from "./starts.ts";
import { demo, Player, SPEEDS, Zoom, type Hands } from "./watch.ts";
// @ts-ignore plain JavaScript
import { SPOTS } from "../vendor/webglass/dist/bezel.js";

export interface Page {
  look: Look; phone: Phone; svg: Record<Side, SVGSVGElement>; clock(): number; setClock(n: number): void;
  begin(place: string, s: Start, ready?: (c: Cockpit, k: Controls) => void): Promise<void>;
  /** For the demonstrations: press what the student would press, move the airplane at once, and set the maps' ranges. */ hands: Hands; fly(seconds: number): void; zoom(big?: number, small?: number): void;
}
const CITY: Record<string, string> = { KFAT: "Fresno", KHJO: "Hanford", KPVG: "Hampton Roads" };
const NS = "http://www.w3.org/2000/svg", SCREEN = [187, 177];
type Child = Node | string | false | undefined;
function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: Child[]): HTMLElementTagNameMap[K] {
  const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter((q): q is Node | string => !!q)); return e;
}
const button = (text: string, onclick: () => void, className = "") => el("button", { type: "button", textContent: text, onclick, className });

export function school(box: HTMLElement, page: Page) {
  let run: Run | undefined, check: Check | undefined, begun = false, hint = false, wrong = "", drawn = "", autoClock = -1, busy = false;
  let player: Player | undefined, shown: ReturnType<typeof theater> | undefined, speed = 1, taken = "", begunBy: "watch" | "student" = "student", zoom: Zoom | undefined, lit: unknown, at = "", picked = LESSONS[0].id;
  // Only for someone using Tab and Enter: after a mouse click, Enter must go to the displays, not to a button here.
  let byKey = false; box.tabIndex = -1; box.addEventListener("keydown", () => { byKey = true; }, true); document.addEventListener("pointerdown", () => { byKey = false; }, true);
  const all: (Lesson | Ride)[] = [...LESSONS, ...MINI, ...RIDES];
  const clear = () => { document.querySelectorAll(".showme").forEach((q) => q.remove()); document.querySelectorAll(".showthis").forEach((q) => q.classList.remove("showthis")); };
  const reset = () => { clear(); hint = false; wrong = ""; };

  /** Opens a lesson or check ride for the student, or with `watch` to be shown it, from step `from` on. */
  async function open(id: string, watch = false, from = 0) {
    if (busy) return; busy = true;
    const q = all.find((x) => x.id === id)!, l = "steps" in q ? q : undefined, r = "steps" in q ? undefined : q; at = q.place; picked = id;
    run = check = player = shown = zoom = undefined; begun = watch; begunBy = watch ? "watch" : "student"; taken = ""; autoClock = -1; reset(); page.phone.reset(); page.setClock(0);
    try { await page.begin(q.place, q.start, q.ready); } finally { busy = false; }
    if (l) run = new Run(l, page.look); else check = new Check(page.look.c, r!);
    if (watch || l?.maps) { zoom = new Zoom(); if (id !== "setup") { page.look.pfd.ui.inset = true; page.look.pfd.ui.dcltr = 2; page.zoom(undefined, zoom.small(page.look.c, 0)); } }
    if (watch) {
      player = new Player(page.look, page.hands, demo((run ?? r)!), run); player.speed = speed;
      while (player.i < from && !player.over) player.finish(page.fly);
      maps(); shown = theater(q.title);
    }
    render(true); scrollTo(0, 0);
  }
  function stop() { if (!run && !check) return; const live = run?.step || check && !check.over; run = check = player = shown = zoom = undefined; page.look.k.slip = undefined; reset(); page.phone.rest(false); if (live && !page.clock()) page.setClock(1); render(true); }

  /** The panel stays at the top while the page scrolls, so it can cover a screen the step is about. Scroll that screen clear of it. */
  function uncover(e: Element) {
    const top = getComputedStyle(box).position === "sticky" ? box.getBoundingClientRect().bottom : 0, q = e.getBoundingClientRect();
    if (q.top < top) scrollBy(0, q.top - top - 6); else if (q.bottom > innerHeight && q.height < innerHeight - top) scrollBy(0, q.bottom - innerHeight + 6);
  }
  function mark(svg: SVGElement, x: number, y: number, w: number, h: number) {
    const r = svg.appendChild(document.createElementNS(NS, "rect")); r.setAttribute("class", "showme");
    for (const [k, v] of Object.entries({ x, y, width: w, height: h, rx: 8 })) r.setAttribute(k, String(v));
  }
  /** Lights up a place on a screen, a knob or key, or one of the buttons below. */
  function light(find: Find | undefined, show: Show | undefined, block: ScrollLogicalPosition, turn?: number) {
    clear();
    if (find) { const [x1, y1, x2, y2] = find.box; mark(page.svg[find.screen], x1 + SCREEN[0], y1 + SCREEN[1], x2 - x1, y2 - y1); if (page.phone.on) page.phone.show(find.screen); else uncover(page.svg[find.screen]); }
    else if (show && page.phone.on) page.phone.light(show, turn);
    else if (show && "page" in show) { const e = document.querySelector(show.page)!; e.classList.add("showthis"); e.scrollIntoView({ block }); }
    else if (show) {
      const { screen, control, value } = show, i = SPOTS.findIndex((q: any) => !q.arrow && [q.click, q.wheel, q.shiftWheel].includes(control) && (value === undefined || q.value === value));
      for (const side of screen === "both" ? ["pfd", "mfd"] as const : [screen]) {
        const spot = page.svg[side].querySelector(`rect[data-spot="${i}"]`)!, n = (a: string) => Number(spot.getAttribute(a)); mark(page.svg[side], n("x"), n("y"), n("width"), n("height"));
      }
      uncover(page.svg[screen === "both" ? "mfd" : screen]);
    }
  }
  /** With one screen showing: the needles matter close in, the map before that. */
  const needles = () => page.look.k.vertical === "GP" || page.look.c.s.cdiSource !== "GPS" || /^L/.test(page.look.c.g?.mode ?? "");
  function showMe() { const s = run!.step!; run!.helped.add(run!.i); light(s.find, s.show, "center"); render(true); }
  let down = [0, 0];
  for (const side of ["pfd", "mfd"] as const) page.svg[side].addEventListener("pointerdown", (e) => { down = [e.clientX, e.clientY]; }, true);
  for (const side of ["pfd", "mfd"] as const) page.svg[side].addEventListener("pointerup", (e) => {
    if (player || !run?.step?.find || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 10) return;   // moving a zoomed-in screen is not an answer
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(page.svg[side].getScreenCTM()!.inverse()), x = p.x - SCREEN[0], y = p.y - SCREEN[1];
    if (x < 0 || x > 1024 || y < 0 || y > 768) return;                    // the frame, not the screen
    const saw = run.click(side, x, y); reset();
    if (saw !== "yes") { wrong = saw === "early" ? "That is the place, but it has not changed yet." : "Not there. Look again, or press Hint."; }
    render(true);
  }, true);

  const idle = () => {
    const about = el("p", { className: "dim" }), pick = el("select", { id: "lesson" }), show = () => { picked = pick.value; about.textContent = all.find((q) => q.id === picked)!.about; };
    pick.append(el("optgroup", { label: "Lessons" }, ...LESSONS.map((l, i) => new Option(`${i + 1}. ${l.title}`, l.id))), el("optgroup", { label: "Mini lessons, in from the south" }, ...SOUTH.map((l) => new Option(l.title, l.id))), el("optgroup", { label: "Whole approaches" }, ...WHOLE.map((l) => new Option(l.title, l.id))), el("optgroup", { label: "Check rides, no hints" }, ...RIDES.map((r) => new Option(r.title.replace("Check: ", ""), r.id))));
    pick.value = picked; pick.onchange = show; show();
    return [el("div", { className: "row" }, el("label", {}, "Lesson or check ", pick), button("Start", () => open(pick.value), "go"), button("Watch it flown", () => open(pick.value, true)), about)];
  };
  /** The view while the trainer flies. Built once and then only its words change, so a button never disappears from under the mouse. */
  function theater(title: string) {
    const text = (className: string) => el("p", { className }), id = (run?.lesson ?? check!.ride).id;
    const count = el("span", { className: "dim" }), why = text("why"), say = text("say"), now = text("now"), place = el("p", { className: "dim", ariaLive: "off" });
    const play = button("Pause", () => { player!.playing = !player!.playing; sync(); paint(); }, "go"), rates = SPEEDS.map((n) => button(n === 0.5 ? "\u00bdx" : `${n}x`, () => rate(n)));
    const back = button("Back", () => { const i = player!.i; void open(id, true, Math.max(0, i - 1)); }, "late"), next = button("Next step", () => { player!.finish(page.fly); after(); });
    const bar = el("div", { className: "row" }, play, back, next, el("span", { className: "pick", ariaLabel: "Playback speed" }, ...rates), run && button("Take over", () => hands(), "late"));
    const nodes = [el("div", { className: "row head" }, el("h2", { textContent: title }), count, button("Close", stop)), el("div", { className: "words" }, why, say, now), place, bar];
    const put = (e: HTMLElement, t: string) => { if (e.textContent !== t) e.textContent = t; };
    function paint() {
      const p = player!, fast = p.clock > p.speed ? ` Time is running ${p.clock}x here.` : "";
      put(count, `Watch. Step ${p.i + 1} of ${p.length}. The airplane waits while a step is explained.`); put(why, run?.note ?? ""); put(say, p.say); put(now, p.now + fast); put(place, where(page.look.c, CITY[at]));
      put(play, p.playing ? "Pause" : "Play"); back.disabled = p.i === 0; rates.forEach((b, i) => b.setAttribute("aria-pressed", String(SPEEDS[i] === p.speed)));
      if (p.at !== lit) { lit = p.at; const m = p.at; page.phone.rest(!m || "fly" in m); if (!m) { clear(); if (page.phone.on) page.phone.show(needles() ? "pfd" : "mfd"); else uncover(page.svg.mfd); } else light("click" in m ? m.click : "look" in m ? m.look : undefined, "push" in m ? { screen: m.push[0], control: m.push[1], ...(m.push[1] === "SOFTKEY" ? { value: m.push[2] } : {}) } : "press" in m ? { page: m.press } : undefined, "nearest", "push" in m ? m.push[2] : undefined); }
    }
    return { nodes, paint };
  }
  const paint = () => shown?.paint(), maps = () => { if (zoom && !(run && run.i === 0 && SOUTH.some((l) => l === run!.lesson)) && (page.clock() || player?.inFlight)) page.zoom(zoom.big(page.look.c)); if (zoom && page.look.pfd.ui.inset) page.zoom(undefined, zoom.small(page.look.c, page.look.pfd.ui.insetRange)); };
  /** The airplane's clock follows the demonstration. */
  const sync = () => { if (player && page.clock() !== player.clock) page.setClock(player.clock); };
  function after() {
    sync(); maps(); if (!player!.over) return paint();
    if (check && !check.over && !player!.stuck) return;                     // the ride itself says when it is over
    if (player!.stuck) taken = "The demonstration got stuck. Start it again."; player = shown = undefined; page.look.k.slip = undefined; clear(); page.phone.rest(false); page.setClock(0); render(true); box.scrollIntoView({ block: "start" });
  }
  function rate(n: number): boolean { if (!player) return false; if (n) { speed = player.speed = n; player.playing = true; } else player.playing = false; sync(); paint(); return true; }
  /** The student touched a control, or pressed Take over: from here on it is theirs. */
  function hands() {
    if (!player) return; const p = player; player = shown = undefined; clear(); page.phone.rest(false); page.look.k.slip = undefined;   // no more errors on purpose
    if (check) { check.over = taken = "You touched a control, so the demonstration stopped."; page.setClock(0); }
    else { for (let i = 0; i < p.i; i++) run!.skipped.add(i); taken = "You have the controls."; autoClock = p.i; page.setClock(run!.lesson.steps.slice(0, p.i + 1).some((s) => s.run) ? 1 : 0); }
    render(true);
  }
  for (const side of ["pfd", "mfd"] as const) for (const kind of ["pointerdown", "wheel"]) page.svg[side].addEventListener(kind, (e) => { if (e.isTrusted && (e.target as Element).closest?.("[data-spot]")) hands(); }, { capture: true, passive: true });
  window.addEventListener("keydown", (e) => { if (!player || e.key !== " " || (e.target as HTMLElement).matches?.("button,input,select,summary,a")) return; e.preventDefault(); player.playing = !player.playing; sync(); paint(); }, true);
  const head = (title: string, more: string, again: string, paused = false) => el("div", { className: "row head" }, el("h2", { textContent: title }), el("span", { className: /^Step/.test(more) ? "dim count" : "dim" }, more, paused && el("span", { className: "long", textContent: ". The clock is paused." })), button("Start over", () => open(again)), button("Close", stop));
  function lessonView(r: Run): Node[] {
    const { steps, title, id } = r.lesson, s = r.step;
    if (!s && begunBy === "watch" && !taken) return [head(title, "Finished", id), ...(r.note ? [el("p", { className: "why", textContent: r.note })] : []), el("p", { className: "say", textContent: "That is the whole lesson. Now you fly it." }),
      el("div", { className: "row" }, button("Your turn", () => open(id), "go"), button("Watch again", () => open(id, true)), button(`Watch next: ${all[all.indexOf(r.lesson) + 1].title.replace("Check: ", "")}`, () => open(all[all.indexOf(r.lesson) + 1].id, true)))];
    if (!s) {
      const helped = [...r.helped].filter((i) => !r.skipped.has(i)), alone = steps.length - helped.length - r.skipped.size, next = all[all.indexOf(r.lesson) + 1];
      const list = (label: string, which: number[]) => which.length ? el("div", {}, el("p", { textContent: label }), el("ul", {}, ...which.sort((a, b) => a - b).map((i) => el("li", { textContent: steps[i].say })))) : undefined;
      return [head(title, "Finished", id), ...(r.note ? [el("p", { className: "why", textContent: r.note })] : []), el("p", { className: "say", textContent: `${alone} of ${steps.length} steps done without help.` }),
        ...[list("With a hint:", helped), list("Skipped or watched:", [...r.skipped])].filter((q): q is HTMLDivElement => !!q), el("div", { className: "row" }, button(`Next: ${next.title}`, () => open(next.id), "go"))];
    }
    const lost = r.lost, paused = !page.clock();
    return [head(title, `Step ${r.i + 1} of ${steps.length}`, id, paused),
      ...(taken ? [el("div", { className: "row hint" }, taken, button("Keep watching", () => open(id, true, r.i)))] : []),
      ...(lost ? [el("p", { className: "say", textContent: `${lost} Start over to try again.` })] : [
        ...(r.note ? [el("p", { className: "why", textContent: r.note })] : []), el("p", { className: "say", textContent: s.say }),
        ...(wrong ? [el("p", { className: "wrong", textContent: wrong })] : []), ...(hint ? [el("p", { className: "hint", textContent: s.hint })] : []),
        el("div", { className: "row" }, s.run && paused && button("Start the clock", () => { page.setClock(1); render(true); }, "go"), !hint && button("Hint", () => { hint = true; r.helped.add(r.i); render(true); }), (s.show || s.find) && button("Show me", showMe), button("Skip", () => { reset(); r.skip(); render(true); }))])];
  }
  function checkView(q: Check): Node[] {
    const r = q.ride, lines = (label: string, text: string[]) => el("p", { className: "lines" }, el("b", { textContent: label }), ...text.flatMap((t) => [el("br"), t]));
    if (!q.over) return [head(r.title, begun ? "No hints. Speeds up to 4x are fine." : "The clock starts when you press Begin.", r.id),
      el("div", { className: "row top" }, lines("Clearance", r.clearance), lines("From the chart", [...r.chart, "At minimums you will not see the runway."])),
      el("div", { className: "row" }, begun ? button("End the check", () => { q.over = "You ended the check."; page.setClock(0); render(true); }) : button("Begin", () => { begun = true; page.setClock(1); render(true); }, "go"))];
    if (taken) return [head(r.title, taken, r.id), el("div", { className: "row" }, button("Watch again", () => open(r.id, true), "go"), button("Fly it yourself", () => open(r.id)))];
    const items = q.items(), good = items.filter((i) => i.ok).length;
    return [head(r.title, begunBy === "watch" ? "Flown by the trainer. This is what every yes looks like." : q.over, r.id), ...(begunBy === "watch" ? [el("div", { className: "row" }, button("Your turn", () => open(r.id), "go"), button("Watch again", () => open(r.id, true)))] : []), el("p", { className: "say", textContent: `${good} of ${items.length}` }),
      el("table", {}, el("tbody", {}, ...items.map((i) => el("tr", { className: i.ok ? "ok" : "miss" }, el("td", { textContent: i.ok ? "Yes" : "No" }), el("th", { scope: "row", textContent: i.what }), el("td", { textContent: i.saw }))))),
      el("p", { className: "dim", textContent: "Practice, not a grade. Your instructor decides what passes. Altitude, speed and needle limits are the FAA's instrument rating test standards. The window around minimums and the one minute limits are ours." })];
  }
  let stepShown = "";
  function render(force = false) {
    if (shown) { if (box.firstChild !== shown.nodes[0]) { box.className = "live watching"; box.replaceChildren(...shown.nodes); } shown.paint(); return; }
    const key = run ? `${run.i} ${run.lost} ${page.clock() > 0}` : check ? `${check.over} ${page.clock() > 0}` : "idle";
    if (!force && key === drawn) return; drawn = key;
    box.className = `${run?.step || check && !check.over ? "live" : ""}${run && !run.step || check && (check.over || !begun) ? " roomy" : ""}`.trim(); box.scrollTop = 0;
    const held = byKey && box.contains(document.activeElement) ? document.activeElement!.textContent : null;    // redrawing must not lose a keyboard user's place
    box.replaceChildren(...(run ? lessonView(run) : check ? checkView(check) : idle()));
    if (held !== null) ([...box.querySelectorAll("button")].find((q) => q.textContent === held) ?? box).focus();
    const at = run?.step?.find ? `${run.lesson.id} ${run.i}` : "";       // a step that asks for a click: the screen must be in view, once
    if (at && at !== stepShown && getComputedStyle(box).position === "sticky") uncover(page.svg[run!.step!.find!.screen]);
    stepShown = at;
  }
  render(true);
  return {
    /** A check is under way: the page keeps its tips to itself. */ get quiet() { return !!check && !check.over || !!player; },
    /** The trainer is flying a lesson or a check ride itself. */ get watching() { return !!player; },
    /** Real time, for the demonstrations. */ frame(dt: number) { if (player && !busy) { player.tick(dt); after(); } },
    hands, rate,
    tick(dt: number) { if (player) { player.flown(dt); if (!player.inFlight) sync(); } if (check && begun && !check.over) { check.tick(page.look.c, dt); if (check.over) { page.setClock(0); if (player) player.end(); else { render(true); box.scrollIntoView({ block: "start" }); } } } },
    poll() { if (player) return; maps(); if (run?.step && !busy) { if (run.poll()) { reset(); if (run.step?.call && page.clock() > 1) page.setClock(1); render(true); if (!run.step) box.scrollIntoView({ block: "start" }); } else render(); } else if (check) render(); },
    /** The student did something: a step that needs time starts the clock, once. */
    touched() { if (!player && run?.step?.run && autoClock !== run.i && !page.clock()) { autoClock = run.i; page.setClock(1); } },
    stop,
    /** Shows a lesson or check ride in the menu, ready to start or watch. For a link that names one: the page's address ending in #full-fat, say. */
    pick(id: string) { if (!all.some((q) => q.id === id)) return false; picked = id; stop(); render(true); return true; },
  };
}
