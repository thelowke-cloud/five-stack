// Drama cards: one sentence, two or three buttons, every button shows its effects as chips.
// Every card is raised by a trigger in the sim (see events/ for the catalogue).
import { markFormer } from './history';
import { Rng, clamp } from './rng';
import type { World, DramaCard, CardChoice, Sponsor } from './world';
import type { Player } from './types';
import { DRAMA_EVENTS } from './events/catalogue';
import { releasePlayer, signPlayer } from './transfers';
import { wageAsk } from './player';
import { retire } from './career';
import { bizAction } from './business';

export function pushCard(w: World, key: string, who: string, whoColor: string, text: string, choices: CardChoice[], data: Record<string, string | number> = {}, ttlWeeks = 3): DramaCard {
  const c: DramaCard = { id: `k${w.idSeq++}`, key, at: w.now, who, whoColor, text, choices, expires: w.week + ttlWeeks, data };
  w.cards.push(c);
  return c;
}

/** Apply the chips on a choice. Chips are the truth: what is shown is what happens. */
export function applyEffects(w: World, card: DramaCard, ch: CardChoice) {
  const org = w.userOrgId ? w.orgs[w.userOrgId] : null;
  const target: Player | null = card.data?.player ? w.players[String(card.data.player)] ?? null : null;
  const team: Player[] = org ? org.roster.slice(0, 5).map((id) => w.players[id]).filter(Boolean) : [w.players[w.userPlayerId]];
  const who = (k: string) => (card.data?.scope === 'team' || k.startsWith('team') ? team : target ? [target] : team);
  for (const e of ch.effects) {
    switch (e.k) {
      case 'morale': case 'teamMorale': for (const p of who(e.k)) p.morale = clamp(p.morale + e.v, 0, 100); break;
      case 'form': for (const p of who(e.k)) p.form = clamp(p.form + e.v, -10, 10); break;
      case 'fatigue': for (const p of who(e.k)) p.fatigue = clamp(p.fatigue + e.v, 0, 100); break;
      case 'fame': for (const p of who(e.k)) p.fame = Math.max(0, p.fame + e.v); break;
      case 'wage': if (target?.contract) target.contract.wage = Math.max(0, target.contract.wage + e.v); break;
      case 'chem': w.flags.chemBonus = clamp((w.flags.chemBonus ?? 0) + e.v, -10, 10); break;
      case 'money': if (org) { org.money += e.v; } break;
      case 'fans': if (org) org.fans = Math.max(0, org.fans + e.v); break;
      case 'rep': if (org) org.rep = clamp(org.rep + e.v, 0, 100); break;
      case 'focus': w.solo.focus = clamp((w.solo.focus ?? 100) + e.v, 0, 100); break;
      case 'rr': { const me = w.players[w.userPlayerId]; me.rr = Math.max(0, me.rr + e.v); me.peakRr = Math.max(me.peakRr, me.rr); break; }
      case 'stat': if (target && card.data?.stat) { const k = String(card.data.stat) as keyof Player['stats']; target.stats[k] = clamp(target.stats[k] + e.v, 1, 99); } break;
      default: break;
    }
  }
}

export function resolveCard(w: World, cardId: string, idx: number): boolean {
  const card = w.cards.find((c) => c.id === cardId);
  if (!card) return false;
  const ch = card.choices[idx];
  if (!ch) return false;
  applyEffects(w, card, ch);
  runAction(w, card, ch);
  w.cards = w.cards.filter((c) => c.id !== cardId);
  w.cardLog.push({ key: card.key, at: w.now, choice: ch.label, text: card.text });
  if (w.cardLog.length > 300) w.cardLog.shift();
  return true;
}

function runAction(w: World, card: DramaCard, ch: CardChoice) {
  const org = w.userOrgId ? w.orgs[w.userOrgId] : null;
  const arg = ch.arg ?? '';
  switch (ch.action) {
    case 'release': { const p = w.players[arg]; if (org && p) releasePlayer(w, org, p); break; }
    case 'resign': { const [id, wage] = arg.split(':'); const p = w.players[id]; if (p?.contract) { p.contract.wage = +wage; p.contract.untilWeek = w.week + 80; p.contract.buyout = +wage * 16; p.contract.clause = undefined; } break; }
    case 'sell': {
      const [id, buyerId] = arg.split(':'); const p = w.players[id]; const buyer = w.orgs[buyerId];
      if (org && p && buyer) { releasePlayer(w, org, p); signPlayer(w, buyer, p, wageAsk(p, w.week)); if (org.isUser) markFormer(w, p.id); }
      break;
    }
    case 'raise': break; // wage chip already applied
    case 'refusePoach': break;
    case 'signSponsor': {
      const offers = (w as unknown as { sponsorOffers?: Record<string, Sponsor> }).sponsorOffers ?? {};
      const sp = offers[arg];
      if (sp) { w.sponsors.push(sp); delete offers[arg]; }
      break;
    }
    case 'bench': { const p = w.players[arg]; if (org && p) { org.roster = [...org.roster.filter((x) => x !== p.id), p.id]; } break; }
    case 'friend': { const [a, b] = arg.split(':'); const pa = w.players[a], pb = w.players[b]; if (pa && pb) { if (!pa.friends.includes(b)) pa.friends.push(b); if (!pb.friends.includes(a)) pb.friends.push(a); } break; }
    case 'unfriend': { const [a, b] = arg.split(':'); const pa = w.players[a], pb = w.players[b]; if (pa && pb) { pa.friends = pa.friends.filter((x) => x !== b); pb.friends = pb.friends.filter((x) => x !== a); } break; }
    case 'addContact': { if (!w.solo.contacts.includes(arg) && w.players[arg]) w.solo.contacts.push(arg); break; }
    case 'reveal': { const p = w.players[arg]; if (p) p.revealed = [...new Set([...p.revealed, ...p.traits])]; break; }
    case 'skipCups': w.flags.skipCups = 1; break;
    case 'joinCups': delete w.flags.skipCups; break;
    case 'bootcamp': w.flags.bootcampUntil = w.week + 2; break;
    case 'trophy': break;
    case 'retire': retire(w, false); break;
    case 'retireCoach': retire(w, true); break;
    default: bizAction(w, ch.action, arg); break;
  }
}

/** Weekly: expire stale cards (taking the first choice), then raise at most two new ones. */
export function onWeekDrama(w: World, rng: Rng) {
  for (const c of [...w.cards]) if (c.expires <= w.week) {
    // unanswered cards resolve on the most passive option (the last one)
    resolveCard(w, c.id, c.choices.length - 1);
  }
  if (w.flags.chemBonus) w.flags.chemBonus *= 0.92;
  let raised = 0;
  const order = rng.shuffle([...DRAMA_EVENTS]);
  for (const ev of order) {
    if (raised >= 2 || w.cards.length >= 4) break;
    if (ev.stages && !ev.stages.includes(w.stage)) continue;
    const last = w.flags[`ev:${ev.key}`] ?? -999;
    if (w.week - last < (ev.cooldown ?? 12)) continue;
    const ctx = ev.trigger(w, rng);
    if (!ctx) continue;
    const built = ev.build(w, ctx, rng);
    if (!built) continue;
    pushCard(w, ev.key, built.who, built.color, built.text, built.choices, { ...ctx.data, ...(built.data ?? {}) }, ev.ttl ?? 3);
    w.flags[`ev:${ev.key}`] = w.week;
    raised++;
  }
}
