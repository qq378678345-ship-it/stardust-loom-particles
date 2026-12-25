// 确定性随机数：全部形态与逐粒子属性只由 (seed, 粒子序号) 决定，同一种子逐位可复现。
export type Rng = () => number;

/** mulberry32：32 位状态，周期 2^32，输出 [0,1) 的 32 位定点均匀数。 */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return function next(): number {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 把任意字符串折成 32 位种子（FNV-1a）。 */
export function hashSeed(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** 标准正态分布（Box–Muller，每次调用恰好消耗 2 个均匀数，无隐藏缓存，便于逐位复现）。 */
export function gaussian(rng: Rng): number {
  let u1 = rng();
  if (u1 < 1e-12) u1 = 1e-12;
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

export function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** 归一化到 [0,1) 的无符号 32 位整数转十六进制（8 位补零）。 */
export function seedHex(seed: number): string {
  return (seed >>> 0).toString(16).padStart(8, '0').toUpperCase();
}
