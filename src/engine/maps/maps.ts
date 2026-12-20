import type { MapDef } from './geometry';
import { compileMap, type CompiledMap } from './geometry';

// Five hand-authored layouts. Attackers spawn at the bottom, defenders at the top.
// Rooms that should connect overlap; rooms that should not keep at least a 1-unit gap.

export const SALTWORKS: MapDef = {
  id: 'saltworks', name: 'Saltworks', w: 60, h: 60, shape: 'three-lane',
  rooms: [
    { name: 'Defender Spawn', x: 22, y: 2, w: 16, h: 8, kind: 'spawnD' },
    { name: 'A Site', x: 4, y: 11, w: 16, h: 14, kind: 'siteA' },
    { name: 'B Site', x: 40, y: 11, w: 16, h: 14, kind: 'siteB' },
    { name: 'A CT', x: 14, y: 5, w: 9, h: 7 },
    { name: 'B CT', x: 37, y: 5, w: 9, h: 7 },
    { name: 'Mid Top', x: 23, y: 9, w: 5, h: 8 },
    { name: 'Courtyard', x: 22, y: 16, w: 16, h: 10 },
    { name: 'A Link', x: 19, y: 18, w: 4, h: 4 },
    { name: 'B Link', x: 37, y: 18, w: 4, h: 4 },
    { name: 'Mid', x: 27, y: 25, w: 6, h: 18 },
    { name: 'Mid Bottom', x: 31, y: 42, w: 4, h: 7 },
    { name: 'Attacker Spawn', x: 21, y: 48, w: 18, h: 9, kind: 'spawnA' },
    { name: 'A Lobby', x: 4, y: 44, w: 14, h: 10 },
    { name: 'A Tunnel', x: 17, y: 49, w: 5, h: 4 },
    { name: 'A Main', x: 7, y: 30, w: 6, h: 15 },
    { name: 'A Door', x: 8, y: 23, w: 4, h: 8 },
    { name: 'B Lobby', x: 42, y: 44, w: 14, h: 10 },
    { name: 'B Tunnel', x: 38, y: 49, w: 5, h: 4 },
    { name: 'B Main', x: 47, y: 30, w: 6, h: 15 },
    { name: 'B Door', x: 48, y: 23, w: 4, h: 8 },
  ],
  boxes: [[8, 15, 3, 3], [14, 19, 2, 2], [49, 15, 3, 3], [44, 19, 2, 2], [29, 20, 2, 2], [9, 48, 2, 2], [49, 48, 2, 2], [29, 33, 2, 2], [30, 50, 6, 2], [23, 5, 5, 2], [30, 28, 2, 2], [10, 19, 2, 2], [48, 19, 2, 2]],
};

export const KILN: MapDef = {
  id: 'kiln', name: 'Kiln', w: 60, h: 60, shape: 'three-lane',
  rooms: [
    { name: 'Defender Spawn', x: 24, y: 2, w: 14, h: 8, kind: 'spawnD' },
    { name: 'A Site', x: 3, y: 8, w: 20, h: 18, kind: 'siteA' },
    { name: 'A Back', x: 20, y: 4, w: 6, h: 5 },
    { name: 'B Site', x: 42, y: 12, w: 13, h: 10, kind: 'siteB' },
    { name: 'B Back', x: 36, y: 5, w: 10, h: 4 },
    { name: 'B Heaven', x: 43, y: 8, w: 4, h: 5 },
    { name: 'Mid Top', x: 25, y: 9, w: 4, h: 8 },
    { name: 'Mid', x: 26, y: 16, w: 9, h: 14 },
    { name: 'A Window', x: 22, y: 20, w: 5, h: 3 },
    { name: 'B Market', x: 38, y: 18, w: 6, h: 9 },
    { name: 'B Short', x: 34, y: 22, w: 5, h: 3 },
    { name: 'Attacker Spawn', x: 22, y: 49, w: 18, h: 9, kind: 'spawnA' },
    { name: 'Mid Bottom', x: 31, y: 29, w: 4, h: 21 },
    { name: 'A Long', x: 3, y: 30, w: 8, h: 22 },
    { name: 'A Long Door', x: 5, y: 25, w: 5, h: 6 },
    { name: 'A Yard', x: 10, y: 46, w: 13, h: 6 },
    { name: 'B Main', x: 48, y: 28, w: 7, h: 22 },
    { name: 'B Door', x: 50, y: 21, w: 4, h: 8 },
    { name: 'B Lobby', x: 39, y: 44, w: 10, h: 6 },
  ],
  boxes: [[8, 13, 3, 3], [15, 18, 2, 3], [12, 22, 2, 2], [46, 15, 2, 2], [51, 16, 2, 2], [29, 21, 2, 2], [40, 22, 2, 2], [6, 38, 2, 3], [30, 52, 6, 2]],
};

export const LONGREACH: MapDef = {
  id: 'longreach', name: 'Longreach', w: 76, h: 56, shape: 'long-rotate',
  rooms: [
    { name: 'Defender Spawn', x: 32, y: 2, w: 12, h: 8, kind: 'spawnD' },
    { name: 'North Hall', x: 8, y: 4, w: 60, h: 4 },
    { name: 'A Site', x: 3, y: 10, w: 16, h: 14, kind: 'siteA' },
    { name: 'A Stairs', x: 8, y: 7, w: 5, h: 4 },
    { name: 'B Site', x: 57, y: 10, w: 16, h: 14, kind: 'siteB' },
    { name: 'B Stairs', x: 63, y: 7, w: 5, h: 4 },
    { name: 'Attacker Spawn', x: 30, y: 44, w: 16, h: 9, kind: 'spawnA' },
    { name: 'South Hall', x: 10, y: 40, w: 56, h: 5 },
    { name: 'A Main', x: 6, y: 23, w: 6, h: 18 },
    { name: 'B Main', x: 64, y: 23, w: 6, h: 18 },
    { name: 'Mid', x: 34, y: 14, w: 8, h: 27 },
    { name: 'A Connector', x: 18, y: 17, w: 17, h: 4 },
    { name: 'B Connector', x: 41, y: 17, w: 17, h: 4 },
  ],
  boxes: [[7, 14, 3, 3], [13, 19, 2, 2], [66, 14, 3, 3], [61, 19, 2, 2], [37, 26, 2, 3], [14, 13, 2, 2], [60, 13, 2, 2]],
};

export const BELLHOUSE: MapDef = {
  id: 'bellhouse', name: 'Bellhouse', w: 46, h: 46, shape: 'tight',
  rooms: [
    { name: 'Defender Spawn', x: 16, y: 2, w: 14, h: 6, kind: 'spawnD' },
    { name: 'A Site', x: 3, y: 7, w: 12, h: 11, kind: 'siteA' },
    { name: 'A CT', x: 12, y: 4, w: 6, h: 4 },
    { name: 'B Site', x: 31, y: 7, w: 12, h: 11, kind: 'siteB' },
    { name: 'B CT', x: 28, y: 4, w: 6, h: 4 },
    { name: 'Courtyard', x: 17, y: 12, w: 12, h: 10 },
    { name: 'Mid Top', x: 18, y: 7, w: 4, h: 6 },
    { name: 'A Short', x: 14, y: 14, w: 4, h: 3 },
    { name: 'B Short', x: 28, y: 16, w: 4, h: 3 },
    { name: 'Attacker Spawn', x: 15, y: 37, w: 16, h: 7, kind: 'spawnA' },
    { name: 'Mid', x: 23, y: 21, w: 5, h: 12 },
    { name: 'Mid Link', x: 17, y: 31, w: 11, h: 4 },
    { name: 'Mid Bottom', x: 17, y: 34, w: 4, h: 4 },
    { name: 'A Main', x: 5, y: 17, w: 5, h: 18 },
    { name: 'A Lobby', x: 5, y: 33, w: 11, h: 6 },
    { name: 'B Main', x: 36, y: 17, w: 5, h: 18 },
    { name: 'B Lobby', x: 30, y: 33, w: 11, h: 6 },
  ],
  boxes: [[6, 10, 2, 2], [10, 13, 2, 2], [38, 10, 2, 2], [34, 13, 2, 2], [22, 16, 2, 2], [11, 9, 2, 2], [33, 9, 2, 2], [7, 27, 2, 2], [37, 27, 2, 2]],
};

export const QUARRY: MapDef = {
  id: 'quarry', name: 'Quarry', w: 64, h: 60, shape: 'open',
  rooms: [
    { name: 'Defender Spawn', x: 24, y: 2, w: 16, h: 7, kind: 'spawnD' },
    { name: 'A Back', x: 18, y: 4, w: 8, h: 5 },
    { name: 'B Back', x: 38, y: 4, w: 8, h: 5 },
    { name: 'A Site', x: 5, y: 8, w: 19, h: 14, kind: 'siteA' },
    { name: 'B Site', x: 40, y: 8, w: 19, h: 14, kind: 'siteB' },
    { name: 'Plateau', x: 27, y: 10, w: 10, h: 10 },
    { name: 'Top Gap', x: 29, y: 8, w: 6, h: 3 },
    { name: 'A Walk', x: 23, y: 12, w: 5, h: 4 },
    { name: 'B Walk', x: 36, y: 12, w: 5, h: 4 },
    { name: 'A Ramp', x: 8, y: 21, w: 9, h: 10 },
    { name: 'Mid Gap', x: 29, y: 19, w: 6, h: 12 },
    { name: 'B Ramp', x: 47, y: 21, w: 9, h: 10 },
    { name: 'Lower Field', x: 5, y: 30, w: 54, h: 14 },
    { name: 'Spawn Exit', x: 36, y: 43, w: 7, h: 8 },
    { name: 'Attacker Spawn', x: 22, y: 50, w: 20, h: 8, kind: 'spawnA' },
  ],
  boxes: [[10, 12, 2, 2], [16, 16, 3, 2], [52, 12, 2, 2], [45, 16, 3, 2], [31, 14, 2, 2], [14, 35, 3, 3], [30, 35, 4, 2], [46, 34, 3, 3], [22, 39, 2, 2], [35, 39, 9, 2], [31, 25, 2, 2], [10, 25, 5, 2], [49, 25, 5, 2]],
};

// Round 4: two more maps for the rotating pool.
export const FERRYGATE: MapDef = {
  id: 'ferrygate', name: 'Ferrygate', w: 52, h: 57, shape: 'long-rotate',
  rooms: [
    { name: 'Defender Spawn', x: 18, y: 2, w: 16, h: 6, kind: 'spawnD' },
    { name: 'A Site', x: 3, y: 9, w: 14, h: 12, kind: 'siteA' },
    { name: 'A CT', x: 14, y: 5, w: 6, h: 6 },
    { name: 'B Site', x: 35, y: 9, w: 14, h: 12, kind: 'siteB' },
    { name: 'B CT', x: 32, y: 5, w: 6, h: 6 },
    { name: 'Mid Top', x: 18, y: 7, w: 5, h: 8 },
    { name: 'Plaza', x: 18, y: 14, w: 16, h: 9 },
    { name: 'A Short', x: 16, y: 16, w: 3, h: 3 },
    { name: 'B Window', x: 33, y: 18, w: 3, h: 3 },
    { name: 'Mid', x: 27, y: 22, w: 5, h: 14 },
    { name: 'Attacker Spawn', x: 16, y: 49, w: 20, h: 7, kind: 'spawnA' },
    { name: 'Mid Bottom', x: 26, y: 35, w: 7, h: 15 },
    { name: 'A Main', x: 5, y: 20, w: 6, h: 25 },
    { name: 'A Tunnel', x: 5, y: 43, w: 13, h: 7 },
    { name: 'Ferry', x: 41, y: 20, w: 6, h: 23 },
    { name: 'Ferry Dock', x: 34, y: 41, w: 13, h: 9 },
  ],
  boxes: [[6, 12, 2, 2], [44, 16, 2, 2], [24, 17, 2, 2], [7, 29, 2, 2], [43, 28, 2, 2], [28, 27, 2, 2]],
};

export const CINDERYARD: MapDef = {
  id: 'cinderyard', name: 'Cinderyard', w: 56, h: 56, shape: 'open',
  rooms: [
    { name: 'Defender Spawn', x: 20, y: 2, w: 16, h: 6, kind: 'spawnD' },
    { name: 'A Site', x: 4, y: 9, w: 15, h: 12, kind: 'siteA' },
    { name: 'A CT', x: 16, y: 5, w: 6, h: 6 },
    { name: 'B Site', x: 38, y: 8, w: 14, h: 13, kind: 'siteB' },
    { name: 'B CT', x: 34, y: 4, w: 6, h: 6 },
    { name: 'Mid Top', x: 26, y: 7, w: 4, h: 8 },
    { name: 'Yard', x: 20, y: 14, w: 16, h: 12 },
    { name: 'A Link', x: 18, y: 18, w: 3, h: 3 },
    { name: 'B Link', x: 35, y: 20, w: 4, h: 3 },
    { name: 'Mid Hall', x: 26, y: 25, w: 5, h: 14 },
    { name: 'Attacker Spawn', x: 18, y: 46, w: 20, h: 8, kind: 'spawnA' },
    { name: 'Mid Gate', x: 25, y: 38, w: 7, h: 9 },
    { name: 'A Main', x: 7, y: 20, w: 6, h: 22 },
    { name: 'A Tunnel', x: 7, y: 40, w: 13, h: 7 },
    { name: 'B Main', x: 43, y: 20, w: 6, h: 22 },
    { name: 'B Tunnel', x: 36, y: 40, w: 13, h: 7 },
  ],
  boxes: [[8, 13, 2, 2], [14, 16, 2, 2], [41, 12, 2, 2], [47, 16, 2, 2], [27, 19, 2, 2], [23, 22, 2, 2], [32, 22, 2, 2], [9, 30, 2, 2], [45, 30, 2, 2]],
};

export const MAP_DEFS: MapDef[] = [SALTWORKS, KILN, LONGREACH, BELLHOUSE, QUARRY, FERRYGATE, CINDERYARD];
/** The pool a new world starts with (round 4: one map rotates out and one in at each season break). */
export const START_POOL = ['saltworks', 'kiln', 'longreach', 'bellhouse', 'quarry'];

const cache = new Map<string, CompiledMap>();
export function getMap(id: string): CompiledMap {
  let m = cache.get(id);
  if (!m) {
    const def = MAP_DEFS.find((d) => d.id === id);
    if (!def) throw new Error(`unknown map ${id}`);
    m = compileMap(def);
    cache.set(id, m);
  }
  return m;
}
export const MAP_IDS = MAP_DEFS.map((d) => d.id);
