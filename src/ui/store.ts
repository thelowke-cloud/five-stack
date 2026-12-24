// Save to IndexedDB with a version number and a migration path. Export and import a save file.
import { reactOf } from '../engine/player';
import { SAVE_VERSION, type World, emptyLedger } from '../engine/world';
import { START_POOL } from '../engine/maps/maps';
import { starterBook } from '../engine/plays';
import { newBiz } from '../engine/business';
import { dayOf, DAY_MS, SOLO_DAILY } from '../engine/days';

const DB = 'five-stack';
const STORE = 'saves';
const KEY = 'slot1';

function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { r.result.createObjectStore(STORE); };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

export async function saveWorld(w: World): Promise<void> {
  const db = await open();
  await new Promise<void>((res, rej) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(JSON.stringify(w), KEY);
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
  db.close();
}

export async function loadWorld(): Promise<World | null> {
  try {
    const db = await open();
    const raw = await new Promise<string | undefined>((res, rej) => {
      const tx = db.transaction(STORE, 'readonly');
      const q = tx.objectStore(STORE).get(KEY);
      q.onsuccess = () => res(q.result as string | undefined);
      q.onerror = () => rej(q.error);
    });
    db.close();
    if (!raw) return null;
    return migrate(JSON.parse(raw));
  } catch { return null; }
}

export async function clearSave(): Promise<void> {
  const db = await open();
  await new Promise<void>((res) => { const tx = db.transaction(STORE, 'readwrite'); tx.objectStore(STORE).delete(KEY); tx.oncomplete = () => res(); });
  db.close();
}

/** Bring an older save up to the current shape. Each step only adds what the next version needs. */
let migratedFrom: number | null = null;
/** The save version the last load came from, when an update changed the save (null when it did not). */
export function lastMigration(): number | null { return migratedFrom; }
export function migrate(raw: Record<string, unknown>): World {
  const w = raw as unknown as World & Record<string, unknown>;
  let v = (w.version as number) ?? 1;
  migratedFrom = v < SAVE_VERSION ? v : null;
  if (v < 2) {
    // v2 added skins, facilities and the season ledger
    w.skins ??= []; w.facilities ??= { bootcamp: 0, gaming: 0, analysis: 0 }; w.ledgerSeason ??= emptyLedger();
    v = 2;
  }
  if (v < 3) {
    // v3 added practice focus, training focus and income tracking
    w.practiceFocus ??= {}; w.trainingFocus ??= null; w.stats ??= { incomeBySource: emptyLedger(), gamesPlayed: 0 };
    w.moments ??= []; w.cardLog ??= [];
    v = 3;
  }
  if (v < 4) {
    // v4 added playbooks (style, familiarity, tendency profile, match records), reviews and prep slots.
    // Org playbooks are created on first use from the org's tier; only the new containers are set here.
    w.reviews ??= {}; w.scrims ??= []; w.relations ??= {};
    v = 4;
  }
  if (v < 5) {
    // v5 (perception round): every player gets a reaction time, derived from current aim and age
    for (const p of Object.values(w.players)) reactOf(p, w.week);
    v = 5;
  }
  if (v < 6) {
    // v6 (round 4): the map pool (the five maps the save already knew), your playbook (starter plays; bots derive
    // theirs), and no stored plan for a match that may no longer exist
    w.pool ??= [...START_POOL];
    const me = w.userOrgId ? w.orgs[w.userOrgId] : null;
    if (me && !me.book) me.book = starterBook(undefined, w.pool);
    w.vetoPlan = undefined; w.lineupFor = undefined;
    v = 6;
  }
  if (v < 7) {
    // v7 (round 5): the game calendar. The world's clock stays where it was left (it only moves by sleeping now);
    // pending real-time timers become days: a scout trip ends within four days, focus starts the day full, the
    // solo stage gets its savings, and your matches that were waiting stay waiting (they are today's).
    w.day = dayOf(w);
    const s = w.solo;
    s.focus = Math.max(s.focus ?? 100, 100); s.cash ??= SOLO_DAILY.start; s.dayGames = 0; s.dayDrills = 0; s.breaks = 0; s.drills = 0; s.reps ??= s.rankedGames ?? 0;
    for (const sc of w.scouts) if (sc.trip && sc.trip.doneAt > w.now) { sc.trip.doneAt = Math.min(sc.trip.doneAt, w.now + 4 * DAY_MS); sc.busyUntil = sc.trip.doneAt; }
    v = 7;
  }
  if (v < 8) {
    // v8 (round 5b): one choice before a game. The plan a save already had is kept as its Custom card, selected;
    // the lobby drawn ahead gets its map when it is next drawn.
    const s = w.solo;
    if (s.plan && !s.custom) { s.custom = { name: 'My plan', plan: { ...s.plan } }; s.style = 'custom'; }
    s.stylesSeen ??= [];
    s.next = undefined;
    v = 8;
  }
  if (v < 9) {
    // v9 (round 6): the business. New ledger lines, no backer yet, a fifth of the prizes to the players. Teams get
    // their home region from their rosters the first time it is asked (regions.ts); contracts carry no clauses.
    for (const l of [w.ledger, w.ledgerSeason, w.stats.incomeBySource]) for (const k of ['backer', 'cut', 'shares', 'content'] as const) l[k] ??= 0;
    w.biz ??= newBiz();
    v = 9;
  }
  w.version = SAVE_VERSION;
  return w;
}

export function exportSave(w: World): Blob { return new Blob([JSON.stringify({ app: 'five-stack', version: SAVE_VERSION, world: w })], { type: 'application/json' }); }
export async function importSave(file: File): Promise<World> {
  const txt = await file.text();
  const data = JSON.parse(txt);
  if (data?.app !== 'five-stack' || !data.world) throw new Error('Not a Five Stack save.');
  return migrate(data.world);
}
