# Five Stack

A phone-first esports career and manager game with idle progression. You start as one ranked player in solo queue,
form a team with people you meet, climb the team ladder as player-captain, and retire into running the org.
Personal project, not published. Every player, team, agent, map, sponsor and event is invented.

## Run it
```bash
npm install
npm run dev          # the game at http://localhost:5173, the map viewer harness at /viewer.html
npm test             # unit tests, map validator, 2,000-round viewer invariants per map, text tests
npm run e2e          # Playwright: new save -> solo stage -> team -> first match -> 8 h away, at 390x844 and 360x640
npm run build        # installable offline PWA in dist/
npm run balance -- 2000 35   # balance bot: 2,000 careers per policy, 35 days each (see BALANCE.md)
```

## Layout
- `src/engine/` — the game, pure TypeScript, no DOM, seeded RNG, injected clock.
  - `maps/` hand-authored layouts compiled to walk and sight graphs; `round.ts` the spatial round sim; `match.ts` veto, comps, economy, tilt; `game.ts` the calendar, competitions and time loop; `solo.ts`, `career.ts`, `scouting.ts`, `transfers.ts`, `economy.ts`, `drama.ts`, `events/`, `text/`.
- `src/viewer/` — the round viewer: `timeline.ts` (shared with tests), `renderer.ts` (canvas), `player.ts` (playback).
- `src/ui/` — the app: DOM screens, styles, IndexedDB saves.
- `scripts/` — balance bot, fits, ablations, contact sheets.
- `android/` — Capacitor project; `.github/workflows/android-apk.yml` builds the debug APK.

Read `REPORT.md` first, then `DECISIONS.md`, `BALANCE.md`, `PACING.md`, `VIEWER_NOTES.md`, `PROGRESS.md`.
