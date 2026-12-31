WebGlass v0.2.0, commit 7f1abf5bd4f06641582b20b38353fea1dfe6e388, copied 2026-12-28 from https://github.com/Tehcnological/webglass
Left out: the NXi displays (`nxi/`), demo, tests, docs, Vue parts. GPL-2.0-or-later, see LICENSE and NOTICE.md.
If a file here is ever changed, add a note at its top saying what changed and the date (GPL-2.0 section 2a).

## Changed files (2026-12-28, Anywhere Aero)
Each is marked at its top. There is no build step here, so `src/*.ts` and `dist/*.js` were edited by hand to match.
- `radio` (`bearingDistance`): courses and distances on the WGS84 earth instead of a sphere. The FAA publishes on WGS84.
- `map`: draws real runways from `runways` in the state; a larger airport symbol, blue with a tower and magenta without.
- `glass-pfd`: the altitude box read 100 ft low from about 1,990 to 1,999.99 (and at every hundred), and the airspeed box 10 kt low
  from 89.5 to 89.99 (and at every ten). Both now turn over with the rolling digits.

Everything else is as copied. Our page hides two things at run time without editing them: the frame art (we draw our own in
`web/frame.ts`) and the Cessna engine strip (`web/app.ts`, `src/strip.ts`).
