// A play's detail: one round of the play, run by the round sim at full familiarity against an even five, with its
// log, so the viewer can draw it with its own renderer (routes, utility and timing are the sim's, not a drawing).
import { Rng } from './rng';
import { getMap } from './maps/maps';
import { simulateRound } from './round';
import { quickTeam } from './dev';
import { libraryOf, playById } from './plays';
import type { MatchResult, RoundSummary } from './match';

/** The opposition a play is shown against: the standard defence for an attack play; for a defence play, the first
 *  execute on the site it cares about (or on A). */
function partner(playId: string): string {
  const p = playById(playId)!;
  const lib = libraryOf(p.map);
  if (p.side === 'atk') return lib.find((x) => x.side === 'def' && x.kind === 'standard')!.id;
  const site = p.def?.cross ?? p.def?.light ?? (p.kind === 'stack' ? p.id.slice(-1) : 'A');
  return (lib.find((x) => x.side === 'atk' && x.kind === 'exec' && x.atk!.opening.startsWith(`exec:${site}:`)) ?? lib.find((x) => x.side === 'atk' && x.kind === 'exec')!).id;
}

/** One round of the play, as a one-round match the viewer can show. Tries a few seeds for a round the play wins. */
export function playDemo(playId: string): MatchResult | null {
  const p = playById(playId);
  if (!p) return null;
  const map = getMap(p.map);
  const other = partner(playId);
  let best: ReturnType<typeof simulateRound> | null = null, names: string[] = [];
  for (let k = 0; k < 8; k++) {
    const rng = new Rng(`demo:${playId}:${k}`);
    const atk = quickTeam(62, rng), def = quickTeam(62, rng, 5);
    if (p.side === 'atk') { atk.play = { id: p.id, fam: 1 }; def.play = { id: other, fam: 1 }; } else { def.play = { id: p.id, fam: 1 }; atk.play = { id: other, fam: 1 }; }
    if (p.def?.hold) def.holdFor = p.def.hold;
    if (p.atk?.move) atk.move = p.atk.move;
    const res = simulateRound({ map, atk, def, rng: rng.fork(1), log: true });
    best = res; names = [...atk.players.map((x) => x.name), ...def.players.map((x) => x.name)];
    if ((res.winner === 'atk') === (p.side === 'atk')) break;
  }
  if (!best) return null;
  const ids = names.map((n, i) => `demo${i}:${n}`);
  const r: RoundSummary = {
    n: 1, winner: best.winner === 'atk' ? 0 : 1, atkTeam: 0, reason: best.reason, opening: best.opening,
    kills: best.kills.map((k) => ({ t: k.t, killer: ids[k.killer], victim: ids[k.victim], trade: k.trade, first: k.first })),
    planted: best.planted, buy: ['full', 'full'], clutch: null, timeout: null, score: best.winner === 'atk' ? [1, 0] : [0, 1],
    plays: [best.plays[0], best.plays[1]], events: best.events, names, ids, seed: `demo:${playId}`,
  } as RoundSummary;
  return { winner: r.winner, maps: [{ map: p.map, pickedBy: null, score: r.score, winner: r.winner, rounds: [r], lines: [], keyRounds: [0], comps: [[], []], firstAtk: 0 }], mapScore: [0, 0], veto: [], mvp: '', lines: [] } as unknown as MatchResult;
}
