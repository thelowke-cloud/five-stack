# Decisions

Decisions made without being able to ask. Newest at the bottom of each section.

## Setup
- **Project location.** The working directory is already a git repository named `five-stack` (a clone of the GitHub repo, on branch `claude/trusting-cannon-1gi3qe`). Building at its root instead of a nested `five-stack/five-stack`.
- **Pushing.** The brief said "no remote, no push", so I committed locally all night. In the morning you asked for a push, so the branch `claude/trusting-cannon-1gi3qe` is now on GitHub. That push also triggers the Android APK workflow.
- **Stack.** TypeScript 5, Vite 6, Vitest 3, Playwright 1.63 (matches the pre-installed Chromium). No framework for the UI: small DOM helpers.
- **Fonts.** Inter and Space Grotesk taken from the `@fontsource` npm packages (latin subsets, woff2) and served from `public/fonts`. No network at runtime.

## Maps and the spatial sim
- **Map authoring.** A map is a set of named floor rectangles (rooms and corridors) carved out of solid, plus box rectangles for cover. Rooms that should connect overlap; the overlap becomes a doorway node (a chokepoint). Nodes are generated on a lattice inside rooms, at doorways and at the corners of cover boxes, and are named by the room they sit in ("A Door", "Mid", "B Market"). Hand-authoring rooms rather than individual nodes keeps the five maps editable and the graph consistent.
- **Walk edges** are derived: nodes within 7.5 units whose segment keeps 0.6 units of clearance from every wall. Long hops that pass right next to another node are pruned so paths go node to node.
- **Sight edges** are derived with an exact raster traversal (every raster cell the segment touches must be open). The validator re-checks them with an independent 0.03-unit sampler.
- **Movement is on nodes.** A player is only visible, and can only shoot or be shot, while standing on a node. Anyone with a visible enemy stops at the node they reached. So every kill happens between two dots standing on two nodes joined by a sight edge, and the line the viewer flashes is that edge. Players mid-edge are not visible to anyone: edges are short (under 7.5 units, about 3 seconds of walking at most) so this simplification is rarely visible.
- **Duels** are resolved by time-to-kill: reaction time (aim), turn time (facing vs. game sense), shooting time (weapon tier, armour, aim), log-normal noise (consistency). Whoever's shot lands first wins; others can join, so trades and crossfires fall out naturally. Holding an angle, peeker's advantage, flashes, recon, traps, low HP and stun all change the times, nothing rolls a winner directly.
- **Utility** is placed with an error that grows steeply as the utility stat falls (0.35 + 7.5·((100-util)/100)^1.6 units). Low-tier smokes routinely miss the line they were meant to cut; high-tier smokes land. This is how "utility is used badly by everyone at the bottom" comes out of the sim rather than out of a tier modifier.
- **Decision tick is 0.2 s.** Movement and shot times are exact; only decisions (who has seen whom) are taken on the tick. Halved the cost of a round versus 0.1 s with no visible change.
- **Viewer time compression.** The viewer plays sim time through a piecewise-linear map: stretches with no contact, utility, plant or defuse run fast, everything within ~1 s of an action runs near real time. The map is scaled so each round takes 8 to 12 seconds at 1x.
- **Easing.** Each continuous movement ("leg", a run of edges with no stop) uses a trapezoid speed profile (0.3 s accel/decel). Peak speed is at most 1.5x the leg's average speed; the invariant tests allow exactly that.
- **Rank names.** The brief itself uses "Immortal 3", so the ranked ladder is Iron, Bronze, Silver, Gold, Platinum, Diamond, Ascendant, Immortal (1-3) and a top tier called **Apex** (not the real game's name for it).

## Simulation balance
- **Aim saturates.** Reaction time and accuracy follow an exponential in aim, so ten points of aim are worth a lot at the bottom (40 → 50) and little at the top (80 → 90). This is what makes raw aim decide low-tier rounds and other things decide top-tier ones. Measured by `scripts/ablate.ts`: +15 aim for a whole team wins ~75% of rounds at level 40, ~64% at 60, ~57% at 80.
- **Utility quality is a sigmoid centred on utility 62.** Below ~50 smokes are thin and short, flashes barely blind, walls are half walls; above ~75 they all work. The middle of the ladder is where this is learnt.
- **Utility pushes defenders off their angle.** A smoke or molly that lands on a holder makes them back off a node and lose their pre-aim; a flash turns them away. Attackers aim their utility at the spots defenders actually hold (teams know the common angles) and the entry waits for the flash, which is timed to pop as they step through.
- **Game sense** sets turn time (how fast you get your crosshair onto someone off-angle), a small reaction edge (crosshair placement), defensive position choice, trap spotting and turning away from flashes.
- **Comms** sets execute spacing (tradeability), flash timing, and how long a spotted or killing enemy stays revealed to teammates.
- **The shot-caller** reads where the defence is light before the go, decides rotations and their speed, adapts site choice to what has worked, and makes the buy calls.
- **Off nights cost more than good nights give.** A player's form for a match is drawn with a slight negative mean that grows with inconsistency, so an inconsistent player is worse on average across a long league.
- **Fatigue and absences.** A bo3 every week builds fatigue faster than a week of rest removes it; fatigue costs aim, sense, consistency and comms and raises the chance a player is ill or burnt out and misses a match. Teams with a bench rotate tired starters.
- **The market prices what wins.** Wages follow a market value that weights aim (2.6) and game sense (1.4) far above utility, comms, clutch and consistency (0.5 each), because that is what the sim rewards. Cheap-and-deep rosters exploit the underpriced stats.

## Bot matches use a fitted fast model
- Matches that do not involve the player are resolved by a fast model: a per-round logistic on the difference in team stats, with weights fitted per skill band (35, 45, …, 85) to the spatial sim by `scripts/fit-quick.ts` and stored in `src/engine/quickfit.json`. The same effective-stat adjustments (form, morale, fatigue, map practice) feed it. It is not a per-tier modifier: it is a regression of the real sim. The player's own matches always use the full spatial sim in the app.
- The balance bot can also use the fast model for the player's matches (`quickSim` flag) to run thousands of careers; a smaller sample runs with the full spatial sim for comparison (see BALANCE.md).

## Competitions
- **Ladder sub-divisions compressed.** Six divisions (Open, Intermediate, Advanced, Elite, Contender, Invite) with one group of six each, no sub-divisions. Promotion only by winning the playoff; the bottom team of the division above swaps down. Open's bottom team drops to an unranked pool from which new teams (yours, the rival's) enter.
- **Triple elimination** is implemented as "loss pools": each round pairs teams with the same number of losses, a team is out at three losses, and the event runs until one team is left. Drawn as columns with Upper / Middle / Lower lanes. Double elimination is the same with two lives.
- **Held matches hold the world.** While a key match waits (up to 12 h) for the player to watch it, the calendar does not roll over. Simpler than letting the bracket run around a gap, and it never lasts more than 12 hours.
- **Live calls re-simulate.** The round sim is deterministic per round seed, so a live call (timeout, pace, sub) is recorded for the next round and the whole match is re-simulated with the calls; every round already shown comes out identical.

## Late decisions (balance and verification)
- **"Played at the top of Elite"** is read as having played Elite ladder matches. Contender and Invite accept a team only if every starter has peaked Immortal 3 or has played in Elite. A team's own signings can therefore block its promotion, and the feed says so.
- **Held matches no longer freeze the world.** A playoff match waiting for the player only holds its own bracket; the rest of the world keeps moving. Found by the 8-hours-away test: with the old rule, eight hours away produced nothing while a semi-final waited.
- **Divisions are rebalanced to six at every split start.** Teams can drift between tiers (Invite winners waiting for Challengers, ineligible promotions). The weakest extras drop a division and gaps are filled from below; the player's team is never dropped by the rebalance.
- **Challengers splits are single round robins of bo3s (about 21 h).** The table also runs across the season. The bottom two swap with the most recent Invite winners at each split end. Winners who don't get a place must win Invite again.
- **Open qualifiers are 12 teams for 4 places** (Challengers top five plus the best non-partner teams). With 8 teams the best policy reached the circuit in about half of all careers.
- **Wages follow a market value weighted toward aim and game sense** (what the sim rewards). That is what lets cheap-and-deep and balanced rosters exist at the same budget as an aim stack.
- **Experienced free agents return to the market every week** (two per week, level 50–74). Without them, nobody above level 60 was ever available to sign and the ladder stalled at Contender.
- **The balance bot uses the fitted fast model for the player's own matches** so 8,000 careers fit in the night. A 100-career sample with the full spatial sim is reported alongside it.
- **The service worker matches cached files with `ignoreVary`.** Vite's preview server sends `Vary: Origin`, and module scripts carry an Origin header. Without this, the offline reload served the HTML but no scripts.
- **The fast model is calibrated against the full sim, not only against round outcomes.**
  - A first comparison on real mid-career fixtures showed the fast model about 9 points pessimistic for the player's team.
  - It now applies the same agent-proficiency cost (off-role agents) and the same chemistry (shared language, friendships, egos, time together) that the full sim applies.
  - It also has a star-concentration term, which fitted to about zero.
  - After this, predicted and full-sim win rates on the same fixtures agree within noise (56% vs 53% over 16 fixtures).
- **Circuit strength was set against full-sim careers.** The player's matches in the app always use the full sim, so the 40% circuit cap was checked against a full-sim sample. The fast-model run is used for the large-sample numbers.
  - The threshold is steep: bot circuit teams at level 84 let the star-chaser reach the circuit in about half of careers, at 87 in about a sixth.
  - 86 is the final value.

## Round 2

- **The map side fix (Part 3, item 1) was done first.** The style loop is measured on top of map balance. Tuning styles on maps where attack won 27% of rounds, and then moving the maps, would have broken the style numbers.
  - Only cover was changed; no rules differ per map.
  - Quarry: two boxes at the ramp heads break the sightline from site down into the open field.
  - Saltworks: a mid box, and one cover box on each site for the post-plant.
  - Bellhouse: one box on each site and one in each main.
  - Longreach: one box on each site, for defenders.
  - Kiln: unchanged.
  - Result at level 60, 2,000 rounds per map: Saltworks 50%, Kiln 53%, Longreach 52%, Bellhouse 49%, Quarry 55%.
  - At levels 45 and 75 every map is within 41–59%. Low-skill attack is a little weaker everywhere, because entries need aim.
  - `tests/map-sides.test.ts` checks 42–58% at level 60. The viewer invariant and variety tests still pass.

### Part 1: style triangle

- **A blend is played round by round.** Each round, each team draws its style for that round from its blend. A pure team always plays its style. An even blend plays each style a third of the time, which is why it sits near 50% against every pure style.
- **Execution quality (q, 0–1) per style is roster fit times playbook familiarity.** q scales every style behaviour (how often it rushes, how tight the sync is, how likely the stall molly is held). With q near 0 a team plays like a round 1 team. Nothing adds a flat bonus.
- **The loop comes from these sim mechanisms** (all in `round.ts`, tuning in `ST`):
  - **Structure beats Tempo.**
    - On defence, anchors keep a molly back. When a push is heard close to a door, they burn the path a few steps ahead of it.
    - A Tempo team does not wait for the fire: it runs through and takes about 55 damage.
    - Structure teams draft agents with mollies.
    - Before executing, Structure clears the forward spots that Tempo defenders push to.
  - **Tempo beats Reads.**
    - Rushes land before a Reads defence rotates: Reads waits for more information, then moves fast.
    - Tempo defenders vary their holding spots every round, so Reads cannot learn them.
    - Tempo defenders hold forward angles longer, which catches slow defaults.
  - **Reads beats Structure.**
    - A Reads caller who hears a group waiting at a stage throws utility onto it. A scripted execute that is hit has to reset its timing.
    - Reads counts the stall utility already burnt on each site and hits there.
    - Teams remember the spots where they met enemies this map. A Reads team pre-aims a spot it has seen at least two or three times. This only works after the first 12–26 seconds: reading takes time. Structure takes the same best spot every round, so it gets read most.
- **Two changes apply to every team, not only styled ones.**
  - Running through fire now hurts. Before, only standing players took molly damage.
  - A defender holding a forward angle gets the same hold bonus as one holding on site.
  - Map sides were rechecked after both: every map is still 48–55% attack at level 60.
- **Not tuned on one seed.** Results moved by about ±3 points between seeds at 500 maps. Tuning used four seeds of 800 maps per pairing (3,200 maps). The tests use 1,500 maps per prey pairing and 2,000 per mirror.
- **Tendency profiles and records.**
  - Each org has a playbook: blend, familiarity per style, a real tendency profile, and compact match records.
  - The profile holds site preference per map, favourite execute site, pace, pistol site, save rate and the lurker. The full sim plays from it: site lean, the lurker's behaviour, and the bots' pace and eco discipline.
  - Fast-model matches sample records from the same profile.
  - A record is one map: attack rounds per style, A hits, pistol site, eco rounds, and average time to first contact. Each record is about 110 bytes.
  - Each team keeps the maps of its last 10 matches, at most 24 records. Records live on the org, which `pruneWorld` never touches.
  - **Budget: all playbooks together under 160 KB.** After 25 days they measured 142 KB, in a world of about 1 MB.
- **Preparation reads records, never the profile.**
  - The old "study" percentage is gone.
  - What reaches the sim is the estimate from the records reviewed: site lean per map, pistol site and favourite execute site.
  - A confident pistol read stacks that site on the defensive pistol round. A confident favourite-site read keeps a molly back for that site.
  - Bots study the opponent's latest games in proportion to their analyst. Invite and above study about eight games.
- **Review ranges are 90% bands** (z = 1.64, a little tighter with an analyst).
  - Recent games weigh 0.82 per step back.
  - A map counts as at most four independent observations, because rounds within a map are not independent.
  - With this, the truth is inside the range more than 80% of the time after five games.
- **Profiles drift** after a new season's patch, after two or more starters change, and, for bots, after three recent losses to the same style. That last case moves the blend toward the style that beats it.
- **Familiarity.**
  - +0.015 per map played, +0.03 per scrim map, +0.06 to +0.08 per practice slot.
  - Fades by 0.003 a week.
  - Changing the blend costs familiarity on all three styles, in proportion to how far it moved.
  - A half-time adjustment runs the new calls at 85% execution.
- **Adaptation between maps.** Invite, Challengers and circuit bots move a third of their blend toward the counter of what they just faced, at 90% execution.
- **Prep slots.** Two per match day: practise, review (2–4 maps by analyst level), scrim or rest. Scrims are gated by reputation gap and relationship; the rival always refuses. "Hide our playbook" records generic calls for the opponent and keeps only a third of the familiarity gain.
- **Practice-vs-stage traits.** Scrim star: +7 aim in scrims, −6 on stage. Match-day player: the reverse.
- **Fast model.**
  - Style matchup and preparation are fitted terms in `quickfit.json`.
  - The matchup term is `Σ a_x b_y √(q_x q_y) · (±1)`.
  - Weights by skill band: style 0.15–0.48, preparation about 0.04.
  - At equal skill the fast model predicts 63.8% for every prey pairing, against 61.5–65.5% in the full sim.
- **Balance policies are style-aware.**
  - Each policy runs the book that suits how it recruits: aim plays Tempo, deep plays Structure, balanced plays Reads, and stars picks the style its roster fits best and counters a clear read of the opponent.
  - All policies review the next opponent and spend the remaining prep slots practising, or resting when tired.

### Part 2: rewarding ladder

- **Both finalists go up from Contender and Invite.** Lower divisions still send only the playoff winner. I tried also promoting both finalists from Elite: the climb was no faster within noise, so I kept to the brief. The switch is `TOP_TWO_FROM` in `game.ts`.
- **Challengers splits now run in step with the ladder.** They are 4 weeks long, with two matchdays a week. The bottom two swap with the waiting Invite promotions at every split end, so an Invite promotion waits at most one split (12 hours) instead of up to 21.
- **The promotion track says exactly what is needed.**
  - "Win k of your last n to be sure of the playoff" is computed from the table. k is the smallest number of wins after which no more than three other teams can still finish level or above.
  - During the playoff it reads "Win the semi-final to go up" (Contender and Invite) or "Win the semi-final and the final to go up".
  - It only reads the current division's competitions: an Invite team waiting for Challengers still plays Invite.
- **Always something to play.** When the team has nothing due in the next two hours, Home offers a quick cup: four teams within one tier, bo1, first match in ten minutes, small prizes. A scrim link sits next to it.
- **One unlock per division, the next one shown on the track.**
  - Open: playbook and prep slots.
  - Intermediate: scrims.
  - Advanced: hiring an analyst.
  - Elite: the half-time style call in live matches.
  - Contender: building the bootcamp.
  - Invite: one more sponsor slot.
  - Challengers: circuit qualifiers (already the rule).
  - Unlocks follow the highest division reached, so a relegation does not take them away.
- **Wins pay.**
  - The league pays a win bonus for league and circuit matches: $150 in Open, rising to $2,500 on the circuit, ×1.5 for a bo3.
  - From the third win in a row there is a streak bonus: +15% per extra win, capped at +50%.
  - Cups pay only their prizes. Paying win bonuses in quick cups made money explode about tenfold.
  - Sponsor offers were scaled to 40% of their old size. Together these put sponsors at about a third of income (BALANCE.md).
- **Losses teach.**
  - After a close loss to a stronger team, each starter gains 0.15–0.6 in their weakest of aim, game sense, utility and comms, up to their potential.
  - Close means the last map lost by 3 rounds or fewer, or a series that went the distance. Stronger means the opponent's fast-model power is at least a point higher.
  - The result screen shows each player's gain.
- **A promotion is an event.** The full-screen moment shows the badge, a count-up of the playoff prize and the new fans (40 × (division + 2)²), the new division's strongest two teams plus the rival if it is there, and the unlock. Playoff finals were already held for live viewing; brackets were already drawn as brackets.
- **Org tab:** trophy shelf, a career timeline (promotions, trophies and milestones), the 12 milestones with their small rewards (cash, fans, chemistry or familiarity), and the unlock list.

### Part 3: fixes

- **Toasts live in a 44 px strip at the top that pushes the whole app down while it shows.**
  - Every full-screen layer (overlay, sheet, moment) starts below the strip.
  - A floating toast always sits on something. A strip that moves the content cannot.
  - A new toast replaces the old one rather than stacking.
- **Trials are three off-the-books sessions.**
  - The trialist plays instead of the weakest non-user starter against a team within one tier.
  - Each session narrows every stat range to about half its width around the truth and shows a hidden trait three times in four.
  - A watching org can sign the player during the trial: a weekly chance that grows with the number of watchers and the player's potential.
  - At most two trials at a time.
  - Signing uses the real asking wage. A unit test caught that the old trial button offered the base wage, which good players refused.
- **3-of-5 rule.** The circuit points rule moved into an exported function (`applyThreeOfFive`) so it can be unit-tested. The behaviour is unchanged.
- **Live-call test.** The live viewer's state is exposed as a test hook (`__fs.live()`). The test compares every round already shown before and after each call.
- **Bot circuit teams are level 87 (was 86).** Round 2 makes careers richer and the climb faster. At 86 the star-chaser reached the circuit in 60% of full-sim careers, above the 40% cap. At 87: stars 16%, balanced 12%. This is the same one-level sensitivity round 1 found.
- **Utility worth half of aim: not met.** It would need a mechanism where utility wins rounds without a duel. Tuning flash and utility strength reached about a third of aim's value, and moved the style loop and map balance. Details in BALANCE.md.

## Round 3

### Part 1: feel, menus

- **Navigation is a stack with one root.** The root is the title screen on every cold start, then the main menu. Pages push on top.
  - The on-screen arrow, Android's hardware back (`@capacitor/app`) and the browser's back all call the same `app.back()`.
  - The browser case uses one guard history entry that is re-pushed after each back.
  - From the menu, back asks before leaving. On Android, Leave closes the app; on the web it returns to the title screen.
- **The old tab screens are pages now** (Squad, Scout, Compete, Org) with a title and a back arrow. The dashboard became the menu plus three pages (Next match, Ranked, Train) and News. The bottom tab bar is gone.
- **The page on top scrolls with the document.** The outgoing page is pinned over it for the 200 ms transition and takes no input. Full-page screenshots work, and input during a transition goes to the new page.
- **Every tap answers.**
  - A `pressed` class goes on at pointer-down, on anything tappable.
  - Then a sound and haptic tick.
  - Then the button shows a busy spinner while its handler runs.
  - Matches are simulated in a Web Worker (`src/ui/sim.worker.ts`): ranked, watching a team match, "Result only", and the re-simulation after a live call. Coming back after a long absence advances the world in chunks behind a progress bar.
- **Measured at 4x CPU slowdown:** all ten most-used actions respond in 7–15 ms (`e2e/feel.spec.ts`).
- **Bug found while building this:** "Result only" on the next-match card had no handler in round 2 and did nothing. It now plays the match in the worker and opens the result.
- **Motion uses transform and opacity only.**
  - Bars fill with `scaleX`, not width.
  - Numbers count from the value shown last time (money, fans, ratings, stats, points) and pop when they go up.
  - League rows slide to their new place.
  - Panels and rows stagger in only when a page is pushed, not on back.
- **Toasts.** The page slides down under the toast strip with a transform instead of jumping 44 px. Pages with a fixed bottom bar (live, scout report) keep the padding approach.
- **What the video review changed:**
  - The outgoing page's panels went blank before it slid away: re-inserting the old node restarted its entry animations. Old pages now drop their entry classes.
  - The menu re-staggered on every back. Stagger now runs on push only.
  - The toast jump was smoothed (above).
- **A pressed-state race:** a release scheduled by the previous tap could release the next pressed element. Releases now only affect the element they were scheduled for.
- **Tests:** `npm test` runs the fast suite (about 8 s here). `npm run test:slow` runs the full-sim style loop, map sides and the 2,000-round viewer invariants. `.github/workflows/ci.yml` runs both.

### Part 1b: focus, the match plan, unlocks
- **Focus replaces energy.** There is no recharge timer and nothing ever waits on it: ranked works at zero
  focus. Focus starts at 100, costs 8 per Autopilot game, 10 per game played live, 5 per pick-up game and 2
  per warm-up, and comes back at 0.7 a minute away (a full tank in about 2.5 hours). Below 70 it costs stats
  (aim, sense, consistency and clutch, up to 10 points at zero) and below 55 it can start a game tilted.
  Tools: a break (+14, then less each time in one session), drills (the first three in a session give +3
  each), a warm-up or the reaction drill (a better start), ending the session on a win (a better start next
  session). The only timers left are world events (matches, scout trips).
- **Drills are instant.** The 40-minute drill timer is gone. Each drill in one session is worth less than the
  last (1 / (1 + 0.45 n)), so drilling is not a stat faucet; a weekly focus stat drills 30% better.
- **The plan drives your dot, the sim decides.** Job, risk, priority, money and where all go into the round
  sim as behaviour (entry order, lurk group, anchor slot, peeking, spike carrier, saves, the clutch), not as a
  stat bonus. Measured in the full sim over 1000 paired games per option (`scripts/plan-impact.ts`): only safe
  risk shifts the win rate beyond noise (+3.7 points). It also grows aim less (no first duels), so it is a
  trade, not a free win. The fast model adds exactly those measured shifts (`PLAN_EDGE`); shifts under 0.05
  logit are treated as noise and set to zero.
- **Autopilot and Play it simulate the same match.** The plan, the seed and the lobby are the same, so the win
  chance is the same; tested. Play it costs more focus, takes about seven minutes, offers half-time plan
  changes and clutch cards, and grows the player 1.5x. Growth follows the plan's tally (first kills train aim,
  lurk picks train sense, landed utility trains utility and so on), scaled so an Autopilot game grows about as
  much as a ranked game did before plans.
- **Clutch cards** only appear when your own player is the last alive against two or more, at most two a map,
  for five seconds. The round is re-simulated with the choice; it is identical up to the clutch (same round
  seed) and different after it. With the setting off, the plan's risk decides (safe holds, aggressive fights).
- **Plan changes** only at half-time (from round 13) or between maps. The half-time sheet is the same rows as
  the plan page.
- **Lobby manner** changes who notices you: calling shots raises the contact chance and lets talkers add
  you, and teams invite callers more often; flaming lowers the chance, only strong fraggers add you, and
  teams invite you less. It also nudges the random five's chemistry (+1 calling, -1 flaming).
- **The continuous unlock track** replaces "everything at once". Every game, win, rank-up, drill, tryout,
  review, team match, promotion and trophy adds track points. Fifteen solo items open in the first 100
  points, the team stage opens Compete and Squad at once and the rest over time, the division unlocks stay
  at their promotions (one big reveal each), and a tail of card colours (solo), team colours and replay pin
  slots keeps something coming every 30 to 40 minutes of play. Each unlock gets a reveal with a "Show me"
  button; locked menu items and plan rows say what opens them. Saves from before the track keep everything
  they could already use.
- **The plan carries into the team stage**: your plan and clutch cards apply in team matches you are in, from
  the "Your plan in team play" unlock. Focus does not: team matches use fatigue.
- **Bot policies** for these choices live in `scripts/bot-solo.ts` (random, sensible, expert, each with
  Autopilot or Play it). Results are in PACING.md.

### Part 2: skill against style, utility, stars
- **Shrink gaps, keep levels.** The skill curve is flattened inside the match, not in the stats: base stats are
  pulled toward the server average before anything else. Player stats, growth, wages and the market are unchanged,
  and a team's absolute level still sets how well it plays (utility quality, aim curves). A flat factor of 0.45 hit
  +4 and +8 but left +15 at 75–89%; a factor that grows with the gap (0.33 + 0.036 x gap) hits all three bands on
  average. Applying the shrink to each player's gap made the curve too steep (every individual spread is large) and
  flattened roles, which cost Structure its edge over Tempo; so a team's gap and a player's gap to their team are
  shrunk separately (role gaps keep 0.75).
- **Utility mechanisms scale with quality, not with a bonus.** Each of the five is a behaviour in the round sim (a
  throw, a stopped plant, a stopped defuse, a broken sightline, an execute in or out of sync), and each is counted
  for the why line. The one with a direct duel effect is the synced execute (entrants react 0.12 s faster for five
  seconds; out of sync, 0.04 s slower). Pushing the strengths further (0.16 cover, longer mollies) did not raise
  utility's worth at level 55: it saturates at about 4 round points.
- **Tempo and sync.** Lowering how often a Tempo attack syncs lifted Structure over Tempo but dropped Tempo over
  Reads below 60%, so it is off (`UT.tempoSync` 0).
- **Stars:** a wage premium above market value 65 and a chemistry cost for a second and third star. With the role
  factor the stars roster still wins the top tier (81%), but not the middle (38%) or the bottom (26%).
- **Divisions about five apart.** Roster levels were re-spaced, and Circuit came down from 87 to 80. Read literally,
  "about five" would put Circuit near 70. I kept it higher because Circuit is the professional level the career
  builds toward.
- **Both finalists go up from every division.** Tried to keep the ladder near 6–9 days; it was not enough (14–21
  days). Recorded as not met, with the options, rather than tuned further this round.
- **The fast model gets a calibration factor.** Fitted on random rosters, its weights overstated a controlled gap
  by about 1.45 times. The 0.68 factor is measured, written into `quickfit.json` and rechecked by
  `scripts/fast-vs-full.ts`. The map noise (0.5) replaces the old 0.18 "form" term.

### Part 3: world and records
- **Rankings are an Elo rating**, updated by every played match in the world (more for big stages, bo3s and
  upsets). The places from last week are kept for the arrows. A rating needs nothing but results, so it costs
  almost no save space and every team has one.
- **The stats hub reads compact rows**, not stored matches: each of your maps leaves a 60-byte row (map, won, the
  opponent's main style, pistols, pistol conversions, eco and force rounds) and heatmap bins (a 12 x 12 grid per
  map of where your team kills and dies, taken from the round logs). So it survives the pruning of old matches.
- **The radar** shows your five's average stats now, 4 and 12 weeks ago (a snapshot each week).
- **Awards** at each season's end: team of the season (most wins), player and rookie of the season (form over the
  last matches), world number one. Bot players and teams win them too.
- **Records**: longest win streak, most wins in a season, highest world rating, your best match rating. A bot that
  beats one of your records takes it, and the feed says so.
- **Pins** copy the round out of the stored match, so the save budget never removes a pin.
- **Rivals, light**: head to head on the next-match page, a "former player" tag for anyone you released or sold,
  and +1.5 today's form for them against you (shown on the same line). The feed notes when they beat you.
- **Retention**: stored matches were 5.4 MB after 8 days, almost all round logs. Now the last 5 keep every log,
  the next 10 one key round a map, older ones the result screen's data only. A pre-existing bug surfaced: brackets
  of finished competitions pointed at pruned matches and broke the Compete page; the bracket now skips them.

## Perception round

### Part 0: left over from round 3
- **The ranked page** is a summary line, a two-column grid of option tiles and a fixed bar. Tiles beat rows here:
  eleven options as rows did not fit 360 x 640 under the bar, as tiles they do with room for one more. Attack and
  defence site share one tile. Only unlocked options show, plus one dim tile for the next one to open.
- **The first menu.** The list entry animation held its end frame (opacity 1), which made locked rows look open;
  on a paused webview it would hold its start frame (opacity 0) instead: the "blank screen". The animation now only
  sets its start frame during the delay, and a timer removes it either way. Open items come first, bright; locked
  items after, dim, each with its condition.
- **Player rankings** use the last 12 match ratings, weighed by the team's rating, plus a little for overall. Quick
  bot matches produce ratings too, so every contracted player with five matches is ranked.
- **Best shot-caller**: the caller of the team with the most wins in the season, weighed by their comms and sense.
- **Finals and milestones** (a grand final, your first team match, a won playoff semi-final) keep one key round a
  map in their own archive, capped at 12 rounds, so they never use pin slots.

### Part 1: reaction time
- **Reaction is generated from what aim used to imply** (the old duel curve, 140 + 550 e^(-aim/22) ms) plus talent
  noise (sd 11 ms, entry players 4 ms faster on average) and age. The average player at each level reacts as before,
  so average results do not move; the duel now reads reaction from the player, and aim only decides how fast and how
  well the shots land.
- **The skill-gap shrink applies to reaction too** (2 ms of reaction counts as one point of a stat gap), so a team's
  reaction edge flattens like its stat edges.
- **Today's reaction**: +0.35 ms per point of fatigue, +0.25 per point of tilt, -2 per point of confidence (a warm-up
  gives confidence), and +0.5 ms per point of focus under 70 for your own player.
- **Age**: young players sharpen toward a hidden floor (1.5 ms a year until 21); from 23 it slows 3 ms a year, from 26
  8 ms a year. Aim now declines at half the old rate and game sense grows a little faster.
- **The reaction test** is timed on pointer-down (the click path added a paint). Best of five; a false start does not
  count and two of them cap the bonus at 1. Under 230 ms gives a start bonus of 2, under 300 ms 1. Each test also takes
  0.3 ms off your player's reaction (less each time in a session, never past the floor).
- **Market value** adds 0.16 per ms faster than aim implies for entry players (duelists), 0.08 for others.
- **Scout reports** show reaction as a range that narrows with each look; the player page shows exact ms for your own
  players and a 40 ms band for others.
- Save version 5: old saves get reaction from aim and age on load.

### Parts 2 to 4: cones, positioning, sound (in the existing round sim)
- **Cones gate noticing, not sight.** `acquire()` keeps its sight test and adds the view test: a clear cone of
  +-50 degrees, a peripheral band to +-80 degrees that costs a notice delay (0.12 s, less with game sense), nothing
  behind. Turning is still the existing turn term in `ttk()`, now only ever for an enemy already noticed.
- **When a fight starts.** Movers stay untargetable on an edge (as before); they stop at a node when someone
  notices: they see an enemy in view, or a still enemy has them in view (caught). A player caught looking away
  turns toward the shooter after 0.15 s plus up to 0.3 s for low game sense, which is usually too late.
- **Where players look** is decided by the sim and logged as face events with a reason: corner checks on arrival
  (game sense picks the held spot first and keeps it in view longer), holders' glances at their second entry,
  turns to sounds and to teammates' calls, the flank watch after a rotation, and turning back to the angle.
  A glance adds to the view until its end time (`u`) without moving the facing.
- **Holders keep their angle.** Early versions turned holders toward every sound; sharp players then left their
  angles more and died from outside their view more often, the opposite of the brief. A holder now pre-aims the
  entry the sound is coming through, keeps the angle more the sharper they are, and only answers calls about
  their own site.
- **Positioning without a stat**: `spots.ts` marks every node's exposure, cover, common spots (holds, peeks, smoke
  spots) and off-angles. Common spots are pre-aimed when clearing; off-angles surprise; moving in the open is
  punished; crossfires are set up when the defence has the comms; one burst can take two players standing together.
- **Sound** has radii (run 14, dash 18, utility where it lands 16, plant and defuse 20, gunfire 34; walking none).
  A listener in range learns an area and a direction (error shrinks with game sense) and may turn; defenders
  feed what they hear into rotations (weighted by comms). The stall now needs the anchor to hear or see the push,
  the execute read needs the group to have been heard, and a fake works by being heard. A defence remembers fakes
  that pulled a rotation; Reads teams discount them hardest.
- **Logs**: footsteps ride on move events (`loud`), other sounds are logged, hearing is logged with the real
  source, glances are logged only when they look outside the movement cone. Stored matches grew; the save keeps
  full logs for the last 4 matches (was 5) and the budget is 2.8 MB for stored matches, 4 MB for the save.
- **Movement** is one new plan choice (team pace, run, mixed, quiet), unlocked on the track at 25 points.

### Part 5: viewer
- **Cones** are drawn from the timeline's `viewAt`, which uses the same facing, glance and half-angles as the sim
  (`VIS`). The setting offers off, on tap (default), mine and all. Tapping a dot opens once "Vision cones" is on the
  track. A cone also flashes by itself, in coral, for a kill that began outside the victim's view.
- **Glances end in the log.** A glance is only set when it looks outside the clear cone (so every glance is
  logged), and turning or moving on ends it with an end marker. The viewer takes the latest glance that has started.
  Without this the sim could use an unlogged glance and the invariant test caught it.
- **Rings** by default only for sounds that changed something: a sound an enemy turned to (from the heard events,
  which carry the real source), a fake whose utility was followed by a rotation to that site, the plant and the
  defuse. The "All" setting draws every sound, footsteps included.
- **Noticed markers**: a small tick over a player who turned to a sound or a call, coral when caught from behind.
- **Team view** (on the track at 44 points): enemies show only while a teammate has a clear line and them in view;
  a faded ghost marks where they were last seen (up to 8 seconds back); rings show only if a teammate was in range.
  It works in live matches and replays; the switch is the eye button in the speed row.
- **Invariants added** (2,000 rounds a map in the slow suite): no aim at an enemy outside the shooter's view; no
  hearing outside a sound's radius; every drawn facing matches the sim's face events and every ring has its sound
  in the log; the team view never shows an enemy nobody on the team sees.

### Part 6: balance
- **Why the style loop broke.** With cones and sound, all three edges fell toward 50%: Structure > Tempo 53%,
  Tempo > Reads 51%, Reads > Structure 64%. A 3×3 attack matrix showed the cause: cones cost Tempo's attack 10 to 15
  points against every defence, Structure's about 7 and Reads' about 3. Corner checks and peripheral noticing favour
  a slow, careful clear, and Tempo had nothing perceptual on its side. No single cone or sound parameter moved the
  loop by more than the noise.
- **The fixes are mechanisms tied to the stated reasons, not modifiers.**
  - *A pack shares sight* (`VIS.pack`, 16 units). An enemy in the view of a teammate right beside you is called
    at once (0.15 s, then you turn and pay the turn in the duel). This holds for both sides. Tempo's rush moves as
    one pack most often, so it gains the most. That is the "numbers through one door" half of "Tempo is loud and
    fast".
  - *A Structure clear is drilled* (`ST.sDrill`). On a rehearsed execute every common spot on the script is
    pre-aimed, by playbook rather than game sense (scaled by execution quality). This is the cone version of
    "Structure clears the forward spots Tempo defenders push to".
  - *Reads reads a scripted entry* (`ST.rKnowExec`). Structure walks the same path each round, so a Reads defence
    pre-aims the entry spots it has met before, the same rule Reads already used for holds.
  - *Corner checks use memory, not truth.* A mover used to check the spot an enemy actually stood on (with a
    chance). Now it checks the spot this team met enemies at before, so a team that varies its spots (Tempo) is
    checked less well than one that always holds the same spot (Structure). This removes a hidden knowledge leak.
  - *Turning to a shot is quicker* (`VIS.turnShot` 0.15 → 0.05 s plus up to 0.1 s by sense). The duel that follows
    still pays the full turn and reaction. Out-of-cone kills had become a coin flip that diluted every style edge.
  - *Reads' known-spot pre-aim* `ST.rKnow` 0.6 → 0.9, because cones make an unknown angle cost more.
- **Rejected** after 1,000 to 1,500 maps each (all within noise or worse): sound call lag, less threat from run
  sounds, Reads rotating slower, more Tempo rushes, tighter Tempo spacing, longer Tempo peeks, an off-angle choice for
  Tempo holders (the maps have almost no off-angles next to holds), checking the standard spot first, and attack-only
  pack sight.
- **Preparation through perception** (`PREP`). A reviewed opponent's usual hold spots go into a separate memory
  (`prepSpots`, which does not decay). How regular those spots are comes from the opponent's public style:
  - Structure holds its best spot about every round.
  - Tempo varies its spots.
  - The review's confidence scales all of it.
  
  A spot on the tape is pre-aimed from the first second by any style, and movers check it first. On defence, the
  crossfire on their favourite site is rehearsed: it is set up whatever the team's comms. Synced utility cannot undo
  a pre-aimed angle. Prep row: 48.6% with these effects off, 53.9% with them on (2,000 maps).
- **Skill curve shape** `SKILL` gap 0.33 → 0.29, curve 0.036 → 0.05. Perception made skill gaps count for more in
  the middle (sense now drives noticing, glances, calls and corner choice). A flatter, more convex curve keeps +4
  near its band and +15 at or above 88% for all three matchups.
- **Fast model.** Reaction joins `teamFeatures()` and the fit as its own feature, in stat-point units
  (2 ms ≈ 1 point, the sim's compression). Refit on 1,500 maps a band (`scripts/fit-quick.ts`). The fitted style
  and prep weights swing from band to band (−0.08 to +0.24 for style), as they did before. So both are now one
  value across bands, chosen so that the fast model matches the full sim: style 0.14 gives a 59.6% loop, and prep
  0.10 gives about 54%. Stat calibration 0.68 → 0.72.
- **Ladder pace** (Part 0, item 3). The skill curve was not steepened. Instead:
  - Splits are 9 hours instead of 12, with three matchdays a week.
  - Open, Intermediate and Advanced play 3 of the 5 round-robin matchdays.
  - The team that tops the regular season goes up even if its playoff went wrong (on top of both finalists).
  - Challengers splits run in step: 3 weeks, three matchdays a week.
- **The next ranked lobby is drawn ahead** (`nextLobby`) and shown on the ranked page: its average rank, how the
  enemy five aim against you, and your recent record on the chosen map. What it shows is what you get.
- **Risk now depends on the lobby, in the direction the sim gives.** First, risk now moves you in the entry order:
  aggressive takes the opening duel, safe goes in behind and trades. Then 800 paired games at each lobby strength:
  - Safe: +0.23 logit against a lobby 150 RR weaker, +0.17 against an even lobby, +0.07 against one 150 RR
    stronger.
  - Aggressive: −0.07, −0.08 and +0.09 against the same three lobbies.
  
  So holding angles pays most against weaker aimers (they die peeking you). Against a much stronger lobby, taking
  the first duel is worth as much, because the first shot is how you beat a better aimer. This is the reverse of
  the prompt's example ("aggressive against worse aimers"), and it is kept because it is what the sim does and it
  makes sense. The risk sheet says it in words. `riskEdge()` carries it into the fast path.
- **Lurking against fast rotators was not built as a lobby read.** A lurk measured −1.1, −1.3 and 0.0 points
  against weaker, even and stronger lobbies, and the lobby has no reliable rotation tell yet. The lobby line shows
  rank, aim and map record only.
- **Bot policies.** Sensible reads the lobby line: aggressive when "they aim better than you", otherwise safe.
  Expert takes the best measured edge for the lobby.
- **Rebase: hold bonus 0.06 → 0.02 s.** Cones now model holding an angle (the holder faces the door, and the mover
  notices late in the peripheral band). The old flat bonus counted it twice: attack at level 60 had fallen to about
  45%, Saltworks to 36%. Safe risk used 0.6 of the hold bonus; it now has its own constant (0.036 s, unchanged), so
  the measured plan edges stand.
- **Final style settings.** Pack sight 16 → 22 units. Tempo defenders vary their spots more (`tVary` 1 → 1.6) and
  take the forward peek more (`tPeek` 0.3 → 0.45), the two Tempo-against-Reads reasons in the design. Result over
  1,000 maps: 59.0 / 56.4 / 61.9. The slow-suite loop test (60–66% at 1,500 maps) is expected to fail for Tempo > Reads,
  and it is left as it is: it should not pass until the loop does.
- **Preparation** tuned to 4 points after the rebase: tape spots pre-aimed at 0.6 of a reveal, the rehearsed
  crossfire with half certainty.
- **Fast against smart**: the check is reported with its sizes (25 ms, 15 sense), because the shape depends on
  them. Reaction is worth more where kills are quick, so speed gains value with tier. The intended "wins low, loses
  high" does not come out of the sim.
- **Out-of-cone share rises with tier** (20% → 24%) and none of the probes flattened it. Reported, not forced.
- **The loop, second pass (after the playbook-round prompt asked for a green base).** The slow suite failed
  Tempo > Reads (54%). A 3×3 attack matrix by opening showed every Tempo opening losing 12–16 points to cones.
  Attack-wide levers lifted both sides equally, and Tempo's timing knobs (rush rate, execute time, spacing, go wait,
  a flash on the run) did nothing. What moved it:
  - *Tempo's entries are drilled* (`ST.tDrill` 1.3). Tempo hits the same few doors over and over, so its rush and
    execute pre-aim the common angles there, like Structure's scripted clear. Tempo > Reads 57 → 62.
  - *Structure's stall burns harder and longer* (`sBurn` 55 → 90, `sDur` 9 → 13 s). This is Structure's stated
    answer to Tempo, and it restored Structure > Tempo, which the Tempo drill had cut.
  - *Peeker's advantage is a parameter* (`T.peekAdv`, 35 ms; was a fixed 40). It favours lurks and slow defaults, so
    it trades Reads > Structure against Saltworks' attack rate. 35 ms keeps Saltworks at 43.5%.
  
  Final: 61.4 / 60.9 / 64.7 at 1,000 maps, and the slow suite passes 24 of 24.
- **Rejected in the second pass** (1,200–1,500 maps each, within noise): a bigger pack (30), Reads waiting for more
  than footsteps, more Reads fakes and lurks, turning onto the door as an execute enters, quieter runs, and cover
  inside the Saltworks sites.
- **Playwright flow tests**: the career test's solo climb may take up to 220 games (was 150) and the promotion test
  up to 600 steps (was 400). Both seed the career from the clock, and they check the flow, not the pace.
- **Naming**: the playbook prompt calls itself round 4, so the perception round is "the perception round" in every
  document, between rounds 3 and 4.

## Round 4: match depth and the playbook

### Part 0: closing the perception round
- The perception round was finished first. The slow suite failed (Tempo > Reads 54%), and it was fixed before any
  round 4 work (see the perception round's Part 6, second pass). Two Playwright flow tests got wider loop bounds,
  and the career test now checks the feed's sequence number instead of its capped length.

### Part 1: the playbook
- **A play is a fixed version of the sim's own opening or defensive setup** (`plays.ts`). An attack play fixes the
  opening (`rush:`, `exec:`, `split:`, `fake:`, `default:`), the movement, and whether there is a lurker. A defence
  play fixes the setup (`2-1-2`, `3-0-2`, ...), and whether it pushes forward, sets a crossfire or keeps a molly
  back. Nothing touches a duel directly. A play is beaten by where people end up standing and looking.
- **Built from each map's own lanes.** Rush, execute, pistol and anti-save are made per lane; split, fake, slow
  default and lurk per site; the defence plays per site or for the whole map. That gives 14–22 attack plays and
  11 defence plays a map. The names come from the map's rooms (for example "A Long Door execute").
- **Every play declares** its needs, style, loudness, speed and its weakness in one sentence. The answer table
  (`answerFor`) follows those sentences. The balance check measures whether the weaknesses are real.
- **Starter book**: four plays a side on every map, one of them a pistol play, at 45% familiarity. The active set
  grows to 5, 6 and 7 through the track (`book5`, `book6`, `book7`; the Playbook page itself opens with the
  existing Open-division "Playbook and prep" unlock).
- **Selection per round** (`pickPlay`):
  - pistol plays only on pistol rounds;
  - anti-save plays only when the other side saves;
  - then weighted by familiarity, the team's style, what has worked on this map (`stratScore['play:id']`), not
    repeating the last play (good callers vary), and, on defence, the read (stack or crossfire their favourite
    site) and a prepared answer.
- **Familiarity in the sim** (`PLAYK`). A barely known play has:
  - utility up to 5 times more out of step;
  - attackers leaving up to 2 s late, arriving up to 3 s late (defenders 4 s), and strung out;
  - no drilled angles. A well-known play's entries pre-aim the common angles on its route (drill 0.8).
  
  Measured on Kiln (600 rounds each): a play at 5% familiarity against the same play at 100% gives execute 33.5%
  against 40.3% attack and the plant 8 s later; rush 33.7% against 37.7%; split 37.5% against 44.8%.
- **Familiarity grows** by 1.2 points a round run (less as it nears 100) and with practice slots (4 points to
  every active play). It fades 1 point a week for plays not run that week, never below 10.
- **New plays**: your coach (up to 14% a week at skill 100), your analyst (9%), two on every promotion, and
  copying from an opponent's tape (reviews and scrims) at 15% familiarity.
- **Bot books cost nothing in the save.** They are derived from the team's style blend and familiarity and its
  tier (4 to 7 active), from a seed with a version. The version moves 2% a week, and whenever the team changes
  its style.
- **Records**: each match record carries the plays run, two characters a play. The playbook part of the save is
  then 175 KB on the 12-day test world, so its sub-budget rises from 160 KB to 200 KB (the whole-save budget is
  unchanged and still met).
- **Reviews** show the plays a team runs as ranges (Wilson interval, narrower with a better analyst). From the
  opponent page you can copy a play, or set an answer for a map; the answer uses a prep slot, as part of the
  existing preparation budget.
- **A play's detail** runs one round of it in the round sim (`playdemo.ts`) against the standard defence, or an
  execute on its site for a defence play. The viewer draws that round with its own renderer. Up to eight seeds are
  tried for a round the play wins.

### Part 2: map pool and veto
- **Map strength is derived** (`mapStrength`). Depth is how many plays the team runs on the map (both sides, up to
  four count fully) times how well it knows them. Experience is how many of its recent recorded maps were played
  there (6 is full). Total = 0.65 depth + 0.35 experience. `Org.mapPrefs` is no longer read; old saves keep the
  field.
- **What map strength does in the sim:**
  - Depth acts through the plays themselves (familiarity, Part 1).
  - Experience seeds the team's spot memory with the map's three usual holds per site. Movers then check those
    corners first; the memory fades over rounds as the real opponent's spots take over.
  - The old flat bonus from map practice (utility up to ±8, game sense up to ±5) is removed as a hidden modifier.
- **Two new maps**, built from the same room-and-box format: Ferrygate (long rotations, a plaza mid, a long B lane
  by the water) and Cinderyard (an open yard mid between two long mains). Both pass the map validator, the
  viewer invariants and spawn exposure. At level 60, 1,500 rounds each: Ferrygate 51.3% attack, Cinderyard 47.2%.
  - Ferrygate's first two layouts failed: one made the spawns see each other; in another the mains were too wide
    to count as doors, so the tactics layer saw one lane per site and attack won 32%.
  - After the fix, attack won 60–63% with an 81% post-plant win; removing two post-plant boxes balanced it.
- **The pool rotates**: five of the seven maps are in play.
  - In week 48 the change is announced in the news: one map leaves (not one that entered within 40 weeks), one
    arrives (a never-used map first, else the one out longest).
  - The change applies at the start of the next season.
  - A new map starts thin for everyone: your plays there start at 15% familiarity. A bot's start at 30% and
    reach full over 24 weeks (top tiers) or 40 weeks (others).
- **Interactive veto**: one tap per ban or pick, and the opponent answers at once with the same rule bots use
  (`vetoChoice`, now shared with `veto`). Each map row shows your depth and recent games there, and theirs as
  far as you know (recent games played; plays seen on tape if you reviewed them). "Use my standing orders"
  clears it.

### Part 3: online against stage
- **Online texture.**
  - A technical pause before a round: 1.2% of rounds online. It halves both teams' tilt and confidence.
  - A bad connection: 7% of matches in Open, 5% in Intermediate, 3% in Advanced, per team. One player plays the
    match 14 ms slower.
  - Stage matches have neither.
- **Composure on stage** comes from stage experience (`stageMaps`; 20 maps on stage is full) instead of total
  matches, so a first time on stage is a real test. Your team's first stage match is a moment of its own, naming
  the players for whom it is their first stage.
- **Presentation**, cheap to draw: a gold stage frame, the event and round in a bar, and a 28-bar crowd strip that
  jumps on big rounds (a won clutch, an eco win, four or more kills by the winning team, a map point). Reduced
  motion shows it without the animation. The Next match panel says "on stage" or "online".

### Part 4: brackets and the last chance
- **Last Chance Qualifier** in week 37, online, double elimination, bo3, 8 teams: those ranked 7th to 14th on
  circuit points. Two qualify for Champions, which now takes the top six by points directly plus those two.
  Prize pool 30,000; no points.
- **Lower-bracket runs cost** through the existing schedule: elimination rounds come every half week, so a team
  that drops down plays more maps in the same days and carries more fatigue into the final.
- **Bracket screen**: your path in one line (lane, round, result), your matches outlined, and your next opponent's
  tag opens their page.

### Part 5: rest, load and the sixth player
- **Lineup screen** before each of your matches:
  - each starter's fatigue and what playing tired costs, in the sim's own numbers (aim, consistency, ms);
  - Rest, per starter;
  - per pool map, an optional map specialist from the bench, in for a starter.
  
  Without a lineup, the standing order rotates tired starters, as for Autopilot matches. Swapping between maps of
  a series costs nothing.
- **Burnout** (`load.ts`):
  - It builds when weekly fatigue is above 48 (0.4 a point) and falls 7 a week otherwise. A psychologist of
    skill 100 slows it by 40%.
  - At 60, form slips and growth stops; at 72, the player asks for a break.
  - At 92, they are out for 3–5 weeks.
- **Wrist strain** comes only from fatigue above 62 (0.55 a point) and falls 9 a week otherwise. At 40 there are
  warning signs in the news; at 78, an injury of 3–6 weeks. Injured players miss matches; the bench or a
  stand-in covers.
- **Stand-ins and new signings** (joined under two weeks ago) know none of the plays. Each one in the five takes
  12% off every play's familiarity for the match.
- **Morale**: a specialist who wins the map they came in for gains 14 morale (3 if the map is lost). The existing
  weekly bench penalty stays.

### Part 6: bootcamps and travel (cut)
- Cut, as the prompt allows when time is short. The bootcamp facility and the division unlock named "bootcamp" are
  unchanged. Travel and arriving early are not built.

### Part 7: balance
- **The loop, third pass: seven maps.** With Ferrygate and Cinderyard in `MAP_IDS`, the slow loop test rotates
  through seven maps. It failed: Structure > Tempo 56.9%, Reads > Structure 59.5%.
  - Part 1a also added a random draw that happened even without a play. That reshuffles every round's dice, and
    it moved the fixed-seed 1,000-map row from 61.4 to 58.6, which is noise (under two standard errors). The draw
    is now guarded, and book-less rounds use the same dice as before.
  - The real finding is that the edges were never far above 60. Measured over seven maps at 1,500 maps:
    57.5 / 59.7 / 59.6.
  - Retuned only the stated mechanisms:
    - Structure's stall answers a heard push faster, from further out (`sStallReact` 0.5 → 0.2 s, `sStallFar`
      18 → 24): "anchors burn the path when a push is heard";
    - Tempo's drilled entries `tDrill` 1.3 → 1.5;
    - Reads' known-spot pre-aim `rKnow` 0.9 → 0.95.
  - Result over seven maps, 1,500 maps a row: 63.3 / 61.2 / 61.4.
  - Rejected: a harder, longer burn (it moves Structure > Tempo the wrong way once Tempo's drill is up).
- **Reads' recon goes out early** (6–12 s with a well-known book, against 12–30 s for everyone else). Reads plays for
  information. Tempo's defenders now peek forward more, so they had overtaken Reads on the viewer metric "utility
  before first contact on defence" (1.49 against 1.48). Loop after: 63.3 / 62.1 / 63.3.
- **Reads' known-spot pre-aim** `rKnow` 0.95 → 1.05. The slow test's seed put Reads > Structure at 59.4% while
  1,500 other maps gave 63.3%: the true edge was near 61, too close to the floor. Final over seven maps: 63.3 / 62.2 /
  63.5.
- **The slow blend test runs 1,000 maps a row instead of 400.** At 400 one standard error is 2.5 points. The fixed
  seed gave 57.3% for an even blend against Reads, while 1,500 maps give 49.5%. The band (45–55) is unchanged.

## Round 5: in-game days, updates that keep the save, systems that decide matches

### Part 1: the whole game runs on in-game days
Nothing in the game reads the real clock any more. The world's clock (`w.now`) is game time, and it moves only when
the player sleeps (or, in tests, through `devAdvance`). A static test fails if `Date.now(` or `new Date()` appears
in `src/engine`, `src/ui` or `src/main.ts`, or `performance.now` in the engine. A Playwright test moves the
browser's clock a week forward with the app closed and checks that the week, day, clock and news are unchanged.

**Real-time rules removed** (each listed in the prompt):
- **Focus recovery per real minute, and the 45-minute session gap.** Focus is per day now. You wake with it; how full
  it is depends on how you went to bed (below). It comes back only by sleeping. A break still gives a little back
  (6, 4, 2, 1, then nothing in one day); a warm-up costs 1.
- **Matches at real hours, and finals held for 12 hours.** Matches sit on game days. A match of yours waits until you
  play it (`holdKeyMatchMs: Infinity`), by Autopilot or Play it. Sleep is refused while one is waiting today; the
  Sleep button then offers "Autopilot, then sleep".
- **Scouts returning after real hours.** A trip takes 4 days, a second look 3 (a skilled scout is a little quicker).
- **"A quick cup after 2 idle hours".** Now 2 game days with nothing of yours on the calendar.
- **The catch-up simulation on open, and "While you were away".** Opening the app shows the world as it was left. The
  catching-up overlay and the away screen are gone. The news has an "Overnight" section (what happened while you
  slept) and "This week".
- **Real-time countdowns** ("in 30m", "back in 3h 20m") became day wording: "today", "tomorrow", "in 3 days".
- `SystemClock` is gone. A new career seeds from `crypto.getRandomValues`, not from the time.

**The day.**
- A day is a seventh of a game week (`DAY_MS`). A season is 56 weeks, which is 392 days and one year of age.
- Each morning (`dayTick`):
  - focus is set by how you slept;
  - the day's counters reset;
  - form cools: the player's by 8%, the team's by 4%;
  - money moves: the solo stage pays a living cost of $25 a day from $3,000 of savings, and in the team stage wages,
    staff and facilities are charged daily;
  - rivals move on the ranked ladder (bots within 450 RR of you drift toward their level).
- League tables, deadlines and offers move with the calendar, as they already did with weeks.
- The menu's top strip shows:
  - age with days, and the season day ("Age 17, day 42 · season 1, day 43 of 392");
  - up to three agenda items;
  - focus and "about N games left";
  - "To next match" and "Sleep".
- Sleep shows an overnight screen: how you slept, what moved (ladder places, table places, money), the news and today.
- "To next match" sleeps up to 30 nights. It stops early on:
  - a match today;
  - a drama card;
  - a tryout offer;
  - a scout report;
  - an injury or burnout;
  - an unseen moment;
  - a deadline.

**Focus per day and the tired spiral.**
- Ranked and drill costs: 3.75 each (4.25 for a game you play yourself). That gives 8 games at full strength above
  the tired line (70).
- A day of drills costs the same focus and grows clearly more (the drill table below). A day given to training, with
  no ranked game yet, gets 15% more from each block.
- Below the line, the plan screen's go-bar shows the cost ("Tired: aim −7, consistency −9, 45% chance to start
  tilted") with a Sleep button next to it. The result screen's first why line is the tiredness or the tilt.
- The rank pull toward the player's level scales with the gap: `gap/30 + (|gap| − 80)/8` past 80 RR, capped at 40 a
  game. 300 RR under your level, about 10 decent games bring you back within 80.
- The rank screen says which way you are drifting ("You are playing above this rank"). My player says "Rank follows
  results, and results follow all six stats, not aim alone".

**Sleep quality.**
- Going to bed at 40 focus or more gives a full morning.
- Below that, each point under 40 costs 0.6 of the next morning's focus. A day ended at 0 wakes at 76.

**The practice curve, and tired reps teach less.** This was found by the rest-policy bot.
- With focus per day, a player could queue every day. A month of solo queue grew the player by +34 to +54 overall,
  and the grinder dominated.
- Two stated mechanisms fix it:
  - **Practice curve.** Each rep (a ranked game or a drill block) teaches `(60 / (60 + reps))^1.5` as much as the
    first. Practice alone can add about 20 overall over a career; the rest is age and potential, weekly as before.
  - **Tired reps teach less.** Below the tired line a rep's lesson shrinks with focus, to 30% at zero. The drill toast
    says "tired, so less sticks".
- Both are visible: the gains on the result and drill screens are the actual numbers.
- An old save's rep count starts at its ranked games played.

**Rest policies** (30 days of solo queue, 12 careers each, `scripts/rest-policies.ts`, slow test
`tests/slow/rest-policies.test.ts`):

| policy | games a day | wakes with | final RR | level RR | days >150 RR under level |
|---|---|---|---|---|---|
| cautious (stops at 82) | 4.9 | 100 | 1401 | 1332 | 0% |
| balanced (stops at the line) | 7.9 | 100 | 1451 | 1385 | 0% |
| grinder (stops at 30) | 15.5 | 96 | 1437 | 1396 | 0% |
| keeps queueing (20 a day) | 20.0 | 77 | 1228 | 1290 | 3% (longest run 1 day) |

At 90 days: 1587 / 1602 / 1508 / 1285. None of the first three dominates. Keeps-queueing ends 220–320 RR below
rested, but it is never more than 150 RR below its own level for long: the pull brings it back.

**Durations in days** (the full table is in PACING.md):
- scout trip: 4 days;
- second look: 3 days;
- a trial: its sessions, which are played and not timed;
- quick-cup idle wait: 2 days;
- a drill's "still at the range" for drama cards: the rest of the day.

Contract talks, injuries and burnout breaks were already counted in game weeks; they now show in days.

**Save version 7.**
- The world keeps its clock, and gets its day index.
- Focus starts full; the solo stage gets its savings; the day's counters reset.
- A scout trip ends within 4 days.
- The rep count starts at ranked games played.
- Matches that were waiting stay waiting.
- Tested from a v6 save.

### Part 2: updates install over the old version and keep the save
- **One fixed signing key.**
  - `android/app/five-stack.keystore` (PKCS12, RSA 2048, valid 20,000 days) is committed, with its passwords in
    `android/app/build.gradle`.
  - **This is a personal game that is never published to any store.** The key exists only so that every build,
    from any machine or CI run, carries the same certificate and installs over the last one. The comment in
    `build.gradle` says so. It must not be reused.
  - Debug and release builds both sign with it.
- **`versionCode` is the CI run number** (`GITHUB_RUN_NUMBER`, 1 locally), and `versionName` is `0.5.<run>`.
- The title screen and Settings show "Version 0.5.<run> · <commit>". The values are set at build time from
  `APP_BUILD` and `APP_COMMIT`, falling back to `local` and the git commit.
- **CI checks the certificate.**
  - After the build, `apksigner verify --print-certs` reads the APK's certificate digest. It must match
    `android/app/signing-cert.sha256` and the previous successful run's APK; the job fails if not.
  - The artifact is now named `five-stack-apk`. A previous run built before the fixed key has no such artifact, so
    the first build checks the fingerprint only.
- **The first install of this build needs one uninstall.** Earlier APKs were signed with each CI machine's own debug
  key. After that, every update installs over the last and keeps the save.
- **Export and Import are in Settings** (and still in the org page and on the new-career page).
  - On Android, Export writes the file to the app's cache and opens the share sheet (`@capacitor/filesystem`,
    `@capacitor/share`), because a download link does nothing in the WebView.
  - After an update that changed the save version, the title screen says so once ("moved your save from version 6
    to 7"), and points to Settings.

### Part 3b: the skill curve by rank
- **Measured, not tuned.** `scripts/rank-curve.ts` gives +10 in each stat to a whole team in a lobby at each rank's
  level (600 maps a cell).
  - The whole team, not one player: one player's +10 is a fifth of the effect and lost in noise at an affordable
    sample size.
  - The curve already has the asked shape (BALANCE.md), so the sim was not changed for it.
- **The rank-dependent level** (`src/engine/level.ts`):
  - A player's level is the fixed point of their stats weighted the way the lobby at that level weighs them. The
    weights are the measured table, smoothed 1-2-1 across neighbouring ranks.
  - Reaction is read as the aim it would come with.
  - `belongRr` now uses it, for the rank pull and for the ladder's overnight drift. `marketValue` is the level, so
    wages and scouting value follow the same curve.
  - The old role-based reaction premium in value is gone: reaction is priced by what it is worth at the player's
    level, the same for every role. The perception test was updated to say so.
- **"What wins at your rank"** on My player:
  - a line about where the curve bends;
  - the share of aim and reaction at your rank, and the rank your stats play at;
  - the per-stat bars, behind "Each stat".
- **Drills open on the track by peak rank**, as their stat starts to matter:
  - the aim trainer and VOD review (game sense) from the start;
  - routine (consistency) at Silver;
  - lineups (utility) at Gold;
  - retake drills (clutch) at Platinum;
  - calling practice (comms) at Diamond.

  A locked drill says where it opens. The bots' drill choice respects the locks.

### Part 3: systems that decide matches
- **Repetition is readable** (`REP`). Defenders count each attack play run at them this map. Against a play seen k
  times, they pre-aim its entry with strength `k/(k+2)` times `(caller/62)²`, between 0.3 and 1.6. The second factor
  is what makes depth pay more at the top: better callers read sooner.
- **The rush call** (`RUSH`): three attackers heard running at one site within 4 s, before 30 s. The defence rotates
  there (threat +5, more with comms) and its holders pre-aim the main.
  - A stronger version (threat 8, full pre-aim) pushed every defence setup over 60% in the plays field.
  - **The call is built but switched off** (`RUSH.on = 0`). Even the gentle version broke the slow style loop,
    because it answers exactly what Tempo does: Tempo > Reads 58.2% (needs 60), +8 Tempo into Structure 55.7%
    (needs 58), Saltworks attack 41.9%, preparation 56.2%.
  - The loop is a hard constraint, so the call waits for a pass that retunes Tempo with it.
- **Familiarity bites** (`PLAYK`): staging up to 4 s late for an unknown play (was 2), and the drilled-execute
  pre-aim at 1.4 (was 0.8).
  - Extending the drill to every attack play was tried; it lifted the long-main rushes further, and was rolled back.
- **Fatigue in days.** The fatigue model was weekly. With a calendar of days, a lower-bracket run left a team at
  +24 fatigue going into the final, and it won 21% of finals.
  - Fatigue now recovers each night: a seventh of the weekly 11, plus half of what sits above 25. The first 20
    points cost nothing (match rhythm).
  - Event grand finals (not ladder playoffs, where both finalists go up anyway) come a day later: the rest day.
  - The lower-bracket finalist now wins 40%. A rested five against the same five at fatigue 70 still wins 83–89%.
- **Not met, and why** (BALANCE.md):
  - the play spread (the defence reads moved the whole field toward the defence);
  - the copy check (the spread between plays is larger than familiarity);
  - quiet movement;
  - the cone share by tier;
  - fast-and-raw at the bottom.

  None of these was forced with a multiplier.

### Part 4: screens
- **Playbook:**
  - the active set;
  - "Next you can add" (at most five known plays, best known first);
  - everything else behind one "All plays" row, grouped by type (executes, rushes, splits, stacks…).
- **Veto:** every map is a card in a two-column grid. Open cards can be pressed; banned cards are struck through in
  coral with who banned them; picked cards have a lime frame; the decider has a gold one. Cards stay in place
  through the veto.
- **The page-length rule** (`e2e/length.spec.ts`): every page is opened at 360×640, in the solo and the team stage,
  and its tallest scrolling height measured. The check found four pages over two screens:
  - **Org:** money lines, milestones and unlocks now show their first few with "All N" collapsed; facilities, skins,
    standing orders and save are collapsed panels.
  - **Free agents:** the top 10 shown, the rest collapsed.
  - **World rankings:** the top 12 (and you) shown, the rest collapsed.
  - **My player:** the stat bars of the new panel are collapsed.

  A shared `capList` does the "first N, then All N" pattern.
- **The menu stays one screen at 360×640:**
  - two-column tiles;
  - the next unlock as one line (it was two cards);
  - a tighter track strip;
  - no bottom padding kept for a bar the menu does not have.

  The length spec checks this, in both stages.
- **Result screen, in order:**
  - result and why (the tiredness line first when it decided a ranked game);
  - your own line (kills, deaths, assists, opening duels, clutches, rating), apart from the team chips, which now say
    "team deaths…" and "team kills…";
  - what you trained: the three biggest gains, the rest and the plan's lines behind "More";
  - the money (team stage);
  - ratings and key rounds collapsed, with "1.00 is an average game";
  - the next unlock as one line at the very end;
  - Done, sticky at the bottom.
- **Headline grammar.**
  - A team name agrees with its verb: "the enemy team wins", "Kestrel takes it", "Northside Falcons take it". A name
    that ends in a plural -s takes the plural; anything else is one team.
  - Sentences start with a capital.
  - When the opponent is the subject, their score comes first ("The enemy team wins 13-2").
  - Tested over every headline branch.

## Round 5b: one choice before a game

**The page.** Before a ranked game there is one choice, a play style. The page, top to bottom:
- the lobby in one line: its rank, how the enemy aims against you, and the map. When a contact can queue with you
  and Duo queue is open, a toggle sits on that line.
- the play-style cards;
- one Details row, closed, once it has opened;
- Autopilot and Play it, fixed at the bottom, with the tired warning and Sleep as before.

The page fits 360×640 without scrolling, for a new player (2 cards) and a later one (4 cards plus Details). The
Playwright spec measures both. A returning player starts a game with one tap: the last style is preselected.

**Play styles** (`src/engine/styles.ts`). A style only fills the match plan's fields; the plan in the engine is
unchanged.

| Style | Job | Risk | Priority | Money | Movement |
|---|---|---|---|---|---|
| Carry | entry | aggressive | kills | follow | run |
| Team player | trade | normal | round | follow | team pace |
| Safe | anchor | safe | round | follow | mixed |
| Lurk | lurker | normal | kills | follow | run |

Tuned in the full sim (`scripts/style-check.ts`, paired games, BALANCE.md). Two settings differ from the brief, on
purpose:
- **Safe follows the team's buys instead of saving more often.** Saving cost it 5–8 points of win rate in every
  lobby; following the buys makes it the best style on compact maps.
- **Lurk runs instead of moving quietly.** Quiet movement cost it about 10 points everywhere: it is never best in
  this sim (an open item since the perception round).

**A sim fix, not a setting.** Until now a lurker walked into the back of the defence's rotation only when the whole
team played the Reads style. A player who chose the lurker job never did the one thing the job is for. A planned
lurker now does it when the rotation is called, more reliably with more game sense (`LURK` in `round.ts`). It
touches only a player's own plan, so the style loop and map sides are unaffected.

**What a card shows.**
- Its name and one line of what it means.
- One line of what it trains: the two stats its games grow most, measured (`scripts/style-trains.ts`). Three cards
  were corrected by the measurement. A slow test keeps every card honest.
- On the selected card, the agent picked for you.

**The suggestion** is the measured best open card for what the player can see: the enemy's aim against yours, and
the map (`STYLE_EDGE` in `plan.ts`).
- A hand-written rule was tried first (Carry against worse aimers, Team player otherwise, and so on). With a new
  player's two cards it picked Team player in even lobbies, where Team player measured worst. The sensible bot then
  climbed slower than the random one, so the table replaced the rule.
- The first time, the suggestion is preselected. After that the last used style is preselected and the suggestion
  is only marked.
- New players have Carry and Team player. Safe (6 track points) and Lurk (20) come on the track with a one-line
  reveal.

**Automatic now:**
- **Map:** random from the pool, drawn with the lobby so the lobby line can show it; the map choice is gone from
  ranked.
- **Agent:** the best fit for your job and your mates' roles; changing it lives in Details.
- **Warm-up:** done before the first game of the day once the warm-up unlock is open, at its normal focus cost.
- **Sites:** from the style and the map. Measured, they change nothing, so for Carry and Team player they stay "team
  call".
- **The reaction test** lives in Train only.
- **Lobby manner** is a setting on My player.

**Details.**
- It opens on the track once you have played a game with each of the four styles. Until then the row is not shown.
- It holds job, risk, priority, money, movement, sites and agent. Changing any of them makes the selection
  "Custom", which can be saved as a fifth card with a name.
- An unsaved Custom plan that is played is kept as the card "Custom", so the last plan is never lost.
- The old option unlocks on the track (risk, priority, movement, every job, money, where, presets, map choice,
  agent choice) are gone; Details replaces them.

**Team matches.**
- "Your plan in team play" opens a page with the same cards. The job is limited to what your role in the team's
  play gives you, and the card says when it falls back ("As Trade partner: your role gives no Entry").
- It is reached from the Next match page. Team tactics, the lineup and the veto are unchanged.

**After the game.**
- The plan line names the style ("Carry: 6 first kills, 7 first deaths") and is shown without opening "More".
- When the style clearly won or cost the game, the why line says so: a carry's opening duels three or more either
  way, a lurk's picks or late arrivals, a safe anchor's holds or a game with too few kills, a team player's trades.

**The fast model.** A plan that is a play style uses its measured edge (by the enemy's aim and the map); custom
plans keep the old risk edge. The edges are small: no more than about 0.1 logit by aim, with the long-map effect
(Safe −0.25) the one large one.

**Bots.** The solo policies choose styles:
- random: any open style;
- sensible: the suggestion;
- expert: the measured best.

| Policy | Autopilot | Play it |
|---|---|---|
| Random | 133 games to Platinum, 21 days | 102 games |
| Sensible | 111 games, 13 days | 48 games |
| Expert | 68 games | 41 games |

**Saves (version 8).** A save's existing plan becomes its Custom card ("My plan"), selected. The lobby drawn ahead is
redrawn with its map.

**Main menu text.** At 360 px every status line fits:
- statuses are shorter ("Gold 3 · focus 100", "56 plays · 36% known", "Quick cup open");
- locked tiles say "In about 4 games", "With a team" or "At Platinum 1";
- status lines may wrap to a second line instead of being cut.

A Playwright check fails when any menu text is clipped, in the solo stage, later in the solo stage, and in the team
stage. The menu still fits one screen.
