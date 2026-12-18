// Injected clock. The engine never reads system time; the host passes a Clock in.
export interface Clock { now(): number; }

export class FixedClock implements Clock {
  constructor(private t: number) {}
  now(): number { return this.t; }
  set(t: number): void { this.t = t; }
  advance(ms: number): void { this.t += ms; }
}

/** Only used by the UI host layer. */
export class SystemClock implements Clock {
  constructor(private offsetMs = 0) {}
  now(): number { return Date.now() + this.offsetMs; }
  setOffset(ms: number) { this.offsetMs = ms; }
}

export const MIN = 60_000;
export const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;
