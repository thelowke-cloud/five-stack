// Every pacing number in one place. Documented in PACING.md.
import { HOUR, MIN } from './clock';

export const PACING = {
  // calendar
  weekMs: 3 * HOUR,            // one game week = 3 real hours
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
  holdKeyMatchMs: 12 * HOUR,
  // ladder
  ladderGroupSize: 6,
  ladderSplitWeeks: 4,         // 5 group matchdays over 3 weeks (two a week), then semi and final
  ladderMatchdaysPerWeek: 2,
  wageScale: 0.13,             // weekly wage = (market value - 30)^2.1 * wageScale
  // challengers
  challengersTeams: 8,
  challengersSplitWeeks: 4,    // single round robin of bo3s, two matchdays a week, in step with the ladder splits
  challengersMatchdaysPerWeek: 2,
  // economy (per game week)
  baseFanGrowth: 0.004,
  // development
  growthPerSeason: 9,          // stat points per season for a young player well below potential
  declineStartAge: 25,
  declinePerSeason: 3.2,       // aim points lost per season after the decline age
  retireAge: 26,
  startAge: 17,
  // scouting
  scoutTripMs: 5 * HOUR,
  rescoutMs: 6 * HOUR,
  // fatigue (per map played / per week of rest)
  fatiguePerMap: 7,
  fatigueRecoverPerWeek: 11,
} as const;

export const TIER_KEYS = ['open', 'intermediate', 'advanced', 'elite', 'contender', 'invite', 'challengers', 'circuit'] as const;
export type TierKey = (typeof TIER_KEYS)[number];
export const TIER_NAME: Record<TierKey, string> = {
  open: 'Open', intermediate: 'Intermediate', advanced: 'Advanced', elite: 'Elite', contender: 'Contender', invite: 'Invite', challengers: 'Challengers', circuit: 'Circuit',
};
/** Typical player level (stat mean) for each tier. Used to generate bot rosters. */
export const TIER_LEVEL: Record<TierKey, number> = {
  open: 38, intermediate: 44, advanced: 49, elite: 53, contender: 56, invite: 59, challengers: 69, circuit: 87,
};
