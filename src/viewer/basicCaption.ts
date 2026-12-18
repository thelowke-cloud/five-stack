// Minimal caption for the harness: one line from the latest notable event.
import { type Timeline, aliveCount } from './timeline';

export function basicCaption(tl: Timeline, t: number, names: string[], mine: 'atk' | 'def'): string {
  let line = '';
  const a = aliveCount(tl, 'atk', t), d = aliveCount(tl, 'def', t);
  for (const k of tl.kills) if (k.t <= t) line = k.first ? `${names[k.p]} opens it.` : k.trade ? `${names[k.p]} trades it back.` : `${names[k.p]} takes ${names[k.v]}.`;
  if (t >= tl.plantT) line = `Spike down. ${line}`;
  if (t >= tl.endT) line = tl.winner === mine ? `Round to you. ${tl.reason === 'spike' ? 'It blows.' : tl.reason === 'defuse' ? 'Defused.' : ''}` : `Round lost. ${tl.reason === 'time' ? 'Clock ran out.' : ''}`;
  return `${line} ${a}v${d}`.trim();
}
