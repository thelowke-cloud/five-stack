// Injected clock. The engine never reads system time; the host passes a Clock in.
export interface Clock { now(): number; }

export class FixedClock implements Clock {
  constructor(private t: number) {}
  now(): number { return this.t; }
  set(t: number): void { this.t = t; }
  advance(ms: number): void { this.t += ms; }
}

// Round 5: there is no system clock. The game's time is the world's calendar, moved only by sleeping (engine/sleep.ts).

export const MIN = 60_000;
export const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;
