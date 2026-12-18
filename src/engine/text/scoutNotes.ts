// A scout's note: two short sentences in the scout's own voice, built from what the report shows.
import type { Rng } from '../rng';
import type { Scout } from '../world';
import type { Player } from '../types';
import { NOTE_LINES } from './scoutLines';

export function scoutNote(s: Scout, p: Player, week: number, rng: Rng, looks: number): string {
  const st = p.stats;
  const facts: string[] = [];
  if (st.aim >= 70 && st.util < 40) facts.push('aimNoUtil');
  else if (st.aim >= 72) facts.push('aimHigh');
  else if (st.aim < 35) facts.push('aimLow');
  if (st.comms >= 72 || st.sense >= 74) facts.push('brain');
  if (st.util >= 70) facts.push('utilHigh');
  if (st.cons < 35) facts.push('streaky');
  if (st.cons >= 72) facts.push('steady');
  if (st.clutch >= 72) facts.push('clutch');
  if (p.potential >= 87) facts.push('ceiling');
  if (p.potential < 58) facts.push('noCeiling');
  if ((week - p.birthWeek) / 56 < 18) facts.push('young');
  if (p.traits.includes('ego')) facts.push('ego');
  if (p.traits.includes('hot_head')) facts.push('temper');
  if (!facts.length) facts.push('plain');
  const a = facts[0], b = facts[1] ?? (looks > 1 ? 'again' : 'plain');
  const voice = NOTE_LINES[s.personality];
  const first = rng.pick(voice[a] ?? voice.plain);
  let second = rng.pick(voice[b] ?? voice.plain);
  if (second === first) second = rng.pick(voice.plain.filter((x) => x !== first)) ?? second;
  return `${first} ${second}`.replace(/\{name\}/g, p.handle);
}
