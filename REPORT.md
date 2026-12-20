# Five Stack — report

## Round 5b: one choice before a game

The ranked page asked for thirteen things. Now it asks for one: a play style. Then Autopilot or Play it.
- **The page:** the lobby in one line ("Gold 2 lobby · they aim a little better than you · Kiln"), the style cards,
  a closed Details row once it has opened, and the two buttons.
  - It fits 360×640 without scrolling.
  - A returning player starts with one tap: the last style is selected.
- **Four styles:** Carry, Team player, Safe, Lurk.
  - New players have the first two; Safe and Lurk come on the track.
  - Each card says what the style means and what it trains. The trains line is measured, and a slow test checks it.
  - The best card for this lobby and map is marked Suggested; it is also preselected the first time.
- **Automatic:** the map (random, shown with the lobby), the agent (shown on the card), the warm-up (before the
  first game of the day), and the sites.
- **Moved:** the reaction test to Train, and lobby manner to My player.
- **Details** opens after you have played all four styles. It holds the old options; changing one makes a Custom
  card you can name and keep.
- **In team matches** the same cards set your own play style, with the job your role allows. Find it on the Next
  match page.
- **After the game** the plan line names the style ("Carry: 6 first kills, 7 first deaths"). The why line says so
  when the style decided the game.
- **The main menu** has no cut-off text at 360 px. A Playwright check fails if any comes back.
- **Saves:** an existing save keeps its plan as a Custom card.

**What the sim says** (BALANCE.md):
- The styles move a game by 1–4 points; one player is a fifth of a team.
- No style is best everywhere: Carry when the enemy aims slightly worse, Safe on compact maps, Lurk narrowly
  elsewhere. Safe is clearly worse on long-rotation maps.
- Two settings differ from the brief because the sim punished them: Safe follows the team's buys, and Lurk runs.
- The lurker job now does what it promises: it walks into the back of the rotation (a sim fix).
- A sensible bot that follows the suggestion reaches Platinum in 111 games (random: 133). Playing it, 48 (random:
  102).

| New player: two cards | Later: four cards and Details |
|---|---|
| ![new](screenshots/phone-390/r5b-plan-new.png) | ![later](screenshots/phone-390/r5b-plan-later.png) |

**Verification.**
- `npm test`: 178 tests, including the new styles tests.
- `npm run test:slow`: 38 tests in 8 files pass, including the new check that every card's "Trains" line matches
  the sim.
- Playwright at both sizes: every spec passes. That includes the new page (two cards, a one-tap start, four cards
  and Details, a saved Custom card, 360×640 without scrolling), the team-match cards, and the menu truncation check.
- CI: Tests (fast and slow) and the APK workflow are green on commit 7723708.

## Round 5: in-game days, updates that keep the save, systems that decide matches

**Before you install:** this build is signed with a new, fixed key. **The first install needs one uninstall** of the
old app; Export the save first (Settings, Save) and Import it after. From then on, every update installs over the
last one and keeps the save.

### Part 1: the whole game runs on in-game days
- Nothing reads the real clock.
  - A static test fails on `Date.now(` or `new Date()` anywhere in the engine or UI.
  - A Playwright test moves the browser's clock a week forward with the app closed, reopens, and checks that the
    week, day, clock and news are unchanged.
- The calendar moves only when you sleep. Sleep is one button on the menu, with "To next match" beside it. The
  skip stops early on anything that needs you.
- The menu opens on the day:
  - age with days, and the season day;
  - up to three agenda items;
  - focus, and about how many games are left at full strength.
- Matches are ready on their day: Play it or Autopilot. Nothing is played without you.
- Focus is per day. About 8 ranked games (or 8 drill blocks) fit above the tired line.
  - Below it, the Play buttons show the cost and Sleep sits beside them, and the result's first why line says you
    played tired.
  - Going to bed far below the line costs the next morning.
  - A practice curve and "tired reps teach less" keep grinding from dominating: cautious, balanced and grinder end
    within about 50 RR of each other.
  - "Keeps queueing" ends 220 RR below rested and never sits 150 RR under its level for long.
- Sleeping costs:
  - a day of age;
  - the season moves (offers expire);
  - rivals move on the ladder overnight;
  - momentum cools;
  - money: $25 a day in the solo stage, daily wages and upkeep for a team.
- The rank pull scales with the gap: 300 RR under your level, about ten decent games bring you back. The rank
  screen says which way you are drifting.
- **Pacing** (PACING.md, balance bot in days):

  | What | Measured | Target |
  |---|---|---|
  | Solo stage | 101 min, 14 days (range 61–135 min) | 1–2 hours |
  | Active solo day | 6.7 min | 3–8 min |
  | Team match day on Autopilot | 0.9 min | under 1 min |
  | Quiet day | about 18 s | seconds |
  | Open to Challengers (fastest quarter) | 9.7 h of team play, 613 days, age 18.6 | 6–10 h for a good player |

  Over nine seasons, half the careers reach the Circuit, at a median age of 25.3. Most meet the decline (from 25)
  on the way: age matters.
- Save version 7 migrates from version 6 (tested): the world keeps its clock, scout trips become days, focus starts
  full.

### Part 2: updates that keep the save
- A committed keystore, with its passwords in the Gradle config. This is a personal, never-published game, as
  stated in a comment and in DECISIONS.
- `versionCode` = CI run number.
- Version and commit appear on the title screen and in Settings.
- CI runs `apksigner verify --print-certs` and fails unless this APK's certificate matches the committed
  fingerprint and the previous successful build's APK. **Verified on CI:** builds 40 and 41 both carry
  `6792a450…9b34`, and build 41's check compared them.
- Export and Import are in Settings. On Android, Export opens the share sheet. The first start after an update
  that changed the save version says so once, on the title screen.

### Part 3b: the skill curve by rank
- Measured in the full sim (BALANCE.md):
  - Iron to Gold: aim plus reaction is worth more than all other stats together (54 against 12 at Iron, 28 against
    21 at Gold).
  - Platinum is even (17 against 19).
  - From Ascendant the other stats are worth about twice as much.
- No sim change was needed for the shape.
- The rank-dependent level from that table now drives the rank pull, the ladder, value and wages:
  - aim 50 with the rest at 34 is Gold 3;
  - aim alone stalls in Platinum (aim 80: Platinum 3);
  - a rounded player keeps climbing.
- In play, 180 days from aim 50: the aim-only trainer levels off at Diamond 1, while the rounded one is at Diamond 3
  and still rising.
- "What wins at your rank" on My player, and drills that open on the track as their stat starts to matter.

### Part 3: systems that decide matches
- **Mechanisms added:** repetition is readable, familiarity that bites, fatigue that sleeps off, and a rest day before
  event finals.
- **A rush call from sound** was built but is switched off: it broke the style loop by answering exactly what Tempo
  does (DECISIONS.md).
- **Met:**
  - depth (six plays against two: 52.3 / 56.3 / 58.0% by tier, was about 50%);
  - the deep pool (bo3 56.7%, bo5 57.3%, was 49%);
  - lower-bracket finals 40.0% (was 21%).
- **Not met:**
  - every play inside 35–60% (the long-main rushes are at 61–69% with the call off);
  - a practised weak play over a copied strong one;
  - quiet movement being best anywhere;
  - the out-of-cone share falling with tier;
  - fast-and-raw winning at the bottom;
  - skill against style within 4 points: the three +8 rows are 16 points apart (55.8 / 71.8 / 68.5%), though each
    stays inside its 62–72% band in the slow suite.
- **Kept green:** the style loop, the skill bands, preparation cap and map sides. The whole slow suite passes. The
  rush call is off because it broke them.

### Part 4: screens
- Compact Playbook page.
- Veto map cards with pressed, banned, picked and decider states.
- A page-length check over every page at 360×640. It found Org, Free agents, World rankings and My player too
  long; all four are fixed with lists that start collapsed.
- A one-screen menu with the agenda and Sleep.
- The result screen reordered:
  - your own line apart from the team's;
  - "1.00 is an average game";
  - the next unlock as one line at the end;
  - Done fixed at the bottom;
  - a headline grammar fix ("The enemy team wins 13-2"), with a test.

### Screenshots (390×844)
| Menu with the day and Sleep | The overnight screen | The compact Playbook | The veto |
|---|---|---|---|
| ![menu](screenshots/phone-390/20-menu-day.png) | ![overnight](screenshots/phone-390/21-overnight.png) | ![playbook](screenshots/phone-390/r4-playbook.png) | ![veto](screenshots/phone-390/r4-veto.png) |

### Verification
- `npm test`: 170 tests in 15 files, including:
  - the real-time static check;
  - the save migration and export/import round trip;
  - the level targets;
  - headline grammar over every branch.
- `npm run test:slow`: all 7 files pass (34 tests) on the final settings, with the rush call off: style loop and
  prey, blends, skill bands, preparation cap, map sides, viewer invariants, plus the new rest-policy and
  training-policy checks.
- Playwright at 390×844 and 360×640: every spec passes, including the new `length.spec.ts`.
  - The career spec moves the browser clock a week with the app closed and checks the world is unchanged.
  - The career spec no longer grinds the whole solo climb in the browser. It stops at 80 games and sets the team
    rank, because the climb's pace now takes about 120 games and is measured by the bot careers.
- CI: both workflows run on every push; the APK job checks the certificate against the previous build.

## Round 4: match depth and the playbook

**Starting state** (Part 0). The prompt arrived while the perception round was finishing, so that round was closed
first. Its slow suite was red: Tempo > Reads was 54%. That was fixed by drilling Tempo's entries and
strengthening Structure's stall (DECISIONS.md). Then the whole round was green: `npm test`, `npm run test:slow`
(24/24), Playwright at both sizes, the build, and both CI workflows (Tests and the APK) on commit 627ded2.

Perception targets at the start of round 4:
- **Met**:
  - style loop 61.4 / 60.9 / 64.7%;
  - mirrors and blends;
  - preparation at 4 points;
  - +4 into the counter for all three matchups;
  - utility at least half of aim in the middle tiers;
  - maps 42–58% at level 60;
  - round length 10.0 s;
  - ladder 6.3 and 8.8 days in the full sim for the two best policies;
  - sensible and expert solo choices faster than random by 29% and 44%;
  - invariants at 2,000 rounds a map.
- **Not met**:
  - Reads into Tempo 0.4 over at +8, Tempo into Structure 1.7 short at +15, and the matchups 9 points apart at
    +8 (target within 4);
  - out-of-cone kills rise with tier;
  - a fast low-sense five never wins at the bottom;
  - walking executes never beat running;
  - three maps under 42% attack at level 45.

Parts 1 to 5 and 7 were done in order. Part 6 (bootcamps and travel) was cut, as the prompt allows.

Tests at the end of the round:
- `npm test` passes (156 tests).
- `npm run test:slow` passes (28 full-sim tests): the style loop, mirrors, blends, skill bands, the preparation cap,
  map sides on all seven maps, and viewer invariants at 2,000 rounds a map.
- Playwright passes at 390×844 (13 tests) and 360×640 (12; the video test runs once). The promotion flow test is
  flaky under load and passes when run alone.
- `npm run build` succeeds.

The two new maps moved the style loop just under 60. Three stated mechanisms and Reads' early recon were retuned,
and the loop is now 63.3 / 62.2 / 63.5 over seven maps (DECISIONS.md, Part 7).

**Playbook page** · **A play run in the viewer** · **Interactive veto** · **Stage match** · **Lineup with fatigue** · **Bracket: a lower-bracket run**

<img src="screenshots/phone-390/r4-playbook.png" width="190"> <img src="screenshots/phone-390/r4-play-on-map.png" width="190"> <img src="screenshots/phone-390/r4-veto.png" width="190"> <img src="screenshots/phone-390/r4-stage.png" width="190"> <img src="screenshots/phone-390/r4-lineup.png" width="190"> <img src="screenshots/phone-390/r4-bracket.png" width="190">

### What works and was verified
- **The playbook** (Part 1).
  - Each map has 14–22 authored attack plays and 11 defence plays, built from its own lanes, rooms and sight
    lines. Each play is a fixed version of an opening or a defensive setup the round sim already plays.
  - Every play says what it needs, its style, how loud and fast it is, and what beats it.
  - You keep an active set per map and side: four at first, up to seven through the unlock track.
  - The caller picks each round from the active set: pistol plays on pistol rounds, anti-save plays when they
    save, then by familiarity, style, what has worked this map, the read of the opponent, and a prepared answer.
  - **Familiarity** grows with use and practice and fades when a play is unused. It shows in the sim and the
    viewer: a play the team barely knows has utility out of step, people arriving late, and no drilled angles.
    That costs 4–7 points of attack and 8 s to the plant.
  - **New plays** come from the coach, the analyst, promotions, and copying a play you saw on an opponent's tape
    (it starts at 15%).
  - **Bot teams** run books from the same library, shaped by their style and tier, and change them slowly.
  - Reviews show which plays a team runs, as ranges. The opponent page lists them, with Copy, and Answer:
    a defence play set against what they run, using a prep slot.
  - The Playbook page lists the active plays and the library. A play's detail says what it does and what beats it,
    and Watch it runs one round of the play in the viewer's own renderer.
  - The viewer shows each round's plays, small. The result screen names your best and worst play with their round
    records.
- **Map pool and veto** (Part 2).
  - Map strength is derived from the playbook (depth and familiarity) and recent experience; the old flat bonus is
    gone. In the sim, experience means knowing the map's usual spots and checking them first.
  - Two new maps, Ferrygate and Cinderyard, pass the validator, the invariants and map-side balance.
  - The pool of five rotates at each season break, announced in week 48. A new map starts thin for everyone.
  - The interactive veto takes one tap per ban or pick, shows what you know of both teams per map, and has a
    standing-orders button.
- **Online and stage** (Part 3).
  - Online matches have occasional technical pauses (they stop momentum for both teams) and, in the lowest
    divisions, now and then a bad connection for one player.
  - On stage, composure comes from stage experience, so a first stage is a real test. It is also a moment of its
    own.
  - The viewer has a stage frame, the event and round, and a crowd strip that reacts to big rounds.
- **Brackets** (Part 4).
  - A Last Chance Qualifier sends two more teams to Champions, which takes the top six by points directly.
  - The bracket shows your path and lanes, and your next opponent's page is one tap away.
- **Rest, load and the sixth player** (Part 5).
  - The lineup screen shows each starter's fatigue and what playing tired costs. You can rest a starter, and give
    a bench player one map of the series as a specialist.
  - Burnout builds over weeks of high load: form slips, growth stops, the player asks for a break, and ignoring it
    means weeks out. A psychologist slows it.
  - Wrist strain warns first, then injures.
  - Stand-ins and fresh signings know none of the plays.
  - A specialist who wins their map gains morale.
- **Fast model**: refitted with playbook depth and map experience. Save version 6 migrates old saves (pool, starter
  book).

### Not met, or only partly
- **Play balance**: 9 of 160 plays fall outside 35–60% of their rounds across the field. Rushes down the long mains
  of Ferrygate, Cinderyard and Longreach win up to 71%; one lurk play wins 34%.
- **Depth does not pay**: six familiar plays against two is 49–53% at every tier.
- **A deep pool does not beat one great map** in bo3 or bo5 (49%).
- **A copied strong play beats a practised weak one** (57.5% against 38.7%).

  These three come from the same root: plays differ from each other by more than familiarity and variety are worth.
  The reads that should make variety pay are built and tested, but they are small next to a strong play. BALANCE.md
  has the details and the proposed fix: a rush call from sound, with the style loop re-measured.
- **Lower-bracket runs are harsh**: +24 fatigue going into the final; the lower-bracket team wins 21% at equal skill.
- **Cut**: Part 6, bootcamps and travel.
- **Not built from Part 1**: the region shaping of bot books (there are no regional styles yet).
- **Not built from Part 3**: a separate per-player first-stage screen (the team moment names the players instead).

### Changed rules worth knowing
- Your team plays from its playbook. With no active plays on a map, the caller improvises as before.
- Map practice no longer gives flat utility and game sense; strength on a map comes from the book and experience.
- Five of seven maps are in play; the pool changes each season.
- Champions takes six teams by points and two from the Last Chance Qualifier.
- Injured players miss matches; burnout and wrist injuries can take a player out for weeks.
- Save version 6.

## Perception round

Part 0 (leftovers from round 3), then reaction time, vision cones, positioning, sound, the viewer, and balance, in
that order. Everything is on `claude/trusting-cannon-1gi3qe`. Numbers are in BALANCE.md (perception round section),
decisions in DECISIONS.md, pacing in PACING.md. `npm test` passes (117 tests). `npm run test:slow` passes (24 full-sim tests:
style loop, mirrors, blends, skill bands, preparation cap, map sides, viewer invariants at 2,000 rounds a map). Playwright
passes at 390×844 (11 tests) and 360×640 (10, the video test runs once). `npm run build` succeeds. The APK workflow was
green on every push of this round.

**Player page with reaction time** · **Caster view: cones and a sound ring** · **Same moment, team view** · **Result with the positioning counts** · **Ranked page with the lobby line**

<img src="screenshots/phone-390/p4-player-reaction.png" width="190"> <img src="screenshots/phone-390/p4-caster-cones-ring.png" width="190"> <img src="screenshots/phone-390/p4-team-view.png" width="190"> <img src="screenshots/phone-390/p4-result-positioning.png" width="190"> <img src="screenshots/phone-360/r3-plan.png" width="190">

### What works and was verified
- **Ranked page (Part 0).**
  - The whole page fits 360×640 with no scrolling; Playwright measures it, and the page fills 640 of 640 px.
  - One tap starts a game: Autopilot and Play it sit in a fixed bottom bar.
  - The summary line has "Same as last time" and preset chips.
  - Every option is a tile that opens a sheet. New players see only what they have unlocked, plus the next locked
    option with its condition.
  - New: the next lobby is drawn ahead. The summary shows its average rank, whether the enemy five aim better or
    worse than you, and your last results on the chosen map.
- **First menu.** Play ranked, Train and My player are full and bright. The next locked items are dimmed and show
  their conditions. No button looks disabled after the entry animation when it is not.
- **Rankings, awards and archive.**
  - Player rankings sit next to team rankings, with weekly movement.
  - "Best shot-caller" joins the season awards.
  - Grand finals, first matches and semi-final wins go into a "Finals and milestones" archive automatically: 12 at
    most, inside the save budget.
- **Reaction time** (about 140–260 ms).
  - It is its own stat. Reaction decides when shooting starts; aim decides the shots.
  - It peaks at 17–21, slows from 23, and faster after 26. It is mostly talent: there is a hidden floor, the drill
    helps a little, and fatigue, tilt and low focus slow it.
  - Your player page shows it in ms. Scout reports show a range.
  - The tap drill is a real best-of-five test that counts false starts. It gives a capped start bonus and keeps
    your personal best.
  - Wages and scouting price it in, entry players most.
- **Cones, positioning, sound.** All inside the existing round sim; there is no second duel or sight system.
  - Cones: a clear cone of 100°, a peripheral band to 160°, nothing behind.
  - Fights go notice → turn → react → shoot. Holders watch one angle and glance at another by game sense. Movers
    check the corner this team met enemies at before. A teammate's call turns you, and a pack shares what its
    members see.
  - Spots carry exposure, cover, common or off-angle, and open ground. Common spots are pre-aimed by clearing
    players, crossfires need comms, and being caught in the open while moving is punished.
  - Sound: running, utility, plant, defuse and gunfire carry by radius; walking is silent. Hearing gives an area
    and a direction, sharper with game sense.
  - Defenders turn to sound, pre-aim the entry it points to, and call it to the team. Stalls, read executes and
    rotations now need something heard or seen. Fakes are real sounds, and a Reads team does not bite twice.
  - The plan gains one choice: movement (team pace, run, mixed, quiet).
- **Viewer.**
  - Cones are off by default; tap a player to see theirs. Settings offer off, on tap, mine and all.
  - A cone flashes by itself for a kill that came from outside the victim's view.
  - Sound rings show only for sounds that changed something (or all, by setting).
  - Noticed markers show who turned to a sound or a call.
  - Caster view is the default; team view shows only what your team sees, with ghosts where enemies were last seen.
    It is switchable in live matches and replays.
  - Everything is drawn from the event log. The invariant test checks, over 2,000 rounds a map:
    - nobody aims outside their view;
    - nobody hears beyond a sound's radius;
    - every drawn facing and ring has its sim event;
    - team view never shows an enemy that nobody on the team sees.
- **Result screen** keeps one "why" line and at most three positioning counts; the stats hub has the full set.
- **Preparation is worth 4 points** at equal skill (54.1%, against 51.4% with the new effects off). The tape's hold
  spots are pre-aimed from the first second, and the crossfire on their favourite site is rehearsed.
- **Solo choices.** In Autopilot, sensible bots reach the team rank in 29% fewer games than random ones, and expert
  bots in 44% fewer. Play it grows your player 1.3 to 1.5 times as fast.
- **Ladder.**
  - Splits are 9 hours, and the lower divisions play three matchdays.
  - The regular-season winner goes up as well as both finalists.
  - Full-sim careers on the final settings: Open to Challengers in 6.3 days (aim) and 8.8 (stars). The fast
    model still says 15–21.
- **Balance kept green** (perception round figures; this round's are in its own section):
  - the style loop is 61.4 / 60.9 / 64.7% and the slow suite passes;
  - mirrors and blends are in their bands;
  - utility is worth 79% of aim at level 55 and 86% at 65;
  - +4 is inside 47–55 for all three matchups;
  - maps are 43.5–53.7% attack at level 60;
  - rounds average 10.0 s at 1x;
  - the 2,000-round invariants and the caption variety test pass.

### Not met, or only partly
- **The skill bands at the edges**: Reads into Tempo is 0.4 over at +8 (72.4%); Tempo into Structure is 1.7 short
  at +15 (86.3%). The two matchups are 4.3 points apart at +4 and 9.3 at +8 (target 4).
- **Lobby-dependent plan, the other way round.** The right risk now depends on the lobby: safe gains +0.23 logit
  against weaker lobbies and +0.07 against much stronger ones, where aggressive gains +0.09. That is the reverse of
  the brief's example. Holding wins against weaker aimers because they die peeking you, and the first shot is how
  you beat better ones. The risk sheet says this in words. Lurking against fast rotators was measured (no edge),
  not built.
- **Out-of-cone kills rise with tier** (20% → 24%) instead of falling, and none of the probes found the cause.
- **A fast, low-sense five does not win at the bottom**: 31.5%, 27.3%, 26.3% of maps at levels 40, 55, 70 (it does
  lose more as the tier rises).
- **Walking executes are never better than running** (4–6 points worse on attack, about 8 s slower to the plant).
- **Three maps at level 45**: Saltworks 32.3%, Quarry 39.5% and Bellhouse 41.3% attack. Every map is inside 42–58%
  at 60 and 75.
- **Performance**: a bo1 with logs takes a median of 59 ms, up from 40 ms (p90 82 ms, up from 75).
- **Two Playwright flow tests had loop bounds too tight for a random climb** at 360×640: the solo climb took more
  than 150 games once, and a promotion more than 400 steps. The bounds are now 220 games and 600 steps; pace is
  measured by the bot careers, not by these tests.

### Changed rules worth knowing
- Reaction time is a stat; aim no longer sets it. Older saves get a reaction time derived from aim and age.
- The flat hold bonus is a third of what it was, because cones now model holding an angle.
- Ladder splits are 9 hours. Open to Advanced play three matchdays. The regular-season winner also goes up.
- The next ranked lobby is fixed before you queue: what the ranked page shows is what you get.
- Risk moves you in the entry order (aggressive first, safe behind).
- Peeker's advantage is 35 ms (was 40). Tempo's entries are drilled like Structure's; Structure's stall burns harder
  and longer.

## Round 3

Five parts, in the order asked: feel and menus, focus and the match plan, skill against style, world and records,
small fixes. Everything is on `claude/trusting-cannon-1gi3qe`. Numbers are in BALANCE.md (skill, utility, ladder)
and PACING.md (focus, plan, unlock track, save budget); decisions are in DECISIONS.md. `npm test` passes (110 tests, about 18 s), `npm run test:slow` passes (24 full-sim tests, about 8 minutes one file at a time), and Playwright passes at 390×844 (10 tests) and 360×640 (9; the video test runs once).

**Title** · **Menu, solo** · **Menu, team** · **World rankings** · **Stats hub**

<img src="screenshots/phone-390/00-title.png" width="190"> <img src="screenshots/phone-390/r3-menu-solo.png" width="190"> <img src="screenshots/phone-390/r3-menu-team.png" width="190"> <img src="screenshots/phone-390/r3-rankings.png" width="190"> <img src="screenshots/phone-390/r3-stats-hub.png" width="190">

**Plan page** · **Clutch card** · **Result: what you trained** · **Unlock reveal**

<img src="screenshots/phone-390/r3-plan.png" width="190"> <img src="screenshots/phone-390/r3-clutch.png" width="190"> <img src="screenshots/phone-390/r3-result-growth.png" width="190"> <img src="screenshots/phone-390/r3-unlock-reveal.png" width="190">

Videos at 390×844 (`screenshots/round3-video/`): `01-cold-start-to-menu.webm`, `02-three-pages-and-back.webm`,
`03-match-result-counting.webm`, `04-promotion.webm`.

### What works and was verified
- **Navigation.** Every cold start opens on the title screen (Continue, New career, Settings). The main menu of large
  buttons replaces the dashboard and tabs; each button has a live status line and an attention dot. The menu grows
  with the unlock track, and locked buttons say what opens them. Pages have a back arrow. Android's hardware back
  and the browser's back go up one level, and at the menu they ask before leaving. News has an unread count, and a
  summary appears after a long absence. Playwright checks back at every depth.
- **Every tap answers.** A pressed state appears within 50 ms on every kind of tappable element (checked on every
  page). Haptics and four interface sounds each have a toggle. Disabled buttons say why. Heavy work (matches, catch-up)
  runs off the main thread or in chunks behind progress. At a 4x CPU slowdown the ten most used actions answered in
  7–15 ms (target under 100).
- **Motion.** Pages slide, modals scale in, lists stagger, numbers count, bars fill, tables reorder, rewards pop.
  Only transform and opacity animate. Reduce motion is a setting and also follows the system. Stepping through the
  video frames found two abrupt spots, both fixed: the old page replayed its entry animation on the way back, and the
  toast strip jumped the page 44 px.
- **Focus instead of energy.** You can always play. Long sessions wear focus down, and low focus costs stats and can
  start a game tilted (measured in the full sim: focus 50 costs 2 points of win rate, focus 30 costs 4.6). Breaks,
  drills, a warm-up and ending on a win help. Drills are instant, with diminishing returns.
- **The match plan.** Before a ranked game you choose the agent, map, warm-up, solo or duo queue, lobby manner and the
  plan (job, risk, priority, money, where), with presets and "same as last time". The plan drives your player in
  the round sim. Autopilot and Play it give the same match (tested); Play it adds half-time plan changes and clutch
  cards (two at most per map, five seconds, the round re-simulated from the moment of the clutch) and grows your
  player 1.5x. The result screen shows what the plan did ("Lurk: 4 picks, 2 rounds lost arriving late") and each
  stat that moved, with its reason. Then come the review, the reaction drill and the weekly focus. The plan and the
  clutch cards carry into the team stage.
- **Unlock track.** It is fed by everything you do, opens the plan's options and the menu over time, reveals each
  unlock with a button that goes to it, and shows the next two on the menu and the result screen. In 180 bot careers
  the median gap was 8.5 minutes of play in the first 10 hours, and the worst gap after that was 80 minutes
  (targets: under 20, never over 90).
- **Skill against style.** Before, 4 points better into a counter won 63–72% of maps. Now it wins 48–56%; 8 points
  wins 62–73% and 15 points 85.5–95%. The style loop stays at 61–64% and maps at 49–54% attack. Five utility
  mechanisms win rounds without a duel, each shown in the viewer and the why line. Stars cost a wage premium and
  chemistry, and no recruiting policy is best at more than one tier. The fast model was refitted and calibrated and
  now matches the full sim within about 2 points on every row.
- **World and records.** World rankings with movement arrows, a stats hub (maps, styles, pistols, heatmaps, a radar),
  season awards, a records book that bots can break (you are told), a replay archive with pins, head to head and
  former-player tags. The save budget is written down and tested: stored matches went from 5.4 MB to 2.0 MB.
- **Fixes.** Triangle labels never overlap (300 random layouts tested). Locked features show their condition. Division
  names fit at 360 px. `npm test` (fast, about 15 s) and `npm run test:slow` (full-sim style loop, map sides, viewer
  invariants) run as two CI jobs.

### Not met, or only partly
- **Ladder pace: 14–21 days Open to Challengers** in bot careers (target 6–9). This is the cost of the flatter skill
  curve: a team 8 points better wins about two maps in three, so a division takes about two splits. Two changes
  helped only a little: both finalists now go up everywhere, and divisions are about five points apart. Options are
  in ROADMAP.md.
- **Utility is worth 19% of aim at level 55 and 42% at 65** (target half in the middle tiers). Up from 7%.
- **Preparation now buys nothing measurable** (49% with ten reviewed games, was 54%). Still inside the 5-point cap.
- **Sensible solo choices climb only about 5% faster than random ones.** Expert choices climb about 40% faster.
  Play it grows the player 1.35–1.47x as fast as Autopilot (target about 1.5).
- **Some edges of the skill bands**: Reads into Tempo is 1.3 points over at +4 and 0.6 over at +8; Tempo into
  Structure is 2.5 short at +15; the Tempo mirror is 53.4% on the tuning seed (the 2,000-map slow test passes).
- Not built from the brief's lists: player rankings, a best shot-caller award, and automatic storage of finals.

### Changed rules worth knowing
- No energy. Focus never blocks a game; it changes how well you play.
- Drills no longer take 40 minutes.
- Both finalists of every ladder playoff go up.
- Bot divisions: Open 38, Intermediate 43, Advanced 48, Elite 53, Contender 57, Invite 60, Challengers 65, Circuit 80.
- Your last 5 stored matches keep full logs; older ones keep less. Pinned rounds are kept for good.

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
