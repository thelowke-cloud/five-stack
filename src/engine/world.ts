// World state: everything that persists. JSON-serialisable.
import type { Player, Org, StatKey, Stats } from './types';
import type { Competition, MatchRec } from './comps';
import type { Patch } from './agents';
import type { StandingOrders, MatchResult } from './match';

export const SAVE_VERSION = 9;

export type CareerStage = 'solo' | 'captain' | 'owner';

export interface FeedItem { id: number; at: number; week: number; key: string; slots: Record<string, string | number>; text?: string; important?: boolean; tag?: string }

export interface CardChoice { label: string; effects: { k: string; v: number; label: string }[]; action: string; arg?: string }
export interface DramaCard { id: string; key: string; at: number; who: string; whoColor: string; text: string; choices: CardChoice[]; expires: number; data?: Record<string, string | number> }

export interface Scout { id: string; name: string; color: string; skill: number; region: string; personality: 'blunt' | 'romantic' | 'numbers' | 'gossip'; wage: number; busyUntil: number; trip?: { region: string; startedAt: number; doneAt: number } }

export interface StatRange { lo: number; hi: number; seen: boolean }
export interface Prospect {
  playerId: string;
  scoutId: string;
  foundAt: number;
  looks: number;           // times scouted
  ranges: Record<StatKey, StatRange>;
  react?: StatRange;          // reaction time in ms, a range until scouted well
  potLo: number; potHi: number;  // 0..6 tiles: D C B A S S+
  shownTraits: string[];
  hiddenCount: number;
  note: string;
  rare: boolean;
  watchers: string[];      // rival org ids watching
  rescoutAt: number;       // when a re-scout finishes, 0 if idle
  status: 'open' | 'trial' | 'signed' | 'lost';
  lostTo?: string;
  askWage: number;
  seen?: boolean;          // the player has opened the report
}

export interface Sponsor { id: string; name: string; perWeek: number; target: { kind: 'wins' | 'tier' | 'fans' | 'trophy'; n: number; byWeek: number; label: string }; bonus: number; startWeek: number; endWeek: number; met?: boolean; failed?: boolean }
export interface Staff { id: string; name: string; role: 'coach' | 'analyst' | 'psych' | 'scout'; skill: number; wage: number; color: string; formerPlayer?: string }
export interface Skin { id: string; name: string; set: string; rarity: 'common' | 'rare' | 'mythic'; bonus: number; equipped: boolean }

/** What a ranked game you played did to your player (shown on the result screen). */
export interface MatchGrowth { style?: string; tally?: import('./plan').PlanTally; gains: import('./plan').Gain[]; lines: string[]; plan: import('./plan').MatchPlan; played: boolean; focus: [number, number]; tilted: boolean; warm: number }

export interface SoloState {
  trainingUntil: number;      // the last drill plus 30 minutes ("still at the range")
  trainingStat: StatKey | null;
  rankedGames: number;
  wins: number;
  placementsLeft: number;
  contacts: string[];        // player ids met in ranked / pugs / tryouts
  history: { at: number; win: boolean; rrDelta: number; rating: number; k: number; d: number; a: number; map: string }[];
  lastMatchId?: string;
  tryoutOffers: string[];    // org ids
  formedAt?: number;
  playTimeSec: number;       // estimated active play time
  focus?: number;            // 0..100, replaces energy: wears down over a session, recovers with time away
  focusAt?: number;
  breaks?: number;           // breaks taken this session (each gives less)
  drills?: number;           // drills done this session (each gives less)
  reactTests?: number;       // reaction tests this session
  weekFocus?: StatKey;       // the stat you drill this week: drills on it count 30% more
  lastWin?: boolean;
  endedOnWin?: boolean;      // the last session ended on a win: a small edge next time
  plan?: import('./plan').MatchPlan;          // your own match plan (solo and team stage)
  presets?: import('./plan').MatchPlan[];
  agentPick?: string;        // agent you queue as
  warmup?: number;           // form bonus for the next game from a warm-up or the reaction drill
  lobby?: 'quiet' | 'call' | 'flame';         // how you behave in lobbies
  lobbyRep?: { quiet: number; call: number; flame: number };
  reviewFor?: string;        // detail id waiting for a post-game review
  autoplay?: boolean;        // last mode used
  cardColour?: string;       // your player card colour (unlocked on the track)
  cash?: number;             // round 5: your savings in the solo stage (a small cost every day; it starts the team's bank)
  lastNight?: 'normal' | 'short';   // how you slept: a short night starts the day below full focus
  reps?: number;            // round 5: lifetime practice reps (ranked games and drill blocks): the practice curve
  style?: 'carry' | 'team' | 'safe' | 'lurk' | 'custom';   // round 5b: the play style last chosen
  custom?: { name: string; plan: import('./plan').MatchPlan };   // a custom style, saved from Details
  stylesSeen?: string[];    // play styles played with at least once
  duoOn?: boolean;          // queue with your best contact
  teamStyle?: 'carry' | 'team' | 'safe' | 'lurk';   // your play style in team matches
  warmedDay?: boolean;      // today's automatic warm-up is done
    dayGames?: number;         // ranked games played today
  dayDrills?: number;        // drill blocks done today
  next?: { mates: string[]; foes: string[]; map?: string };  // the next ranked lobby, drawn ahead so the plan page can show it
}

export interface Ledger { prize: number; wages: number; sponsor: number; merch: number; staff: number; facilities: number; transfers: number; stipend: number; skins: number; backer: number; cut: number; shares: number; content: number }

export interface Moment { id: string; kind: 'rankup' | 'promotion' | 'trophy' | 'relegation' | 'stage' | 'partner' | 'retire' | 'unlock'; go?: string; title: string; sub: string; at: number; seen: boolean; prize?: number; fans?: number; rivals?: string[]; unlock?: string }

export interface World {
  version: number;
  seed: string;
  epoch: number;
  day?: number;                // round 5: the current in-game day (days since the epoch); advance() runs each morning
  now: number;                 // last processed real time
  week: number;                // current absolute game week
  season: number;
  patch: Patch;
  players: Record<string, Player>;
  orgs: Record<string, Org>;
  comps: Record<string, Competition>;
  matches: Record<string, MatchRec>;
  details: Record<string, MatchResult & { at: number; vs: string; compName: string; growth?: MatchGrowth }>; // user match details
  userPlayerId: string;
  userOrgId: string | null;
  rivalOrgId: string;
  stage: CareerStage;
  solo: SoloState;
  feed: FeedItem[];
  feedSeq: number;
  cards: DramaCard[];
  cardLog: { key: string; at: number; choice: string; text?: string }[];
  scouts: Scout[];
  prospects: Prospect[];
  staff: Staff[];
  sponsors: Sponsor[];
  skins: Skin[];
  facilities: { bootcamp: number; gaming: number; analysis: number };
  orders: StandingOrders;
  studied: Record<string, number>;   // match id -> prep level
  moments: Moment[];
  ledger: Ledger;
  ledgerSeason: Ledger;
  trophies: { name: string; season: number; week: number; place: number }[];
  ladderMap: string;            // this week's rotating map
  takenHandles: string[];
  takenOrgNames: string[];
  rngState: number[];
  idSeq: number;
  flags: Record<string, number>;
  track?: import('./unlocks').TrackState;   // the continuous unlock track
  hist?: import('./history').History;       // rankings, your maps, awards, records, pins (history.ts)
  fanHistory: number[];
  moneyHistory: number[];
  retiredAt?: number;
  coachId?: string;
  failed?: { at: number; reason: string };
  stats: { incomeBySource: Ledger; gamesPlayed: number };
  practiceFocus: Record<string, number>;  // map -> practice weight
  trainingFocus: StatKey | null;
  reviews?: Record<string, string[]>;      // opponent org id -> reviewed record keys
  prep?: { key: string; used: string[]; answer?: Record<string, string> };
  pool?: string[];             // the active map pool (round 4: rotates at each season break)
  poolNext?: { out: string; in: string };   // the change announced for the next season break
  mapSince?: Record<string, number>;        // week a map (re)entered the pool: new maps start with empty books
  lineupFor?: { matchId: string; rest: string[]; subs: Record<string, { inId: string; outId: string }> };  // your lineup for one match
  vetoPlan?: { matchId: string; veto: { team: 0 | 1 | null; action: 'ban' | 'pick' | 'decider'; map: string }[] };  // your interactive veto  // prep slots spent for the next match; per map, the defence play set as the answer
  scrims?: { at: number; week: number; opp: string; won: boolean; score: string; hidden: boolean; detail?: string }[];
  relations?: Record<string, number>;      // org id -> relationship (-10..10), for scrim requests
  milestones?: Record<string, number>;     // milestone id -> when reached
  trials?: import('./trials').TrialState[];
  biz?: import('./business').Biz;           // round 6: backer, prize split, streams, content, jersey drops
  timeline?: { at: number; week: number; season: number; text: string; kind: string }[];
}

export function emptyLedger(): Ledger { return { prize: 0, wages: 0, sponsor: 0, merch: 0, staff: 0, facilities: 0, transfers: 0, stipend: 0, skins: 0, backer: 0, cut: 0, shares: 0, content: 0 }; }

export type { Player, Org, Stats };
