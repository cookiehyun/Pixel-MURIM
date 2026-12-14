// Versus-only neutral standing buttons. Sources, clock and exceptions in docs/VERSUS_BASICS.md.
import type { MoveFrames } from "./data";

export interface Basic extends MoveFrames {
  damage: number;
  hit?: number;  // normal hit advantage, when the reaction is ordinary standing hitstun
}

function basic(first: number, active: number, recovery: number, power: number, block: number, hit?: number): Basic {
  return { startup: first - 1, active, recovery, damage: Math.round(power * 1000 / 180), block, hit };
}

// First active frame (input = 1), active count, recovery, raw damage, guard, hit.
// Do not replace Danwoo's directional kit, strings, reactions or special moves.
// For unavailable recovery values (*) use the existing moves.txt duration x 3.
const basics: Record<string, Partial<Record<string, Basic>>> = {
  cheolsan: {
    lp: basic(10, 1, 19, 5, 1, 8), hp: basic(10, 1, 18, 10, 1, 7),
    lk: basic(15, 2, 27, 17, -9, 2), hk: basic(13, 1, 24, 20, -5, 6),
    lp2: basic(10, 3, 21, 15, -3, 8),
  },
  muyeong: {
    lp: basic(10, 1, 19, 5, 1, 8), hp: basic(11, 1, 20, 10, -1, 5),
    lk: basic(15, 2, 29, 12, -9, 5), hk: basic(12, 2, 29, 16, -11, 0),
  },
  heukrim: {
    lp: basic(10, 1, 17, 5, 1, 8), hp: basic(10, 1, 20, 9, -1, 8),
    lk: basic(14, 2, 26, 10, -8, 3), hk: basic(12, 2, 26, 16, -7, 3),
  },
  seolhwa: {
    lp: basic(10, 1, 19, 5, 1, 8), hp: basic(10, 1, 19, 9, 0, 8),
    lk: basic(14, 1, 26, 15, -7, 4), hk: basic(11, 2, 24, 14, -6, 5),
  },
  hongryeon: { // * hp, lk, hk
    lp: basic(10, 1, 19, 5, 1, 8), hp: basic(10, 1, 18, 8, -2, 6),
    lk: basic(14, 2, 15, 17, -11), hk: basic(11, 1, 18, 15, -9, 8),
  },
  cheonma: {
    lp: basic(10, 1, 19, 5, 1, 8), hp: basic(12, 2, 32, 10, -12, -2),
    lk: basic(12, 2, 28, 11, -9, 2), hk: basic(13, 2, 29, 15, -9, 1),
  },
  hyeolma: {
    lp: basic(10, 1, 19, 5, 1, 8), hp: basic(10, 1, 19, 9, 0, 9),
    lk: basic(17, 3, 34, 16, -12, -6), hk: basic(17, 2, 32, 24, -5),
  },
  baekmujin: { // * lk, hk
    lp: basic(10, 1, 19, 5, 1, 8), hp: basic(12, 1, 18, 10, 0, 9),
    lk: basic(15, 1, 15, 14, -8, 3), hk: basic(12, 1, 18, 15, -11, 0),
  },
};
export const standingBasic = (kit: string, key: string): Basic | undefined => basics[kit]?.[key];

// Cumulative centi-units. Entry 0 is the origin. 0.64 maps to Danwoo's existing
// 3.2 x 6 = 19.2 px. His own movement curve is intentionally left for his pass.
const retreat: Record<string, number[]> = {
  cheolsan:  [0,1,1,3,5,8,13,18,24,31,38,45,50,55,58,60,61,61,61],
  muyeong:   [0,1,3,7,12,17,23,29,35,41,46,51,55,57,59,60,61,61,61],
  heukrim:   [0,1,4,7,12,18,24,31,38,44,49,54,58,61,63,64,65,65,65],
  seolhwa:   [0,1,4,7,12,17,23,30,36,42,47,52,56,58,60,62,62,62,62],
  hongryeon: [0,1,4,7,11,17,22,28,34,40,45,50,53,55,57,58,59,59,59],
  cheonma:   [0,1,3,7,11,17,23,29,36,42,47,52,55,58,61,63,64,65,65],
  hyeolma:   [0,1,3,7,12,18,24,30,37,43,48,53,57,60,62,63,64,64,64],
  baekmujin: [0,1,3,7,12,17,23,29,35,41,46,51,55,57,59,60,61,61,61],
};
export function retreatDelta(character: string, frame: number): number | undefined {
  const curve = retreat[character];
  if (!curve || frame < 1 || frame >= curve.length) return undefined;
  return (curve[frame] - curve[frame - 1]) * 0.3;
}

// A: no guard pose at the junction. The 1,2 continuation begins on frame 11
// (first possible link). Hold the jab for 6 frames in total, then retract it.
export function cheolsanPose(key: string, frame: number): string | undefined {
  if (key === "lp") return frame < 10 ? "ready" : frame < 16 ? "jab" : "jab_return";
  if (key === "lp2" && frame < 10) return frame <= 5 ? "jab" : "jab_return";
  if (key === "hp" || key === "lp2") return frame < 10 ? "ready" : frame < 19 ? "straight" : "straight_return";
  return undefined;
}
