import { describe, it, expect } from 'vitest';
import { createWorld } from '../../src/engine/game';
import { playRanked } from '../../src/engine/solo';
import { PLAY_STYLES, STYLE_ORDER } from '../../src/engine/styles';
import { STAT_LABEL } from '../../src/engine/types';

// Round 5b: each card's "Trains X and Y" names the two stats its games grow most (full sim, stats reset each game).
const WORD: Record<string, string> = { ...Object.fromEntries(Object.entries(STAT_LABEL).map(([k, v]) => [k, v.toLowerCase()])), sense: 'game sense' };
describe('what each play style trains', () => {
  for (const st of STYLE_ORDER) it(`${st}: the card names its two biggest gains`, () => {
    const w = createWorld(`trt:${st}`, 1_700_000_000_000, 'bot');
    const me = w.players[w.userPlayerId]; w.solo.placementsLeft = 0;
    const sum: Record<string, number> = {};
    for (let i = 0; i < 120; i++) {
      me.stats = { aim: 45, sense: 45, util: 45, clutch: 45, comms: 45, cons: 45 }; me.rr = 1200; w.solo.focus = 100; w.solo.reps = 0;
      for (const g of playRanked(w, w.now, { style: st, foeShift: 0 })?.gains ?? []) sum[g.stat] = (sum[g.stat] ?? 0) + g.gain;
    }
    const ranked = Object.entries(sum).sort((a, b) => b[1] - a[1]).map(([k]) => WORD[k] ?? k);
    const card = PLAY_STYLES[st].trains.toLowerCase();
    // the biggest gain is on the card, and every stat the card names is among the top three (second places can be
    // near ties: carry's clutch, comms and utility are within 0.02 of each other)
    expect(card, `${st}: ${ranked.join(', ')}`).toContain(ranked[0]);
    const named = Object.values(WORD).filter((x) => new RegExp(`\\b${x}\\b`).test(card));
    for (const k of named) expect(ranked.slice(0, 3), `${st}: ${ranked.join(', ')}`).toContain(k);
  });
});
