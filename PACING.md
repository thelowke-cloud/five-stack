# Pacing

Every pacing number lives in `src/engine/pacing.ts` and `src/engine/days.ts`. **Nothing reads real time** (round 5): the
world's clock is game time and moves only when the player sleeps. Opening the app after a week shows the world exactly
as it was left (a static test and a Playwright test check this). Minutes of play below are the estimates in
`PACING.estSec`, measured by the balance bot (`npm run balance -- 6 1960 x out.json`, then
`npx tsx scripts/pacing-report.ts out.json`).

## Calendar
| Setting | Value | Meaning |
|---|---|---|
| A day | a seventh of a game week | The unit of play. The menu shows "Age 17, day 42 · season 1, day 43 of 392", the day's agenda, focus, and Sleep. |
| `weeksPerSeason` | 56 | A season is 392 days, and one year of every player's age. |
| Sleep | one night | The only thing that moves the calendar. Refused while a match of yours waits today ("Autopilot, then sleep" is offered). |
| To next match | up to 30 nights | Stops early on a match today, a drama card, a tryout offer, a scout report, an injury or burnout, a moment, a deadline. |
| `ladderSplitWeeks` | 3 (21 days) | Matchdays three a week; Open to Advanced play 3 of the 5 round-robin matchdays, Elite and up all 5; then a bo3 semi and final. |
| `challengersSplitWeeks` | 3 (21 days) | In step with the ladder splits. |
| Circuit season | weeks 6–40 | Unchanged (see below); a Kickoff is now about two weeks of days. |
| Your matches | wait for you | A match of yours is ready on its day: Play it or Autopilot. Nothing is played without you, and the world stops at it. |
| Quick cup | a real gap | Offered when nothing of yours is on for 3 days, at most one a week (it used to come after 2 idle hours). |

## Durations in days
| Thing | Duration |
|---|---|
| Scout trip | 4 days (a little shorter for a skilled scout) |
| A second look at a prospect | 3 days |
| Trial | its sessions (played, not timed) |
| Contract talks, injuries, burnout breaks | in game weeks as before: 7 days each |
| A drill's "still at the range" (for drama cards) | the rest of the day |
| Offers and deadlines | dated on the calendar; they expire while you sleep |

## The day: focus, sleep and costs
| Setting | Value | Meaning |
|---|---|---|
| Focus | 100 a morning after a good night | Ranked 3.75 (4.25 played live), drill block 3.75, pick-up 2.5, warm-up 1, review 1. About 8 ranked games (or 8 drill blocks) fit above the tired line. The menu says "about N games or N drill blocks left". |
| Tired line | 70 | Below it the plan's Play buttons show the cost ("Tired: aim −7, consistency −9, 45% chance to start tilted") with Sleep beside them, and the result screen's first why line says so. |
| Breaks | +6, +4, +2, +1, then nothing | Each in one day gives less. |
| Sleep quality | full above 40 | Each point under 40 at bedtime costs 0.6 of the next morning's focus (a day ended at 0 wakes at 76). |
| Practice curve | (60 / (60 + reps))^1.5 | Each ranked game or drill block teaches a little less than the one before, over a career. |
| Tired reps | down to 30% | Below the tired line a rep teaches less, in step with focus. |
| Training day | +15% a block | A day of drills with no ranked game yet. A full day of drills grows clearly more than a day of ranked, with no rank and no contacts. |
| Living costs | $25 a day | Solo stage, from $3,000 of savings. The team stage pays wages, staff and facilities daily. |
| Rivals | overnight | Bots near you on the ranked ladder drift toward their level; league tables move with the matchdays. |
| Momentum | cools overnight | The player's form × 0.92 and the team's × 0.96 a morning. |
| Rank pull | gap/30, plus (gap − 80)/8 past 80 RR, at most 40 a game | Toward the rank-dependent level (`level.ts`). 300 RR under, about ten decent games bring you back within 80. |

### How a player ends the day (`scripts/rest-policies.ts`, slow test `tests/slow/rest-policies.test.ts`)
Solo queue only, 30 days, 12 careers each (90-day figures in brackets):

| Policy | Games a day | Wakes with | Final RR | Days > 150 RR under level |
|---|---|---|---|---|
| cautious (stops at 82) | 4.9 | 100 | 1401 (1587) | 0% |
| balanced (stops at the line) | 7.9 | 100 | 1451 (1602) | 0% |
| grinder (stops at 30) | 15.5 | 96 | 1437 (1508) | 0% |
| keeps queueing (20 a day) | 20.0 | 77 | 1228 (1285) | 3%, longest run 1 day |

None of the first three dominates. Keeps-queueing ends clearly below rested and is never more than 150 RR under its
level for long.

## Minutes of play
| Day | Measured (median) | Target |
|---|---|---|
| An active solo day | 6.7 min (8 Autopilot games at about 45 s, two drill blocks, a pick-up game now and then) | 3–8 min |
| A team match day on Autopilot | 0.9 min | under 1 min |
| A team match day played (Play it) | about 7.3 min a match (estimate: 7 min a match plus the check-in) | 5–10 min |
| A quiet team day | 0.3 min (agenda, Sleep) | seconds |
| The solo stage | 101 min, 14 days, 118 ranked games (range 61–135 min, 8–19 days; re-measured with the rank-dependent level) | 1–2 hours |

The captain may still queue ranked on days without a match. That is optional, and it is counted apart from team
play below (about 3 minutes on the days it is used).

## Day counts (24 careers, 5 seasons; and 12 careers, 9 seasons)
| Tier | Reached | Day (p25 / median / p75) | Age (median) |
|---|---|---|---|
| Open (team formed) | 24/24 | 7 / 11 / 12 | 17.0 |
| Intermediate | 24/24 | 33 / 33 / 33 | 17.1 |
| Advanced | 24/24 | 54 / 75 / 117 | 17.2 |
| Elite | 24/24 | 96 / 180 / 222 | 17.4 |
| Contender | 21/24 | 250 / 607 / 754 | 18.5 |
| Invite | 18/24 | 418 / 943 / 1006 | 19.4 |
| Challengers | 11/24 | 961 / 1045 / 1381 | 19.7 |
| Circuit (9 seasons) | 6/12 | 2863 / 3255 / 3339 | 25.3 |
| Partner (9 seasons) | 3/12 | 3458 | 25.8 |

- **Open to Challengers for a good player** (the fastest quarter of careers): 613 days and **9.7 hours of team play**
  (plus about 20 hours of optional ranked as captain). All careers that got there: median 1,041 days, 18 hours.
- **Age matters.** The decline starts at 25. Over nine seasons, half the careers reach the Circuit, at a median age
  of 25.3. Only careers that climbed well get there before the decline (the best at 23.1); most meet it on the way
  up.

## Rhythm
A day is one look at the agenda, then one of:
- an active solo day (a few minutes of ranked and drills);
- a match day (Play it or Autopilot);
- a quiet day (read the news, Sleep).

"To next match" skips quiet stretches. The longest gap between your own matches in the team stage is about a week
(median 7 days).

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
