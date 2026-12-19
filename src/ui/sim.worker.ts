// Runs match simulations off the main thread so the screen never freezes while a match is computed.
import { playMatch, type MatchSide, type MatchCtx, type LiveCalls } from '../engine/match';

interface Job { id: number; sa: MatchSide; sb: MatchSide; ctx: MatchCtx; calls?: [string, LiveCalls][] }
self.onmessage = (e: MessageEvent<Job>) => {
  const { id, sa, sb, ctx, calls } = e.data;
  const map = new Map(calls ?? []);
  const hook = calls ? (st: { map: number; round: number }) => map.get(`${st.map}:${st.round}`) : undefined;
  try { (self as unknown as Worker).postMessage({ id, res: playMatch(sa, sb, ctx, hook) }); }
  catch (err) { (self as unknown as Worker).postMessage({ id, err: String(err) }); }
};
