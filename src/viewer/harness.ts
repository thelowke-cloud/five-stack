import '../styles/fonts.css';
import './harness.css';
import { MAP_IDS, getMap } from '../engine/maps/maps';
import { simulateRound, type RoundResult } from '../engine/round';
import { quickTeam } from '../engine/dev';
import { Rng } from '../engine/rng';
import { RoundPlayer } from './player';
import { aliveCount, roundClock } from './timeline';
import { basicCaption } from './basicCaption';

const root = document.getElementById('harness')!;
root.innerHTML = `
  <div class="bar">
    <select id="map">${MAP_IDS.map((m) => `<option>${m}</option>`).join('')}</select>
    <input id="seed" value="1" size="5" />
    <input id="lvl" value="60" size="3" title="level" />
    <select id="width"><option>360</option><option>390</option><option>720</option></select>
    <button id="go">Run</button>
  </div>
  <div class="stage">
    <div class="hud"><span id="rn">R1</span><span id="clock">1:40</span><span id="alive">5v5</span></div>
    <canvas id="cv"></canvas>
    <div class="caption" id="cap"></div>
    <div class="ctrl">
      <button id="pause">Pause</button><button id="x1">1x</button><button id="x2">2x</button><button id="nk">Next kill</button>
      <input id="scrub" type="range" min="0" max="1000" value="0" />
    </div>
    <div class="info" id="info"></div>
  </div>`;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
let player: RoundPlayer | null = null;
let result: RoundResult | null = null;
let names: string[] = [];

function run(mapId: string, seed: number, lvl: number, width: number) {
  player?.stop();
  const m = getMap(mapId);
  const rng = new Rng(`h:${mapId}:${seed}`);
  const atk = quickTeam(lvl, rng.fork('a'), 0), def = quickTeam(lvl, rng.fork('d'), 5);
  names = [...atk.players.map((p) => p.name), ...def.players.map((p) => p.name)];
  result = simulateRound({ map: m, atk, def, rng: rng.fork('r'), log: true });
  const cv = $<HTMLCanvasElement>('cv');
  player = new RoundPlayer(cv, m, result.events, { mine: 'atk', names, roundNo: seed });
  const h = Math.round(width * (m.h / m.w)) + 28;
  player.resize(width, Math.max(h, 200));
  $('rn').textContent = `R${seed}`;
  player.onFrame = (t, d) => {
    const c = roundClock(player!.tl, t);
    $('clock').textContent = c.label; $('clock').classList.toggle('spike', c.spike);
    $('alive').textContent = `${aliveCount(player!.tl, 'atk', t)}v${aliveCount(player!.tl, 'def', t)}`;
    $('cap').textContent = basicCaption(player!.tl, t, names, 'atk');
    $<HTMLInputElement>('scrub').value = String(Math.round((d / player!.tl.displayLen) * 1000));
  };
  $('info').textContent = `${result.opening} · ${result.setup} · ${result.winner} by ${result.reason} · ${result.duration.toFixed(1)}s sim · ${player.tl.displayLen.toFixed(1)}s shown`;
  player.render();
  player.play(1);
}

$('go').onclick = () => run($<HTMLSelectElement>('map').value, +$<HTMLInputElement>('seed').value, +$<HTMLInputElement>('lvl').value, +$<HTMLSelectElement>('width').value);
$('pause').onclick = () => player?.pause();
$('x1').onclick = () => player?.play(1);
$('x2').onclick = () => player?.play(2);
$('nk').onclick = () => player?.skipToNextKill();
$<HTMLInputElement>('scrub').oninput = (e) => { if (!player) return; player.pause(); player.seekDisplay((+(e.target as HTMLInputElement).value / 1000) * player.tl.displayLen); };

// hooks for automated capture
(window as unknown as { harness: unknown }).harness = {
  run: (mapId: string, seed: number, lvl = 60, width = 360) => { run(mapId, seed, lvl, width); player!.pause(); player!.seekDisplay(0); return { displayLen: player!.tl.displayLen, endT: player!.tl.endT, info: $('info').textContent }; },
  seekDisplay: (d: number) => player?.seekDisplay(d),
  maps: MAP_IDS,
};
const qs = new URLSearchParams(location.search);
run(qs.get('map') ?? MAP_IDS[0], +(qs.get('seed') ?? 1), +(qs.get('lvl') ?? 60), +(qs.get('w') ?? 360));
