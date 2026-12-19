# Balance

Two kinds of evidence:
1. **Controlled full-sim experiments**, which show what the spatial sim itself rewards: per-stat ablation, the fitted round model, roster types at each tier, trait impact, and the skin cap.
2. **Balance-bot careers.** Four recruiting policies each play 2,000 whole careers of 35 real days at an accelerated clock. The player's matches use the fitted fast model so 8,000 careers finish in about an hour. A smaller sample uses the full spatial sim for every match the player plays, as a cross-check.

Scripts: `scripts/ablate.ts`, `scripts/fit-quick.ts`, `scripts/roster-types.ts`, `scripts/trait-impact.ts`, `scripts/balance.ts` (`npm run balance -- 2000 35`), `scripts/balance-report.ts`.

## Targets

| Target | Result | Status |
|---|---|---|
| Solo stage ends within 1–2 hours of play | 86 min median (70–104 for the middle 80%), 48 ranked games, about 2.3 real days | **Met** |
| Team ladder takes about a week of normal check-ins | Open → Challengers: 10.7 days median for the best policy, 14–20 for the others | **Not met**: about 1.5–2.5x too slow (see below) |
| Challengers about two more weeks | Challengers → first circuit event: 9.8–16 days median | **Met** |
| No policy reaches the top circuit in more than 40% of careers | Stars 38%, aim 11%, balanced 8%, deep 1% (within 35 days) | **Met** |
| No single policy is best at every tier | Careers: aim best at Open, stars best above it. Controlled full-sim test: aim best at the bottom, balanced in the middle, stars at the top | **Met, narrowly in careers**; clearly in the controlled test |
| The best roster type differs at bottom, middle and top | aim / balanced / stars (controlled full-sim test) | **Met** |
| Skins never change a result by more than the 5% cap | Max skins: 51.1% vs 50.0% of identical bo3s (1.1 points) | **Met** |

## 1. What a stat point is worth at each level (spatial sim)
Team A is a copy of team B with one stat raised by 15 for all five players (shot-caller: comms and sense on the IGL only). Columns show the share of rounds won, then the share of maps won. 40 maps per cell.

```
L40: aim 76%/95%  sense 62%/70%  util 53%/53%  comms 52%/55%  cons 46%/40%  clutch 52%/60%  igl 53%/55%
L60: aim 62%/85%  sense 60%/78%  util 49%/45%  comms 54%/57%  cons 50%/53%  clutch 54%/63%  igl 52%/53%
L80: aim 58%/75%  sense 65%/85%  util 48%/48%  comms 53%/65%  cons 51%/55%  clutch 50%/45%  igl 53%/57%
```

Aim decides most rounds at the bottom and saturates at the top. Game sense matters at every level and most at the top. Comms and the shot-caller are worth a few points from the middle up. Utility for a whole team is close to neutral in this per-stat test. Its weight shows up through roles: a team without a controller plays on off-role agents (−26 utility, −6 aim, −6 sense on that player), its smokes land thin and short below utility ~55, and its executes stop removing holders from their angles. That is visible in the roster-type results below, not in single-stat ablation.

### The fitted round model (`src/engine/quickfit.json`)
A logistic regression of round wins on team stat differences, fitted per skill band to about 3,000 spatial-sim rounds per band. These weights drive bot-vs-bot matches and the win-chance bar.

```
level     aim   sense    util  clutch    cons   comms     igl
   35   0.097   0.038   0.002   0.010   0.019  -0.018   0.016
   45   0.085   0.040  -0.014   0.008  -0.011   0.011  -0.020
   55   0.053   0.033   0.005   0.005  -0.010   0.003  -0.000
   65   0.045   0.038   0.005   0.004  -0.006   0.014  -0.009
   75   0.044   0.037   0.005   0.010  -0.001   0.006  -0.001
   85   0.022   0.046   0.002   0.011   0.001   0.010   0.002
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
bottom (Open-Advanced ladder, bo1 league) aim 81%  balanced 57%  deep 31%  stars 31% 11s
middle (Elite-Challengers, bo3 league, busy schedule) aim 54%  balanced 63%  deep 30%  stars 53% 35s
top (circuit knockouts, bo3/bo5 on stage) aim 46%  balanced 58%  deep 17%  stars 79% 10s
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
| fearless | 0.9 | 57.8% |
| nervous | 0.9 | 33.8% |
| pistol_tilt | 0 | 54.0% |
| hot_head | 0 | 48.6% |
| ice_veins | 0.9 | 51.1% |
| clutch_gene | 0 | 54.2% |
| metronome | 0 | 42.7% |
| streaky | 0 | 56.9% |
| eco_demon | 0 | 51.9% |
| quiet_genius | 0 | 52.6% |
| leader | 0 | 53.8% |
| util_nerd | 0 | 51.5% |
| info_hoarder | 0 | 53.3% |
| one_tap | 0 | 55.9% |
| comeback | 0 | 53.3% |
| baiter | 0 | 49.0% |
| entry_king | 0 | 49.2% |

Most traits move round win rate in the direction their description says: fearless and nervous on stage are the biggest swings (58% and 34%), and the pistol, clutch and comms traits move a few points. Two do not behave as intended at this sample size: **metronome** (more consistency) came out at 43% and **streaky** at 57%. Consistency mostly narrows per-duel noise, and between evenly matched teams that is close to neutral; the season-level cost of inconsistency (off nights cost more than good nights give) only shows over a schedule. Worth a second look: see REPORT.md.

## 4. Skins
Skins: max bonus (5%) wins 51.1% of identical bo3s vs 50.0% without (90 matches). Difference 1.1 points.

The skin bonus is hard-capped at 5% of confidence (aim and consistency scale), including set bonuses.


## 5. Balance-bot careers (2,000 per policy, 35 days each)
The four policies:
- **aim-only recruiter:** signs by aim.
- **balanced builder:** covers the four roles and values a shot-caller.
- **cheap-and-deep:** eight players, consistency per dollar, rotates the tired.
- **star-chaser:** puts about 70% of the wage budget into two players.

Every policy plays the solo stage the same way (ranked with all its energy, drills, pick-up games, tryouts) and forms a team as soon as it can. In the team stages each policy:
- plays ranked until Immortal 3;
- checks in every 4 hours from 8:00 to 24:00;
- keeps scouts travelling;
- studies opponents before key matches;
- watches key matches when awake (standing orders otherwise);
- answers drama cards with a simple rule.

The engine never reads the clock: the bot passes it in.

**Solo stage** (play minutes / real hours to form a team / ranked games)

| policy | median play min | p10–p90 play min | median real h | median ranked games |
|---|---|---|---|---|
| aim | 85.9 | 69.5–104.4 | 56.0 | 48 |
| balanced | 85.9 | 69.5–104.4 | 56.0 | 48 |
| deep | 85.9 | 69.5–104.4 | 56.0 | 48 |
| stars | 85.9 | 69.5–104.4 | 56.0 | 48 |

**Median day each tier is first reached** (share of careers that reach it)

| policy | open | intermediate | advanced | elite | contender | invite | challengers | circuit | partner |
|---|---|---|---|---|---|---|---|---|---|
| aim | 2.3 (100%) | 3.2 (100%) | 4.0 (98%) | 5.5 (94%) | 7.0 (91%) | 12.0 (84%) | 16.7 (70%) | 25.0 (11%) | 33.8 (4%) |
| balanced | 2.3 (100%) | 3.2 (100%) | 5.0 (94%) | 6.5 (82%) | 8.5 (76%) | 14.5 (69%) | 21.0 (52%) | 25.0 (8%) | 33.8 (4%) |
| deep | 2.3 (100%) | 3.2 (100%) | 5.2 (93%) | 7.0 (79%) | 9.0 (70%) | 14.5 (61%) | 22.0 (38%) | 29.2 (1%) | 33.8 (0%) |
| stars | 2.3 (100%) | 3.2 (100%) | 4.2 (100%) | 5.5 (97%) | 7.0 (94%) | 11.0 (90%) | 13.2 (78%) | 22.2 (38%) | 27.2 (23%) |

**Ladder and Challengers durations** (days, median over careers that complete the step)

| policy | Open → Challengers | Challengers → circuit event | reach circuit | partner |
|---|---|---|---|---|
| aim | 14.2 | 12.5 | 11% | 4% |
| balanced | 18.8 | 11.7 | 8% | 4% |
| deep | 19.5 | 16.2 | 1% | 0% |
| stars | 10.7 | 9.8 | 38% | 23% |

**Match win rate by tier and policy** (the roster type that wins most is in bold)

| tier | aim | balanced | deep | stars |
|---|---|---|---|---|
| open | **90%** | 75% | 72% | 88% |
| intermediate | 65% | 56% | 55% | **68%** |
| advanced | 62% | 58% | 56% | **65%** |
| elite | 63% | 60% | 60% | **65%** |
| contender | 52% | 51% | 52% | **53%** |
| invite | 54% | 51% | 47% | **54%** |
| challengers | 71% | 64% | 42% | **88%** |
| circuit | 37% | 44% | 21% | **54%** |
| third | 60% | 48% | 45% | **62%** |

**Stuck** (no new tier in the final 7 days) and failed (bankrupt)

| policy | stuck | where (top 3) | failed |
|---|---|---|---|
| aim | 76% | challengers 39%, invite 15%, contender 11% | 9% |
| balanced | 70% | challengers 22%, invite 14%, contender 10% | 24% |
| deep | 78% | invite 18%, contender 15%, challengers 14% | 28% |
| stars | 58% | challengers 33%, invite 9%, contender 8% | 6% |

**Money** (median org money at day 7, 14, 21, 28, 35) and income by source (median totals)

| policy | d7 | d14 | d21 | d28 | d35 | prize | sponsor | merch | stipend | wages | staff |
|---|---|---|---|---|---|---|---|---|---|---|---|
| aim | 9853 | 55167 | 140302 | 269256 | 432644 | 197100 | 577440 | 35013 | 0 | -337132 | -11440 |
| balanced | 4337 | 29539 | 78735 | 155382 | 260129 | 147960 | 402060 | 27886 | 0 | -250386 | -11440 |
| deep | 3518 | 23444 | 65571 | 131244 | 203654 | 122190 | 336840 | 25650 | 0 | -229004 | -11440 |
| stars | 10328 | 71073 | 181457 | 364631 | 670064 | 287460 | 810220 | 51557 | 0 | -488409 | -11440 |


### What the career numbers say
- **The solo stage is the right length.** About 85 minutes of active play spread over two to three days of check-ins.
- **The ladder is too slow.** The median best-policy career needs 10.7 days to go from Open to Challengers (target: about 7).
  - The time goes into Contender and Invite, where bot teams are strong and you must win the playoff.
  - Invite winners also wait for a Challengers split to end before they move up.
  - I tightened the tier strength gaps and shortened splits to about 12 hours. Pushing further would make the ladder trivial for the star policy, which already moves through the lower divisions in about a day each.
  - To hit a week, the next lever is promoting the top two from Contender and Invite, or letting an Invite winner replace the bottom Challengers team immediately.
- **The circuit is hard.** Most careers that stall do so at Challengers, which needs a top-five finish and then a top-four finish in a 12-team open qualifier. Within 35 days, 38% of star-chaser careers reach a circuit event and 23% become a partner org. Every other policy stays under 12%.
- **Policies by tier.**
  - In careers, the star-chaser wins most matches from Intermediate up. The aim recruiter is best at Open.
  - This is weaker separation than the controlled test, for two reasons. The policies differ in how well they spend money as well as in roster shape. And the fast model that resolves the player's matches in these runs carries the sim's average stat weights per level, not the full interactions (roles, utility timing, fatigue and absences).
  - The full-sim cross-check sample (section 6) shows how far that matters.
- **Money.**
  - Sponsors are the dominant income source: about 70% of all income for every policy. Prize money is second (20–25%), merch small, and the partner stipend only matters once partnered.
  - If sponsors feel too generous in play, `econWeek` in `src/engine/economy.ts` is the knob.
  - Bankruptcy ends 6–28% of careers, mostly teams that overspend and then get relegated with long contracts. The cheap-and-deep policy fails most, because it churns players and pays release fees.
- **Getting stuck** (no new tier in the last 7 of 35 days) is common for every policy: 58–78%. Challengers is the wall.

## 6. Full-sim cross-check
FULLSIM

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
