// 四形态目标点云生成器（纯函数、确定性）：同一 (seed, count) 逐位可复现，不依赖任何外部数据。
import { clamp, gaussian, mulberry32, type Rng } from './rng';
import { PALETTES, rampColor, mixRgb, type RGB } from './palette';

export const DEFAULT_SEED = 0x57a2d057;
export const SHAPE_COUNT = 4;
export const SHAPE_SALT = [0x1b873593, 0x2f9e44a1, 0x6a09e667, 0x3c6ef372] as const;
export const ATOM_SALT = 0x9e3779b9;

export interface Targets {
  count: number;
  seed: number;
  /** pos[s] = Float32Array(count*3)，第 s 个形态的位置（世界单位，半径约 5–6.5）。 */
  pos: Float32Array[];
  /** col[s] = Float32Array(count*3)，第 s 个形态的颜色（0..1 sRGB 分量）。 */
  col: Float32Array[];
}

function rngFor(seed: number, salt: number): Rng {
  return mulberry32((seed ^ salt) >>> 0);
}

function put3(arr: Float32Array, i: number, v: [number, number, number]): void {
  arr[i * 3] = v[0];
  arr[i * 3 + 1] = v[1];
  arr[i * 3 + 2] = v[2];
}

function putC(arr: Float32Array, i: number, c: RGB): void {
  arr[i * 3] = clamp(c[0], 0, 1);
  arr[i * 3 + 1] = clamp(c[1], 0, 1);
  arr[i * 3 + 2] = clamp(c[2], 0, 1);
}

/** 0 · 星云：四团各向异性高斯云团 + 热核提亮，半径越远越偏紫。 */
export function buildNebula(count: number, seed: number, out: { pos: Float32Array; col: Float32Array }): void {
  const rng = rngFor(seed, SHAPE_SALT[0]);
  // [cx, cy, cz, sigma, weight]
  const clumps: ReadonlyArray<readonly [number, number, number, number, number]> = [
    [-3.25, 0.85, -1.4, 1.35, 0.34],
    [3.0, -0.7, 1.3, 1.25, 0.3],
    [0.2, 2.35, 0.2, 1.05, 0.18],
    [-0.9, -2.05, 2.1, 1.0, 0.18],
  ];
  for (let i = 0; i < count; i++) {
    const pick = rng();
    let acc = 0;
    let c = clumps[clumps.length - 1];
    for (const cl of clumps) {
      acc += cl[4];
      if (pick <= acc) {
        c = cl;
        break;
      }
    }
    const gx = gaussian(rng);
    const gy = gaussian(rng);
    const gz = gaussian(rng);
    const scale = c[3];
    const x = c[0] + gx * scale;
    const y = c[1] + gy * scale * 0.72;
    const z = c[2] + gz * scale;
    const r = Math.sqrt(x * x + y * y + z * z);
    const t = clamp((r - 1.2) / 6.2, 0, 1);
    let col = rampColor(PALETTES.nebula, t);
    // 距本团中心越近越亮（白热核）
    const dLocal = Math.sqrt(gx * gx + gy * gy + gz * gz);
    const hot = clamp(1 - dLocal / 0.55, 0, 1);
    if (hot > 0) col = mixRgb(col, [1, 0.96, 1], hot * 0.55);
    put3(out.pos, i, [x, y, z]);
    putC(out.col, i, col);
  }
}

/** 1 · 螺旋星系：约 30% 金色核球 + 70% 三条对数旋臂薄盘，半径由暖金过渡到冷蓝紫。 */
export function buildGalaxy(count: number, seed: number, out: { pos: Float32Array; col: Float32Array }): void {
  const rng = rngFor(seed, SHAPE_SALT[1]);
  for (let i = 0; i < count; i++) {
    if (i < count * 0.3) {
      // 核球：各向同性高斯球
      let dx = gaussian(rng);
      let dy = gaussian(rng);
      let dz = gaussian(rng);
      const len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
      dx /= len;
      dy /= len;
      dz /= len;
      const r = Math.abs(gaussian(rng)) * 0.82 + 0.04;
      const col = rampColor(PALETTES.galaxy, clamp(r / 2.6, 0, 1) * 0.3);
      put3(out.pos, i, [dx * r, dy * r * 0.82, dz * r]);
      putC(out.col, i, col);
    } else {
      const r = 0.65 + Math.pow(rng(), 0.62) * 5.35;
      const arm = i % 3;
      const theta = (arm * 2 * Math.PI) / 3 + r * 0.92 + gaussian(rng) * (0.14 + 0.1 * r);
      const y = gaussian(rng) * (0.2 * Math.exp(-r * 0.22) + 0.03);
      const x = r * Math.cos(theta);
      const z = r * Math.sin(theta);
      const base = rampColor(PALETTES.galaxy, clamp((r - 0.65) / 5.35, 0, 1));
      const gain = 0.82 + 0.3 * rng();
      put3(out.pos, i, [x, y, z]);
      putC(out.col, i, [base[0] * gain, base[1] * gain, base[2] * gain]);
    }
  }
}

/** 2 · 蝶翼：右半（x>0）逐粒子生成后精确镜像到左半；前翅琥珀→玫红，后翅紫→青，躯干与触角暖白。 */
export function buildButterfly(count: number, seed: number, out: { pos: Float32Array; col: Float32Array }): void {
  const rng = rngFor(seed, SHAPE_SALT[2]);
  const even = count & ~1;
  const half = even >> 1;
  const BODY = 0.05;
  const ANT = 0.085;
  const FORE = 0.62;
  for (let k = 0; k < half; k++) {
    const kind = rng();
    let x: number;
    let y: number;
    let z: number;
    let col: RGB;
    if (kind < BODY) {
      // 躯干：沿 z 轴的细长纺锤
      z = (rng() * 2 - 1) * 1.55;
      const tt = Math.abs(z) / 1.55;
      const rad = 0.1 * (1 - 0.55 * tt) + 0.02;
      const a = rng() * 2 * Math.PI;
      x = Math.abs(rad * Math.cos(a));
      y = rad * Math.sin(a) * 0.9 + 0.04;
      col = rampColor(
        [
          [0, '#fff7d6'],
          [1, '#ffcf6b'],
        ],
        tt
      );
    } else if (kind < ANT) {
      // 触角：从头端伸出的曲线
      const s = rng();
      x = Math.max(0.02, 0.1 + 0.78 * s + gaussian(rng) * 0.018);
      y = 0.12 + 0.86 * s * s + gaussian(rng) * 0.015;
      z = 1.5 + 1.05 * s;
      col = rampColor(
        [
          [0, '#ffe9a8'],
          [1, '#ffb347'],
        ],
        s
      );
    } else if (kind < FORE) {
      // 前翅：旋转 +0.52 rad 的椭圆薄片，向翅面外缘鼓起（y 方向穹顶）
      const rr = Math.sqrt(rng());
      const th = rng() * 2 * Math.PI;
      const ex = rr * Math.cos(th);
      const ez = rr * Math.sin(th);
      const al = 0.52;
      const ca = Math.cos(al);
      const sa = Math.sin(al);
      x = 2.55 + ex * 2.3 * ca - ez * 1.5 * sa;
      z = 0.9 + ex * 2.3 * sa + ez * 1.5 * ca;
      y = 0.16 + 0.78 * (1 - rr * rr) + 0.2 * Math.sin(x * 1.25 + 0.4) + gaussian(rng) * 0.035;
      let c0 = rampColor(PALETTES.butterflyFore, clamp(rr * 0.85 + 0.15 * ((z + 0.7) / 3.2), 0, 1));
      if (rr > 0.86) c0 = mixRgb(c0, [1, 0.88, 0.64], ((rr - 0.86) / 0.14) * 0.6);
      col = c0;
    } else {
      // 后翅：旋转 −0.32 rad 的椭圆薄片
      const rr = Math.sqrt(rng());
      const th = rng() * 2 * Math.PI;
      const ex = rr * Math.cos(th);
      const ez = rr * Math.sin(th);
      const al = -0.32;
      const ca = Math.cos(al);
      const sa = Math.sin(al);
      x = 1.8 + ex * 1.75 * ca - ez * 1.3 * sa;
      z = -1.3 + ex * 1.75 * sa + ez * 1.3 * ca;
      y = 0.1 + 0.52 * (1 - rr * rr) + 0.16 * Math.sin(z * 1.9) + gaussian(rng) * 0.035;
      let c0 = rampColor(PALETTES.butterflyHind, rr);
      if (rr > 0.86) c0 = mixRgb(c0, [0.77, 0.71, 0.99], ((rr - 0.86) / 0.14) * 0.5);
      col = c0;
    }
    put3(out.pos, k, [x, y, z]);
    putC(out.col, k, col);
    // 精确镜像
    put3(out.pos, half + k, [-x, y, z]);
    putC(out.col, half + k, col);
  }
  if (even !== count) {
    put3(out.pos, count - 1, [0, 0.04, 0]);
    putC(out.col, count - 1, [1, 0.95, 0.8]);
  }
}

/** 3 · 涟漪：XZ 平面上的阻尼径向波 y = A(r)·sin(3.4r)，波峰泛白、波谷深蓝。 */
export function buildRipple(count: number, seed: number, out: { pos: Float32Array; col: Float32Array }): void {
  const rng = rngFor(seed, SHAPE_SALT[3]);
  for (let i = 0; i < count; i++) {
    const r = Math.pow(rng(), 0.58) * 5.9;
    const phi = rng() * 2 * Math.PI;
    const amp = 0.85 * Math.exp(-r * 0.18);
    const y = amp * Math.sin(r * 3.4) + gaussian(rng) * 0.025 * (1 - r / 7);
    const x = r * Math.cos(phi) * 1.08;
    const z = r * Math.sin(phi) * 0.9;
    const crest = amp > 1e-3 ? clamp((y / amp) * 0.5 + 0.5, 0, 1) : 0.5;
    put3(out.pos, i, [x, y, z]);
    putC(out.col, i, rampColor(PALETTES.ripple, crest));
  }
}

/** 逐粒子形变随机属性：aSeed = (delay∈[0,1], swirl∈[−1,1], size∈[0.55,1.45], phase∈[0,2π))。 */
export function generateSeeds(count: number, seed: number): Float32Array {
  const rng = mulberry32((seed ^ ATOM_SALT) >>> 0);
  const a = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    a[i * 4] = rng();
    a[i * 4 + 1] = rng() * 2 - 1;
    a[i * 4 + 2] = 0.55 + rng() * 0.9;
    a[i * 4 + 3] = rng() * 2 * Math.PI;
  }
  return a;
}

/** 生成四形态全部目标点云（count 取偶数；奇数时蝶翼最后一个粒子落在中心）。 */
export function generateTargets(count: number, seed: number): Targets {
  const n = Math.max(2, Math.floor(count));
  const pos: Float32Array[] = [];
  const col: Float32Array[] = [];
  for (let s = 0; s < SHAPE_COUNT; s++) {
    const out = { pos: new Float32Array(n * 3), col: new Float32Array(n * 3) };
    if (s === 0) buildNebula(n, seed, out);
    else if (s === 1) buildGalaxy(n, seed, out);
    else if (s === 2) buildButterfly(n, seed, out);
    else buildRipple(n, seed, out);
    pos.push(out.pos);
    col.push(out.col);
  }
  return { count: n, seed, pos, col };
}
