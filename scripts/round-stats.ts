import { MAP_IDS, getMap } from '../src/engine/maps/maps';
import { simulateRound } from '../src/engine/round';
import { quickTeam } from '../src/engine/dev';
import { Rng } from '../src/engine/rng';
const N = +(process.argv[2] ?? 400);
const lvl = +(process.argv[3] ?? 55);
for (const id of (process.argv[4]?.split(',') ?? MAP_IDS)) {
  const m = getMap(id); const rng = new Rng('st' + id);
  let atkW = 0, planted = 0, plantWin = 0, fbAtk = 0, trades = 0, kills = 0, thrown = [0, 0], useful = [0, 0], dur = 0, contact = 0;
  const byOpen: Record<string, [number, number]> = {};
  const t0 = Date.now();
  for (let r = 0; r < N; r++) {
    const res = simulateRound({ map: m, atk: quickTeam(lvl, rng), def: quickTeam(lvl, rng, 5), rng: rng.fork(r), log: false });
    if (res.winner === 'atk') atkW++;
    if (res.planted) { planted++; if (res.winner === 'atk') plantWin++; }
    if (res.kills[0] && res.kills[0].killer < 5) fbAtk++;
    trades += res.kills.filter((k) => k.trade).length; kills += res.kills.length; dur += res.duration; contact += res.firstContactT;
    for (let i = 0; i < 10; i++) { thrown[i < 5 ? 0 : 1] += res.utilThrown[i]; useful[i < 5 ? 0 : 1] += res.utilUseful[i]; }
    const o = res.opening.split(':')[0]; byOpen[o] ??= [0, 0]; byOpen[o][1]++; if (res.winner === 'atk') byOpen[o][0]++;
  }
  const pc = (x: number, y = N) => (100 * x / y).toFixed(0) + '%';
  console.log(`${id.padEnd(10)} atk ${pc(atkW)} plant ${pc(planted)} plantWin ${pc(plantWin, planted)} FBatk ${pc(fbAtk)} trade ${pc(trades, kills)} util atk ${(thrown[0] / N).toFixed(1)}/${(useful[0] / N).toFixed(1)} def ${(thrown[1] / N).toFixed(1)}/${(useful[1] / N).toFixed(1)} dur ${(dur / N).toFixed(0)} contact ${(contact / N).toFixed(0)} ${((Date.now() - t0) / N).toFixed(2)}ms`,
    Object.entries(byOpen).map(([k, v]) => `${k} ${pc(v[0], v[1])}`).join(' '));
}
