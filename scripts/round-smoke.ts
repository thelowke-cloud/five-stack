import { MAP_IDS, getMap } from '../src/engine/maps/maps';
import { mapTactics } from '../src/engine/tactics';
import { simulateRound, newMemory, type SimPlayerIn, type TeamIn } from '../src/engine/round';
import { Rng } from '../src/engine/rng';
import { AGENTS } from '../src/engine/agents';

const roles = ['duelist', 'initiator', 'controller', 'sentinel', 'initiator'] as const;
const agentFor = { duelist: 'vesper', initiator: 'tally', controller: 'murk', sentinel: 'latch' } as const;
function mkTeam(lvl: number, rng: Rng): TeamIn {
  const players: SimPlayerIn[] = roles.map((r, i) => {
    const s = () => Math.max(1, Math.min(100, lvl + rng.gauss(0, 8)));
    const ag = AGENTS.find((a) => a.id === agentFor[r])!;
    return { id: 'p' + i, name: 'p' + i, role: r, agent: ag.id, traits: [], eff: { aim: s(), sense: s(), util: s(), clutch: s(), comms: s(), cons: s() },
      ctx: { clutch: {}, postplant: {}, retake: {}, firstDuel: {} }, loadout: 3, armor: 50, util: { ...ag.kit }, potency: 1 };
  });
  return { players, igl: lvl, memory: newMemory(), pace: 0 };
}
for (const id of MAP_IDS) {
  const m = getMap(id);
  const tac = mapTactics(m);
  console.log(id, 'lanes A', tac.lanes.A.map((l) => l.label), 'B', tac.lanes.B.map((l) => l.label), 'holdsA', tac.holds.A.length, 'holdsB', tac.holds.B.length, 'mid', tac.midHolds.length, 'peeksA', tac.peeks.A.length);
  const rng = new Rng(id);
  let atkW = 0, planted = 0, dur = 0, kills = 0; const reasons: Record<string, number> = {}; const opens: Record<string, number> = {};
  const N = 300; const t0 = Date.now();
  for (let r = 0; r < N; r++) {
    const res = simulateRound({ map: m, atk: mkTeam(55, rng), def: mkTeam(55, rng), rng: rng.fork(r), log: r < 5 });
    if (res.winner === 'atk') atkW++; if (res.planted) planted++; dur += res.duration; kills += res.kills.length;
    reasons[res.reason] = (reasons[res.reason] ?? 0) + 1; opens[res.opening.split(':')[0]] = (opens[res.opening.split(':')[0]] ?? 0) + 1;
  }
  console.log(`  atk win ${(atkW / N * 100).toFixed(0)}% planted ${(planted / N * 100).toFixed(0)}% dur ${(dur / N).toFixed(1)} kills ${(kills / N).toFixed(1)} ms/round ${((Date.now() - t0) / N).toFixed(2)}`, reasons, opens);
}
