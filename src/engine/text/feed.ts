import { agree, sentenceCase } from './grammar';
// Feed lines: one line, at most 90 characters, rendered once when the item is created.
import { Rng } from '../rng';
import type { World, FeedItem } from '../world';
import { FEED } from './feedTemplates';
import { chooseLine, fill, type LineMemory, newMemory } from './lines';

const mems = new WeakMap<World, LineMemory>();
export function feedMemory(w: World): LineMemory {
  let m = mems.get(w);
  if (!m) { m = { ...newMemory(600), recent: (w as World & { feedRecent?: string[] }).feedRecent ?? [] }; mems.set(w, m); }
  return m;
}

export function renderFeed(w: World, it: FeedItem): string {
  const mem = feedMemory(w);
  const rng = new Rng(`feed:${w.seed}:${it.id}`);
  let line = chooseLine(mem, FEED, [it.key], it.slots, rng);
  if (!line) {
    const opts = FEED[it.key];
    line = opts?.length ? fill(opts[it.id % opts.length], it.slots) : `${it.key}`;
  }
  for (const k of ['opp', 'rival', 'team', 'org']) { const v = it.slots[k]; if (typeof v === 'string') line = agree(line, v); }
  line = sentenceCase(line);
  (w as World & { feedRecent?: string[] }).feedRecent = mem.recent.slice(-600);
  if (line.length > 90) line = line.slice(0, 89).replace(/\s+\S*$/, '') + '.';
  return line;
}
