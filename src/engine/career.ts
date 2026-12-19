// Career stages: player-captain into owner. Retirement, coaching, staff, facilities, skins.
import { clamp } from './rng';
import type { World, Staff, Skin } from './world';
import type { StatKey } from './types';
import { ageOf, overall } from './player';
import { feed, moment, nid, pickIgl, rngOf, saveRng } from './game';
import { FACILITY_BUILD } from './economy';
import { pushCard } from './drama';
import { chip } from './events/helpers';
import { PACING } from './pacing';
import { unlocked } from './ladder';

/** Raise the retirement question once reactions are clearly going. */
export function retirementCheck(w: World) {
  if (w.stage !== 'captain') return;
  const me = w.players[w.userPlayerId];
  const age = ageOf(me, w.week);
  if (age >= PACING.retireAge + 2 && !w.cards.some((c) => c.key === 'retireNow')) { retire(w, true); return; }
  if (age < PACING.retireAge - 0.5 || w.cards.some((c) => c.key === 'retire')) return;
  if ((w.flags.retireAsked ?? -99) > w.week - 8) return;
  w.flags.retireAsked = w.week;
  pushCard(w, 'retire', 'Your hands', '#A3ACB8', `At ${Math.floor(age)} the reactions are going. Time to run the org instead.`, [
    { label: 'Retire, coach', effects: [chip('teamMorale', 3)], action: 'retireCoach' },
    { label: 'Retire', effects: [], action: 'retire' },
    { label: 'One more split', effects: [chip('form', -1)], action: 'none' },
  ], { player: me.id }, 4);
}

export function retire(w: World, asCoach: boolean) {
  if (w.stage === 'owner') return;
  const me = w.players[w.userPlayerId];
  const org = w.userOrgId ? w.orgs[w.userOrgId] : null;
  if (org) {
    org.roster = org.roster.filter((id) => id !== me.id);
    if (org.igl === me.id) org.igl = pickIgl(w, org);
    // owner money: the retirement buys the org a little runway
    org.money += 15000;
    w.ledger.transfers += 15000;
  }
  me.retired = true;
  me.contract = null;
  w.stage = 'owner';
  w.retiredAt = w.now;
  if (asCoach) {
    const st: Staff = { id: nid(w, 'st'), name: me.handle, role: 'coach', skill: clamp(Math.round((me.stats.sense + me.stats.comms) / 2 + 5), 20, 95), wage: 0, color: '#C8F250', formerPlayer: me.id };
    w.staff = w.staff.filter((s) => s.role !== 'coach');
    w.staff.push(st);
    w.coachId = st.id;
    feed(w, 'coachHired', { player: me.handle }, { important: true });
  }
  feed(w, 'retired', { player: me.handle }, { important: true });
  moment(w, 'retire', 'Retired', asCoach ? `${me.handle} hangs up the mouse and picks up the clipboard.` : `${me.handle} hangs up the mouse. You run the org now.`);
}

// ------------------------------------------------------------------ staff and facilities
const STAFF_POOL: { name: string; color: string }[] = [
  { name: 'Anselm Ferrand', color: '#8FA2FF' }, { name: 'Vida Okafor', color: '#5FD3C6' }, { name: 'Kasper Dahl', color: '#E8C6A0' },
  { name: 'Leda Moretti', color: '#FF9EC2' }, { name: 'Emil Rasku', color: '#9AD86B' }, { name: 'Greta Ilic', color: '#D9D36B' },
];

export function staffMarket(w: World): Staff[] {
  const rng = rngOf(w);
  const out: Staff[] = [];
  const roles: Staff['role'][] = ['coach', 'analyst', 'psych', 'scout'];
  for (let i = 0; i < 6; i++) {
    const role = roles[i % 4];
    const skill = Math.round(rng.range(30, 85));
    const p = STAFF_POOL[(w.week + i) % STAFF_POOL.length];
    out.push({ id: `mk${w.week}-${i}`, name: p.name, color: p.color, role, skill, wage: Math.round((skill * skill) / 18 / 10) * 10 });
  }
  return out;
}

export function hireStaff(w: World, s: Staff): boolean {
  const org = w.userOrgId ? w.orgs[w.userOrgId] : null;
  if (!org || w.staff.some((x) => x.id === s.id)) return false;
  if (s.role === 'analyst' && !unlocked(w, 'analyst')) return false;
  if (s.role === 'scout') {
    w.scouts.push({ id: s.id, name: s.name, color: s.color, skill: s.skill, region: 'central', personality: (['blunt', 'romantic', 'numbers', 'gossip'] as const)[s.skill % 4], wage: s.wage, busyUntil: 0 });
  } else {
    w.staff = w.staff.filter((x) => x.role !== s.role);
    w.staff.push({ ...s, id: nid(w, 'st') });
  }
  feed(w, 'staffHired', { name: s.name, role: s.role }, { important: true });
  return true;
}

export function buildFacility(w: World, kind: 'bootcamp' | 'gaming' | 'analysis'): boolean {
  const org = w.userOrgId ? w.orgs[w.userOrgId] : null;
  const lvl = w.facilities[kind];
  if (!org || lvl >= 3) return false;
  if (kind === 'bootcamp' && !unlocked(w, 'bootcamp')) return false;
  const cost = FACILITY_BUILD[kind][lvl + 1];
  if (org.money < cost) return false;
  org.money -= cost;
  w.ledger.facilities -= cost; w.ledgerSeason.facilities -= cost;
  w.facilities[kind] = lvl + 1;
  feed(w, 'facilityBuilt', { facility: kind, level: lvl + 1 }, { important: true });
  return true;
}

// ------------------------------------------------------------------ skins
// Small confidence bonuses, set bonuses for matching collections, hard cap 5% total.
export const SKIN_SETS = ['Ironbark', 'Tidewater', 'Neon Moth', 'Old Copper'];
export const SKIN_CAP = 0.05;
export function dropSkin(w: World, source: 'win' | 'sponsor' | 'case') {
  const rng = rngOf(w);
  const set = rng.pick(SKIN_SETS);
  const rarity = rng.weighted<Skin['rarity']>(['common', 'rare', 'mythic'], [80, 18, 2]);
  const item = rng.pick(['Rifle', 'Pistol', 'Knife', 'Gloves', 'SMG', 'Sniper']);
  const bonus = rarity === 'mythic' ? 0.01 : rarity === 'rare' ? 0.005 : 0.002;
  const sk: Skin = { id: nid(w, 'sk'), name: `${set} ${item}`, set, rarity, bonus, equipped: false };
  w.skins.push(sk);
  feed(w, 'skinDrop', { skin: sk.name, set }, { important: rarity !== 'common' });
  saveRng(w, rng);
  void source;
  return sk;
}
export function skinTotal(w: World): number {
  const eq = w.skins.filter((s) => s.equipped);
  let b = eq.reduce((s, k) => s + k.bonus, 0);
  const sets = new Map<string, number>(); for (const s of eq) sets.set(s.set, (sets.get(s.set) ?? 0) + 1);
  for (const n of sets.values()) if (n >= 3) b += 0.01;
  return Math.min(SKIN_CAP, b);
}

export function setTrainingFocus(w: World, k: StatKey | null) { w.trainingFocus = k; }

export { overall };
