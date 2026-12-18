// Capture a frame every 0.5 display seconds for N rounds on every map and assemble contact sheets.
// Usage: node scripts/contact-sheets.mjs [baseUrl] [rounds] [outDir]
import { chromium } from 'playwright';
import { writeFileSync, mkdirSync } from 'node:fs';
const base = process.argv[2] ?? 'http://localhost:5174';
const rounds = +(process.argv[3] ?? 5);
const out = process.argv[4] ?? 'screenshots/viewer';
const onlyMap = process.argv[5];
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 420, height: 700 }, deviceScaleFactor: 1 });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(`${base}/viewer.html`);
await page.waitForFunction(() => window.harness);
await page.evaluate(() => document.fonts.ready);
const maps = onlyMap ? [onlyMap] : await page.evaluate(() => window.harness.maps);
for (const map of maps) {
  const sheet = await page.evaluate(async ({ map, rounds }) => {
    const rows = [];
    for (let r = 1; r <= rounds; r++) {
      const info = window.harness.run(map, r, 60, 360);
      const frames = [];
      const cv = document.getElementById('cv');
      const cap = document.getElementById('cap');
      const clock = document.getElementById('clock');
      for (let d = 0; d <= info.displayLen + 0.01; d += 0.5) {
        window.harness.seekDisplay(d);
        frames.push({ url: cv.toDataURL('image/png'), cap: cap.textContent, clock: clock.textContent, d });
      }
      rows.push({ frames, info: info.info });
    }
    // compose
    const cw = 300, imgs = [];
    const load = (u) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.src = u; });
    const first = await load(rows[0].frames[0].url);
    const ch = Math.round(first.height * (cw / first.width));
    const cols = Math.max(...rows.map((r) => r.frames.length));
    const W = Math.min(cols, 8) * (cw + 4) + 4;
    const rowH = (ch + 30) * Math.ceil(cols / 8);
    const c = document.createElement('canvas'); c.width = W; c.height = rows.length * (rowH + 18) + 4;
    const g = c.getContext('2d'); g.fillStyle = '#05070a'; g.fillRect(0, 0, c.width, c.height);
    let y = 4;
    for (const row of rows) {
      g.fillStyle = '#F1F3F5'; g.font = '12px sans-serif'; g.fillText(row.info, 6, y + 12); y += 18;
      let k = 0;
      for (const f of row.frames) {
        const img = await load(f.url);
        const col = k % 8, line = Math.floor(k / 8);
        const x = 4 + col * (cw + 4), yy = y + line * (ch + 30);
        g.drawImage(img, x, yy, cw, ch);
        g.fillStyle = '#A3ACB8'; g.font = '9px sans-serif';
        g.fillText(`${f.d.toFixed(1)}s ${f.clock}`, x + 2, yy + ch + 10);
        g.fillText((f.cap || "").slice(0, 60), x + 2, yy + ch + 22);
        k++;
      }
      y += rowH;
    }
    return c.toDataURL('image/png');
  }, { map, rounds });
  writeFileSync(`${out}/${map}.png`, Buffer.from(sheet.split(',')[1], 'base64'));
  console.log('wrote', `${out}/${map}.png`);
}
if (errors.length) console.log('console errors:', errors.slice(0, 5));
await browser.close();
