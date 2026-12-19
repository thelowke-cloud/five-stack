import './styles/fonts.css';
import './ui/styles.css';
import { App } from './ui/app';

const app = new App(document.getElementById('app')!);
(window as unknown as { __fs: unknown }).__fs = {
  app,
  // test hooks: move the injected clock as if the player had been away
  away: async (hours: number) => { app.flushSave(); app.shiftClock(hours * 3600_000); await app.onOpen(); },
  // test hooks: the one back path (as the hardware button uses it), leave the title screen
  back: () => app.back(),
  // test hook: the live viewer's state
  live: async () => (await import('./ui/screens/live')).liveState(),
  // dev hook for screenshots: skip the solo stage with the best contacts available
  devTeam: async () => {
    const w = app.w!; const { formTeam } = await import('./engine/solo');
    const me = w.players[w.userPlayerId]; me.peakRr = Math.max(me.peakRr, 1250); me.rr = Math.max(me.rr, 1250);
    const fa = Object.values(w.players).filter((p) => !p.contract && !p.retired && !p.isUser).sort((a, b) => b.rr - a.rr).slice(10, 14);
    formTeam(w, 'Night Shift', 'NSF', fa.map((p) => p.id), app.now()); app.titleMode = false; app.stack = []; app.render();
  },
};
void app.boot();

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => {}); });
}
