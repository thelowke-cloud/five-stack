// World state: everything that persists. JSON-serialisable.
import type { Player, Org, StatKey, Stats } from './types';
import type { Competition, MatchRec } from './comps';
import type { Patch } from './agents';
import type { StandingOrders, MatchResult } from './match';

export const SAVE_VERSION = 4;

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

export interface SoloState {
  energy: number;
  energyAt: number;          // last regen timestamp
  trainingUntil: number;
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
}

export interface Ledger { prize: number; wages: number; sponsor: number; merch: number; staff: number; facilities: number; transfers: number; stipend: number; skins: number }

export interface Moment { id: string; kind: 'rankup' | 'promotion' | 'trophy' | 'relegation' | 'stage' | 'partner' | 'retire'; title: string; sub: string; at: number; seen: boolean; prize?: number; fans?: number; rivals?: string[]; unlock?: string }

export interface World {
  version: number;
  seed: string;
  epoch: number;
  now: number;                 // last processed real time
  week: number;                // current absolute game week
  season: number;
  patch: Patch;
  players: Record<string, Player>;
  orgs: Record<string, Org>;
  comps: Record<string, Competition>;
  matches: Record<string, MatchRec>;
  details: Record<string, MatchResult & { at: number; vs: string; compName: string }>; // user match details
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
  fanHistory: number[];
  moneyHistory: number[];
  retiredAt?: number;
  coachId?: string;
  failed?: { at: number; reason: string };
  stats: { incomeBySource: Ledger; gamesPlayed: number };
  practiceFocus: Record<string, number>;  // map -> practice weight
  trainingFocus: StatKey | null;
  reviews?: Record<string, string[]>;      // opponent org id -> reviewed record keys
  prep?: { key: string; used: string[] };  // prep slots spent for the next match
  scrims?: { at: number; week: number; opp: string; won: boolean; score: string; hidden: boolean; detail?: string }[];
  relations?: Record<string, number>;      // org id -> relationship (-10..10), for scrim requests
  milestones?: Record<string, number>;     // milestone id -> when reached
  trials?: import('./trials').TrialState[];
  timeline?: { at: number; week: number; season: number; text: string; kind: string }[];
}

export function emptyLedger(): Ledger { return { prize: 0, wages: 0, sponsor: 0, merch: 0, staff: 0, facilities: 0, transfers: 0, stipend: 0, skins: 0 }; }

export type { Player, Org, Stats };
