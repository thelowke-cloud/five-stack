// The interactive veto (round 4): before a match you play, one tap per ban or pick; the other team answers at once.
// Each map row says what you know: your depth and experience there, and theirs as far as your reviews show it.
import type { App, Screen } from '../app';
import { esc, icon, toast } from '../dom';
import { userMatchArgs, userOrg, poolOf } from '../../engine/game';
import { vetoSeq, vetoChoice, type MatchResult } from '../../engine/match';
import { mapStrength, playOf, reviewedRecs } from '../../engine/playbook';
import { decodePl } from '../../engine/plays';
import { Rng } from '../../engine/rng';
import { cap, oppOf } from '../helpers';

let steps: MatchResult['veto'] = [];
let forMatch = '';

const vetoView: Screen = {
  render(app, id) {
    const w = app.w!; const m = id ? w.matches[id] : undefined; const o = userOrg(w);
    const head = `<div class="ohead"><button class="back" data-act="back">${icon('back')}</button><h1>Veto</h1></div>`;
    if (!m || !o || m.played) return `${head}<div class="panel dim">No match to veto.</div>`;
    if (forMatch !== m.id) { forMatch = m.id; steps = w.vetoPlan?.matchId === m.id ? [...w.vetoPlan.veto] : []; }
    const opp = w.orgs[oppOf(w, m)];
    const seq = vetoSeq(m.bo);
    const done = steps.length > seq.length;
    const k = steps.length;
    const act = k < seq.length ? seq[k] : null;
    const recs = opp ? reviewedRecs(w, opp.id) : [];
    const oppPlayed = (mp: string) => (opp ? playOf(w, opp).recs.filter((r) => r.m === mp && !r.sc).length : 0);
    const onTape = (mp: string) => new Set(recs.filter((r) => r.m === mp).flatMap((r) => Object.keys(decodePl(mp, r.pl)))).size;
    const bar = (v: number) => `<div class="bar fam"><i style="width:${Math.round(v * 100)}%"></i></div>`;
    // round 5: every map is a card. Open cards can be pressed; banned and picked ones stay in place with who did it.
    const card = (mp: string) => {
      const me = mapStrength(w, o, mp);
      const st = steps.find((x) => x.map === mp);
      const who = st ? (st.team === 0 ? o.tag : st.team === 1 ? opp?.tag ?? '?' : '') : '';
      const state = !st ? 'open' : st.action === 'ban' ? 'banned' : st.action === 'pick' ? 'picked' : 'decider';
      const label = state === 'banned' ? `Banned by ${who}` : state === 'picked' ? `Picked by ${who}` : state === 'decider' ? 'Decider' : act ? `Tap to ${act}` : '';
      return `<button class="veto-card ${state} ${st?.team === 0 ? 'ours' : ''}" data-act="vetoTap" data-arg="${mp}" data-testid="veto-${mp}" ${!st && act ? '' : 'disabled'} aria-pressed="${!!st}">
        <div class="vc-top"><b>${esc(cap(mp))}</b><span class="vc-state">${esc(label)}</span></div>
        <div class="vc-bar">${bar(me.total)}</div>
        <div class="vc-s">You: book ${Math.round(me.depth * 100)} · played ${Math.round(me.exp * 6)}</div>
        <div class="vc-s">${esc(opp?.tag ?? 'Them')}: played ${oppPlayed(mp)}${recs.length ? ` · ${onTape(mp)} on tape` : ''}</div></button>`;
    };
    const all = poolOf(w);
    return `${head}
      <div class="panel" data-testid="veto"><h2><span>bo${m.bo} vs ${esc(opp?.name ?? '?')}</span><span class="dim">${done ? 'done' : act ? `your ${act}` : ''}</span></h2>
        <div class="veto-grid">${all.map(card).join('')}</div>
        <div class="btns mt">${done ? `<button class="btn primary" data-act="vetoLock" data-testid="veto-lock">Lock it in</button>` : ''}<button class="btn" data-act="vetoReset">Start over</button><button class="btn" data-act="vetoOrders" data-testid="veto-orders">Use my standing orders</button></div>
        <div class="dim mt" style="font-size:12px">Book: how many plays you run on the map and how well you know them. They answer from their own read of you.</div></div>`;
  },
  unmount() { forMatch = ''; },
  actions: {
    vetoTap: (app, mp) => {
      const w = app.w!; const m = w.matches[forMatch]; if (!m) return;
      const seq = vetoSeq(m.bo);
      if (steps.length >= seq.length || steps.some((s) => s.map === mp)) return;
      steps.push({ team: 0, action: seq[steps.length], map: mp });
      const { sa, sb } = userMatchArgs(w, m);
      const pool = () => poolOf(w).filter((x) => !steps.some((s) => s.map === x));
      const rng = new Rng(`veto:${m.id}:${steps.length}`);
      if (steps.length < seq.length) { const c = vetoChoice(sb, sa, seq[steps.length], pool(), rng); steps.push({ team: 1, action: seq[steps.length], map: c }); }
      if (steps.length >= seq.length) steps.push({ team: null, action: 'decider', map: pool()[0] });
      app.render();
    },
    vetoReset: (app) => { steps = []; app.render(); },
    vetoLock: (app) => {
      const w = app.w!; w.vetoPlan = { matchId: forMatch, veto: [...steps] };
      const maps = steps.filter((s) => s.action !== 'ban').map((s) => cap(s.map));
      toast(`Maps: ${maps.join(', ')}.`); app.save(true); app.back();
    },
    vetoOrders: (app) => { const w = app.w!; if (w.vetoPlan?.matchId === forMatch) w.vetoPlan = undefined; steps = []; app.save(true); app.back(); },
  },
};
export const VIEWS: Record<string, Screen> = { veto: vetoView };
