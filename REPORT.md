# Five Stack — overnight report

A playable phone game exists: `npm run dev` starts it, `npm test` and `npm run e2e` pass, the build is an offline PWA,
and a GitHub Actions workflow builds the Android debug APK. You can play a career from solo queue to a partner org,
and careers can also fail (bankruptcy, getting stuck). Details and numbers below; the rest is in the other docs.

## What works and was verified (I ran it and saw it)
- **Spatial round sim and map viewer.** Five hand-authored maps (two three-lane, a long rotate, a tight one, an open one) compiled to walk and sight graphs. The map validator passes on all five. Over 10,000 simulated rounds (2,000 per map), the invariant tests pass:
  - no dot leaves walkable space and no dot exceeds max speed;
  - no kill happens without a clear sight edge, and none goes through a smoke or wall;
  - dead players never move, shoot or throw, and event times are strictly ordered;
  - the on-screen alive count matches the sim.
  The variety test passes: 4+ openings per 100 rounds (they use 10–20), varied round lengths, 8–12 s per round at 1x. I inspected contact sheets for all five maps (`screenshots/viewer/`) and fixed what looked wrong (VIEWER_NOTES.md).
- **Different tiers favour different rosters, out of the sim.** In a controlled full-sim tournament at equal wage budget, five aim players win most at the bottom (75%, narrowly ahead of balanced at 73%), a balanced roster with a real shot-caller wins most in the middle (65%), and two stars plus support win most at the top (81%). Aim saturates; game sense, roles and comms matter more higher up; stage composure matters at the top; busy bo3 leagues bring fatigue and absences. See BALANCE.md.
- **Balance bot.** 2,000 careers for each of four policies (8,000 total), plus a smaller full-sim sample (BALANCE.md).
  - Met:
    - the solo stage takes 84 minutes of play;
    - Challengers to the circuit takes about two weeks;
    - no policy reaches the circuit in more than 40% of careers (full sim: best 32%);
    - the best roster type differs at bottom, middle and top;
    - skins stay under the cap (4.3 points, ±3.4).
  - **Not met:** the team ladder takes 11 days for the best policy and 15–17 for the others, against a target of about a week.
  - Also worth knowing: sponsors are about 70% of all income, and in careers the star-chaser is the best policy from Intermediate up.
- **End to end.** Playwright plays a new save through the solo stage (real ranked games, drills, tryouts), forms a team, plays or watches the first team match, opens every tab, a player page, a scout report and a competition, then closes the app and reopens it eight hours later. It checks the world moved on and the feed says what happened. This passes at 390×844 and 360×640 with zero console errors; screenshots are in `screenshots/phone-390/` and `screenshots/phone-360/`.
- **Text.**
  - 425 caption templates, 148 feed templates and 101 drama cards, each tied to a sim trigger.
  - A test fails if any caption line appears twice in 50 consecutive matches. It passes: about 2,500+ lines, no repeats.
  - Tests check for no exclamation marks or emoji, length limits, and every spec key covered.
- **Offline PWA.** I built it, loaded it once, went offline and reloaded: the app loads and a new game starts with no network.
- **Saves.** IndexedDB with a version number and a migration path, plus export and import of a save file. Reloading the page restores the game; the e2e reopen test depends on it.

## Built but not verified
- **Android APK, built but not installed.** The GitHub Actions workflow built `five-stack-debug.apk` (about 4 MB) after the branch was pushed: https://github.com/thelowke-cloud/five-stack/actions/runs/50483997727. The first run failed on `android-actions/setup-android` and was fixed by using the runner's preinstalled SDK. Nobody has installed it on a phone yet.
- **Owner stage through the UI.** The retirement card, retiring into owner, your old player as coach, and the full scouting staff all work in the engine: the balance bot goes through them in careers. Playwright never drove a career that far in the browser.
- **Live calls.** Timeout, pace and sub re-simulate the match from the next round. The e2e taps the pace call when the first match is watched live, but when the first match is played on standing orders (as on most runs) that path is skipped. Determinism means the rounds already shown come out the same, but I did not write a test for that.
- **Save import, export and migration.** The code exists and has not been exercised end to end.
- **Sponsors, staff, facilities and skins.** They work in bot careers (sponsor income is the biggest income source). I only looked at the UI for them in screenshots.

## Skipped or simplified
- **Trials.** "Offer a trial" signs the prospect at their asking wage right away. There is no trial week.
- **Map veto and agents.** Auto, or set by the player: a pick and a ban per map in Org, and an agent per player on the player page. You cannot run the veto live, map by map, during a match.
- **Hidden fast model.** Bot-vs-bot matches use a fast model fitted to the spatial sim (DECISIONS.md). The player's own matches always use the full sim.
- **Pushing.** Pushed to `claude/trusting-cannon-1gi3qe` on GitHub at your request. That push starts the APK workflow.

## Get it on a phone in the fewest steps
**PWA (no store, about 2 minutes).** Build it and serve it on your network:
```bash
npm install && npm run build && npx vite preview --host --port 4173
```
Then:
1. Open `http://<your-computer-ip>:4173` on the phone.
2. Use "Add to Home screen" (Chrome) or "Share → Add to Home Screen" (Safari).

It runs offline after the first load. Service workers need https or localhost, so for the offline part either use Chrome's "Insecure origins treated as secure" flag for that address, or put `dist/` on any static https host.

**Android APK.**
1. Push this branch to GitHub. The "Android debug APK" workflow runs on push.
2. Download the `five-stack-debug-apk` artifact from the run.
3. Copy it to the phone and allow "install unknown apps".

If you have the Android SDK locally, `npm run apk` builds it instead.

## The five things most worth tuning by hand
1. **`T.utilMid` / `T.utilWidth`** in `src/engine/round.ts`: where on the ladder utility starts to work (now centred on utility 62). This is what makes the middle of the ladder feel different from the bottom.
2. **`T.reactScale` / `T.accScale`** in the same file: how fast aim stops mattering. Lower values mean stars matter less and aim stacks fade sooner.
3. **`TIER_LEVEL`** in `src/engine/pacing.ts`: the strength of bot teams per tier. This sets how long the ladder takes (currently longer than the one-week target) and how hard the circuit is.
4. **`wageScale` and the `marketValue` weights** in `src/engine/player.ts`: what the market charges for aim versus everything else. This decides which roster types are affordable, and it is the single biggest lever on which policy wins where.
5. **`energyRegenMs`, `FORM_RR` and `contactsToForm`**: the length of the solo stage, now about 85 minutes of play over 2–3 days.

## Ten of the best lines the text system produced in bot careers
From `scripts/text-sample.ts`: drama cards and captions from bot careers and bot matches.
1. "felo, who calls for Velvet Works, says your team plays like a ranked lobby with a logo."
2. "pamsin outscored fepo2 in scrims all week and has made a spreadsheet about it."
3. "The starting five average 79 fatigue and somebody fell asleep during the review."
4. "ulkeo has visited the venue bathroom four times and the Open Qualifier 2 match is tomorrow."
5. "Ruben Marsh has read about your prize money and wants $1200 more for the quarter."
6. "Mum watched the Static Republic match on the stream and has notes about your crosshair."
7. "Bastien Ferrand said glalo's name wrong for the entire Contender Ladder broadcast."
8. "Petra Kowal has a buyer at Half Signal for fepo2, who is getting splinters on your bench."
9. "youra has 3. Somebody stop that." (caption)
10. "Ilse Brandt was seen at ilorin's local LAN, sitting where your scout usually sits."

## Five of the worst
1. "3v4." A caption with nothing but the numbers. It is true, but it is filler.
2. "1 against 3." Same problem, and it reads like a scoreboard, not a caption.
3. "1v0. Do not over-peek." This fired after the round was already won. Fixed: number lines no longer fire when one side is at zero.
4. "Contender Ladder Playoffs goes to Brassfold." The template is fine; the playoff names are clumsy in feed lines.
5. "Poach card: Last Orbit wants ceke. Offering $13401." The fee was not rounded, so it looked like a bug. Fixed: fees now round to the nearest hundred.

## Map viewer mid-round
![Kiln mid-round](screenshots/viewer/midround-kiln.png)
![Longreach mid-round](screenshots/viewer/midround-longreach.png)

Full contact sheets for every map are in `screenshots/viewer/`. Phone screenshots of every screen are in `screenshots/phone-390/` and `screenshots/phone-360/`.

## Open questions worth a look in the morning
- **Two maps lean defensive.** Saltworks (attack wins ~32% of rounds) and Quarry (~27%) need more attacker-side cover. Halves swap sides, so matches stay fair.
- **The ladder is too slow** against the one-week target. The cleanest fix is promoting the top two from Contender and Invite.
- **Sponsors are generous.** They are about 70% of all income.
