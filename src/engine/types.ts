// Core engine types. Pure data: everything here is JSON-serialisable.

export const STAT_KEYS = ['aim', 'sense', 'util', 'clutch', 'comms', 'cons'] as const;
export type StatKey = (typeof STAT_KEYS)[number];
export type Stats = Record<StatKey, number>;
export const STAT_LABEL: Record<StatKey, string> = {
  aim: 'Aim', sense: 'Game sense', util: 'Utility', clutch: 'Clutch', comms: 'Comms', cons: 'Consistency',
};

export type Role = 'duelist' | 'initiator' | 'controller' | 'sentinel';
export const ROLES: Role[] = ['duelist', 'initiator', 'controller', 'sentinel'];

export type Side = 'atk' | 'def';

export interface AgentProf { agent: string; prof: number } // prof 0..1

export interface Contract {
  orgId: string;
  wage: number;        // per week (game week)
  untilWeek: number;   // absolute game week index
  buyout: number;
  clause?: 'release' | 'winBonus' | 'starter';   // round 6: business.ts
}

export interface Player {
  id: string;
  handle: string;
  lang: string;           // language code for chemistry
  region: string;         // scouting region
  birthWeek: number;      // absolute game week when born (age = (week - birthWeek)/WEEKS_PER_YEAR)
  stats: Stats;
  react?: number;         // reaction time in ms (about 140 fastest to 260 slowest); see player.ts reactOf
  reactFloor?: number;    // hidden: the fastest this player can ever be
  reactBest?: number;     // the user's personal best on the reaction test (ms)
  potential: number;      // hidden ceiling for stat average (1..100)
  role: Role;
  agents: AgentProf[];
  traits: string[];
  revealed: string[];     // traits the user's org knows about
  form: number;           // -10..10 long-term form
  formHistory: number[];  // last ratings (for sparkline)
  morale: number;         // 0..100
  fatigue: number;        // 0..100
  burnout?: number;       // 0..100: weeks of high load (load.ts)
  wrist?: number;         // 0..100: wrist strain from the highest loads (load.ts)
  injuredUntil?: number;  // week the player is back (burnout or a wrist injury)
  stageMaps?: number;     // maps played on stage (composure: a first time on stage is a real test)
  contract: Contract | null;
  rr: number;             // ranked rating (solo queue)
  peakRr: number;
  peakDiv: number;        // highest team ladder division played (index)
  fame: number;
  friends: string[];
  isUser?: boolean;
  retired?: boolean;
  bestMap?: string;
  matches: number;
  kills: number; deaths: number;
  joinedWeek: number;
  benchWeeks: number;
}

export interface Org {
  id: string;
  name: string;
  tag: string;           // 2-4 letter tag
  color: string;
  isUser?: boolean;
  region?: string;       // round 6: home region (scouting region id): most of its players come from there
  isRival?: boolean;     // the rival org that climbs with the user
  owner: string;         // owner character name
  roster: string[];      // player ids (starters first 5, rest bench)
  igl: string | null;    // shot-caller id
  money: number;
  fans: number;
  rep: number;           // reputation 0..100
  tier: string;          // current competition tier key
  partner: boolean;
  circuitPoints: number;
  pointsCore: string[];  // starters when points were earned (for 3 of 5 rule)
  style: OrgStyle;
  wageBudget: number;
  history: { season: number; tier: string; place: number }[];
  trophies: Trophy[];
  mapPrefs: Record<string, number>; // practice level per map 0..1
  staff: string[];
  facilities: Record<string, number>;
  play?: import('./style').PlayState;   // playstyle, familiarity, tendency profile, match records
  book?: import('./plays').Book;         // the user's playbook (bots derive theirs from style and tier: plays.ts)
  bookV?: number;                        // a bot's playbook version: bumps slowly, and when it changes its book
}

export type OrgStyle = 'aim' | 'balanced' | 'deep' | 'stars' | 'youth';

export interface Trophy { name: string; season: number; tier: string; place: number; week: number; }

export interface StatDelta { aim?: number; sense?: number; util?: number; clutch?: number; comms?: number; cons?: number; }
