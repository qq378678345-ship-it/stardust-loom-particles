// 形变内核（CPU 参考实现，与 GLSL 顶点着色器逐式同构）：用于单测、验收探针与独立金值对账。
import { clamp } from './rng';

/** 逐粒子出发延迟的最大占比（delay∈[0,1] 的最晚者在 progress=SPREAD 时才起步）。 */
export const MORPH_SPREAD = 0.45;
/** 形变途中绕 Y 轴抬升/旋转的弧高系数。 */
export const MORPH_ARC = 1.6;
/** 弧高换算成旋转角的系数（rad / 单位弧高）。 */
export const MORPH_ROT = 1.3;
/** 弧高换算成竖直上浮的系数。 */
export const MORPH_LIFT = 0.9;

/** 单粒子局部进度 e = clamp((p − delay·SPREAD) / (1 − SPREAD), 0, 1)。 */
export function localProgress(progress: number, delay: number, spread: number = MORPH_SPREAD): number {
  const span = 1 - spread;
  return clamp((progress - delay * spread) / span, 0, 1);
}

/** 标准 smoothstep：s = e²(3 − 2e)。 */
export function ease(s: number): number {
  return s * s * (3 - 2 * s);
}

export type Vec3 = [number, number, number];

/**
 * 粒子从 A 形变到 B 的位置（不含鼠标力场与呼吸抖动）：
 *   s = ease(localProgress(p, delay))
 *   q = A + (B − A)·s
 *   lift = sin(π·s)·swirl·ARC；q.y += lift·LIFT
 *   绕 Y 轴旋转 ang = lift·ROT：x' = x·cos − z·sin，z' = x·sin + z·cos
 */
export function morphParticle(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  delay: number,
  swirl: number,
  progress: number
): Vec3 {
  const s = ease(localProgress(progress, delay));
  let x = ax + (bx - ax) * s;
  let y = ay + (by - ay) * s;
  const z0 = az + (bz - az) * s;
  const lift = Math.sin(Math.PI * s) * swirl * MORPH_ARC;
  const ang = lift * MORPH_ROT;
  const ca = Math.cos(ang);
  const sa = Math.sin(ang);
  const nx = x * ca - z0 * sa;
  const nz = x * sa + z0 * ca;
  x = nx;
  y += lift * MORPH_LIFT;
  return [x, y, nz];
}
