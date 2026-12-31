# Glass panel trainer

Browser practice for airplanes equipped with the Garmin G950 or G1000: finding things on the screens, Direct-To, flight plans, loading approaches, missed approaches and holds. Made by Anywhere Aero for its students.

> **Beta. Training aid only.** Not for flight or navigation. Not an FAA approved training device. Not affiliated with or endorsed by Garmin, Tecnam or the FAA. Airspeeds and altitudes are examples only. Follow your POH and your CFI. A CFI has not checked the lessons yet.

## Run it
Needs Node 22.18 or newer. Nothing to install.

- `npm start`, then open http://localhost:3071/web/
- `npm run pack` puts the whole trainer into one page in `dist/`. To release your own version, change `REPO` in `tools/pack.mjs` to your own public repository.

## What is here
| Folder | What it does |
|---|---|
| `src/` | Flight model, navigation, needles, holds and missed approaches |
| `web/` | The page, lessons, check rides, keyboard and phone layout |
| `data/` | Approaches, fixes, airspace and runways, made from FAA data by `tools/build_nav.py` |
| `vendor/webglass/` | The screens. What we changed is in `VENDORED.md` there |

## FAA data
Cycle 2613, good from 2026-12-24 to 2027-01-21. It comes from the FAA's Coded Instrument Flight Procedures. The FAA's disclaimer is at the bottom of the page.

## License
GPL-2.0-or-later, with no warranty. See `LICENSE`.

- Screens: [WebGlass](https://github.com/Tehcnological/webglass), copyright 2026 Christopher DeFoe, ported from FlightGear's FG1000, copyright 2018 Stuart Buchanan.
- Screen font: Saira Semi Condensed, SIL Open Font License 1.1 (`vendor/webglass/src/fonts/OFL.txt`).
- Everything else: copyright 2026 Anywhere Aero.

This is a copy of the trainer's source, updated when the trainer is. We do not answer questions or take changes here.
