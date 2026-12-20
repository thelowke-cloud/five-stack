// Tiny DOM helpers, stroke icons, formatting.
export function esc(s: string | number | undefined | null): string {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

const P: Record<string, string> = {
  home: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
  squad: '<circle cx="9" cy="8" r="3"/><circle cx="17" cy="9" r="2.5"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><path d="M15 14.5c2.8 0 5 2.2 5 5"/>',
  scout: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/><path d="M11 8v6M8 11h6"/>',
  compete: '<path d="M8 4h8v5a4 4 0 01-8 0z"/><path d="M8 6H5a3 3 0 003 4M16 6h3a3 3 0 01-3 4"/><path d="M12 13v4M8 20h8M10 17h4"/>',
  org: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 7h2M14 7h2M8 11h2M14 11h2M8 15h2M14 15h2"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  play: '<path d="M7 5l12 7-12 7z"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  skip: '<path d="M5 5l9 7-9 7zM18 5v14"/>',
  up: '<path d="M6 15l6-6 6 6"/>', down: '<path d="M6 9l6 6 6-6"/>',
  clock: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>',
  bolt: '<path d="M13 3L5 14h6l-1 7 8-11h-6z"/>',
  star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.5 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 01-8 0z"/><path d="M8 6H5a3 3 0 003 4M16 6h3a3 3 0 01-3 4"/><path d="M12 13v4M8 20h8M10 17h4"/>',
  eye: '<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="2.5"/>',
  dumbbell: '<path d="M6 8v8M18 8v8M3 10v4M21 10v4M6 12h12"/>',
  users: '<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><path d="M16 4.5a3 3 0 010 7M18 14.5c1.8.8 3 2.6 3 4.5"/>',
  pin: '<path d="M12 21s-6-6.2-6-11a6 6 0 0112 0c0 4.8-6 11-6 11z"/><circle cx="12" cy="10" r="2"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  check: '<path d="M5 12l4 4 10-10"/>',
  timeout: '<circle cx="12" cy="12" r="8"/><path d="M10 9v6M14 9v6"/>',
  swap: '<path d="M7 7h11l-3-3M17 17H6l3 3"/>',
  gauge: '<path d="M4 16a8 8 0 1116 0"/><path d="M12 16l4-5"/>',
  film: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 5v14M17 5v14M3 12h18"/>',
  save: '<path d="M5 4h11l3 3v13H5z"/><path d="M8 4v5h7V4M8 20v-6h8v6"/>',
  coin: '<circle cx="12" cy="12" r="8"/><path d="M14.5 9.5c-.5-1-1.5-1.5-2.5-1.5-1.4 0-2.5.8-2.5 2s1 1.6 2.5 2 2.5.8 2.5 2-1.1 2-2.5 2c-1 0-2-.5-2.5-1.5M12 6.5v11"/>',
  bag: '<path d="M5 8h14l-1 12H6z"/><path d="M9 8a3 3 0 016 0"/>',
  news: '<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M8 9h8M8 12h8M8 15h5"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"/>',
  triangle: '<path d="M12 4l8 15H4z"/>',
  person: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20c0-3.9 3.1-7 7-7s7 3.1 7 7"/>',
  chevron: '<path d="M9 5l7 7-7 7"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  ranking: '<path d="M4 20h4V11H4zM10 20h4V5h-4zM16 20h4v-6h-4z"/>',
};
export function icon(name: string, cls = 'ic'): string { return `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${P[name] ?? ''}</svg>`; }

export function money(n: number): string {
  const s = Math.abs(n) >= 100000 ? `${Math.round(n / 1000)}k` : Math.abs(n) >= 10000 ? `${(n / 1000).toFixed(1)}k` : `${Math.round(n)}`;
  return `${n < 0 ? '\u2212' : ''}$${s.replace('-', '')}`;
}
export function num(n: number): string { return n >= 10000 ? `${(n / 1000).toFixed(1)}k` : `${Math.round(n)}`; }
export function dur(ms: number): string {
  if (ms <= 0) return 'now';
  const m = Math.round(ms / 60000);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60), r = m % 60;
  if (h < 24) return r ? `${h}h ${r}m` : `${h}h`;
  return `${Math.floor(h / 24)}d ${h % 24}h`;
}
export function ago(ms: number): string { if (ms < 60000) return 'now'; const m = Math.round(ms / 60000); if (m < 60) return `${m}m`; const h = Math.round(m / 60); return h < 48 ? `${h}h` : `${Math.round(h / 24)}d`; }

export function sparkline(values: number[], w = 90, h = 24, color = '#C8F250', base?: number): string {
  if (!values.length) return `<svg class="spark" width="${w}" height="${h}"></svg>`;
  const min = Math.min(...values, base ?? Infinity), max = Math.max(...values, base ?? -Infinity);
  const span = max - min || 1;
  const pts = values.map((v, i) => `${(values.length === 1 ? w / 2 : (i / (values.length - 1)) * (w - 4) + 2).toFixed(1)},${(h - 3 - ((v - min) / span) * (h - 6)).toFixed(1)}`);
  const baseLine = base !== undefined ? `<line x1="0" x2="${w}" y1="${(h - 3 - ((base - min) / span) * (h - 6)).toFixed(1)}" y2="${(h - 3 - ((base - min) / span) * (h - 6)).toFixed(1)}" stroke="#2A303B" stroke-dasharray="2 2"/>` : '';
  const last = pts[pts.length - 1].split(',');
  return `<svg class="spark" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${baseLine}<polyline points="${pts.join(' ')}" fill="none" stroke="${color}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${last[0]}" cy="${last[1]}" r="2" fill="${color}"/></svg>`;
}

export function mono(text: string, color: string, big = false): string {
  const parts = text.replace(/[^A-Za-z0-9 ]/g, '').split(/\s+/).filter(Boolean);
  const m = parts.length >= 2 ? parts[0][0] + parts[1][0] : text.slice(0, 2);
  return `<span class="mono${big ? ' big' : ''}" style="background:${color}">${esc(m.toUpperCase())}</span>`;
}

/** Toasts live in a strip at the very top that pushes the whole app down while it shows, so a
 *  toast never sits on a title or a button. One at a time; a new one replaces the old. */
let toastTimer = 0;
export function toast(msg: string) {
  let t = document.getElementById('toast') as HTMLDivElement | null;
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.textContent = msg;
  t.classList.add('on');
  document.documentElement.classList.add('toasting');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => { t!.classList.remove('on'); document.documentElement.classList.remove('toasting'); }, 2600);
}

/** Attributes for a button that cannot be used right now: disabled, with the reason shown under it. */
export function off(cond: boolean, why: string): string { return cond ? `disabled data-why="${esc(why)}"` : ''; }

/** Round 5: a list that shows its first n rows and keeps the rest one tap away, collapsed (the two-screen rule). */
export function capList(rows: string[], n: number, what: string, testid = ''): string {
  if (rows.length <= n) return rows.join('');
  return `${rows.slice(0, n).join('')}<details class="more-list"${testid ? ` data-testid="${testid}"` : ''}><summary>All ${rows.length} ${what}</summary>${rows.slice(n).join('')}</details>`;
}
