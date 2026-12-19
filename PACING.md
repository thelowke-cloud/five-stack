# Pacing

Every pacing number lives in `src/engine/pacing.ts`. The engine never reads the system time: the app passes
an injected clock value into `advance(world, now)`, which plays out everything due since the last call.

## Calendar
| Setting | Value | Meaning |
|---|---|---|
| `weekMs` | 3 h | One game week is three real hours. The Home screen shows "Season S · Week W". |
| `weeksPerSeason` | 56 | One season, and one year of every player's age, is seven real days. |
| `ladderSplitWeeks` | 4 | A ladder split lasts about 12 h: 5 bo1 matchdays over 3 weeks (two a week, on that week's rotating map), then bo3 semi-finals and a bo3 final. Only the playoff winner goes up. |
| `ladderGroupSize` | 6 | Teams per ladder division. |
| `challengersSplitWeeks` | 14 | A Challengers split is a double round robin of bo3 matches, about 42 h. The table runs across splits; bottom two go down, top three earn qualifier spots. |
| Circuit season | weeks 6–40 | Open Qualifier 1 (w6) → Kickoff (w8, 12 teams, triple elimination, top 3 to Masters) → Qualifier 2 (w15) → Cup 1 (w17) → Masters 1 (w22) → Qualifier 3 (w27) → Cup 2 (w29) → Masters 2 (w34) → Champions (w40). Partner review at w46. Off-season after that. |
| Third-party events | | Night Owl online cups every 2 weeks (Open–Elite, bo1, tiny prizes); Crossfire mixed cups every 8 weeks (Elite–Challengers); two invitationals in the off-season by reputation. |
| `holdKeyMatchMs` | 12 h | Playoff and final matches involving the player wait up to 12 h to be watched live. While one waits, the world waits. |

## Solo stage
| Setting | Value | Meaning |
|---|---|---|
| `energyMax` | 6 | Ranked games and pick-up games cost 1 energy. |
| `energyRegenMs` | 20 min | One energy back every 20 minutes. |
| `trainingMs` | 40 min | One drill. |
| `placementGames` | 3 | Placement games swing RR 2.6x. |
| Form a team | 4 contacts and Platinum 1 | Contacts come from ranked teammates after wins, pick-up games and tryouts. |

The balance bot measures about 85 minutes of active play (72–103 for the middle 80%) and about 48 ranked games
before a team can be formed, spread over two to three real days of check-ins.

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
