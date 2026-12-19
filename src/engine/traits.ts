import type { StatDelta } from './types';

// Contexts in which trait modifiers apply. Every modifier is mechanical: it changes
// effective stats inside the sim, tilt/morale dynamics, growth, wages or chemistry.
export type TraitCtx =
  | 'always' | 'stage' | 'clutch' | 'pistol' | 'eco' | 'force' | 'postplant' | 'retake' | 'defense' | 'attack'
  | 'behind' | 'ahead' | 'overtime' | 'matchpoint' | 'bestMap' | 'otherMap' | 'lan' | 'newTeam' | 'firstDuel' | 'practice';

export interface TraitDef {
  id: string;
  name: string;
  short: string;          // chip text
  good: -1 | 0 | 1;       // polarity for UI
  rarity: number;         // relative weight when rolling
  hidden: number;         // chance a scout does not see it before signing
  mods?: Partial<Record<TraitCtx, StatDelta>>;
  tiltGain?: number;      // multiplier on tilt increases
  tiltDecay?: number;     // multiplier on tilt decay
  pistolTilt?: number;    // flat tilt after a lost pistol round
  growth?: number;        // multiplier on training/development
  fatigueGain?: number;
  moraleSwing?: number;
  wageMult?: number;
  poachable?: number;     // multiplier on poach susceptibility
  ego?: boolean;
  fans?: number;          // weekly fan growth multiplier
  behaviour?: 'aggressive' | 'passive' | 'lurker' | 'flashy';
  ageShift?: number;      // years added to peak/decline curve
  oppTilt?: number;       // tilt added to opponents per kill
  teamTiltDamp?: number;  // reduces teammates' tilt at timeouts
  mentor?: boolean;
  igl?: number;           // bonus to shot-calling quality
  rankedGain?: number;    // solo queue RR gain multiplier
}

export const TRAITS: TraitDef[] = [
  { id: 'fearless', name: 'Fearless on stage', short: 'Fearless', good: 1, rarity: 3, hidden: 0.5, mods: { stage: { aim: 6, clutch: 6, sense: 3 } } },
  { id: 'nervous', name: 'Nervous on stage', short: 'Stage nerves', good: -1, rarity: 4, hidden: 0.7, mods: { stage: { aim: -8, sense: -5, clutch: -6 } } },
  { id: 'pistol_tilt', name: 'Tilts after a lost pistol', short: 'Pistol tilt', good: -1, rarity: 4, hidden: 0.6, pistolTilt: 30 },
  { id: 'grinder', name: 'Grinder', short: 'Grinder', good: 1, rarity: 4, hidden: 0.3, growth: 1.4, fatigueGain: 0.8 },
  { id: 'ego', name: 'Ego', short: 'Ego', good: -1, rarity: 4, hidden: 0.4, ego: true, wageMult: 1.25, mods: { always: { aim: 2 } } },
  { id: 'quiet_genius', name: 'Quiet genius', short: 'Quiet genius', good: 1, rarity: 2, hidden: 0.5, mods: { always: { sense: 9, comms: -14 } } },
  { id: 'clutch_gene', name: 'Clutch gene', short: 'Clutch gene', good: 1, rarity: 3, hidden: 0.3, mods: { clutch: { clutch: 12, aim: 4 } } },
  { id: 'choker', name: 'Choker', short: 'Chokes', good: -1, rarity: 3, hidden: 0.7, mods: { clutch: { clutch: -12 }, matchpoint: { aim: -6 } } },
  { id: 'entry_king', name: 'First in', short: 'First in', good: 1, rarity: 4, hidden: 0.2, behaviour: 'aggressive', mods: { firstDuel: { aim: 6 } } },
  { id: 'baiter', name: 'Baiter', short: 'Baiter', good: -1, rarity: 4, hidden: 0.5, behaviour: 'passive', mods: { always: { comms: -6 }, clutch: { clutch: 4 } } },
  { id: 'lurker', name: 'Lurker', short: 'Lurker', good: 0, rarity: 4, hidden: 0.2, behaviour: 'lurker', mods: { attack: { sense: 4 } } },
  { id: 'util_nerd', name: 'Lineup nerd', short: 'Lineups', good: 1, rarity: 4, hidden: 0.2, mods: { always: { util: 9 } } },
  { id: 'flash_happy', name: 'Flash happy', short: 'Flash happy', good: -1, rarity: 3, hidden: 0.4, behaviour: 'flashy', mods: { always: { util: -6 } } },
  { id: 'eco_demon', name: 'Eco demon', short: 'Eco demon', good: 1, rarity: 3, hidden: 0.4, mods: { eco: { aim: 9 }, pistol: { aim: 7 } } },
  { id: 'rifle_only', name: 'Rifle only', short: 'Rifle only', good: -1, rarity: 3, hidden: 0.5, mods: { eco: { aim: -7 }, pistol: { aim: -6 }, force: { aim: -5 } } },
  { id: 'hot_head', name: 'Hot head', short: 'Hot head', good: -1, rarity: 5, hidden: 0.5, tiltGain: 1.7, behaviour: 'aggressive' },
  { id: 'ice_veins', name: 'Ice in the veins', short: 'Ice veins', good: 1, rarity: 3, hidden: 0.3, tiltGain: 0.4, mods: { stage: { aim: 3 }, clutch: { clutch: 3 } } },
  { id: 'streaky', name: 'Streaky', short: 'Streaky', good: 0, rarity: 4, hidden: 0.3, mods: { always: { cons: -16, aim: 3 } } },
  { id: 'metronome', name: 'Metronome', short: 'Metronome', good: 1, rarity: 3, hidden: 0.3, mods: { always: { cons: 13 } } },
  { id: 'late_bloomer', name: 'Late bloomer', short: 'Late bloomer', good: 1, rarity: 3, hidden: 0.8, ageShift: 2.5, growth: 1.1 },
  { id: 'early_peak', name: 'Early peak', short: 'Early peak', good: -1, rarity: 3, hidden: 0.8, ageShift: -2 },
  { id: 'party', name: 'Party animal', short: 'Party animal', good: -1, rarity: 3, hidden: 0.6, fatigueGain: 1.4, moraleSwing: 0.6, mods: { always: { cons: -6 } } },
  { id: 'homesick', name: 'Homesick', short: 'Homesick', good: -1, rarity: 3, hidden: 0.7, mods: { lan: { aim: -5, cons: -6 } } },
  { id: 'leader', name: 'Natural leader', short: 'Leader', good: 1, rarity: 3, hidden: 0.2, igl: 12, mods: { always: { comms: 9 } }, teamTiltDamp: 0.3 },
  { id: 'mentor', name: 'Mentor', short: 'Mentor', good: 1, rarity: 2, hidden: 0.4, mentor: true },
  { id: 'loyal', name: 'Loyal', short: 'Loyal', good: 1, rarity: 4, hidden: 0.5, poachable: 0.4, wageMult: 0.9 },
  { id: 'mercenary', name: 'Mercenary', short: 'Mercenary', good: -1, rarity: 4, hidden: 0.6, poachable: 1.8, wageMult: 1.15 },
  { id: 'streamer', name: 'Streamer', short: 'Streamer', good: 0, rarity: 3, hidden: 0.1, fans: 1.6, fatigueGain: 1.2 },
  { id: 'trash_talker', name: 'Trash talker', short: 'Trash talk', good: 0, rarity: 3, hidden: 0.2, oppTilt: 3, ego: false },
  { id: 'calm_voice', name: 'Calm voice', short: 'Calm voice', good: 1, rarity: 3, hidden: 0.4, teamTiltDamp: 0.4, mods: { always: { comms: 4 } } },
  { id: 'postplant', name: 'Post-plant wizard', short: 'Post-plant', good: 1, rarity: 3, hidden: 0.4, mods: { postplant: { sense: 9, util: 9 } } },
  { id: 'retaker', name: 'Retake specialist', short: 'Retakes', good: 1, rarity: 3, hidden: 0.4, mods: { retake: { aim: 7, sense: 4 } } },
  { id: 'anchor', name: 'Site anchor', short: 'Anchor', good: 1, rarity: 4, hidden: 0.3, behaviour: 'passive', mods: { defense: { sense: 6, aim: 2 } } },
  { id: 'fragile', name: 'Fragile confidence', short: 'Fragile', good: -1, rarity: 4, hidden: 0.7, moraleSwing: 2.0, tiltGain: 1.3 },
  { id: 'comeback', name: 'Comeback kid', short: 'Comeback kid', good: 1, rarity: 3, hidden: 0.5, mods: { behind: { aim: 6, clutch: 4 } } },
  { id: 'frontrunner', name: 'Frontrunner', short: 'Frontrunner', good: 0, rarity: 4, hidden: 0.6, mods: { ahead: { aim: 5 }, behind: { aim: -6 } } },
  { id: 'map_specialist', name: 'One-map wonder', short: 'One map', good: 0, rarity: 3, hidden: 0.3, mods: { bestMap: { aim: 7, sense: 6 }, otherMap: { sense: -4 } } },
  { id: 'ot_hero', name: 'Overtime hero', short: 'Overtime', good: 1, rarity: 2, hidden: 0.5, mods: { overtime: { aim: 8, clutch: 8 } } },
  { id: 'travel_weary', name: 'Travel weary', short: 'Travel weary', good: -1, rarity: 3, hidden: 0.7, mods: { lan: { aim: -4, sense: -3 } }, fatigueGain: 1.2 },
  { id: 'sleeper', name: 'Sleeper', short: 'Sleeper', good: 1, rarity: 1, hidden: 0.95, growth: 1.5 },
  { id: 'glass', name: 'Glass wrists', short: 'Glass wrists', good: -1, rarity: 3, hidden: 0.8, fatigueGain: 1.6 },
  { id: 'one_tap', name: 'One-tap merchant', short: 'One taps', good: 1, rarity: 3, hidden: 0.2, mods: { always: { aim: 5, cons: -4 } } },
  { id: 'info_hoarder', name: 'Info hoarder', short: 'Says nothing', good: -1, rarity: 3, hidden: 0.5, mods: { always: { comms: -12 } } },
  { id: 'smurf', name: 'Smurf energy', short: 'Smurf energy', good: 1, rarity: 3, hidden: 0.2, rankedGain: 1.35 },
  { id: 'shy', name: 'Shy', short: 'Shy', good: -1, rarity: 4, hidden: 0.5, mods: { newTeam: { comms: -10 } } },
  { id: 'nerves_of_lan', name: 'Lives for LAN', short: 'LAN animal', good: 1, rarity: 2, hidden: 0.5, mods: { lan: { aim: 5, clutch: 5 } } },
  { id: 'attack_minded', name: 'Attack minded', short: 'Attacker', good: 0, rarity: 3, hidden: 0.3, mods: { attack: { aim: 4 }, defense: { sense: -4 } } },
  { id: 'scrim_star', name: 'Scrim star', short: 'Scrim star', good: 0, rarity: 3, hidden: 0.8, mods: { practice: { aim: 7, sense: 4 }, stage: { aim: -6, cons: -5 } } },
  { id: 'match_day', name: 'Match-day player', short: 'Match day', good: 0, rarity: 3, hidden: 0.8, mods: { practice: { aim: -6, cons: -4 }, stage: { aim: 5, clutch: 4 } } },
  { id: 'patient', name: 'Patient', short: 'Patient', good: 1, rarity: 3, hidden: 0.3, behaviour: 'passive', mods: { defense: { sense: 5 }, clutch: { clutch: 3 } } },
];
export const TRAIT_BY_ID: Record<string, TraitDef> = Object.fromEntries(TRAITS.map((t) => [t.id, t]));

export function traitMods(traits: string[], ctx: TraitCtx): StatDelta {
  const out: StatDelta = {};
  for (const id of traits) {
    const m = TRAIT_BY_ID[id]?.mods?.[ctx];
    if (!m) continue;
    for (const k of Object.keys(m) as (keyof StatDelta)[]) out[k] = (out[k] ?? 0) + (m[k] ?? 0);
  }
  return out;
}
export function traitNum(traits: string[], key: 'tiltGain' | 'growth' | 'fatigueGain' | 'moraleSwing' | 'wageMult' | 'poachable' | 'fans' | 'rankedGain', dflt = 1): number {
  let v = dflt;
  for (const id of traits) { const t = TRAIT_BY_ID[id]; const x = t?.[key]; if (typeof x === 'number') v *= x; }
  return v;
}
export function traitBehaviour(traits: string[]): TraitDef['behaviour'] | undefined {
  for (const id of traits) { const b = TRAIT_BY_ID[id]?.behaviour; if (b) return b; }
  return undefined;
}
