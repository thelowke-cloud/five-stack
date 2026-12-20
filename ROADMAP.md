# Five Stack — roadmap

Backlog of everything agreed so far, split into rounds. Each round is one Claude Code run with its own prompt, written when the round before it has been checked. Later rounds build on earlier ones, so the order matters.

## Round 1 — done
Engine, spatial round sim, map viewer, ladder, Challengers, top circuit, scouting, three career stages, text, PWA and APK.

## Round 2 — done (see REPORT.md; one target missed: utility is worth well under half of aim)
- Three play styles in a loop: Tempo, Structure, Reads.
- Preparation: prep slots, VOD review with probability ranges, scrims.
- Rewarding ladder: faster promotion, promotion track, an unlock per division, promotion events, wins pay.
- Fixes: lopsided maps, toasts, real trials, missing tests, browser coverage.

## Round 3 — done (see REPORT.md)
Delivered as asked, in order:
- **Part 1, feel and menus**: title screen, menu tree, back everywhere, News, pressed states, haptics, sounds,
  motion, and the tap-latency and video checks.
- **Part 1b, focus and the match plan**: focus instead of energy, instant drills, the plan page, Autopilot or
  Play it, clutch cards, half-time plan changes, growth that follows the plan, the review, the reaction drill,
  lobby manner, and a continuous unlock track.
- **Part 2, skill against style**: a flatter skill curve, five utility mechanisms, star costs, a refitted and
  calibrated fast model.
- **Part 3, world and records**: rankings, stats hub, awards, records, replay pins, light rivals, and a save budget.
- **Part 4, fixes**: triangle labels, locked features with their conditions, short division names, a fast and a
  slow test suite in CI.

Left open from round 3 (taken up in the perception round; see there for what is still open):
- **Ladder pace**: 14–21 days Open to Challengers for the bot policies (target 6–9). The flatter skill curve makes
  each division take about two splits. Options: shorter splits at the top, more weight on style and preparation,
  or wider gaps only between the very best teams.
- **Preparation buys nothing measurable any more** (49% with ten reviewed games). Synced executes undo the stack
  that prep enables. Prep needs its own effect, for example on the defence's utility placement.
- **Utility is worth 19% of aim at level 55** (42% at 65; target half). It saturates at about 4 round points with
  the current mechanisms.
- **Sensible solo choices climb only about 5% faster than random ones** (expert about 40% faster). Safe risk is
  the one plan option with a measured edge for an average player; the right risk should depend on the lobby.
- **Skill against style is uneven by matchup**: Tempo into Structure is about 10 points harder than Reads into
  Tempo at the same gap.
- **Rankings are for teams only**; a player ranking (the brief's "every team and every player") is not built.
- **Awards** cover team, player, rookie and world number one; best shot-caller is not built.
- **Replay archive**: you pin rounds; finals and milestone matches are not stored automatically.

## Perception round — reaction time, cones, positioning, sound — done (see REPORT.md)
Delivered in order:
- **Part 0, round 3 leftovers**:
  - a compact ranked page that fits 360×640;
  - a full first menu;
  - ladder pace;
  - preparation that counts (4 points, through perception);
  - utility at half of aim or better in the middle tiers;
  - lobby-dependent plans, with the lobby shown before the game;
  - player rankings, a best shot-caller award, and finals stored automatically.
- **Part 1, reaction time**: a stat in ms with an age curve, a hidden floor, a real tap test, scouting ranges and
  wages.
- **Parts 2–4**: vision cones, positioning properties and sound, inside the existing round sim, plus a movement plan
  choice.
- **Part 5, viewer**: cones on tap, rings for sounds that mattered, noticed markers, caster and team view, all from
  the event log.
- **Part 6, balance**: a rebase, the fast model refitted with reaction, new checks, invariants, a save migration,
  and performance.

Left open, carried into the next prompt:
- **Skill bands at the edges**: Reads into Tempo 0.4 over at +8, Tempo into Structure 1.7 short at +15, and the
  two matchups 9 points apart at +8 (target 4).
- **Out-of-cone kills rise with tier** (20% → 24%), and a fast low-sense five never wins at the bottom. Awareness
  (glances, calls, sound reads) should grow faster with game sense.
- **Walking executes are never worth it.** Silence needs a payoff the sim does not give yet (a stack that misses the
  site, an unheard plant).
- **Low-tier maps**: Saltworks and Quarry attack under 42% at level 45.
- **Lurking against fast rotators**: there is no measured edge and no lobby tell yet.

## Round 4 — match depth and the playbook — done (see REPORT.md; Part 6 cut)
Delivered in order:
- **Part 0**: the perception round closed first (style loop fixed, everything green).
- **Part 1, the playbook**:
  - authored plays per map and side on the sim's own openings and setups;
  - active sets of four to seven, per-play familiarity, plays from the coach, the analyst, promotions and copying;
  - bot books, plays on tape, answers;
  - the Playbook page and a play's run in the viewer.
- **Part 2**: derived map strength, two new maps, a rotating pool of five, the interactive veto.
- **Part 3**: online pauses and bad connections, stage composure and a first-time moment, the stage look.
- **Part 4**: the Last Chance Qualifier, the bracket path.
- **Part 5**: the lineup screen, burnout, wrist strain and injuries, map specialists, stand-ins without the plays.
- **Part 7**: checks, tests, refit, Playwright.

Left open, carried into the next prompt:
- **Plays are not balanced against each other**: rushes down long mains win up to 71% of their rounds; one lurk
  play wins 34%. Proposed: a rush call from sound (re-measure the style loop with it), and per-map cover where a
  main is too generous.
- **Playbook depth and pool depth do not pay**: six plays against two, and four good maps against one great one, are
  both even. Variety needs to be worth more than one strong play. Options: opponents who learn a book over a
  series, and attack reads that punish the same setup twice.
- **Familiarity is worth less than the gap between plays**: a copied strong play still beats a practised weak one.
- **Lower-bracket runs are harsh** (21% in the final at equal skill). Fatigue recovery within an event, or a lighter
  per-map cost, is a design choice to make.
- **Cut**: bootcamps and travel (Part 6).
- **Not built**: region-shaped bot books; per-player first-stage screens.
- Still open from the perception round:
  - the skill bands at their edges;
  - out-of-cone kills rising with tier;
  - fast low-sense fives never winning at the bottom;
  - walking executes never paying;
  - three maps under 42% attack at level 45.

## Round 5 — careers and the business
- **Getting signed.** An unsigned five-stack gets an offer from an org: salary and less control, or independent and poor.
- **Owner expectations.** The investor wants results by a date.
- **Age limits.** A young prodigy cannot play the top circuit until a birthday.
- **Roster lock and transfer windows.**
- **Player agents and contract clauses.**
- **Prize splits.**
- **Streamer players.**
- **Merchandise and content.**
- **Regions, kept light.** No separate full league simulations per region. Every team and player carries a region tag. Each region leans towards a style, has its own scouting pool and its own strengths. Shared language helps chemistry. International events draw teams from every region, so the top of the game meets styles your home region rarely shows.

## Round 6 — academy: make your own star
- Academy squad in its own lower league.
- Intake through scouts and open tryout days.
- Development: training focus, target role, match minutes.
- Mentors: a veteran speeds up a youngster in their own strengths.
- Shaping a raw player into a role; a bad fit stalls them.
- Promotion decisions: too early breaks confidence, too late and they leave or are poached.
- Loans for match time.
- Role swaps for veterans, including coaching the academy.
- Home-grown bonus: loyalty, lower wages, fan love.
- The moment: a home-grown player's stage debut and first title.
- Solo-stage links: invite-only pick-up lobbies and a ranked top-500.

## Parked
Ideas raised and not chosen for now: a changing game (new agents and maps mid-career), staying a player instead of becoming owner, a friends league, dynasty mode, hosting your own cup.

## Rules for every round
- One round per run. Check the result before writing the next prompt.
- Every new system gets a balance-bot check and its own tests.
- Nothing is added as a hidden modifier: it has to come out of the sim and be explainable in one sentence.
- Text stays within the budget from round 1. New systems are shown, not described.

---

## Notes: what round 1 already has
Round 1 already built rough versions of several later items. Prompts for those rounds should say "extend", name the code, and not build a second copy.

**Round 4**
- **Map pool and veto.** `veto()` in `src/engine/match.ts` already does bans, picks and a decider for bo1, bo3 and bo5. Each team has a per-map strength (`Org.mapPrefs`). The player can set bans and picks in Org (`StandingOrders.mapBans` / `mapPicks`). Still to do: the pool rotating each season, and an interactive veto screen.
- **Overtime and timeouts.** `playMap()` already has overtime (win by two) and two timeouts per map, called automatically by standing orders or live from the match screen. Technical pauses are new.
- **Upper and lower brackets.** Double and triple elimination run on loss pools (`nextElimRound()` in `src/engine/comps.ts`), drawn with Upper, Middle and Lower lanes. The last-chance qualifier is new.
- **Online versus stage.** Every competition has a stage pressure and a LAN flag (`Competition.stage`, `.lan`), already used by stage traits and composure. What's missing is the presentation: crowd, stage look.
- **Burnout.** Fatigue (`Player.fatigue`), fatigue-driven absences (`absenceChance()`) and automatic rotation of tired starters (`orgSide()`, `StandingOrders.rotateTired`) already exist. Scrims and wrist injuries are new. Resting a player is not yet a real choice, because rotation is automatic.
- **Sixth player and stand-ins.** Benches exist, and `ensureFive()` signs a stand-in when a team is short.
- **Playbook.** The round sim already picks named openings per round (rush, execute, split, fake, default per lane; `chooseOpening()` in `src/engine/round.ts`), using lanes derived per map (`src/engine/tactics.ts`), and learns which ones work (`TeamMemory.stratScore`). An authored library can sit on top of this. The viewer does not show the play's name yet.

**Round 5**
- **Regions.** Ten regions with a language and a talent factor (`REGIONS` in `src/engine/names.ts`). They already drive scouting trips and chemistry. A style lean needs round 2's style loop.
- **Streamer players.** A `streamer` trait already gives a fan boost and extra fatigue.
- **Player agents.** Petra Kowal already appears on drama cards for raises and sales. Contract clauses are new.

## Notes: things to settle early

**Keep the fast model in step with the full sim (from round 2).** Bot-vs-bot matches and balance-bot careers use a fast model fitted to the spatial sim (`teamFeatures()` / `quickWeights()` in `src/engine/game.ts`, weights in `src/engine/quickfit.json`).
- Every new mechanic that moves results (styles, prep, the playbook) must also be added to `teamFeatures()`, then refitted with `scripts/fit-quick.ts`.
- After that, run a small full-sim balance sample (`npm run balance -- 25 35 full`) and compare it with the fast model.
- Round 1 missed this once: chemistry and agent proficiency were missing from the fast model, and the balance bot measured a different game from the one you play.

**Keep history before round 3.** Rankings, the records book and the replay archive need match history that lasts.
- Round 1 prunes old bot results (`pruneWorld()` in `src/engine/game.ts`).
- It keeps full replays only for the last 30 of your matches, and the full event log only for the newest match plus key rounds.
- Round 3 should start by deciding what to keep. Compact per-match records could last forever while replays stay capped. It should also set a save-size budget.
