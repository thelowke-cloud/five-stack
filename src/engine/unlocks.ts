// The continuous unlock track. Everything you do feeds one number (track points); the menu starts
// small and grows as it rises. Promotions add a big unlock each (the division unlocks in ladder.ts).
// Every unlock is shown before it opens, with its condition, and gets a reveal with a button to it.
import type { World } from './world';
import { UNLOCKS as DIVISION_UNLOCKS, peakTier } from './ladder';
import { tierIndex, tierLabel, moment } from './game';
import { rankName } from './player';

export interface TrackItem {
  id: string;
  name: string;
  what: string;
  xp: number;              // track points needed (0: only the other condition)
  team?: boolean;          // team stage only (counted from the day the team is formed)
  tier?: string;           // division needed (a promotion unlock)
  rr?: number;             // round 5: peak ranked rating needed (drills open as their stat starts to matter)
  go: string;              // where the reveal's button goes: "view" or "view|arg"
  big?: boolean;
}

/** What each thing you do is worth on the track. */
export const TRACK_POINTS = {
  ranked: 2, rankedPlayed: 4, rankedWin: 1, rankUp: 4, placed: 3, pug: 1, drill: 0.5, review: 1, tryout: 3,
  teamFormed: 6, teamMatch: 2, teamMatchWatched: 3, teamWin: 1, promotion: 10, trophy: 8, milestone: 3,
} as const;

/** The authored track. Solo first, then the team stage. Division unlocks are merged in from ladder.ts. */
const AUTHORED: TrackItem[] = [
  // solo queue
  { id: 'risk', name: 'Risk', what: 'Choose how much you gamble: safe, normal or aggressive.', xp: 4, go: 'plan' },
  { id: 'pugs', name: 'Pick-up games', what: 'Five strangers, one map. Where you meet people.', xp: 8, go: 'pugs' },
  { id: 'warmup', name: 'Warm-up', what: 'A warm-up or the reaction drill before a game: a better start.', xp: 12, go: 'plan' },
  { id: 'cones', name: 'Vision cones', what: 'Tap a player in the viewer to see where they are looking.', xp: 14, go: 'ranked' },
  { id: 'priority', name: 'Priority', what: 'Play for kills, for the round, or for your teammates.', xp: 17, go: 'plan' },
  { id: 'review', name: 'Post-game review', what: 'Pick a death, a lost clutch or a round you called: a small, specific gain.', xp: 22, go: 'ranked' },
  { id: 'movement', name: 'Movement', what: 'Run, mixed or quiet: speed against noise.', xp: 25, go: 'plan' },
  { id: 'jobs', name: 'Every job', what: 'Every job is open to you, not only the ones your role suggests.', xp: 28, go: 'plan' },
  { id: 'money', name: 'Money habit', what: 'Force more or save more than the team does.', xp: 34, go: 'plan' },
  { id: 'tryouts', name: 'Tryouts', what: 'Ladder teams invite you to try out once you are ranked Gold.', xp: 40, go: 'tryouts' },
  { id: 'teamView', name: 'Team view', what: 'Watch with only what your team knows: enemies when one of yours sees them.', xp: 44, go: 'ranked' },
  { id: 'duo', name: 'Duo queue', what: 'Queue with a contact: a little better teamwork.', xp: 47, go: 'plan' },
  { id: 'where', name: 'Where', what: 'Pick a preferred site on attack and on defence.', xp: 54, go: 'plan' },
  { id: 'weekly', name: 'Weekly focus', what: 'One stat a week: its drills count 30% more.', xp: 62, go: 'train' },
  { id: 'presets', name: 'Plan presets', what: 'Save a plan and load it in one tap.', xp: 70, go: 'plan' },
  { id: 'lobby', name: 'Lobby manner', what: 'Carry quietly, call the shots or flame: who notices you changes.', xp: 80, go: 'plan' },
  { id: 'mapPick', name: 'Map choice', what: 'Queue for the map you want.', xp: 90, go: 'plan' },
  { id: 'agentPick', name: 'Agent choice', what: 'Queue as the agent you want.', xp: 100, go: 'plan' },
  // round 5: drills open as their stat starts to matter at your rank (the measured curve, level.ts). The aim trainer
  // and VOD review (game sense) are open from the start: they matter from Iron.
  { id: 'drill-cons', name: 'Routine drills', what: 'Consistency starts to count from Silver: the same warm-up, the same time, every day.', xp: 6, rr: 600, go: 'train' },
  { id: 'drill-util', name: 'Lineups', what: 'From Gold, utility thrown well starts to win rounds: one smoke at a time.', xp: 10, rr: 900, go: 'train' },
  { id: 'drill-clutch', name: 'Retake drills', what: 'From Platinum, late rounds are closer: 1v2s until they stop hurting.', xp: 14, rr: 1200, go: 'train' },
  { id: 'drill-comms', name: 'Calling practice', what: 'From Diamond, what you say decides trades: saying less, sooner.', xp: 18, rr: 1500, go: 'train' },
  // team stage (points counted from the day the team was formed)
  { id: 'compete', name: 'Compete', what: 'Tables, brackets and the season calendar.', xp: 0, team: true, go: 'compete' },
  { id: 'squad', name: 'Squad', what: 'Your five, the bench, contracts.', xp: 0, team: true, go: 'squad' },
  { id: 'book5', name: 'A fifth play', what: 'Five active plays per map and side instead of four.', xp: 30, team: true, go: 'playbook' },
  { id: 'book6', name: 'A sixth play', what: 'Six active plays per map and side.', xp: 72, team: true, go: 'playbook' },
  { id: 'book7', name: 'A seventh play', what: 'Seven active plays per map and side.', xp: 140, team: true, go: 'playbook' },
  { id: 'scout', name: 'Scouting', what: 'Send a scout on a trip; they come back with names.', xp: 6, team: true, go: 'scout' },
  { id: 'org', name: 'The org', what: 'Money, sponsors, fans and the budget.', xp: 14, team: true, go: 'org' },
  { id: 'quickCups', name: 'Quick cups', what: 'Nothing due? Enter a quick online cup.', xp: 24, team: true, go: 'compete' },
  { id: 'trials', name: 'Trials', what: 'Bring a prospect in for a trial week before signing.', xp: 36, team: true, go: 'scout' },
  { id: 'vod', name: 'VOD library', what: 'Review more of an opponent\u2019s maps before you play them.', xp: 50, team: true, go: 'tactics' },
  { id: 'teamPlan', name: 'Your plan in team play', what: 'Your own plan and clutch cards in team matches.', xp: 64, team: true, go: 'plan' },
  { id: 'facilities', name: 'Facilities', what: 'Gaming house and analysis room upgrades.', xp: 80, team: true, go: 'org' },
  { id: 'rankings', name: 'World rankings', what: 'Every team in the world, with movement.', xp: 100, team: true, go: 'rankings' },
  { id: 'records', name: 'Records book', what: 'Hall of fame and records; bots can break yours.', xp: 125, team: true, go: 'records' },
  { id: 'statsHub', name: 'Stats hub', what: 'Per-map win rates, heatmaps, radar charts over time.', xp: 150, team: true, go: 'stats' },
  { id: 'replays', name: 'Replay archive', what: 'Pin rounds you want to keep.', xp: 180, team: true, go: 'replays' },
  { id: 'awards', name: 'Season awards', what: 'Who was best this season, on its own page.', xp: 215, team: true, go: 'awards' },
];
/** After the authored track, small things keep coming so the track never runs dry: card colours in solo
 *  queue, then team colours and replay pin slots in the team stage. Spacing follows the measured rate of
 *  track points per minute of play (PACING.md): about one every 30 to 40 minutes. */
export const COLOURS = ['#C8F250', '#4FD1C5', '#F2C14E', '#FF7A66', '#9F8CFF', '#6FB7FF', '#F59BD0', '#E8E8E8', '#8EDC6A', '#FFA94D', '#5CE1E6', '#D3A6FF'];
const SOLO_TAIL = { start: 115, step: 16, n: 8 };
const TEAM_TAIL = { start: 250, step: 48, n: 46 };   // 11 colours, then pins up to 38 in all
export const BASE_PINS = 3;

export function trackItems(): TrackItem[] {
  const div: TrackItem[] = DIVISION_UNLOCKS.map((u) => ({ id: u.key, name: u.name, what: u.what, xp: 0, team: true, tier: u.tier, go: u.key === 'scrims' ? 'compete' : u.key === 'halftime' ? 'tactics' : u.key === 'analyst' || u.key === 'bootcamp' ? 'staff' : u.key === 'sponsors' ? 'org' : 'compete', big: true }));
  const solo: TrackItem[] = Array.from({ length: SOLO_TAIL.n }, (_, i) => ({ id: `card${i + 1}`, name: 'Card colour', what: 'A new colour for your player card.', xp: SOLO_TAIL.start + i * SOLO_TAIL.step, go: 'player' }));
  const team: TrackItem[] = Array.from({ length: TEAM_TAIL.n }, (_, i) => {
    const xp = TEAM_TAIL.start + i * TEAM_TAIL.step;
    const ci = Math.floor(i / 2) + 1;
    return i % 2 === 0 && ci < COLOURS.length
      ? { id: `colour${ci}`, name: 'Team colour', what: 'A new team colour for the org.', xp, team: true, go: 'org' }
      : { id: `pin${i + 1}`, name: 'Replay pin', what: 'One more pinned replay in the archive.', xp, team: true, go: 'replays' };
  });
  return [...AUTHORED, ...div, ...solo, ...team];
}
let byId: Map<string, TrackItem> | null = null;
const BY_ID = { get: (id: string) => (byId ??= new Map(trackItems().map((t) => [t.id, t]))).get(id) };

export interface TrackState { xp: number; teamXp: number; got: string[]; log: { id: string; at: number; play: number }[]; playSec: number }
export function newTrack(): TrackState { return { xp: 0, teamXp: 0, got: [], log: [], playSec: 0 }; }
export function trackOf(w: World): TrackState {
  // a save from before the track: everything it could already use stays open
  w.track ??= { ...newTrack(), got: trackItems().filter((t) => !t.tier && (!t.team || w.stage !== 'solo')).map((t) => t.id) };
  return w.track;
}

function meets(w: World, t: TrackItem, s: TrackState): boolean {
  if (t.team && w.stage === 'solo') return false;
  if (t.tier && peakTier(w) < tierIndex(t.tier)) return false;
  if (t.rr && (w.players[w.userPlayerId]?.peakRr ?? 0) < t.rr) return false;
  return (t.team ? s.teamXp : s.xp) >= t.xp;
}

/** Is a feature open? Ids not on the track are always open. Old saves (no track) open everything solo. */
export function isOpen(w: World, id: string): boolean {
  const t = BY_ID.get(id); if (!t) return true;
  const s = trackOf(w);
  return s.got.includes(id) || meets(w, t, s);
}

/** Why it is still locked, in one line. */
export function lockReason(w: World, id: string): string {
  const t = BY_ID.get(id); if (!t) return '';
  const s = trackOf(w);
  if (t.team && w.stage === 'solo') return 'Opens once you have a team.';
  if (t.tier && peakTier(w) < tierIndex(t.tier)) return `Opens in ${tierLabel(t.tier)}.`;
  if (t.rr && (w.players[w.userPlayerId]?.peakRr ?? 0) < t.rr) return `Opens at ${rankName(t.rr)}, where the stat starts to matter.`;
  const left = Math.ceil(t.xp - (t.team ? s.teamXp : s.xp));
  return `Opens in ${left} track point${left === 1 ? '' : 's'}: ${left <= 3 ? 'about a game' : `about ${Math.ceil(left / 2.5)} games`}.`;
}

/** The next n unlocks, with progress 0..1. */
export function nextUnlocks(w: World, n = 2): { item: TrackItem; progress: number; reason: string }[] {
  const s = trackOf(w);
  const items = trackItems().filter((t) => !s.got.includes(t.id));
  // solo items first while solo; in the team stage only team items (and leftover solo ones)
  // solo items first while solo (then what the team stage brings); division unlocks only one step ahead
  const pool = items.filter((t) => !t.tier || peakTier(w) + 1 >= tierIndex(t.tier));
  const val = (t: TrackItem) => (w.stage === 'solo' && t.team ? 1e6 : 0) + (t.tier ? tierIndex(t.tier) * 1000 : 0) + (t.rr ? t.rr / 10 : 0) + t.xp;
  return pool.sort((a, b) => val(a) - val(b)).slice(0, n).map((item) => {
    const have = item.team ? s.teamXp : s.xp;
    const prev = trackItems().filter((t) => !!t.team === !!item.team && !t.tier && t.xp < item.xp).reduce((m, t) => Math.max(m, t.xp), 0);
    const peak = w.players[w.userPlayerId]?.peakRr ?? 0;
    const progress = item.tier ? 0 : item.rr && peak < item.rr ? Math.max(0, Math.min(1, peak / item.rr)) : Math.max(0, Math.min(1, (have - prev) / Math.max(1, item.xp - prev)));
    return { item, progress, reason: lockReason(w, item.id) };
  });
}

/** Add track points (and active play seconds); open whatever is now met, each with a reveal. */
export function addTrack(w: World, points: number, playSec = 0, now = w.now): TrackItem[] {
  const s = trackOf(w);
  s.xp += points;
  if (w.stage !== 'solo') s.teamXp += points;
  s.playSec += playSec;
  return checkUnlocks(w, now);
}

export function checkUnlocks(w: World, now = w.now): TrackItem[] {
  const s = trackOf(w);
  const fresh: TrackItem[] = [];
  for (const t of trackItems()) {
    if (s.got.includes(t.id) || !meets(w, t, s)) continue;
    s.got.push(t.id);
    s.log.push({ id: t.id, at: now, play: Math.round(s.playSec) });
    fresh.push(t);
  }
  // one reveal per batch (the first, with the rest named), so a promotion does not bury the screen
  if (fresh.length && !w.flags.quietUnlocks) {
    const [a, ...rest] = fresh;
    moment(w, 'unlock', a.name, a.what, { unlock: rest.length ? `Also: ${rest.map((r) => r.name).join(', ')}` : undefined, go: a.go });
  }
  return fresh;
}

/** Colours you can pick (card in solo, team colour after). */
export function coloursOpen(w: World): string[] {
  const got = new Set(trackOf(w).got);
  const n = [...got].filter((id) => id.startsWith(w.stage === 'solo' ? 'card' : 'colour')).length;
  return COLOURS.slice(0, 1 + n);
}
/** How many replays you can pin. */
export function pinSlots(w: World): number { return BASE_PINS + trackOf(w).got.filter((id) => id.startsWith('pin')).length; }
