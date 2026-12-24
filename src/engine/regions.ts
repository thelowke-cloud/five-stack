// Round 6: regions, kept light. An org has a home region: most of its players come from there (so they share a language),
// and the region's lean colours how it plays. The ladder is mostly your home region; the circuit draws from all of them.
import { REGIONS, REGION_BY_ID, type Region } from './names';
import type { World } from './world';
import type { Org } from './types';
import { STYLE_NAME, norm, type StyleBlend } from './style';

/** Share of a team's players from its home region, and of ladder orgs from yours. */
export const HOME = { players: 0.6, ladder: 0.55, lean: 0.25, leanTop: 0.4 };
export function homeRegion(w: World): string { return w.players[w.userPlayerId]?.region ?? 'central'; }
/** An org's home region. Older saves have none: it is where most of its players are from. */
export function regionOf(w: World, o: Org): string {
  if (o.region) return o.region;
  const n = new Map<string, number>();
  for (const id of o.roster) { const r = w.players[id]?.region; if (r) n.set(r, (n.get(r) ?? 0) + 1); }
  return (o.region = [...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? homeRegion(w));
}
/** The region's lean mixed into a blend: a quarter on the ladder, more at the top, where teams have a school. */
export function leanBlend(b: StyleBlend, region: string | undefined, tier: string): StyleBlend {
  const l = region ? REGION_BY_ID[region]?.lean : undefined; if (!l) return b;
  const k = tier === 'challengers' || tier === 'circuit' ? HOME.leanTop : HOME.lean;
  return norm({ tempo: b.tempo * (1 - k) + (l === 'tempo' ? k : 0), structure: b.structure * (1 - k) + (l === 'structure' ? k : 0), reads: b.reads * (1 - k) + (l === 'reads' ? k : 0) });
}
const KNOWN: Record<Region['lean'], string> = { tempo: 'fast hands', structure: 'utility', reads: 'game sense' };
/** One line for the scouting list: what the region is known for, and how deep it is. */
export function regionLine(id: string): string {
  const r = REGION_BY_ID[id]; if (!r) return '';
  return `${KNOWN[r.lean]}, plays ${STYLE_NAME[r.lean]}, ${r.depth >= 1.1 ? 'deep pool' : r.depth <= 0.8 ? 'few players' : 'fair pool'}${r.talent >= 1.04 ? ', high ceilings' : ''}`;
}
export { REGIONS };
