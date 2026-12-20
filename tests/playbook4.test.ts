import { describe, it, expect } from 'vitest';
import { MAP_IDS, getMap } from '../src/engine/maps/maps';
import { libraryOf, playById, pickPlay, useFam, weeklyFade, learnPlay, starterBook, botBook, encodePl, decodePl, playShares, answerFor, BOOK, type PlayPick } from '../src/engine/plays';
import { newMemory, simulateRound } from '../src/engine/round';
import { quickTeam } from '../src/engine/dev';
import { Rng } from '../src/engine/rng';
import { createWorld, orgSide } from '../src/engine/game';
import { playMatch } from '../src/engine/match';
import { bookOf } from '../src/engine/playbook';

describe('play library', () => {
  it('has at least 10 attack and 8 defence plays on every map, each saying what it does and what beats it', () => {
    const seen = new Set<string>();
    for (const m of MAP_IDS) {
      const lib = libraryOf(m);
      expect(lib.filter((p) => p.side === 'atk').length).toBeGreaterThanOrEqual(10);
      expect(lib.filter((p) => p.side === 'def').length).toBeGreaterThanOrEqual(8);
      for (const p of lib) {
        expect(seen.has(p.id)).toBe(false); seen.add(p.id);
        expect(p.how.length).toBeGreaterThan(10); expect(p.weak.length).toBeGreaterThan(10);
        expect(p.atk ?? p.def).toBeTruthy();
        expect(playById(p.id)).toBe(p);
      }
      // the starter set: four per side, one of them a pistol play
      for (const side of ['atk', 'def'] as const) {
        const st = lib.filter((p) => p.side === side && p.starter);
        expect(st.length).toBe(4);
        expect(st.filter((p) => p.pistol).length).toBe(1);
      }
    }
  });
});

describe('play selection', () => {
  const list = (ids: string[], fam = 0.6): PlayPick[] => ids.map((id) => ({ id, fam }));
  const lib = libraryOf('kiln');
  const atk = lib.filter((p) => p.side === 'atk');
  const pistol = atk.find((p) => p.pistol)!, anti = atk.find((p) => p.antiSave)!, rush = atk.find((p) => p.kind === 'rush')!, exec = atk.find((p) => p.kind === 'exec')!;
  it('pistol plays only on pistol rounds, anti-save plays only when the other side saves', () => {
    const rng = new Rng('sel');
    const ids = [pistol.id, anti.id, rush.id, exec.id];
    const ctx = { pistol: false, oppSaving: false, mem: newMemory(), igl: 60 };
    for (let i = 0; i < 200; i++) { const p = pickPlay(list(ids), ctx, rng)!; expect(p.id === pistol.id || p.id === anti.id).toBe(false); }
    let pis = 0; for (let i = 0; i < 200; i++) if (pickPlay(list(ids), { ...ctx, pistol: true }, rng)!.id === pistol.id) pis++;
    expect(pis).toBeGreaterThan(120);
    let an = 0; for (let i = 0; i < 200; i++) if (pickPlay(list(ids), { ...ctx, oppSaving: true }, rng)!.id === anti.id) an++;
    expect(an).toBeGreaterThan(80);
  });
  it('leans on what has worked this map, on familiar plays, and on a prepared answer', () => {
    const rng = new Rng('sel2');
    const mem = newMemory(); mem.stratScore['play:' + rush.id] = 2.5;
    let r = 0; for (let i = 0; i < 400; i++) if (pickPlay(list([rush.id, exec.id]), { pistol: false, oppSaving: false, mem, igl: 70 }, rng)!.id === rush.id) r++;
    expect(r).toBeGreaterThan(260);
    let f = 0; for (let i = 0; i < 400; i++) if (pickPlay([{ id: rush.id, fam: 1 }, { id: exec.id, fam: 0.1 }], { pistol: false, oppSaving: false, mem: newMemory(), igl: 70 }, rng)!.id === rush.id) f++;
    expect(f).toBeGreaterThan(240);
    const def = lib.filter((p) => p.side === 'def' && !p.pistol).map((p) => p.id);
    let a = 0; for (let i = 0; i < 400; i++) if (pickPlay(list(def), { pistol: false, oppSaving: false, mem: newMemory(), igl: 60, answer: def[2] }, rng)!.id === def[2]) a++;
    expect(a / 400).toBeGreaterThan(2 / def.length);
  });
  it('answers an attack play with a defence from the active set that puts people where it goes', () => {
    const book = starterBook();
    const hitA = libraryOf('kiln').find((p) => p.side === 'atk' && p.kind === 'rush' && p.atk!.opening.startsWith('rush:A'))!;
    expect(answerFor(book, hitA.id)).toBe('kiln.def.stack-A');
  });
});

describe('familiarity and copying', () => {
  it('grows with use, fades unused, never below the floor; a copied play starts low and is not copied twice', () => {
    const book = starterBook();
    const id = book.active.kiln.atk[0];
    const f0 = book.fam[id];
    useFam(book, id, 20);
    expect(book.fam[id]).toBeGreaterThan(f0 + 0.1);
    const other = book.active.kiln.atk[1];
    const o0 = book.fam[other];
    weeklyFade(book);
    expect(book.fam[id]).toBeGreaterThan(f0 + 0.1);   // used this week: no fade
    expect(book.fam[other]).toBeLessThan(o0);
    for (let k = 0; k < 200; k++) weeklyFade(book);
    expect(book.fam[other]).toBe(BOOK.floor);
    const copy = libraryOf('kiln').find((p) => !book.owned.includes(p.id))!.id;
    expect(learnPlay(book, copy)).toBe(true);
    expect(book.fam[copy]).toBe(BOOK.copyFam);
    expect(learnPlay(book, copy)).toBe(false);
  });
  it('a play the team barely knows arrives late: the plant comes later at low familiarity', () => {
    const play = libraryOf('kiln').find((p) => p.side === 'atk' && p.kind === 'exec')!.id;
    const plantT = (fam: number) => {
      let s = 0, n = 0;
      for (let i = 0; i < 200; i++) {
        const rng = new Rng('fam' + i);
        const atk = quickTeam(60, rng), def = quickTeam(60, rng, 5);
        atk.play = { id: play, fam };
        const r = simulateRound({ map: getMap('kiln'), atk, def, rng: rng.fork(1), log: false });
        if (r.planted) { s += r.plantT; n++; }
      }
      return s / n;
    };
    expect(plantT(0.05)).toBeGreaterThan(plantT(1) + 3);
  });
});

describe('records and bot books', () => {
  it('plays in a record survive the compact encoding; a review gives ranges around the real share', () => {
    const lib = libraryOf('quarry');
    const counts = { [lib[0].id]: 7, [lib[3].id]: 2, [lib[lib.length - 1].id]: 4 };
    expect(decodePl('quarry', encodePl('quarry', counts))).toEqual(counts);
    const sh = playShares([{ m: 'quarry', pl: encodePl('quarry', counts) }]);
    for (const x of sh) { expect(x.lo).toBeLessThanOrEqual(x.mid); expect(x.hi).toBeGreaterThanOrEqual(x.mid); }
  });
  it('a bot book follows its style, is the same until its version moves, and a real match records its plays', () => {
    const tempo = botBook({ tempo: 1, structure: 0, reads: 0 }, { tempo: 0.8, structure: 0.3, reads: 0.3 }, 5, new Rng('b'));
    const reads = botBook({ tempo: 0, structure: 0, reads: 1 }, { tempo: 0.3, structure: 0.3, reads: 0.8 }, 5, new Rng('b'));
    const share = (b: typeof tempo, st: string) => MAP_IDS.flatMap((m) => b.active[m].atk).filter((id) => playById(id)!.style === st).length;
    expect(share(tempo, 'tempo')).toBeGreaterThan(share(reads, 'tempo'));
    expect(share(reads, 'reads')).toBeGreaterThan(share(tempo, 'reads'));
    const w = createWorld('bk', 1_700_000_000_000, 'tester');
    const [a, b] = Object.values(w.orgs).filter((o) => o.tier === 'elite');
    expect(bookOf(w, a)).toBe(bookOf(w, a));
    const before = JSON.stringify(bookOf(w, a).active);
    a.bookV = (a.bookV ?? 0) + 1;
    expect(JSON.stringify(bookOf(w, a).active)).not.toBe(before);
    const r = playMatch(orgSide(w, a, b.id), orgSide(w, b, a.id), { bo: 1, stage: 0, lan: false, patch: w.patch, seed: 'bk', log: false, week: 0 });
    const mp = r.maps[0];
    expect(mp.rounds.every((x) => x.plays && x.plays[0] && x.plays[1])).toBe(true);
    const recRounds = Object.values(mp.playRecs![0]).reduce((s, [x, y]) => s + x + y, 0);
    expect(recRounds).toBe(mp.rounds.length * 1);
  });
});
