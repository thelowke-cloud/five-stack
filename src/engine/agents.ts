import type { Role } from './types';
import { Rng } from './rng';

export type AbilityKind = 'smoke' | 'flash' | 'molly' | 'wall' | 'trap' | 'recon' | 'dash';
export interface AgentDef { id: string; name: string; role: Role; kit: Partial<Record<AbilityKind, number>>; }

// Invented roster of agents. None of these names belong to any real game.
export const AGENTS: AgentDef[] = [
  { id: 'vesper', name: 'Vesper', role: 'duelist', kit: { dash: 1, flash: 1 } },
  { id: 'kestrel', name: 'Kestrel', role: 'duelist', kit: { dash: 1, smoke: 1 } },
  { id: 'brand', name: 'Brand', role: 'duelist', kit: { flash: 2, molly: 1 } },
  { id: 'ruckus', name: 'Ruckus', role: 'duelist', kit: { dash: 1, molly: 1 } },
  { id: 'halcyon', name: 'Halcyon', role: 'initiator', kit: { recon: 2, flash: 1 } },
  { id: 'tally', name: 'Tally', role: 'initiator', kit: { flash: 2, recon: 1 } },
  { id: 'sounder', name: 'Sounder', role: 'initiator', kit: { recon: 1, molly: 1, flash: 1 } },
  { id: 'lark', name: 'Lark', role: 'initiator', kit: { flash: 1, recon: 1, molly: 1 } },
  { id: 'murk', name: 'Murk', role: 'controller', kit: { smoke: 3, molly: 1 } },
  { id: 'fathom', name: 'Fathom', role: 'controller', kit: { smoke: 2, wall: 1 } },
  { id: 'ashveil', name: 'Ashveil', role: 'controller', kit: { smoke: 2, molly: 1, flash: 1 } },
  { id: 'pall', name: 'Pall', role: 'controller', kit: { smoke: 3, wall: 1 } },
  { id: 'latch', name: 'Latch', role: 'sentinel', kit: { trap: 2, molly: 1 } },
  { id: 'warden', name: 'Warden', role: 'sentinel', kit: { wall: 1, trap: 1, recon: 1 } },
  { id: 'tether', name: 'Tether', role: 'sentinel', kit: { trap: 2, smoke: 1 } },
  { id: 'keel', name: 'Keel', role: 'sentinel', kit: { wall: 1, molly: 1, trap: 1 } },
];
export const AGENT_BY_ID: Record<string, AgentDef> = Object.fromEntries(AGENTS.map((a) => [a.id, a]));

/** Season patch: multipliers on ability potency per agent. 1 = neutral. */
export interface Patch { season: number; potency: Record<string, number>; notes: { agent: string; delta: number }[] }

export function makePatch(season: number, seed: number): Patch {
  const rng = new Rng(`patch:${seed}:${season}`);
  const potency: Record<string, number> = {};
  for (const a of AGENTS) potency[a.id] = 1;
  const notes: { agent: string; delta: number }[] = [];
  if (season > 1) {
    const ids = rng.shuffle(AGENTS.map((a) => a.id));
    // three buffs, three nerfs
    for (let i = 0; i < 6; i++) {
      const delta = i < 3 ? rng.range(0.15, 0.3) : -rng.range(0.15, 0.3);
      potency[ids[i]] = 1 + delta;
      notes.push({ agent: ids[i], delta });
    }
  }
  return { season, potency, notes };
}

export function agentsForRole(role: Role): AgentDef[] { return AGENTS.filter((a) => a.role === role); }
