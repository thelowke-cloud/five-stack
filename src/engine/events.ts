// Round event log. The viewer plays this log and nothing else.
export type UtilKind = 'smoke' | 'flash' | 'molly' | 'wall' | 'trap' | 'recon';
export type SoundKind = 'run' | 'dash' | 'util' | 'plant' | 'defuse' | 'shot';

export type RoundEvent =
  | { t: number; k: 'spawn'; p: number; node: number; face: number }
  | { t: number; k: 'move'; p: number; from: number; to: number; t1: number; dash?: boolean; loud?: 1 }   // loud: a footstep sound (radius SND.run, or SND.dash when dashing) from the start node
  | { t: number; k: 'face'; p: number; ang: number; why?: 'check' | 'sound' | 'shot' | 'flank' | 'back' | 'call'; u?: number }   // check: a glance that adds to the view until u, the facing stays
  | { t: number; k: 'sound'; id: number; p: number; x: number; y: number; r: number; s: SoundKind }
  | { t: number; k: 'heard'; p: number; id: number; x: number; y: number; sx: number; sy: number; r: number }   // x,y: where the listener thinks it was; sx,sy,r: the real source
  | { t: number; k: 'aim'; p: number; target: number }
  | { t: number; k: 'util'; p: number; u: UtilKind; x: number; y: number; x2?: number; y2?: number; r: number; dur: number; id: number }
  | { t: number; k: 'utilEnd'; id: number }
  | { t: number; k: 'blind'; p: number; until: number; by: number }
  | { t: number; k: 'kill'; p: number; v: number; trade: boolean; first: boolean; hs: boolean; util?: 'molly' }
  | { t: number; k: 'plantStart'; p: number; node: number }
  | { t: number; k: 'plantStop'; p: number }
  | { t: number; k: 'plant'; p: number; node: number }
  | { t: number; k: 'defuseStart'; p: number }
  | { t: number; k: 'defuseStop'; p: number }
  | { t: number; k: 'defuse'; p: number }
  | { t: number; k: 'drop'; node: number }
  | { t: number; k: 'pickup'; p: number }
  | { t: number; k: 'call'; side: 'atk' | 'def'; c: string; site?: 'A' | 'B' }
  | { t: number; k: 'trap'; p: number; trapId: number }
  | { t: number; k: 'end'; winner: 'atk' | 'def'; reason: 'elim' | 'time' | 'spike' | 'defuse' };

export const ROUND_TIME = 100;
export const SPIKE_TIME = 45;
export const PLANT_TIME = 4;
export const DEFUSE_TIME = 7;
export const RUN_SPEED = 2.4;    // units per second
export const WALK_SPEED = 1.5;
export const DASH_SPEED = 6.0;
export const MAX_SPEED = DASH_SPEED;
