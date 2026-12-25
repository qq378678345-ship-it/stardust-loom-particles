// 鼠标力场（CPU 参考实现，与 GLSL 同构）：以指针世界坐标为心的高斯衰减「推离 + 上浮 + 绕竖轴涡旋」。
import { clamp } from './rng';
import type { Vec3 } from './morph';

/** 力场影响半径（高斯 σ，世界单位）。 */
export const FIELD_SIGMA = 2.4;
/** 指针正中心处（strength=1）的向外推开距离。 */
export const FIELD_PUSH = 1.6;
/** 指针正中心处的竖直上浮距离。 */
export const FIELD_LIFT = 0.9;
/** 指针正中心处的绕竖轴旋转角（rad）。 */
export const FIELD_SWIRL = 2.2;
/** 悬停时的默认强度目标。 */
export const FIELD_HOVER = 0.6;

/** 高斯增益 g = exp(−r² / (2σ²))。 */
export function fieldGain(dx: number, dy: number, dz: number, sigma: number = FIELD_SIGMA): number {
  const r2 = dx * dx + dy * dy + dz * dz;
  return Math.exp(-r2 / (2 * sigma * sigma));
}

/**
 * 对已定位的粒子（形变之后）施加力场：
 *   d = p − F；r = sqrt(|d|² + 1e-6)；g = exp(−r²/(2σ²))·S
 *   q = p + (d/r)·(PUSH·g)；q.y += LIFT·g
 *   再绕通过 F 的竖直轴旋转 ang = SWIRL·g：dx = q.x−F.x，dz = q.z−F.z
 *   x' = F.x + dx·cos − dz·sin，z' = F.z + dx·sin + dz·cos
 */
export function applyField(p: Vec3, fx: number, fy: number, fz: number, strength: number): Vec3 {
  const S = clamp(strength, 0, 1);
  if (S <= 0) return [p[0], p[1], p[2]];
  const dx = p[0] - fx;
  const dy = p[1] - fy;
  const dz = p[2] - fz;
  const r = Math.sqrt(dx * dx + dy * dy + dz * dz + 1e-6);
  const g = Math.exp(-(dx * dx + dy * dy + dz * dz) / (2 * FIELD_SIGMA * FIELD_SIGMA)) * S;
  let x = p[0] + (dx / r) * (FIELD_PUSH * g);
  let y = p[1] + (dy / r) * (FIELD_PUSH * g) + FIELD_LIFT * g;
  let z = p[2] + (dz / r) * (FIELD_PUSH * g);
  const ang = FIELD_SWIRL * g;
  const ca = Math.cos(ang);
  const sa = Math.sin(ang);
  const ux = x - fx;
  const uz = z - fz;
  x = fx + ux * ca - uz * sa;
  z = fz + ux * sa + uz * ca;
  return [x, y, z];
}

/** 强度平滑趋近（一阶低通）：每帧 current ← current + (target − current)·(1 − e^(−rate·dt))。 */
export function approachStrength(current: number, target: number, dt: number, rate: number = 7): number {
  return current + (target - current) * (1 - Math.exp(-rate * dt));
}
