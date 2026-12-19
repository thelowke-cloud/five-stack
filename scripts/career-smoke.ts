import { createWorld, advance, playMatchRec, userOrg, tierLabel } from '../src/engine/game';
import { canFormTeam, formTeam } from '../src/engine/solo';
import { soloSession } from './bot-solo';
import { Rng } from '../src/engine/rng';
import { rankName } from '../src/engine/player';
import { resolveCard } from '../src/engine/drama';
import { HOUR, MIN } from '../src/engine/clock';
const t0 = Date.now();
let now = 1_700_000_000_000;
const w = createWorld('smoke' + (process.argv[2] ?? '1'), now, 'tester');
console.log('created in', Date.now() - t0, 'ms', Object.keys(w.players).length, 'players', Object.keys(w.orgs).length, 'orgs');
const me = w.players[w.userPlayerId];
let games = 0;
const rng = new Rng('smoke');
// solo: check in every 2 hours, play a session, train
while (w.stage === 'solo' && now - w.epoch < 10 * 24 * HOUR) {
  games += soloSession(w, now, rng, 'sensible', 'auto').games;
  for (const c of [...w.cards]) resolveCard(w, c.id, 0);
  if (canFormTeam(w)) { formTeam(w, 'Test Five', 'TST', w.solo.contacts.slice(0, 4), now); break; }
  now += 2 * HOUR;
  advance(w, now, { present: false });
}
console.log(`solo done after ${games} ranked, ${((now - w.epoch) / HOUR).toFixed(1)}h, rank ${rankName(me.rr)}, contacts ${w.solo.contacts.length}, play ${(w.solo.playTimeSec / 60).toFixed(0)} min, stage ${w.stage}`);
// team stages: check in every 3 hours, watch held matches
const tStart = Date.now();
let lastTier = '';
for (let h = 0; h < 24 * 20; h += 3) {
  now += 3 * HOUR;
  const r = advance(w, now, { present: true });
  for (const m of r.held) playMatchRec(w, m);
  advance(w, now, { present: true });
  for (const c of [...w.cards]) resolveCard(w, c.id, 0);
  if (me.rr < 2300 && w.stage === 'captain') soloSession(w, now, rng, 'sensible', 'auto', { captain: true });
  const o = userOrg(w)!;
  if (o.tier !== lastTier) { console.log(`day ${((now - w.epoch) / 24 / HOUR).toFixed(1)} week ${w.week} tier ${tierLabel(o.tier)} money ${o.money} fans ${o.fans} rank ${rankName(me.rr)} stage ${w.stage}`); lastTier = o.tier; }
}
const o = userOrg(w)!;
console.log('final', tierLabel(o.tier), 'partner', o.partner, 'money', o.money, 'trophies', o.trophies.length, 'sim time', ((Date.now() - tStart) / 1000).toFixed(1), 's');
console.log(w.feed.slice(-12).map((f) => `${f.key}: ${f.text}`).join('\n'));
