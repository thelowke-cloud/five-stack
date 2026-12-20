import './styles/fonts.css';
import './ui/styles.css';
import { App } from './ui/app';

const app = new App(document.getElementById('app')!);
(window as unknown as { __fs: unknown }).__fs = {
  app,
  // test hook (round 5): move the calendar on by engine hours, your matches on Autopilot (as if slept through)
  away: async (hours: number) => { app.devAdvance(hours * 3600_000); },
  // test hook: sleep n nights the way the Sleep button does (playing today's match on Autopilot first if one waits)
  sleep: async (n = 1) => { const { sleepNights } = await import('./ui/screens/day'); for (let i = 0; i < n; i++) sleepNights(app); app.render(); },
  // test hooks: the one back path (as the hardware button uses it), leave the title screen
  back: () => app.back(),
  // test hook: the live viewer's state
  live: async () => (await import('./ui/screens/live')).liveState(),
  // test hook: add unlock-track points quietly (no reveals)
  track: async (n: number) => { const u = await import('./engine/unlocks'); const w = app.w!; w.flags.quietUnlocks = 1; u.addTrack(w, n); delete w.flags.quietUnlocks; app.render(); },
  // dev hook for screenshots: a stage invitational with your team in it (double elimination)
  devStage: async () => { const { devStageEvent } = await import('./engine/game'); const id = devStageEvent(app.w!); app.render(); return id; },
  // dev hook for screenshots: skip the solo stage with the best contacts available
  devTeam: async () => {
    const w = app.w!; const { formTeam } = await import('./engine/solo');
    const me = w.players[w.userPlayerId]; me.peakRr = Math.max(me.peakRr, 1250); me.rr = Math.max(me.rr, 1250);
    const fa = Object.values(w.players).filter((p) => !p.contract && !p.retired && !p.isUser).sort((a, b) => b.rr - a.rr).slice(10, 14);
    formTeam(w, 'Night Shift', 'NSF', fa.map((p) => p.id), app.now());
    // a test shortcut: the team stage with every track item it could have by now
    const { trackOf, trackItems } = await import('./engine/unlocks');
    const tr = trackOf(w); w.flags.quietUnlocks = 1; for (const t of trackItems()) if (!t.tier && !t.id.startsWith('colour') && !tr.got.includes(t.id)) tr.got.push(t.id); delete w.flags.quietUnlocks;
    w.moments.forEach((m) => { if (m.kind === 'unlock') m.seen = true; });
    app.titleMode = false; app.stack = []; app.render();
  },
};
void app.boot();

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => {}); });
}
