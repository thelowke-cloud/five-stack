// The main thread's side of the sim worker. Falls back to running in place where workers do not exist.
import { playMatch, type MatchSide, type MatchCtx, type MatchResult, type LiveCalls } from '../engine/match';

let worker: Worker | null = null;
let seq = 1;
const waiting = new Map<number, { ok: (r: MatchResult) => void; bad: (e: Error) => void }>();
function getWorker(): Worker | null {
  if (worker) return worker;
  if (typeof Worker === 'undefined') return null;
  try {
    worker = new Worker(new URL('./sim.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<{ id: number; res?: MatchResult; err?: string }>) => {
      const w = waiting.get(e.data.id); if (!w) return;
      waiting.delete(e.data.id);
      if (e.data.res) w.ok(e.data.res); else w.bad(new Error(e.data.err ?? 'sim failed'));
    };
    worker.onerror = () => { worker = null; };
  } catch { worker = null; }
  return worker;
}

/** Simulate a match off the main thread. Same inputs, same result as playMatch (the sim is seeded). */
export function runMatch(sa: MatchSide, sb: MatchSide, ctx: MatchCtx, calls?: Map<string, LiveCalls>): Promise<MatchResult> {
  const wk = getWorker();
  if (!wk) {
    const hook = calls ? (st: { map: number; round: number }) => calls.get(`${st.map}:${st.round}`) : undefined;
    return Promise.resolve(playMatch(sa, sb, ctx, hook));
  }
  const id = seq++;
  return new Promise((ok, bad) => {
    waiting.set(id, { ok, bad });
    // plain data only: a structured clone of the sides
    wk.postMessage({ id, sa, sb, ctx, calls: calls ? [...calls.entries()] : undefined });
  });
}
