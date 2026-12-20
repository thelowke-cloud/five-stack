// Every pacing number in one place. Documented in PACING.md.
import { HOUR, MIN } from './clock';

export const PACING = {
  // calendar
  weekMs: 3 * HOUR,            // one game week in engine time; a day is a seventh of it (days.ts). Nothing is real time.
  weeksPerSeason: 56,          // one season (and one year of age) = 7 real days
  // solo stage
  energyMax: 6,
  energyRegenMs: 20 * MIN,     // one ranked game's worth of energy per 20 minutes
  trainingMs: 40 * MIN,        // one drill session
  rankedEnergy: 1,
  pugEnergy: 1,
  placementGames: 3,
  contactsToForm: 4,
  // matches waiting for the player
  holdKeyMatchMs: Infinity,          // your matches wait until you play them (round 5: nothing is missed)
  // ladder
  ladderGroupSize: 6,
  ladderSplitWeeks: 3,         // perception round: 9 h. Matchdays at three a week, then semi and final
  ladderMatchdaysPerWeek: 3,
  ladderLowDays: 3,            // Open to Advanced play 3 of the 5 round-robin matchdays; Elite and up play all 5
  ladderLowDivs: 3,
  wageScale: 0.13,             // weekly wage = (market value - 30)^2.1 * wageScale
  // challengers
  challengersTeams: 8,
  challengersSplitWeeks: 3,    // single round robin of bo3s, three matchdays a week, in step with the ladder splits
  challengersMatchdaysPerWeek: 3,
  // economy (per game week)
  baseFanGrowth: 0.004,
  // development
  growthPerSeason: 9,          // stat points per season for a young player well below potential
  declineStartAge: 25,
  declinePerSeason: 3.2,       // aim points lost per season after the decline age
  retireAge: 26,
  startAge: 17,
  // scouting
  scoutTripMs: 4 * (3 * HOUR / 7),   // a scout trip: 4 days (a little shorter for a skilled scout)
  rescoutMs: 3 * (3 * HOUR / 7),     // a second look: 3 days
  // round 5: estimated seconds of active play per action (the unlock track and the pacing report count these):
  // an Autopilot ranked game is a tap and a short result; Play it watches the key rounds; a check-in reads the agenda
  estSec: { rankedAuto: 45, rankedPlayed: 420, drill: 20, pug: 40, review: 60, tryout: 60, checkIn: 15, matchAuto: 40, matchPlayed: 420, warmup: 30 },
  // fatigue (per map played / per week of rest)
  fatiguePerMap: 7,
  fatigueRecoverPerWeek: 11,   // round 5: recovered nightly (a seventh each night), see FATIGUE in player.ts
} as const;

export const TIER_KEYS = ['open', 'intermediate', 'advanced', 'elite', 'contender', 'invite', 'challengers', 'circuit'] as const;
export type TierKey = (typeof TIER_KEYS)[number];
export const TIER_NAME: Record<TierKey, string> = {
  open: 'Open', intermediate: 'Intermediate', advanced: 'Advanced', elite: 'Elite', contender: 'Contender', invite: 'Invite', challengers: 'Challengers', circuit: 'Circuit',
};
/** Typical player level (stat mean) for each tier. Used to generate bot rosters. */
export const TIER_LEVEL: Record<TierKey, number> = {
  open: 38, intermediate: 43, advanced: 48, elite: 53, contender: 57, invite: 60, challengers: 65, circuit: 80,
};
