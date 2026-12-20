// One headline for the result screen, built from what happened in the match.
import type { World } from '../world';
import type { MatchResult, PlayerLine } from '../match';
import { agree, sentenceCase } from './grammar';

export function headline(w: World, d: MatchResult, lines: PlayerLine[], won: boolean, opp: string): string {
  return sentenceCase(agree(rawHeadline(w, d, lines, won, opp), opp));
}
function rawHeadline(w: World, d: MatchResult, lines: PlayerLine[], won: boolean, opp: string): string {
  const top = lines[0];
  const low = lines[lines.length - 1];
  const name = (l?: PlayerLine) => (l ? w.players[l.id]?.handle ?? '?' : '?');
  const m = d.maps[d.maps.length - 1];
  const score = d.maps.length === 1 ? `${m.score[0]}-${m.score[1]}` : `${d.mapScore[0]}-${d.mapScore[1]}`;
  const theirs = d.maps.length === 1 ? `${m.score[1]}-${m.score[0]}` : `${d.mapScore[1]}-${d.mapScore[0]}`;   // when they are the subject
  const ot = d.maps.some((x) => x.rounds.length > 24);
  const margin = d.maps.reduce((s, x) => s + Math.abs(x.score[0] - x.score[1]), 0) / d.maps.length;
  const comeback = d.maps.some((x) => { let worst = 0; for (const r of x.rounds) worst = Math.min(worst, r.score[0] - r.score[1]); return worst <= -5 && x.winner === 0; });
  const collapse = d.maps.some((x) => { let best = 0; for (const r of x.rounds) best = Math.max(best, r.score[0] - r.score[1]); return best >= 5 && x.winner === 1; });
  const seed = d.maps.reduce((s, x) => s + x.score[0] * 7 + x.score[1] * 13, 0);
  const pick = (a: string[]) => a[seed % a.length];
  if (won) {
    if (comeback) return pick([`Down five, then not. ${score} over ${opp}.`, `${opp} had it. Then they did not. ${score}.`]);
    if (ot) return pick([`Overtime, ${score}. Everyone needs a lie down.`, `${score} after overtime. ${name(top)} held it together.`]);
    if (top && top.rating >= 1.45) return pick([`${name(top)} posts a ${top.rating.toFixed(2)} and ${opp} file a complaint.`, `${name(top)} plays a different game to the other nine.`]);
    if (margin >= 8) return pick([`${score}. ${opp} were not consulted.`, `${score}, and it was not that close.`]);
    if (low && low.rating < 0.75) return pick([`A ${score} win carried past ${name(low)}'s ${low.rating.toFixed(2)}.`, `Won ${score}. ${name(low)} would rather not discuss it.`]);
    return pick([`${score} over ${opp}. Tidy.`, `${score}. Job done, nothing framed.`]);
  }
  if (collapse) return pick([`Up five, then down thirteen. ${score} to ${opp}.`, `A lead, briefly. ${opp} take it ${theirs}.`]);
  if (ot) return pick([`Overtime, and still not enough. ${score}.`, `${score} in overtime. One round would have done it.`]);
  if (margin >= 8) return pick([`${score}. A learning experience, apparently.`, `${opp} win ${theirs}. The VOD will be unpleasant.`]);
  if (top && top.rating >= 1.35) return pick([`${name(top)} posts a ${top.rating.toFixed(2)} in a ${score} loss. Lonely.`, `${name(top)} did their bit. ${score} anyway.`]);
  return pick([`${opp} take it ${theirs}.`, `${score} to ${opp}. Close enough to hurt.`]);
}
