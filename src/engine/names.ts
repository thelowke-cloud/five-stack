// Invented names: player handles, org names, characters. No real pros or orgs.
import type { Rng } from './rng';

const H_START = ['ko', 'dre', 'va', 'mi', 'sal', 'o', 'pi', 'nu', 'bri', 'ta', 'yo', 'he', 'gru', 'lu', 'ca', 'do', 'fe', 'qui', 'sa', 'we', 'zan', 'ry', 'ju', 'ka', 'bo', 'ne', 'tre', 'vy', 'xa', 'mo', 'ri', 'sti', 'tho', 'gla', 'ce', 'pa', 'le', 'ha', 'ze', 'fy', 'ilo', 'ar', 'ost', 'ul', 'en', 'kir', 'sev', 'mar', 'tov', 'ga'];
const H_END = ['zmo', 'zz', 'ntt', 'lo', 'tine', 'reg', 'ke', 'llset', 'sk', 'msin', 'sper', 'men', 'vey', 'rro', 'll', 'bre', 'x', 'ko', 'rin', 'dek', 'po', 'vio', 'shi', 'nka', 'ru', 'lix', 'zo', 'ff', 'ven', 'nna', 'bo', 'tch', 'mi', 'gg', 'rk', 'vic', 'ssa', 'kt', 'ndo', 'ura'];
const H_WORDS = ['saltine', 'nullset', 'pike', 'brisk', 'yoke', 'quill', 'sabre', 'cask', 'lumen', 'grue', 'ferro', 'tamsin', 'oreg', 'hesper', 'dovey', 'wex', 'kozmo', 'drezz', 'vantt', 'milo', 'ledger', 'parsnip', 'bolt', 'tallow', 'wren', 'snooze', 'gravy', 'lint', 'oxbow', 'murmur', 'static', 'kettle', 'pebble', 'tundra', 'chalk', 'vesta', 'rook', 'mantis', 'spool', 'drift', 'coil', 'pyre', 'nib', 'hush', 'ember', 'fennel', 'glint', 'haze', 'jolt', 'knack', 'loom', 'mirth', 'notch', 'quirk', 'rasp', 'sorrel', 'thistle', 'umber', 'vigil', 'whisk', 'zest', 'basalt', 'cinder', 'dune', 'flint', 'gale', 'heron', 'inkwell', 'jinx', 'kestrel', 'lark', 'moth', 'nettle', 'onyx', 'plume', 'quartz', 'rune', 'slate', 'tinder', 'velour', 'wisp', 'yarrow'];

export function makeHandle(rng: Rng, taken: Set<string>): string {
  for (let i = 0; i < 200; i++) {
    let h: string;
    const r = rng.next();
    if (r < 0.35) h = rng.pick(H_WORDS);
    else if (r < 0.9) h = rng.pick(H_START) + rng.pick(H_END);
    else h = rng.pick(H_START) + rng.pick(H_END) + rng.pick(['', '', 'z', 'o', 'y']);
    if (rng.chance(0.06)) h += String(rng.int(1, 9));
    if (!taken.has(h)) { taken.add(h); return h; }
  }
  const h = `player${taken.size}`; taken.add(h); return h;
}

const O_A = ['North', 'Low', 'Half', 'Static', 'Nine', 'Grey', 'Iron', 'Velvet', 'Cold', 'Second', 'Blind', 'Rust', 'Silent', 'Hollow', 'Wild', 'Glass', 'Sunday', 'Crooked', 'Open', 'Night', 'Brass', 'Salt', 'Copper', 'Quiet', 'Last', 'Small', 'Late', 'Odd', 'Pale', 'Loud'];
const O_B = ['wake', 'Orbit', 'light', 'Pilots', 'fold', 'Harbor', 'Club', 'Signal', 'Engine', 'Gravel', 'Mob', 'Union', 'Lantern', 'Theory', 'Collective', 'Works', 'Circuit', 'Republic', 'Kennel', 'Foundry', 'Hours', 'Static', 'Weather', 'Choir', 'Arcade', 'Garage', 'Parade', 'Office', 'Society', 'Ferry'];
const ORG_COLORS = ['#7FB3FF', '#E6A1FF', '#5FD3C6', '#FFB86B', '#B8C4D6', '#9AD86B', '#FF9EC2', '#D9D36B', '#8FA2FF', '#6BD9F2', '#E8C6A0', '#C2A2FF'];

export function makeOrgName(rng: Rng, taken: Set<string>): { name: string; tag: string; color: string } {
  for (let i = 0; i < 200; i++) {
    const a = rng.pick(O_A), b = rng.pick(O_B);
    const joined = /^[a-z]/.test(b);
    const name = joined ? a + b : `${a} ${b}`;
    if (taken.has(name)) continue;
    taken.add(name);
    const tag = joined ? (a.slice(0, 2) + b.slice(0, 1)).toUpperCase() : (a[0] + b.slice(0, 2)).toUpperCase();
    return { name, tag, color: rng.pick(ORG_COLORS) };
  }
  const name = `Team ${taken.size}`; taken.add(name);
  return { name, tag: `T${taken.size}`, color: '#B8C4D6' };
}

const FIRST = ['Mara', 'Teodor', 'Ilse', 'Ruben', 'Noor', 'Kasper', 'Oona', 'Bastien', 'Leda', 'Joris', 'Petra', 'Anselm', 'Vida', 'Emil', 'Selin', 'Tobiah', 'Greta', 'Lio', 'Hanne', 'Dorian'];
const LAST = ['Vell', 'Okafor', 'Lindqvist', 'Marsh', 'Doyle', 'Brandt', 'Szabo', 'Ferrand', 'Kowal', 'Aydin', 'Rasku', 'Pell', 'Navarro', 'Holm', 'Ilic', 'Strand', 'Achterberg', 'Moretti', 'Quist', 'Dahl'];
export function makePersonName(rng: Rng): string { return `${rng.pick(FIRST)} ${rng.pick(LAST)}`; }

export function monogram(s: string): string {
  const parts = s.replace(/[^A-Za-z0-9 ]/g, '').split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return s.slice(0, 2).toUpperCase();
}

export interface Region { id: string; name: string; lang: string; talent: number; depth: number; lean: 'tempo' | 'structure' | 'reads' }
export const REGIONS: Region[] = [
  { id: 'nordics', name: 'Nordics', lang: 'sv', talent: 1.05, depth: 0.9, lean: 'structure' },
  { id: 'isles', name: 'UK & Ireland', lang: 'en', talent: 0.95, depth: 1.2, lean: 'reads' },
  { id: 'iberia', name: 'Iberia', lang: 'es', talent: 1.0, depth: 1.1, lean: 'tempo' },
  { id: 'gallia', name: 'France', lang: 'fr', talent: 1.03, depth: 1.0, lean: 'reads' },
  { id: 'central', name: 'Central Europe', lang: 'de', talent: 1.0, depth: 1.3, lean: 'structure' },
  { id: 'poland', name: 'Poland', lang: 'pl', talent: 1.04, depth: 0.9, lean: 'tempo' },
  { id: 'balkans', name: 'Balkans', lang: 'sr', talent: 1.06, depth: 0.7, lean: 'tempo' },
  { id: 'turkey', name: 'Turkey', lang: 'tr', talent: 1.07, depth: 0.8, lean: 'tempo' },
  { id: 'baltics', name: 'Baltics', lang: 'lt', talent: 1.02, depth: 0.5, lean: 'reads' },
  { id: 'benelux', name: 'Benelux', lang: 'nl', talent: 0.98, depth: 0.8, lean: 'structure' },
];
export const REGION_BY_ID: Record<string, Region> = Object.fromEntries(REGIONS.map((r) => [r.id, r]));
