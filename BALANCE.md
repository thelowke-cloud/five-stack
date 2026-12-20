# Balance

Two kinds of evidence:
1. **Controlled full-sim experiments**, which show what the spatial sim itself rewards: per-stat ablation, the fitted round model, roster types at each tier, trait impact, and the skin cap.
2. **Balance-bot careers.** Four recruiting policies each play 2,000 whole careers of 35 real days at an accelerated clock. The player's matches use the fitted fast model so 8,000 careers finish in about an hour. A smaller sample uses the full spatial sim for every match the player plays, as a cross-check.

Scripts: `scripts/ablate.ts`, `scripts/fit-quick.ts`, `scripts/roster-types.ts`, `scripts/trait-impact.ts`, `scripts/balance.ts` (`npm run balance -- 2000 35`), `scripts/balance-report.ts`.

## Round 5b: play styles

`scripts/style-check.ts`: a player at level 50 (1,400 RR) plays full-sim ranked bo1s.
- The lobbies are drawn 300 RR weaker, 150 weaker, even, and 150 stronger. The even lobbies are also split by long
  rotations (Longreach) against compact maps.
- Stats, RR and focus are reset each game.
- **Paired:** every style plays the same lobbies, maps and seeds.
- 600 games a cell. Win rate, with the enemy's mean aim against yours:

| Lobby | Carry | Team player | Safe | Lurk |
|---|---|---|---|---|
| Weaker (enemy aim −7.3) | 72.8 | 75.5 | 75.3 | **76.7** |
| Slightly weaker (−3.4) | **64.8** | 61.8 | 62.2 | 64.2 |
| Even (+0.9) | 42.3 | 40.8 | 43.8 | **45.2** |
| Stronger (+4.8) | 26.7 | 27.2 | 26.0 | **27.5** |
| Even, long rotations | 45.8 | 47.3 | 40.0 | **49.0** |
| Even, compact maps | 42.7 | 44.0 | **46.0** | 42.2 |

Opening duels per game (first kills / first deaths), even lobbies: Carry 2.1 / 2.9, Team player 1.5 / 2.2, Safe
1.0 / 1.1, Lurk 2.4 / 3.7. Mean rating: Safe 1.01, the others 0.82–0.90.

- **No style is best in every lobby.** Carry leads when the enemy aims slightly worse, Safe on compact maps, and
  Lurk, by a point or two, elsewhere.
- **The differences are small.** One player's style moves a fifth of a team: 1–4 points in most lobbies. The large
  effect is Safe on long-rotation maps (6–9 points down).
- **How the presets were tuned:**
  - Safe saving more often cost 5–8 points everywhere, so it follows the team's buys.
  - Lurk moving quietly cost about 10 points, so it runs.
  - Sites made no measurable difference.
  - The planned lurker now walks into the rotation's back (the `LURK` fix, DECISIONS.md). Before it, Lurk was last
    in every lobby.
- **The fast model** uses these numbers for plans that are a style (`STYLE_EDGE`), as logit against the mean of the
  four.

**What each style trains** (`scripts/style-trains.ts`, 200 full-sim games, gain per game; the cards say the top two):

| Style | Top two | Next |
|---|---|---|
| Carry | aim 0.32, clutch 0.10 | comms 0.09, utility 0.09 |
| Team player | aim 0.18, comms 0.17 | clutch 0.12 |
| Safe | clutch 0.30, consistency 0.22 | utility 0.18, aim 0.18 |
| Lurk | game sense 0.33, aim 0.22 | clutch 0.15 |

**Solo bots choosing styles** (`BOT_SOLO=1 npm run balance -- 30 40`, games to Platinum 1):

| Policy | Autopilot | Play it |
|---|---|---|
| Random | 133 | 102 |
| Sensible | **111** (13 days, against 21) | **48** |
| Expert | 68 | 41 |

- With the first, hand-written suggestion rule, sensible needed 158 games: it picked Team player in even lobbies,
  where Team player measured worst.
- With random styles, sensible needed 134, the same as random. The style choice is now what makes sensible faster.

## Round 5: in-game days, the skill curve by rank, systems that decide matches

Scripts:
- `scripts/rank-curve.ts`: what +10 in a stat is worth at each rank.
- `scripts/train-policies.ts`: aim-only against rounded training.
- `scripts/rest-policies.ts`: how a player ends the day.
- `scripts/r4-checks.ts` (`plays`, `depth`, `pool`, `copy`, `rest`, `book1`).
- `scripts/perception-checks.ts` (`cone`, `fastdumb`, `move3`).
- `scripts/map-side.ts`, `scripts/skill-curve.ts`.
- `scripts/pacing-report.ts` over a balance-bot run in days.

All full sim, 300 maps or series a row unless noted. At 300, one standard error is about 2.9 points.

### Part 3b: what a stat is worth at each rank (`rank-curve.ts`, 600 maps a cell)
+10 for a whole team in a lobby at the rank's level, against the same lobby without it: map win-rate points / mean
rating. Reaction is the reaction time that 10 more aim would bring.

| Rank (level) | Aim | Reaction | Sense | Utility | Comms | Consistency | Clutch | Aim + reaction | The other five |
|---|---|---|---|---|---|---|---|---|---|
| Iron (18) | 15.0 | 39.0 | 5.3 | 0.3 | 0.5 | 4.2 | 1.8 | **54.0** | 12.2 |
| Bronze (26) | 18.5 | 34.3 | 10.2 | 2.2 | 4.2 | 6.5 | 2.8 | **52.8** | 25.8 |
| Silver (33) | 11.2 | 26.0 | 11.2 | 1.7 | 3.2 | 3.8 | 0.5 | **37.2** | 20.3 |
| Gold (41) | 9.7 | 18.3 | 11.2 | −2.7 | 2.0 | 6.5 | 4.3 | **28.0** | 21.3 |
| Platinum (49) | 7.3 | 9.7 | 10.3 | 2.3 | −0.5 | 5.3 | 1.5 | 17.0 | 19.0 |
| Diamond (56) | 6.8 | 6.8 | 12.7 | 7.8 | 1.7 | 7.5 | 1.7 | 13.7 | **31.3** |
| Ascendant (64) | 5.3 | 5.5 | 10.0 | 2.5 | −0.7 | 6.5 | 1.2 | 10.8 | **19.5** |
| Immortal (72) | 6.8 | 2.3 | 15.2 | 0.5 | 0.3 | 8.3 | 5.5 | 9.2 | **29.8** |

- **The targets come out of the sim as it is; no fix was needed.**
  - Iron to Gold: aim and reaction are worth more than all other stats together.
  - Platinum is about even (17 against 19).
  - From Ascendant the other stats are worth about twice as much.
  - Diamond reads high on the other stats (utility 7.8). That is about two standard errors from its neighbours.
- The level (`src/engine/level.ts`) uses this table, each rank averaged with its neighbours (1-2-1). It is the fixed
  point of the rank-weighted mean of a player's stats. It replaces `overall` in:
  - the rank pull;
  - the ranked ladder's overnight drift;
  - market value, and so wages and scouting value.
- Utility, comms and clutch are worth little at every rank. The rounded climber's edge comes from game sense and
  consistency. This is the round 2 finding ("utility is worth well under half of aim"), still standing.

| Player | Level | Rank |
|---|---|---|
| aim 50, the rest 34 | 42.5 | Gold 3 |
| aim 60, the rest 34 | 46.5 | Platinum 1 |
| aim 70, the rest 34 | 49.6 | Platinum 2 |
| aim 80, the rest 34 | 52.3 | Platinum 3 |
| all 50 | 50.0 | Platinum 2 |
| all 60 | 60.0 | Diamond 3 |
| all 70 | 70.0 | Immortal 1 |

**In play** (`train-policies.ts`, quick sim, 6 careers each, from aim 50 and the rest 34; four drill blocks a day,
then ranked to the tired line):

| Day | Aim-only | Rounded |
|---|---|---|
| 15 | Platinum 3, 1,428 RR, level 48.7 | Platinum 3, 1,491 RR, level 51.7 |
| 45 | Diamond 1, 1,533 RR, level 50.7 | Diamond 2, 1,687 RR, level 55.3 |
| 90 | Diamond 1, 1,571 RR, level 51.7 | Diamond 3, 1,733 RR, level 57.1 |
| 180 | Diamond 1, 1,599 RR, level 52.9 | Diamond 3, 1,792 RR, level 58.6, still climbing |

The aim-only trainer levels off around Platinum 3 to Diamond 1. It still gains game sense and the rest from ranked
itself. The slow test `tests/slow/train-policies.test.ts` checks that it stays under Diamond 2 at 90 days and is
clearly below the rounded trainer, which is still climbing. (This was measured before the table was smoothed; with
the smoothed table, aim 80 alone sits in Platinum 3.)

### Part 1: rest policies (30 days of solo queue; see PACING.md)
None of cautious, balanced and grinder dominates (final RR 1401 / 1451 / 1437). Keeps-queueing ends 220 RR below
rested, and only 3% of its days are more than 150 RR under its level (the longest such run is one day).

### Part 3: systems that decide matches
Mechanisms added (constants in `src/engine/round.ts` and `player.ts`; DECISIONS.md):
- **Repetition is readable** (`REP`). A defence that has seen an attack play run at it this map pre-aims that play's
  entry. The effect is half strength at 2 sightings and scales with the defence caller's skill squared, so with the
  tier.
- **The rush call** (`RUSH`), built and **switched off**. Three attackers heard running at one site within 4 s, in
  the first 30 s, made the defence call it: they rotate, and the site's holders pre-aim the main.
  - It brought the long-main rushes down to 61–63%.
  - But it also broke the style loop, which runs no playbooks, so the call was the only new thing there: Tempo >
    Reads fell to 58.2% (needs 60); +8 Tempo into Structure to 55.7% (needs 58); Saltworks attack to 41.9%;
    preparation rose to 56.2% (cap 55).
  - The loop has to stay green, so the code stays in with `RUSH.on = 0`, for the next round to retune together with
    Tempo.
- **Familiarity bites** (`PLAYK`). A barely known play's attackers stage up to 4 s late (was 2), and a drilled
  execute's attackers pre-aim harder (drill 0.8 → 1.4). Before this, a practised four-play book against a thin,
  unfamiliar two-play book won 47.5% of maps; after it, 55.5%.
- **Fatigue in days** (`FATIGUE`). The first 20 points are match rhythm and cost nothing. Fatigue recovers every
  night: a seventh of the weekly amount, plus half of what sits above 25. Event grand finals get a rest day before
  them.

| # | Target | Before (round 4 / perception round) | After | Status |
|---|---|---|---|---|
| 1 | Six familiar plays beat two by 56–62% in the middle tiers, more at the top | 52.5 / 49.8 / 48.8% (levels 40 / 55 / 70) | 52.3 / **56.3** / **58.0%** (with the rush call on: 57.7 / 57.0 / 62.3%) | **Met** |
| 2 | Every play inside 35–60% (rushes down the long mains) | 160 plays: 9 outside (attack 34.0–70.9%) | 160 plays: 13 outside. Attack 32.6–68.8%: the long-main rushes 61–69%, two lurks and a split at 33–34%. Defence 41.8–62.6%: a crossfire, a mid-control and stacks at 61–63% | **Not met** (see below) |
| 3 | A deep pool beats one great map 55–62% in bo3 and bo5 | 49.3% / 49.0% | **bo3 56.7%, bo5 57.3%** | **Met** |
| 4 | A practised weaker play beats a fresh copy of a strong one | copy at 15% 57.5% against the weakest practised 38.7% | 44.9% against 24.0% | **Not met** |
| 5 | Run, mixed and quiet each best against one common setup | Walking cost 4–6 points everywhere | Level 40, attack rounds: against peeks run 47.4 / mixed 38.8 / quiet 39.5; against a hold 51.9 / 44.3 / 42.2; against a listening defence 46.8 / 37.7 / 33.7 | **Not met**: running is best against all three |
| 6 | The out-of-cone kill share falls with tier | 20.4 / 22.1 / 24.0% | 19.3 / 20.7 / 22.9% | **Not met** (unchanged) |
| 7 | Fast and raw wins low and loses high | 31.5 / 27.3 / 26.3% | 35.3 / 28.7 / 25.3% | Loses more as the tier rises, but **does not win at the bottom** |
| 8 | Lower-bracket finals 38–46% | 21.0% | **40.0%** (fatigue 29 against 22 after the rest day) | **Met** |
| 9 | Skill against style within 4 points at +8 and +15 | +8: 63.1 / 72.4 / 65.6% (9.3 apart); +15: 86.3 / 96.5 / 91.2% | +8: Tempo into Structure 55.8%, Reads into Tempo 71.8%, Structure into Reads 68.5% (16 apart); +15: 84.8 / 95.5 / 89.3% (10.7 apart). 400 maps a row, rush call off; with it on, 23.5 apart at +8 | **Not met.** The slow test's own seeds (1,500 maps) keep every +8 row inside 62–72%, but the three rows are not within 4 points of each other |

**Kept green.**
- **Map sides** at level 60 (1,000 rounds a map): Saltworks 44.1%, Kiln 47.5%, Longreach 53.8%, Bellhouse 51.7%,
  Quarry 50.9%, Ferrygate 50.9%, Cinderyard 46.3%.
- **The style loop, mirrors, blends, the skill bands, preparation cap and viewer invariants**: the whole slow suite
  passes with the rush call off (`npm run test:slow`: 34 tests in 7 files).
- **Rested against tired** (fatigue 10 against 70): 83.0% at level 45, 89.0% at 60 (was 90.3 / 91.3).

**Why the play spread is still wide.**
- With the rush call off, the long-main rushes are back at 61–69%: nothing in the sim answers a fast hit down a long
  main any more.
- The repetition read and late staging also moved the field a little toward the defence: crossfires, mid control
  and stacks reach 61–63%, and lurks and a split fall to 33–34%.
- With the rush call on, 20 plays were outside the band: defence setups at 61–66%, fakes and lurks at 30–35%.
- The honest fix is one pass: the rush call, Tempo's answer to it, and a per-map attack and defence balance with plays
  in the field (the map-side check, which has no plays, cannot see this). It is the first item in ROADMAP.md.

**Why the copy check still fails.** Familiarity now matters (the four-play book check above), but the strongest and
the weakest attack play on Kiln differ by 24 points. Familiarity is worth about 3 points within one play, so it
cannot close that gap. Closing it needs the weakest plays made better, not familiarity made bigger.

**Movement, cones, fast-and-raw.** No new mechanism was found for these within the round.
- Running stays best everywhere: with the rush call off, nothing punishes the noise, and quiet movement costs more
  time than it hides. (The move check above was measured with the call on.)
- The out-of-cone share rising with tier and the fast low-sense five never winning low are open since the
  perception round (see there).

## Round 4: match depth and the playbook

Scripts: `scripts/r4-checks.ts` (`plays`, `depth`, `pool`, `rest`, `copy`; full sim), `scripts/map-side.ts` (seven maps),
`scripts/fit-quick.ts` (now with playbook depth and map experience), `scripts/fast-vs-full.ts`.

### Kept green
- **Style loop**: measured over all seven maps now (the slow test rotates through `MAP_IDS`). With the two new
  maps the edges fell just under 60 (57.5 / 59.7 / 59.6). Three stated mechanisms were retuned, and Reads' recon goes out
  earlier (DECISIONS.md): Structure > Tempo 63.3%, Tempo > Reads 62.2%, Reads > Structure 63.5% (1,500 maps a row).
  Even blend against each pure style: 50.1%, 49.1%, 49.5%.
- **Skill bands, mirrors, blends, preparation cap**: these rows run without playbooks; the slow suite passes them on
  this round's code (see REPORT.md).
- **Map sides on all seven maps** (1,500 rounds a map, level 60): Saltworks 43.5%, Kiln 47.4%, Longreach 53.7%,
  Bellhouse 52.1%, Quarry 53.0%, Ferrygate 51.3%, Cinderyard 47.2%. At level 45 Saltworks, Quarry and Bellhouse
  stay under 42%, as in the perception round.
- **Viewer invariants** at 2,000 rounds a map now include Ferrygate and Cinderyard.
- **Save budget**: playbooks plus per-play records 175 KB in the 12-day test world (sub-budget raised to 200 KB);
  the whole save is under its budget (history test).

### New checks
Measured before the final loop retune (the stall timing, the Tempo drill, Reads' pre-aim and recon), which changes
only styled rounds; the field here plays an even blend.

| Check | Result | Status |
|---|---|---|
| No play wins more than 60% or under 35% of its rounds across the field at equal skill | 160 plays with 60+ rounds (1,400 maps, random books of 4–7 plays): attack plays 34.0–70.9%, defence plays 39.8–61.0%. Above 60%: rushes down the long mains on Ferrygate (70.9%), Cinderyard (66.2%) and Longreach (60.5–62.4%), Cinderyard's A Main execute (63.0%), and three defence setups at 60.3–61.0%. Below 35%: Saltworks' B with a lurk (34.0%). Pistol and anti-save plays (37.6–95.6%) are reported apart: their rounds are set by the economy | **Not met** for 9 plays |
| Six familiar plays on a map beat two by a clear margin, growing with tier | Same team, same familiarity (80%), 400 maps a tier: 52.5% at level 40, 49.8% at 55, 48.8% at 70 | **Not met**: depth is worth nothing measurable |
| bo3 and bo5: strong on four maps beats excellent on one | 49.3% of bo3 series, 49.0% of bo5 (300 each) | **Not met** |
| A rested lineup against the same lineup tired | Fatigue 10 against 70: 90.3% of maps at level 45, 91.3% at 60 | Rest matters a great deal |
| What a lower-bracket run costs | Two extra bo3s before the final: +24 fatigue after recovery. The lower-bracket team wins 21.0% of bo3 finals at equal skill | Real, and harsh (see below) |
| A copied play at low familiarity is worse than a practised weaker one | Kiln: B Door rush copied at 15% wins 57.5% of its attack rounds; the weakest attack play, A Window execute, practised at 90%, wins 38.7% | **Not met**: the spread between plays (23 points) is larger than what familiarity is worth (5–7 points) |

**Why depth does not pay yet.** A deeper book should win through being harder to read, and through finding the play
that works against this opponent. This round added the reads both ways:
- a defence caller stacks the site a one-sided attack keeps hitting;
- an attack caller hits the site the defence keeps leaving light;
- plays that have worked this map are repeated.

These are real in the sim (unit tests), but at equal familiarity they do not move the map result beyond noise. Two
random plays already cover both sites often enough. The plays differ from each other by more than variety is worth.
The fast model agrees: refitted with playbook depth and map experience as features, both weights come out near zero
(−0.0003 to +0.0014 per point).

**Why some plays are too strong.** Rushes down a long main reach a site held by two before a rotation lands; that is
the long-rotation maps working as designed. Their stated weakness (a stack or a crossfire) is real, and the defence's
new read punishes a rush that is repeated. But in a field where most defences are not stacked, the rush still wins
60–71%. The clean fix is a sound-triggered rush call ("they're coming B"). It would also blunt Tempo's rushes in the
style loop, which was only just restored, so it is left for the next round, with the loop re-measured.

**Lower-bracket runs.** The cost is the existing fatigue model (7 per map, 11 a week of recovery). Each fatigue point
costs aim, consistency, game sense and reaction, so 24 points come to about three stat points across the board,
and a best-of-three magnifies that. The bench is the counter, and rotation and the sixth player make it
usable. Whether it should be this harsh is a design decision left open (ROADMAP.md).

### The fast model against the full sim (level 56)
Unchanged within noise after the refit: loop 61.2% (full sim 61.4 / 60.9 / 64.7%); +4 / +8 / +15 Tempo into
Structure 49.5 / 64.6 / 89.9% (full 50.7 / 63.1 / 88.7%).

## Perception round: reaction time, cones, positioning, sound

Scripts: `scripts/skill-curve.ts` (now with `VISX=`, `SNDX=`, `PREPX=` overrides), `scripts/perception-checks.ts`
(new: `react`, `fastdumb`, `cone`, `move`), `scripts/map-side.ts` (same overrides), `scripts/plan-impact.ts` (`SHIFT=`
moves the enemy lobby's RR), `scripts/fast-vs-full.ts`, `scripts/fit-quick.ts`, `scripts/perf-match.ts`,
`scripts/balance.ts` with `scripts/balance-r2.ts` and `scripts/bot-solo-report.ts`.

### What changed for balance
- **Rebase.** Cones now model holding an angle, so the old flat hold bonus shrinks from 0.06 s to 0.02 s. Attack at
  level 60 went from about 45% back to 50%. Safe risk keeps its own 0.036 s, so its measured edges stand. The
  peeker's advantage is now a parameter (35 ms, was a fixed 40).
- **The style loop under cones** (DECISIONS.md, Part 6):
  - pack sight (22 units);
  - drilled entries: Structure's scripted clear, and Tempo's rush and execute through the same few doors;
  - Reads reading Structure's scripted entry;
  - corner checks from memory instead of truth;
  - a quicker turn toward a shot;
  - Tempo defenders that vary their spots and peek forward more;
  - Structure's stall that burns harder and longer.
- **Preparation through perception** (`PREP`):
  - the reviewed opponent's hold spots are pre-aimed and checked first;
  - the crossfire on their favourite site is rehearsed.
- **Skill curve** `SKILL` gap 0.29, curve 0.05 (was 0.33, 0.036).
- **Fast model**: reaction is a feature; refitted; style 0.165 and prep 0.10 across bands; stat calibration 0.72.

### Targets (full sim, 1,000 maps a row unless noted)

| Target | After | Status |
|---|---|---|
| Style loop 60–66% | Structure > Tempo 61.4%, Tempo > Reads 60.9%, Reads > Structure 64.7%. The slow suite (1,500 maps, its own seeds) passes | **Met** |
| Mirrors 48–52% | Tempo 49.1%, Structure 51.7%, Reads 49.8% | **Met** |
| Blend against each pure style 45–55% | 49.4%, 52.0%, 51.5% | **Met** |
| Preparation worth 3–5 points at equal skill | 54.0% (2,000 maps); 51.4% with the new effects off (practice alone) | **Met** |
| 4 points better into its counter: 47–55% | Tempo into Structure 50.7%, Reads into Tempo 55.0%, Structure into Reads 47.7% | **Met** (two at the edges) |
| 8 points better into its counter: 62–72% | 63.1%, 72.4%, 65.6% | Reads into Tempo 0.4 over |
| 15 points better: at least 88% | 86.3%, 96.5%, 91.2% | Tempo into Structure 1.7 short |
| Tempo into Structure and Reads into Tempo within 4 points | 4.3 apart at +4, 9.3 at +8 | **Not met** at +8 |
| +15 utility at least half of +15 aim in the middle tiers | Round points: level 55 utility +4.4 against aim +5.6 (79%); level 65 +2.4 against +2.8 (86%); level 45 +1.6 against +6.6 (24%) | **Met** in the middle tiers |
| Maps 42–58% attack | Level 60: 43.5–53.7% (1,500 rounds a map). Level 75: 45.1–56.5%. Level 45: Saltworks 32.3%, Quarry 39.5%, Bellhouse 41.3%, the rest 44.9–54.6% | **Met** at 60 and 75; three maps under at level 45 |
| Round length 8–12 s at 1x | 10.0 s (822 logged rounds) | **Met** |
| Open to Challengers 6–9 days, two best policies | Full sim (the app's matches), 10 careers each on the final settings: aim 6.3, stars 8.8, balanced 9.7, deep 15.7 days. Fast model, 60 each (before the final tuning): stars 15.5, deep 17.7, balanced 20.2, aim 21.5 | **Met** in the full sim. The fast model stays pessimistic, as in rounds 1 to 3 |
| Sensible solo choices at least 15% faster than random, expert about 40% | Games to the team rank, Autopilot: random 68, sensible 48 (29% fewer), expert 38 (44% fewer). Play minutes: 130, 95, 89 | **Met** |
| Play it about 1.5x Autopilot growth | Own overall per ranked game: random 1.36x, sensible 1.48x, expert 1.30x | Close (1.3–1.5) |

### New checks (`scripts/perception-checks.ts`, 400 maps a tier)

| Check | Level 40 | Level 55 | Level 70 | Reading |
|---|---|---|---|---|
| 20 ms quicker against 10 aim better (maps won by the quicker five) | 46.0% | 52.0% | 56.8% | About even. Reaction counts for more where kills are quicker |
| Fast low-sense five (25 ms quicker, 15 less sense) against the slow smart mirror | 31.5% | 27.3% | 26.3% | Loses more as the tier rises, as intended, but **does not win at the bottom**. With a smaller sense gap (8) the fast five wins everywhere, and more at the top |
| Kills that began outside the victim's view | 20.4% | 22.1% | 24.0% | **Rises with tier; the target is a fall** |
| Attack rounds won, running (all executes) | 46.3% | 50.9% | 54.5% | |
| Attack rounds won, walking near the sites | 39.8% | 47.0% | 48.9% | Walking costs 4–6 points and about 8 s to the plant |
| Attack rounds won, walking all the way | 36.8% | 44.1% | 46.0% | Planting at 60 s against 48 s |

**Why the out-of-cone share rises.** The obvious causes were switched off one at a time (200 maps a tier each); none
of them flattens the rise:
- crossfires;
- corner checks, or checks twice as long;
- the turn toward a shot;
- a wider peripheral band.

The share by killer and victim task rises a little in every kind of fight: holders killing executers, stagers,
retakes. The likeliest reading is that higher tiers kill faster, so a player caught facing the other way has less
time to turn. Making awareness grow faster with game sense is the open fix.

**How the loop was restored.** Cones first cost Tempo's attack 10 to 15 points against every defence (Structure's
about 7, Reads' 3), and the loop fell to 53 / 51 / 64. In the 3×3 attack matrix, attack-wide levers lifted both
sides of a pairing equally, and Tempo's timing knobs did nothing. Only changes to who wins the entry fight moved
the edges. The decisive one was drilling Tempo's entries: its rushes go through the same few doors every round, so
the standard angles there are pre-aimed, as Structure's scripted clear already was. Structure's burn was then
strengthened to keep Structure > Tempo.

### The fast model against the full sim (level 56)

| Row | Fast | Full |
|---|---|---|
| Style loop | 61.2% (all three) | 61.4 / 60.9 / 64.7% |
| +4 / +8 / +15 into the counter (average) | 49.8 / 65.0 / 90.4% | 51.1 / 67.0 / 91.3% |
| +15 aim / utility / sense at 55 | 60.8 / 56.0 / 67.6% | 64.4 / 61.5 / 72.4% |

### Performance (`scripts/perf-match.ts`, 40 bo1 matches with logs)
Median 40 ms before this round, 59 ms after (p90 75 → 82 ms). Round length on screen unchanged (10.1 → 10.0 s).

## Round 3: skill against style, and utility

Scripts: `scripts/skill-curve.ts` (every row below, full sim, parallel; `ONLY=`, `GAP=`, `CURVE=`, `INDIV=`, `UT=`, `ST=`
overrides), `scripts/fast-vs-full.ts` (the fast model on the same rows), `scripts/roster-types.ts` (`RT_MAIN=1`),
`scripts/map-side.ts`, `scripts/balance.ts` with `scripts/balance-r2.ts`.

### What changed
- **Skill gaps count for less** (`SKILL` in `match.ts`). Each player's base stats are pulled toward the average of
  the ten players on the server before form, fatigue, prep and the rest are added: a team's gap to the server
  average keeps `0.33 + 0.036 x |gap|` of itself (big gaps keep more), and a player's gap to their own team keeps
  0.75 (roles keep their shape). The level of a match does not move, only the gaps.
- **Utility that wins rounds without a duel** (`UT` in `round.ts`), each scaled by the thrower's utility quality and
  shown in the viewer (the utility itself, a caption for the execute) and the why line:
  1. post-plant denial: a molly on the spike when the defuse starts burns up to 12 s and runs the clock;
  2. stall utility: a defender who hears the plant burns the planter, the plant stops;
  3. a smoke or wall on the sightline from a post-plant angle onto the spike, so the defuse is not seen;
  4. retake utility: a molly into the post-plant corner instead of peeking it;
  5. the execute's sync: whether smokes, flashes and the entry land together depends on the attackers' utility.
     In sync, the entrants win first duels more often for five seconds; out of sync they trickle in one at a time.
- **Stars cost more**: 2% more wage per point of market value above 65, and every star after the first in a lineup
  (7 overall above the lineup's average) costs 2 chemistry. Poaching was already in.
- **Divisions about 5 overall apart**: bot roster levels Open 38, Intermediate 43, Advanced 48, Elite 53, Contender 57,
  Invite 60, Challengers 65, Circuit 80 (were 38, 44, 49, 53, 56, 59, 69, 87).
- **Both finalists go up from every division** (was Contender and Invite only).
- **The fast model** is refitted on the shrunk gaps (`gapFeature`), its stat weights are calibrated (x0.68, measured
  on the controlled rows), and a map's round chance now varies by 0.5 logit around the estimate, which reproduces the
  full sim's map wins from its round wins.

### Targets (full sim, equal preparation, 1,000 maps a row unless noted)

| Target | Before (round 2) | After | Status |
|---|---|---|---|
| 4 points better into its counter: 47–55% | 63.0 / 72.5 / 69.0% (200 maps) | Tempo into Structure 48.3%, Reads into Tempo 56.3%, Structure into Reads 52.5% | **Met** for two of three; Reads into Tempo 1.3 points over |
| 8 points better into its counter: 62–72% | 83.0 / 88.5 / 90.5% | 61.8%, 72.6%, 65.7% | **Met** within 0.6 points at both ends |
| 15 points better: at least 88% | 97.5 / 100 / 99.0% | 85.5%, 95.3%, 92.4% | **Met** for two of three; Tempo into Structure 2.5 short |
| Style loop 60–66% | 61.6 / 61.4 / 62.4% | Structure > Tempo 61.5%, Tempo > Reads 61.4%, Reads > Structure 63.7% | **Met** |
| Mirrors 48–52% | 49.1 / 47.9 / 51.7% | Tempo 53.4%, Structure 50.8%, Reads 51.5% | Tempo mirror 1.4 over on this seed (standard error 1.6) |
| Blend against each pure style 45–55% | 50.0 / 50.1 / 48.9% | 48.4%, 54.0%, 49.9% | **Met** |
| Preparation at most 5 points | 54.3% | 49.0% (2,000 maps: 48.9%) | Within the cap, but **preparation now buys nothing**: see below |
| +15 utility worth at least half of +15 aim in the middle tiers | level 55: utility +1.3 round points, aim +17.5 (7%) | level 45: +0.4 against +14.7 (3%); level 55: +2.1 against +10.9 (19%); level 65: +3.2 against +7.6 (42%) | **Not met**; much closer at 65 |
| Maps 42–58% attack | Level 60: 48–55% | Level 60: 48.6–54.1% (before the 0.75 role factor; the slow test reruns it) | **Met** |
| No recruiting policy best at more than two tiers (equal wage budget) | Met in the controlled test | Bottom: aim 66%; middle: balanced 57% (field 58%); top: stars 81% (8 seasons) | **Met**: each is best at one tier |
| Open to Challengers in 6–9 days for the two best policies | Full sim 6.3 (aim), 6.3 (stars) | Fast model, 25 careers each: stars 14.2, deep 15.2, balanced 16.2, aim 21.2 days | **Not met**: see below |

Round win rates behind those map numbers, for reference: +4 gives 50.0–51.9% of rounds, +8 gives 55.5–59.5%, +15 gives
66.2–73.4%.

### The fast model against the full sim (level 55)

| Row | Full sim | Fast model |
|---|---|---|
| Style loop (average of three) | 62.2% | 60.0% |
| +4 into the counter (average) | 52.4% | 52.5% |
| +8 into the counter (average) | 66.7% | 68.2% |
| +15 into the counter (average) | 91.1% | 91.9% |
| +15 aim at 55 | 75.0% | 73.1% |
| +15 utility at 55 | 56.6% | 56.4% |
| +15 game sense at 55 | 67.8% | 66.0% |

The fast model cannot tell the three counters apart: in the full sim Tempo into Structure is the hardest and Reads into
Tempo the easiest, by about 10 points at +8.

### Why some targets fail
- **The ladder.** With gaps that count for less, a team 8 points better than its division wins about two maps in
  three, so a division now takes about two splits instead of one, even with both finalists going up. The climb is
  slowest at the top (Contender to Invite to Challengers, 4 to 6 days each), where the bot teams also grow stronger
  over the run. The two targets pull against each other. Options, not taken this round: shorter splits at the top,
  a bigger edge for preparation and style choice (a well-run team then climbs on decisions, not stats), or wider
  gaps between the very best teams only.
- **Preparation.** Reviewing ten games used to buy about 4 points of map win. It now buys nothing measurable. Prep
  lets the defence stack the site the opponent favours. A synced execute (mechanism 5) now beats a stack about as
  often as it loses to one, and the shrunk gaps take away the rest. The prep system still shows the opponent
  correctly; it no longer converts into wins. Open item.
- **Utility at lower levels.** Utility quality is a curve centred at 62 utility. Below about 55, even +15 leaves a
  team's utility poor, so the five mechanisms rarely fire well. Moving the centre lower moved little in tests (56 and
  58 tried) and costs the top end.
- **The plan numbers in PACING.md** (risk, focus) were measured before these changes. Risk and focus act outside
  the stat gaps, so they should hold, but they are not re-measured.

## Round 2

Scripts:
- `scripts/style-loop.ts`: the style loop in the full sim.
- `scripts/map-side.ts`: attack win rate per map.
- `scripts/balance.ts` with `scripts/balance-r2.ts`: ladder timing, idle gaps and income split.
- `scripts/roster-types.ts`: controlled roster test, now with style books.
- `scripts/ablate.ts`: stat ablation (`STYLE=tier|fit`).

### Targets

| Target | Result | Status |
|---|---|---|
| Every map 42–58% attack at equal skill | Level 60, 2,000 rounds each: Saltworks 48%, Kiln 53%, Longreach 52%, Bellhouse 51%, Quarry 55%. At levels 45 and 75 every map is within 40–59% | **Met** |
| Each style beats its prey in 60–66% of maps (full sim, equal skill) | Pooled over 3,200 maps each: Structure > Tempo 61.6%, Tempo > Reads 61.4%, Reads > Structure 62.4% | **Met** |
| Mirrors 48–52% | 1,000 maps each: 49.1% Tempo, 47.9% Structure, 51.7% Reads. The test uses 2,000 maps each and passes | **Met** (Structure is at the edge on this seed) |
| A blended team 45–55% against every pure style | 50.0%, 50.1%, 48.9% | **Met** |
| 8 points better wins at least 60% even into its predator | 83.2% (Tempo into Structure), 92.7% (Reads into Tempo), 89.5% (Structure into Reads) | **Met**: skill beats style comfortably |
| All preparation together ≤ 5 points of map win | 10 reviewed games, a good analyst and practised familiarity against no preparation: 54.3% (1,000 maps). The test uses 1,500 maps | **Met**, close to the cap |
| After 5 reviewed games the truth is inside the range at least 80% of the time; narrower than after 1 | `tests/style.test.ts` (400 random profiles; style shares, site per map, pistol) | **Met** |
| A team that changed its profile is misread at first, then read correctly | A Tempo team that turns into Reads: the old tape misses it more than 95% of the time; five new reviewed games find it at least 80% of the time | **Met** |
| Viewer metrics differ by style | Attack, first contact / utility before it: Tempo 14.5 s / 3.5, Structure 19.1 s / 3.1, Reads 19.5 s / 2.0. Defence, utility before contact: Tempo 1.5, Structure 1.8, Reads 2.2 | **Met** |
| No policy best at more than two tiers | Controlled full-sim test with style books (20 seasons): aim best at the bottom (79%), balanced in the middle (59%, stars 58%), stars at the top (80%). In careers the star-chaser has the best win rate at every tier, as in round 1 (it has the best players) | **Met** in the controlled test; **not met** in careers |
| Utility worth at least half of aim in the middle tiers | +15 to the whole team at levels 55 and 65: aim 61–69% of rounds, utility 51–52%. That is about a tenth of aim, whether the teams play the tier's style or utility also raises Structure fit | **Not met** (see below) |
| Median Open → Challengers 6–9 days for the two best policies | Full sim (what the app plays, final settings): aim 6.3 days, stars 6.3; balanced 10.0, deep 10.3. Fast model: stars 7.5, aim 9.8 | **Met** in the full sim; the fast model is pessimistic as in round 1 |
| No gap longer than 4 h with nothing to play | Home offers a quick cup whenever nothing is due within 2 hours, so there is always something on offer. The bot only checks in every 4 hours: 1–3% of its gaps between matches run longer than 4 waking hours (at most 6) | **Met** by design; the bot's own gaps follow its check-in rhythm |
| Sponsor share of income 30–40% | All 400 fast-model careers: median 37.5% (10th–90th percentile 28–46%), 34% of all income pooled. By policy: stars 30%, aim 37%, balanced 38%, deep 42%. Full sim: 29–39% | **Met** on the median and pooled; deep is above the band |

### Why utility is still worth little

- A round is decided by duels.
- Better utility changes who sees whom first, and when: smokes are thicker and last longer, flashes blind longer, mollies burn longer.
- But the player still has to win the duel. +15 utility buys 1–2 points of round win; +15 aim buys 11–19.
- Aggressive changes only reached about a third of aim's value: flashes 2.5× stronger, a steeper utility curve and a bigger flash radius together gave 56% against aim's 66%. They would also have moved the style loop and the map balance just tuned.
- Utility does carry part of the style system. It raises Structure fit, and the stall molly and synced execute quality scale with the utility stat. That is visible in the triangle but small in the ablation.
- Making utility worth half of aim needs a different idea, not a parameter. Candidates:
  - utility that wins rounds without a duel, such as a molly that denies a plant or a smoke that runs the clock;
  - utility skill that decides whether an execute's sync happens at all.

### Ladder and money

- **Climb.** In the full sim every policy now reaches Challengers in all or nearly all careers: aim and stars in about a week, balanced and deep in about 11 days.
  - Contender and Invite send both finalists up.
  - Challengers swaps with Invite every 12 hours instead of every 21.
  - Before: 10.8–16.8 days.
- **Money.** Win bonuses and playoff prizes are now 40–55% of income, merch about 30%, sponsors about a third.
  - Org money at day 35 is about twice round 1's, because winning pays.
  - Quick cups: the fast-model bot enters 20–60 per 35-day career. Each pays a small prize and adds fatigue.
- **Circuit.**
  - With more money and a faster climb, the star-chaser reached the circuit in 60% of full-sim careers when bot circuit teams were at level 86. The round 1 cap is 40%.
  - At 87, full sim with 25 careers per policy: stars 16%, balanced 12%, deep 4%, aim 0%.
  - That is the round 1 sensitivity again: one level of circuit strength moves the share by tens of points.
- **Full-sim cross-check, final settings** (25 careers per policy, 35 days):
  - Open → Challengers: aim 6.3 days, stars 6.3, balanced 10.0, deep 10.3.
  - Sponsor share: 30% stars, 32% balanced, 41% deep, 42% aim.
  - Reached Challengers: 72–100% of careers.
- Files: `scratch/r2-quick-final.json` (400 fast-model careers, circuit 86, used for ladder timing and income) and `scratch/r2-full-25-c87.json` (100 full-sim careers, final settings).

# Round 1

## Targets

| Target | Result | Status |
|---|---|---|
| Solo stage ends within 1–2 hours of play | 84 min median of active play (68–102 for the middle 80%), 46 ranked games, about 2.3 real days | **Met** |
| Team ladder takes about a week of normal check-ins | Open → Challengers median: 10.8 days (star-chaser), 15–17 days (others); full-sim sample 10.8–13.5 | **Not met**: about 1.5–2x too slow |
| Challengers about two more weeks | Challengers → first circuit event: 13–18 days (fast model), 11–18 days (full sim) | **Met** |
| No policy reaches the top circuit in more than 40% of careers | Full sim (the app's real matches): star-chaser 32%, balanced 20%, aim 4%, deep 0%. Fast model: 12%, 4%, 1%, 0% | **Met** |
| No single policy is best at every tier | Careers: star-chaser best at most tiers, aim-only best at Invite. Controlled full-sim test: aim, balanced, stars | **Met** (narrowly in careers, clearly in the controlled test) |
| The best roster type differs at bottom, middle and top | Controlled full-sim test: aim 75% at the bottom, balanced 65% in the middle, stars 81% at the top | **Met** (bottom margin is thin: balanced 73%) |
| Skins never change a result by more than the 5% cap | Max skins vs none on identical bo3s: 4.3 points (±3.4), 420 matches | **Met**, close to the edge |

## 1. What a stat point is worth at each level (spatial sim)
Team A is a copy of team B with one stat raised by 15 for all five players (shot-caller: comms and sense on the IGL only). Columns show the share of rounds won, then the share of maps won. 40 maps per cell.

```
L40: aim 78%/93%  sense 62%/70%  util 55%/55%  comms 52%/55%  cons 53%/63%  clutch 50%/50%  igl 53%/55%
L60: aim 64%/83%  sense 62%/78%  util 48%/43%  comms 51%/50%  cons 61%/73%  clutch 51%/55%  igl 51%/50%
L80: aim 57%/70%  sense 68%/93%  util 51%/48%  comms 52%/60%  cons 59%/73%  clutch 57%/70%  igl 52%/68%
```

Aim decides most rounds at the bottom and saturates at the top. Game sense matters at every level and most at the top. Comms and the shot-caller are worth a few points from the middle up. Utility for a whole team is close to neutral in this per-stat test. Its weight shows up through roles: a team without a controller plays on off-role agents (−26 utility, −6 aim, −6 sense on that player), its smokes land thin and short below utility ~55, and its executes stop removing holders from their angles. That is visible in the roster-type results below, not in single-stat ablation.

### The fitted round model (`src/engine/quickfit.json`)
A logistic regression of round wins on team stat differences, fitted per skill band to about 3,000 spatial-sim rounds per band. These weights drive bot-vs-bot matches and the win-chance bar.

```
level     aim   sense    util  clutch    cons   comms     igl    star
   35   0.082   0.048   0.011   0.009   0.022   0.021  -0.032   0.028
   45   0.089   0.031   0.009  -0.002   0.022   0.013   0.009   0.017
   55   0.077   0.039   0.008   0.003   0.018   0.013  -0.002   0.004
   65   0.053   0.038  -0.002  -0.003   0.029  -0.003   0.014   0.009
   75   0.035   0.039   0.009   0.013   0.026   0.017  -0.007   0.005
   85   0.024   0.052   0.003   0.001   0.028   0.006  -0.017   0.000
```

## 2. Which roster type wins at each tier (spatial sim, equal wage budget)
Four roster types are built to the same weekly wage budget (the market prices aim and game sense highest, as the sim does):
- **aim:** five fraggers.
- **balanced:** fragger, support, caller, anchor, flex, plus a sub.
- **deep:** seven reliable, high-consistency players.
- **stars:** two expensive stars with stage traits plus cheap support.

They then play a season in each tier's own format:
- **Bottom:** level 42, bo1 league, a match a week, no stage pressure.
- **Middle:** level 64, bo3 league, 20 matchdays on a busy schedule; fatigue builds, tired players miss matches.
- **Top:** level 79, bo3 knockouts with a bo5 final, stage pressure 0.85, heavy preparation, LAN.

Shares are matches won (12 seasons per tier):

```
bottom (Open-Advanced ladder, bo1 league) aim 75%  balanced 73%  deep 35%  stars 17% 7s
middle (Elite-Challengers, bo3 league, busy schedule) aim 45%  balanced 65%  deep 39%  stars 50% 27s
top (circuit knockouts, bo3/bo5 on stage) aim 21%  balanced 67%  deep 32%  stars 81% 9s
```

The best roster type is different at each level: **aim at the bottom, balanced in the middle, stars at the top**. These differences come from the sim's mechanics, not from per-tier modifiers:
- aim saturates;
- utility quality is a sigmoid centred on the middle of the ladder;
- role coverage changes the agent kits a team can field;
- a real shot-caller reads the defence and rotates faster;
- busy bo3 leagues build fatigue and absences;
- stage pressure is scaled by composure (clutch and experience) and by stage traits.

## 3. Trait impact on round win rate (spatial sim)
Each trait is given to all five players of one side of an otherwise identical pair. 30 maps per row, so ±4 points is noise.

| trait | stage | round win % with trait on all five |
|---|---|---|
| fearless | 0.9 | 61.7% |
| nervous | 0.9 | 34.5% |
| pistol_tilt | 0 | 47.9% |
| hot_head | 0 | 46.5% |
| ice_veins | 0.9 | 61.2% |
| clutch_gene | 0 | 52.7% |
| metronome | 0 | 58.0% |
| streaky | 0 | 44.4% |
| eco_demon | 0 | 50.1% |
| quiet_genius | 0 | 57.9% |
| leader | 0 | 51.0% |
| util_nerd | 0 | 55.6% |
| info_hoarder | 0 | 46.6% |
| one_tap | 0 | 54.8% |
| comeback | 0 | 49.2% |
| baiter | 0 | 50.2% |
| entry_king | 0 | 47.2% |

Every trait moves round win rate in the direction its description says.
- **Stage traits are the biggest swings:** fearless 62%, ice in the veins 61%, nervous 35% on a big stage.
- **Next:** metronome 58% (more consistency), quiet genius 58%, lineup nerd 56%.
- **Negative traits cost a few points:** pistol tilt 48%, hot head 47%, says nothing 47%, streaky 44%.

**How consistency got fixed.** In an earlier run, metronome came out at 43% and streaky at 57%: more consistency made a team worse. Duel noise was symmetric, so extra variance meant extra lucky fast shots in a race to shoot first. Duel noise is now the same for everyone, and inconsistency only adds time (lapses). Consistency now behaves as it should: +15 for a team wins 53–61% of rounds (section 1).

## 4. Skins
Skins: max bonus (5%) wins 53.8% of identical bo3s vs 49.5% without (420 matches). Difference 4.3 points.

The skin bonus is hard-capped at 5%, set bonuses included, and that 5% scales aim and consistency by at most 0.5%. A first version scaled them by up to 2.5%, which moved results by 13 points once consistency started to matter; it was cut twice. The difference above has about ±3.4 points of noise at this sample size.


## 5. Balance-bot careers (2,000 per policy, 35 days each, fast model)
The four policies:
- **aim-only recruiter:** signs by aim.
- **balanced builder:** covers the four roles and values a shot-caller.
- **cheap-and-deep:** eight players, consistency per dollar, rotates the tired.
- **star-chaser:** puts about 70% of the wage budget into two players.

All four play the solo stage the same way (ranked with all their energy, drills, pick-up games, tryouts) and form a team as soon as they can. In the team stages each policy:
- plays ranked until Immortal 3;
- checks in every 4 hours from 8:00 to 24:00;
- keeps scouts travelling;
- studies opponents before key matches;
- watches key matches when awake (standing orders otherwise);
- answers drama cards with a simple rule.

The player's matches in these 8,000 careers are resolved by the fitted fast model. That model is calibrated against the full sim on matched fixtures, but it is still pessimistic for the player's team at the top. For circuit reach, read section 6.

**Solo stage** (play minutes / real hours to form a team / ranked games)

| policy | median play min | p10–p90 play min | median real h | median ranked games |
|---|---|---|---|---|
| aim | 84.2 | 67.8–101.9 | 56.0 | 46 |
| balanced | 84.2 | 67.8–101.9 | 56.0 | 46 |
| deep | 84.2 | 67.8–101.9 | 56.0 | 46 |
| stars | 84.2 | 67.8–101.9 | 56.0 | 46 |

**Median day each tier is first reached** (share of careers that reach it)

| policy | open | intermediate | advanced | elite | contender | invite | challengers | circuit | partner |
|---|---|---|---|---|---|---|---|---|---|
| aim | 2.3 (100%) | 3.0 (100%) | 4.5 (99%) | 6.0 (98%) | 8.0 (95%) | 12.0 (90%) | 17.5 (77%) | 30.2 (1%) | 33.8 (0%) |
| balanced | 2.3 (100%) | 3.0 (100%) | 4.5 (99%) | 6.0 (98%) | 7.5 (96%) | 12.0 (90%) | 19.3 (71%) | 30.2 (4%) | 33.8 (0%) |
| deep | 2.3 (100%) | 3.0 (100%) | 4.5 (99%) | 6.0 (98%) | 7.5 (96%) | 11.0 (92%) | 18.5 (72%) | 31.7 (0%) | – |
| stars | 2.3 (100%) | 3.0 (100%) | 4.0 (100%) | 5.5 (100%) | 7.0 (99%) | 10.0 (97%) | 13.2 (86%) | 30.2 (12%) | 33.8 (1%) |

**Ladder and Challengers durations** (days, median over careers that complete the step)

| policy | Open → Challengers | Challengers → circuit event | reach circuit | partner |
|---|---|---|---|---|
| aim | 15.2 | 17.0 | 1% | 0% |
| balanced | 16.8 | 13.2 | 4% | 0% |
| deep | 15.8 | 18.5 | 0% | 0% |
| stars | 10.8 | 16.7 | 12% | 1% |

**Match win rate by tier and policy** (the roster type that wins most is in bold)

| tier | aim | balanced | deep | stars |
|---|---|---|---|---|
| open | 94% | 95% | 95% | **98%** |
| intermediate | 76% | 76% | 76% | **83%** |
| advanced | 72% | 75% | 75% | **82%** |
| elite | 68% | 70% | 72% | **76%** |
| contender | 59% | 56% | 60% | **61%** |
| invite | **56%** | 52% | 51% | 54% |
| challengers | 57% | 63% | 44% | **82%** |
| circuit | 23% | 29% | 18% | **35%** |
| third | 56% | 58% | 58% | **63%** |

**Stuck** (no new tier in the final 7 days) and failed (bankrupt)

| policy | stuck | where (top 3) | failed |
|---|---|---|---|
| aim | 82% | challengers 47%, invite 20%, contender 8% | 6% |
| balanced | 79% | challengers 38%, invite 22%, contender 12% | 5% |
| deep | 82% | challengers 36%, invite 29%, contender 11% | 4% |
| stars | 82% | challengers 59%, invite 14%, contender 6% | 2% |

**Money** (median org money at day 7, 14, 21, 28, 35) and income by source (median totals)

| policy | d7 | d14 | d21 | d28 | d35 | prize | sponsor | merch | stipend | wages | staff |
|---|---|---|---|---|---|---|---|---|---|---|---|
| aim | 7903 | 64978 | 187409 | 342391 | 514628 | 206240 | 662430 | 41460 | 0 | -340526 | -11528 |
| balanced | 8553 | 70122 | 178925 | 319944 | 488560 | 201610 | 614660 | 41276 | 0 | -318020 | -11528 |
| deep | 9003 | 78941 | 206588 | 356147 | 522383 | 196610 | 615930 | 39560 | 0 | -283408 | -11528 |
| stars | 12560 | 103730 | 245279 | 441497 | 698417 | 281940 | 922240 | 59100 | 0 | -516911 | -11528 |


## 6. Full-sim cross-check (25 per policy, the player's matches on the spatial sim)
This is what the app actually does for the player's matches, so circuit reach and late-tier timing are read from here.

**Solo stage** (play minutes / real hours to form a team / ranked games)

| policy | median play min | p10–p90 play min | median real h | median ranked games |
|---|---|---|---|---|
| aim | 81.3 | 56.4–99.3 | 56.0 | 46 |
| balanced | 81.3 | 56.4–99.3 | 56.0 | 46 |
| deep | 81.3 | 56.4–99.3 | 56.0 | 46 |
| stars | 81.3 | 56.4–99.3 | 56.0 | 46 |

**Median day each tier is first reached** (share of careers that reach it)

| policy | open | intermediate | advanced | elite | contender | invite | challengers | circuit | partner |
|---|---|---|---|---|---|---|---|---|---|
| aim | 2.3 (100%) | 3.0 (100%) | 4.0 (100%) | 5.5 (96%) | 6.5 (92%) | 10.0 (88%) | 13.2 (88%) | 31.7 (4%) | – |
| balanced | 2.3 (100%) | 3.0 (100%) | 4.5 (96%) | 5.5 (96%) | 7.0 (88%) | 11.5 (84%) | 14.0 (76%) | 23.2 (20%) | 33.8 (8%) |
| deep | 2.3 (100%) | 3.0 (100%) | 4.5 (100%) | 5.5 (92%) | 6.5 (84%) | 10.5 (80%) | 15.8 (72%) | – | – |
| stars | 2.3 (100%) | 3.0 (100%) | 4.0 (100%) | 5.0 (100%) | 6.5 (100%) | 7.5 (100%) | 12.3 (100%) | 30.2 (32%) | – |

**Ladder and Challengers durations** (days, median over careers that complete the step)

| policy | Open → Challengers | Challengers → circuit event | reach circuit | partner |
|---|---|---|---|---|
| aim | 10.8 | 18.5 | 4% | 0% |
| balanced | 12.2 | 10.8 | 20% | 8% |
| deep | 13.5 | – | 0% | 0% |
| stars | 10.0 | 17.8 | 32% | 0% |

**Match win rate by tier and policy** (the roster type that wins most is in bold)

| tier | aim | balanced | deep | stars |
|---|---|---|---|---|
| open | 89% | 83% | 88% | **98%** |
| intermediate | 75% | 69% | 67% | **81%** |
| advanced | 69% | 74% | 67% | **85%** |
| elite | 65% | 67% | 70% | **77%** |
| contender | 67% | 58% | 59% | **70%** |
| invite | **65%** | 60% | 56% | 63% |
| challengers | 67% | 69% | 45% | **82%** |
| circuit | 28% | **44%** | 18% | 43% |
| third | 62% | 59% | 62% | **74%** |

**Stuck** (no new tier in the final 7 days) and failed (bankrupt)

| policy | stuck | where (top 3) | failed |
|---|---|---|---|
| aim | 88% | challengers 80%, invite 4%, intermediate 4% | 8% |
| balanced | 76% | challengers 48%, invite 12%, contender 8% | 8% |
| deep | 84% | challengers 56%, contender 8%, advanced 8% | 16% |
| stars | 80% | challengers 72%, contender 8% | 0% |

**Money** (median org money at day 7, 14, 21, 28, 35) and income by source (median totals)

| policy | d7 | d14 | d21 | d28 | d35 | prize | sponsor | merch | stipend | wages | staff |
|---|---|---|---|---|---|---|---|---|---|---|---|
| aim | 9668 | 99887 | 211659 | 303047 | 489373 | 262930 | 790400 | 50555 | 0 | -596782 | -11528 |
| balanced | 9565 | 74751 | 158457 | 245091 | 359875 | 217880 | 558470 | 40428 | 0 | -437494 | -11528 |
| deep | 10376 | 64525 | 174903 | 280097 | 341101 | 214660 | 479210 | 35183 | 0 | -414215 | -11528 |
| stars | 19365 | 137275 | 221135 | 394587 | 647741 | 383000 | 1152500 | 120813 | 0 | -1049918 | -11528 |


## Tuning log
1. **First career run (100 per policy):** every policy went bankrupt by day 14, and nobody passed Contender.
   - Wages were too high for the income at the bottom. I cut `wageScale`, raised low-tier prizes and fixed prize accounting in the income ledger.
2. **Pathological slowdown:** careers took 5 s+ and growing, because played matches were never pruned and the time loop scanned all of them. I added `pruneWorld`.
3. **Teams stuck at Elite despite winning 85–90% there:** new signings were not eligible for Contender.
   - I now read "played at the top of Elite" as having played Elite matches. Bots weigh release fees before replacing players.
4. **Nobody ever left Invite:** two engine bugs.
   - Challengers teams were relabelled "circuit" when they entered qualifiers, which drained the Challengers league until it stopped running.
   - Division sizes drifted, so the six-team split sometimes left the player's team out entirely.
   - Fixed both and added a rebalance at every split.
5. **The ladder was still slow:** compressed tier strengths, added experienced free agents to the market weekly, and shortened Challengers splits.
6. **Star-chaser reached the circuit in 48–50%** (cap 40%): raised circuit strength and widened open qualifiers to 12 teams. Now 38%.
7. **Controlled roster test:** the aim stack won every tier until the sim was retuned.
   - Aim saturates; sense drives turn time; utility quality is a sigmoid; utility displaces holders; flashes are timed to the entry; there is a shot-caller read; fatigue and absences exist.
   - The market prices aim and sense highest.
   - Final: aim at the bottom, balanced in the middle, stars at the top.
8. **Full-sim cross-check disagreed with the fast model.**
   - With the full sim playing the player's matches, the star-chaser reached the circuit in 76% of careers, against 38% under the fast model.
   - Cause: the fast model ignored chemistry and agent proficiency. Both are now applied (DECISIONS.md), and the two agree within noise on matched fixtures.
   - Circuit strength was then set against the full sim: 84 gave 52%, 85 gave 68%, 87 gave 16% (25 careers each, ±10 points), so the final value is 86.
   - The final runs below use this configuration.
9. **Consistency had the wrong sign.** At 80 maps per trait, more consistency lost rounds. Duel noise is now equal for everyone, and inconsistency is a one-sided lapse.
10. **The hold-angle bonus was cut from 0.12 s to 0.06 s.** Attack had drifted to 16–45% on four maps.
11. **Skins were cut twice, now ±0.5% on aim and consistency.** With consistency now mattering, the old skin multipliers moved results by 13 points.
12. **The star builder in the roster test no longer makes stars streaky.** Stars are not inherently streaky.
13. **Everything was refitted and rerun on the final configuration:** fast model, ablation, roster types, traits, skins, the full-sim sample and the 8,000 careers below.

## Reading the final numbers
- **Solo stage:** about 84 minutes of active play over two to three days of check-ins. Met.
- **The ladder is too slow.** 11 days from Open to Challengers for the best policy, 15–17 for the others (target about 7). The time goes into Contender and Invite, where bot teams are strong and you must win the playoff, and Invite winners then wait for a Challengers split to end. The next lever is promoting the top two from Contender and Invite, or letting an Invite winner replace the bottom Challengers team at once.
- **The circuit is the wall.** Most careers that stall do so at Challengers (it needs a top-five finish, then a top-four finish in a 12-team open qualifier). In the full sim, which is what the app plays, the star-chaser reaches a circuit event in 32% of careers and the balanced builder in 20%. The fast model says 12% and 4%: it is still pessimistic for the player's team at the very top.
- **The circuit threshold is steep.** With bot circuit teams at level 84 the star-chaser got there in about half of full-sim careers; at 87, in about a sixth. 86 is the final value (`TIER_LEVEL.circuit` in `src/engine/pacing.ts`).
- **Policies.** In careers the star-chaser wins most matches at most tiers, because it buys the most strength per dollar and stars carry chains of duels. The controlled test shows that the roster shape alone produces different winners at each tier.
- **Money.** Sponsors are about 70% of all income for every policy; prize money is about 22%, merch about 5%. Orgs end up rich (median $0.5–0.7M by day 35), so sponsors are too generous: the knob is the per-week sponsor value in `econWeek` (`src/engine/economy.ts`). Bankruptcy ends 2–6% of careers.
