// Quick team builders for the viewer harness, tests and scripts.
import { Rng } from './rng';
import { AGENTS, AGENT_BY_ID } from './agents';
import { newMemory, type SimPlayerIn, type TeamIn } from './round';
import type { Role } from './types';

const HANDLES = ['kozmo', 'drezz', 'vantt', 'milo', 'saltine', 'oreg', 'pike', 'nullset', 'brisk', 'tamsin', 'yoke', 'hesper', 'grue', 'lumen', 'cask', 'dovey', 'ferro', 'quill', 'sabre', 'wex'];
const ROLES: Role[] = ['duelist', 'initiator', 'controller', 'sentinel', 'initiator'];
const DEFAULT_AGENT: Record<Role, string[]> = {
  duelist: ['vesper', 'brand'], initiator: ['tally', 'halcyon'], controller: ['murk', 'pall'], sentinel: ['latch', 'warden'],
};

export function quickPlayer(level: number, role: Role, rng: Rng, name: string, spread = 8, agent?: string): SimPlayerIn {
  const s = () => Math.max(1, Math.min(100, level + rng.gauss(0, spread)));
  const ag = AGENT_BY_ID[agent ?? rng.pick(DEFAULT_AGENT[role])] ?? AGENTS[0];
  return {
    id: name, name, role, agent: ag.id, traits: [],
    eff: { aim: s(), sense: s(), util: s(), clutch: s(), comms: s(), cons: s() },
    ctx: { clutch: {}, postplant: {}, retake: {}, firstDuel: {} },
    loadout: 3, armor: 50, util: { ...ag.kit }, potency: 1,
  };
}

export function quickTeam(level: number, rng: Rng, offset = 0): TeamIn {
  const players = ROLES.map((r, i) => quickPlayer(level, r, rng, HANDLES[(i + offset) % HANDLES.length]));
  return { players, igl: level, memory: newMemory(), pace: 0 };
}
