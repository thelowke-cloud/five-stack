# Five Stack — report

## Round 2

Three parts, in order: the style triangle, a rewarding ladder, and fixes. `npm test` passes: 110 tests in 11 files, including the full-sim style-loop tests. Playwright passes at 390×844 and 360×640: 8 tests, zero console errors. Everything is pushed to `claude/trusting-cannon-1gi3qe`. Numbers are in BALANCE.md, decisions in DECISIONS.md.

**Tactics triangle** · **Promotion moment** · **Home with the promotion track**

<img src="screenshots/round2-phone-390/tactics-triangle.png" width="250"> <img src="screenshots/round2-phone-390/promotion-moment.png" width="250"> <img src="screenshots/round2-phone-390/home-track.png" width="250">

### What works and was verified

- **The style loop comes out of the sim** (full sim, equal skill, identical rosters).
  - Each style beats its prey: Structure > Tempo 61.6%, Tempo > Reads 61.4%, Reads > Structure 62.4% (3,200 maps each).
  - Mirrors are 48–52%. An even blend is 49–50% against every pure style.
  - A team 8 points better still wins 83–93% into its predator.
  - All preparation together is worth 4.3 points (cap 5).
  - Each edge has a mechanism you can watch in the viewer:
    - **Structure over Tempo:** an anchor burns the path a push is coming down, and Tempo runs through it and takes about 55 damage.
    - **Tempo over Reads:** fast hits land before a Reads defence rotates, and Tempo defenders hold different spots every round.
    - **Reads over Structure:** utility lands on the group waiting to execute, which forces a reset; Reads also pre-aims the spots Structure uses every round, but only after the first 12–26 seconds.
  - The result screen's "why" line quotes the counters behind this, for example "Their held utility stopped 6 of your 9 rushes."
- **Preparation.**
  - Two prep slots before every match: practise, review, scrim or rest.
  - Review gives ranges ("Hits A 55–75%") computed only from the opponent's stored records. The truth is inside the range more than 80% of the time after five games, and ranges narrow with more games.
  - A team that changes style is misread at first, then read correctly after new reviews.
  - Scrims are accepted or refused (the rival always refuses), leak information both ways, and can hide your playbook.
  - Two new traits: Scrim star and Match-day player.
- **Records.**
  - Every team keeps compact records of its last 10 matches, in both the full sim and the fast model, sampled from the same tendency profile.
  - They survive pruning. Budget: all playbooks under 160 KB (142 KB measured in a 1 MB world).
- **The fast model knows the triangle.** Style matchup and preparation are fitted terms. It predicts 63.8% for every prey pairing against 61.5–65.5% in the full sim, so they agree on the loop.
- **Ladder.**
  - In the full sim the two best policies reach Challengers 6.3 days after entering Open (balanced and deep about 10). Round 1 took 10.8 or more.
  - Contender and Invite send both finalists up.
  - Home shows the division, points, the next unlock and exactly what is needed ("Win 2 of your last 3 to be sure of the playoff, then reach the final to go up").
  - A quick cup is offered whenever nothing is due within two hours.
  - Promotions are a full-screen moment with badge, prize and fan count-up, the new division's teams to watch, and the unlock (screenshot above, from a real run in the browser).
  - Wins pay; streaks pay more; close losses to better teams teach (shown on the result screen).
  - Sponsors are now about a third of income.
  - The Org tab has a trophy shelf, a career timeline, milestones and unlocks.
- **Fixes.**
  - Every map is 48–55% attack at level 60.
  - Toasts sit in a strip that pushes the app down. A browser test checks they never overlap a title or button.
  - Trials are three real sessions that narrow the report and show hidden traits, and a rival can sign the player mid-trial.
  - New unit tests: promotion and relegation, playoff brackets, the triple-elimination Kickoff, circuit points and the 3-of-5 rule, contracts and buyouts, scouting ranges, income and wages, save export, import and migration, and trials.
  - New browser tests:
    - the owner stage: retire, the old player as coach, hiring a scout;
    - all live calls (timeout, pace, sub), with a check that rounds already shown never change.

### Not met, or only partly

- **Utility is worth about a tenth of aim, not half,** in the middle tiers: +15 utility gives 51–52% of rounds, +15 aim gives 61–69%. Duels decide rounds, and utility only changes who sees whom first. BALANCE.md says what would fix it. It needs a new mechanism, not tuning, so I left it.
- **In careers, the star-chaser has the best win rate at every tier.** It signs the best players. The controlled test at equal budgets meets the target (aim best at the bottom, balanced in the middle, stars at the top).
- **The fast model is pessimistic for the aim policy:** 9.8 days to Challengers against 6.3 in the full sim, which is what the app plays.
- **Sponsor share by policy runs 30–42%.** Deep and aim are just above the band; the median over all careers is 37.5%.
- **Idle gaps.** The bot checks in every 4 hours, so 1–3% of its gaps between matches run longer than 4 hours. A player who opens the app sees a quick cup after at most 2 idle hours.

### Changed rules worth knowing

- Fire now hurts players running through it, not only those standing in it.
- Defenders holding a forward angle get the same hold bonus as on site.
- Challengers splits run on the ladder's 4-week rhythm.
- Bot circuit teams are level 87 (was 86), to keep the circuit within 40% of careers now that money and the climb are faster. In the full sim the star-chaser now reaches it in 16% of careers, balanced in 12%.

---

# Round 1 — overnight report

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
