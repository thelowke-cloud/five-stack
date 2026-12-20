// Load (round 4): burnout over weeks of high load, wrist problems for the highest-load players (warning signs
// first), and injuries that keep a player out. Fatigue itself (matches, scrims, cups, travel) is Player.fatigue.
import { clamp, type Rng } from './rng';
import type { Player } from './types';
import type { World } from './world';

export const LOAD = {
  burnFrom: 48,          // weekly fatigue above this builds burnout
  burnRate: 0.4,         // burnout per point of fatigue above it, per week
  burnRest: 7,           // burnout gone per week when rested
  burnForm: 60,          // from here form slips and growth stops
  burnAsk: 72,           // the player asks for a break
  burnOut: 92,           // ignored too long: out for weeks
  psych: 0.4,            // a psychologist of skill 100 slows burnout this much
  wristFrom: 62,         // weekly fatigue above this strains the wrist
  wristRate: 0.55,
  wristRest: 9,
  wristWarn: 40,         // warning signs
  wristInjury: 78,       // out for 3 to 6 weeks
};

export const injured = (p: Player, week: number) => (p.injuredUntil ?? -1) > week;

/** One week of load for one player (before the weekly recovery). Returns lines worth telling the user. */
export function weeklyLoad(p: Player, w: World, rng: Rng, opts: { psych: number }): { kind: 'ask' | 'burnout' | 'wristWarn' | 'wrist' | 'back'; weeks?: number }[] {
  const out: { kind: 'ask' | 'burnout' | 'wristWarn' | 'wrist' | 'back'; weeks?: number }[] = [];
  const f = p.fatigue;
  if (injured(p, w.week)) { p.burnout = Math.max(0, (p.burnout ?? 0) - LOAD.burnRest * 2); p.wrist = Math.max(0, (p.wrist ?? 0) - LOAD.wristRest * 2); return out; }
  if (p.injuredUntil !== undefined && p.injuredUntil === w.week) out.push({ kind: 'back' });
  // burnout: weeks of high load; a psychologist slows it
  const b0 = p.burnout ?? 0;
  p.burnout = clamp(f > LOAD.burnFrom ? b0 + (f - LOAD.burnFrom) * LOAD.burnRate * (1 - LOAD.psych * opts.psych) : b0 - LOAD.burnRest, 0, 100);
  if (p.burnout >= LOAD.burnForm) p.form = clamp(p.form - 0.8, -10, 10);
  if (p.burnout >= LOAD.burnAsk && b0 < LOAD.burnAsk) out.push({ kind: 'ask' });
  if (p.burnout >= LOAD.burnOut) { const weeks = rng.int(3, 5); p.injuredUntil = w.week + weeks; p.burnout = 45; out.push({ kind: 'burnout', weeks }); }
  // wrist: only the highest loads, warning signs before the injury
  const s0 = p.wrist ?? 0;
  p.wrist = clamp(f > LOAD.wristFrom ? s0 + (f - LOAD.wristFrom) * LOAD.wristRate : s0 - LOAD.wristRest, 0, 100);
  if (p.wrist >= LOAD.wristWarn && s0 < LOAD.wristWarn) out.push({ kind: 'wristWarn' });
  if (p.wrist >= LOAD.wristInjury) { const weeks = rng.int(3, 6); p.injuredUntil = w.week + weeks; p.wrist = 20; out.push({ kind: 'wrist', weeks }); }
  return out;
}
/** Growth stops while a player is burnt out. */
export const growthStopped = (p: Player) => (p.burnout ?? 0) >= LOAD.burnForm;

/** What playing tired costs, in stat points (the same numbers the full sim applies: match.ts effStats). */
export function tiredCost(p: Player): { aim: number; cons: number; sense: number; react: number } {
  return { aim: Math.round(p.fatigue * 0.12), cons: Math.round(p.fatigue * 0.15), sense: Math.round(p.fatigue * 0.08), react: Math.round(p.fatigue * 0.35) };
}
