# Pacing

Every pacing number lives in `src/engine/pacing.ts`. The engine never reads the system time: the app passes
an injected clock value into `advance(world, now)`, which plays out everything due since the last call.

## Calendar
| Setting | Value | Meaning |
|---|---|---|
| `weekMs` | 3 h | One game week is three real hours. The Home screen shows "Season S · Week W". |
| `weeksPerSeason` | 56 | One season, and one year of every player's age, is seven real days. |
| `ladderSplitWeeks` | 3 | A ladder split lasts about 9 h (perception round; was 12 h). Matchdays run three a week. Open, Intermediate and Advanced play 3 bo1 matchdays (`ladderLowDays`), Elite and up all 5; then bo3 semi-finals and a bo3 final. Both finalists go up, and so does the team that topped the regular season if the playoff went against it. |
| `ladderGroupSize` | 6 | Teams per ladder division. |
| `challengersSplitWeeks` | 3 | A Challengers split is a single round robin of bo3 matches, three matchdays a week, in step with the ladder splits (about 9 h). The table runs across splits; bottom two go down, top three earn qualifier spots. |
| Circuit season | weeks 6–40 | Open Qualifier 1 (w6) → Kickoff (w8, 12 teams, triple elimination, top 3 to Masters) → Qualifier 2 (w15) → Cup 1 (w17) → Masters 1 (w22) → Qualifier 3 (w27) → Cup 2 (w29) → Masters 2 (w34) → Champions (w40). Partner review at w46. Off-season after that. |
| Third-party events | | Night Owl online cups every 2 weeks (Open–Elite, bo1, tiny prizes); Crossfire mixed cups every 8 weeks (Elite–Challengers); two invitationals in the off-season by reputation. |
| `holdKeyMatchMs` | 12 h | Playoff and final matches involving the player wait up to 12 h to be watched live. While one waits, the world waits. |

## Solo stage
There is no energy timer: you can always play. **Focus** (`src/engine/plan.ts`, `FOCUS`) wears down over a session
and comes back with time away; only world events (matches, scout trips) have timers.

| Setting | Value | Meaning |
|---|---|---|
| Focus | 100 at the start of a session | Costs 8 per Autopilot ranked game, 10 per game played live, 5 per pick-up game, 2 per warm-up. |
| Recovery | 0.7 a minute away | Empty to full in about 2.5 hours; a gap of 45 minutes starts a new session (breaks and drills reset). |
| Low focus | below 70 | Aim, sense, consistency and clutch drop (up to 10 points at zero); below 55 a game can start tilted. Measured in the full sim: focus 50 costs 2.0 win-rate points and 0.07 rating, focus 30 costs 4.6 points and 0.17 rating. |
| Breaks | +14, +9, +6, +4, +2 | Each break in one session gives less. |
| Drills | instant | Each drill in a session is worth 1 / (1 + 0.45 n) of the first; the first three give +3 focus. The weekly focus stat drills 30% better. |
| Warm-up, reaction drill | start bonus 1 or 2 | No measured win-rate change; +0.015 rating per level. Ending the last session on a win adds 1. |
| `placementGames` | 3 | Placement games swing RR 2.6x. |
| Form a team | 4 contacts and Platinum 1 | Unchanged (`FORM_RR`, `contactsToForm`): the pacing check below lands where it did with energy. |

### Pacing check (bots, 30 careers per policy and mode, 30 days, `BOT_SOLO=1 npm run balance -- 30 30`)
Policies (`scripts/bot-solo.ts`): **random** picks every option at random and stops after each game on a 15% coin;
**sensible** plays a job that suits its role at normal risk, drills its weakest stats, takes one break and stops while
still sharp (focus 70); **expert** also uses the measured best options (safe risk), a warm-up, its best contact as a
duo, a weekly focus, and ends a session on a win.

| Policy | Mode | Games to Platinum 1 | Play minutes to Platinum 1 | Days | Own overall per ranked game |
|---|---|---|---|---|---|
| random | Autopilot | 57 | 112 | 2.3 | 0.30 |
| random | Play it | 46 | 335 | 1.7 | 0.41 |
| sensible | Autopilot | 54 | 108 | 1.8 | 0.30 |
| sensible | Play it | 42 | 361 | 0.8 | 0.44 |
| expert | Autopilot | 34 | 78 | 1.8 | 0.40 |
| expert | Play it | 29 | 258 | 1.3 | 0.53 |

- Autopilot careers progress: every Autopilot career formed a team and reached Elite or better in 30 days.
- Play it grows your own player 1.35 to 1.47 times as fast per game (target about 1.5), and needs 20% fewer games.
  It takes more minutes, because you watch.
- Expert climbs much faster than sensible (34 games against 54). **Sensible is only slightly faster than random
  (54 against 57): that target is not met.** The plan options are honest sim behaviour, and measured over 1000
  paired games only safe risk moves an average player's win rate (+3.7 points); job, priority, money and site
  are within noise. Random players also stop on their own often enough that they seldom play tired. The fix
  is in the open list: make the right risk depend on the lobby (aim above the lobby should reward aggression).
- Before plans (energy, round 2): about 85 minutes of play and 48 ranked games to form a team.

## The unlock track
Everything feeds one number (`src/engine/unlocks.ts`): ranked game 2 (4 if played live), a win +1, rank-up 4, placements
done 3, pick-up game 1, drill 0.5, review 1, tryout 3, team formed 6, team match 2 (+1 for a win), promotion 10,
trophy 8. Team items count the points earned since the team was formed.

| Unlock | Condition | What it opens |
|---|---|---|
| Risk | 4 points | Choose how much you gamble: safe, normal or aggressive. |
| Pick-up games | 8 points | Five strangers, one map. Where you meet people. |
| Warm-up | 12 points | A warm-up or the reaction drill before a game: a better start. |
| Priority | 17 points | Play for kills, for the round, or for your teammates. |
| Post-game review | 22 points | Pick a death, a lost clutch or a round you called: a small, specific gain. |
| Every job | 28 points | Every job is open to you, not only the ones your role suggests. |
| Money habit | 34 points | Force more or save more than the team does. |
| Tryouts | 40 points | Ladder teams invite you to try out once you are ranked Gold. |
| Duo queue | 47 points | Queue with a contact: a little better teamwork. |
| Where | 54 points | Pick a preferred site on attack and on defence. |
| Weekly focus | 62 points | One stat a week: its drills count 30% more. |
| Plan presets | 70 points | Save a plan and load it in one tap. |
| Lobby manner | 80 points | Carry quietly, call the shots or flame: who notices you changes. |
| Map choice | 90 points | Queue for the map you want. |
| Agent choice | 100 points | Queue as the agent you want. |
| Compete | forming a team | Tables, brackets and the season calendar. |
| Squad | forming a team | Your five, the bench, contracts. |
| Scouting | 6 team points | Send a scout on a trip; they come back with names. |
| The org | 14 team points | Money, sponsors, fans and the budget. |
| Quick cups | 24 team points | Nothing due? Enter a quick online cup. |
| Trials | 36 team points | Bring a prospect in for a trial week before signing. |
| VOD library | 50 team points | Review more of an opponent’s maps before you play them. |
| Your plan in team play | 64 team points | Your own plan and clutch cards in team matches. |
| Facilities | 80 team points | Gaming house and analysis room upgrades. |
| World rankings | 100 team points | Every team in the world, with movement. |
| Records book | 125 team points | Hall of fame and records; bots can break yours. |
| Stats hub | 150 team points | Per-map win rates, heatmaps, radar charts over time. |
| Replay archive | 180 team points | Pin rounds you want to keep. |
| Season awards | 215 team points | Who was best this season, on its own page. |
| Playbook and prep | entering Open (forming a team) | Tactics triangle and two prep slots before every match. |
| Scrims | promotion to Intermediate | Ask other teams for practice matches. |
| Analyst | promotion to Advanced | Hire an analyst: more maps per review, tighter reads. |
| Half-time call | promotion to Elite | Change the team’s style at half-time in a live match. |
| Bootcamp | promotion to Contender | Build the bootcamp: faster growth for the whole roster. |
| Bigger sponsors | promotion to Invite | One more sponsor slot. |
| Circuit qualifiers | promotion to Challengers | The top five of Challengers go to the open qualifiers. |
| Card colours (8) | 115 to 227 points | A new colour for your player card. |
| Team colours (11) and replay pins (35) | every 48 team points from 250 to 2410 | A team colour or one more pinned replay, alternating until the colours run out, then pins. |

Gaps between unlocks, in minutes of active play (180 bot careers, all policies and modes): **first 10 hours: median
8.5 minutes** (target under 20), p90 28. **After 10 hours: median 25, p90 47, worst gap 80 minutes** (target never
over 90); no career had a gap over 90 after the first 10 hours. One long early gap remains possible for a Play it
player who finishes the solo items before forming a team (201 minutes at worst, once).

## Rhythm
Three to five check-ins a day, 2 to 5 minutes each. A check-in typically has: a feed of what happened, one or two
drama cards, a match that was played on standing orders, and a next match counting down (the ladder plays two
matchdays every 3 hours). Key matches wait for the player.

## Economy
| Setting | Value | Meaning |
|---|---|---|
| `wageScale` | 0.13 | Weekly wage = (market value − 30)^2.1 × 0.13 + youth and fame premiums. Market value weights aim and game sense heavily, as the sim does. |
| Partner stipend | $2,600 / week | Only for partner orgs. |
| Open-team payouts on qualifying | $25k Kickoff or Cup, $60k Masters, $140k Champions | Fixed, rising steps. |

## Development
| Setting | Value | Meaning |
|---|---|---|
| `growthPerSeason` | 9 | Stat points per season for a young player far below potential (scaled by age, playing time, facilities, coach, mentor, traits). |
| `declineStartAge` | 25 | Reactions start to go; aim drops fastest, game sense creeps up. |
| `retireAge` | 26 | The retirement card appears; at 28 the player retires regardless. |
| `fatiguePerMap` / `fatigueRecoverPerWeek` | 7 / 11 | A bo3 every week builds fatigue; bo1 ladder weeks do not. Tired players get ill and miss matches. |

## Save budget (round 3)
What `pruneWorld` keeps, tested in `tests/history.test.ts` after an 8-day career with a team:

| Part | Kept | Budget |
|---|---|---|
| Your stored matches (`details`, at most 30) | the last 3 with every round log they have (was 5: the logs now carry facing and sound); the next 10 with one key round's log per map; older ones with scores, buys, round winners and player lines only | under 2.8 MB (was 5.4 MB before round 3) |
| Match records | your last 80 matches, every match of a running competition, everything from the last 4 weeks | unchanged |
| Competitions | 30 weeks, or 120 if you played in it | unchanged |
| History (`hist`): rankings, your last 300 maps, heatmaps, 60 weekly snapshots, awards, records | as listed | under 80 KB |
| Pinned rounds | one round's log each, copied out of the match so pruning never takes it; 3 slots, up to 38 from the unlock track | about 10–25 KB a pin |
| Finals and milestones | one key round a map of each grand final, your first team match and won playoff semi-finals; 12 rounds at most | about 250 KB |
| Whole save | | under 4.5 MB (stored matches 2.8, players 0.5, history and finals 0.3, the rest 0.5) |
