// What each play style trains, measured: the two stats its ranked games grow most (full sim, 200 games a style,
// stats and RR reset each game). The cards' "Trains ..." lines must match (tests/styles.test.ts checks the text).
import { createWorld } from '../src/engine/game';
import { playRanked } from '../src/engine/solo';
import { STYLE_ORDER } from '../src/engine/styles';
const N = +(process.argv[2] ?? 200);
for (const st of STYLE_ORDER) {
  const w = createWorld(`tr:${st}`, 1_700_000_000_000, 'bot');
  const me = w.players[w.userPlayerId]; w.solo.placementsLeft = 0;
  const sum: Record<string, number> = {};
  for (let i = 0; i < N; i++) {
    me.stats = { aim: 45, sense: 45, util: 45, clutch: 45, comms: 45, cons: 45 }; me.rr = 1200; w.solo.focus = 100; w.solo.reps = 0;
    const r = playRanked(w, w.now, { style: st, foeShift: 0 });
    for (const g of r?.gains ?? []) sum[g.stat] = (sum[g.stat] ?? 0) + g.gain;
  }
  const top = Object.entries(sum).sort((a, b) => b[1] - a[1]);
  console.log(`${st.padEnd(6)} ${top.map(([k, v]) => `${k} ${(v / N).toFixed(3)}`).join('  ')}`);
}
