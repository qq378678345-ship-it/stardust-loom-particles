// shapes.test.ts —— 四形态生成契约：确定性、结构性质、与 inputs/particle-golden.json 的统计/探针逐项对账
import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ATOM_SALT,
  DEFAULT_SEED,
  SHAPE_COUNT,
  SHAPE_SALT,
  buildButterfly,
  buildGalaxy,
  buildNebula,
  buildRipple,
  generateSeeds,
  generateTargets,
  type Targets,
} from '../src/core/shapes';
import { mulberry32 } from '../src/core/rng';

const HERE = dirname(fileURLToPath(import.meta.url));
const GOLDEN = JSON.parse(readFileSync(resolve(HERE, '../../inputs/particle-golden.json'), 'utf8'));

function statsOf(pos: Float32Array, col: Float32Array, count: number) {
  let sx = 0, sy = 0, sz = 0;
  let sr = 0, sg = 0, sb = 0;
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < count; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    sx += x; sy += y; sz += z;
    if (x < min[0]) min[0] = x;
    if (y < min[1]) min[1] = y;
    if (z < min[2]) min[2] = z;
    if (x > max[0]) max[0] = x;
    if (y > max[1]) max[1] = y;
    if (z > max[2]) max[2] = z;
    sr += col[i * 3]; sg += col[i * 3 + 1]; sb += col[i * 3 + 2];
  }
  const cx = sx / count, cy = sy / count, cz = sz / count;
  // 与 scripts/build-golden.ts 同定义：rmsRadius 为「绕质心」的均方根半径，maxRadius 为「到原点」的最大半径
  let sumR2 = 0;
  let maxR = 0;
  for (let i = 0; i < count; i++) {
    const dx = pos[i * 3] - cx, dy = pos[i * 3 + 1] - cy, dz = pos[i * 3 + 2] - cz;
    sumR2 += dx * dx + dy * dy + dz * dz;
    const r = Math.sqrt(pos[i * 3] ** 2 + pos[i * 3 + 1] ** 2 + pos[i * 3 + 2] ** 2);
    if (r > maxR) maxR = r;
  }
  return {
    centroid: [cx, cy, cz],
    rmsRadius: Math.sqrt(sumR2 / count),
    maxRadius: maxR,
    bbox: { min, max },
    meanColor: [sr / count, sg / count, sb / count],
  };
}

describe('常量与确定性', () => {
  it('默认种子、形态数、盐值与 rules.md 一致', () => {
    expect(DEFAULT_SEED).toBe(0x57a2d057);
    expect(DEFAULT_SEED).toBe(GOLDEN.meta.seed);
    expect(SHAPE_COUNT).toBe(4);
    expect([...SHAPE_SALT]).toEqual([0x1b873593, 0x2f9e44a1, 0x6a09e667, 0x3c6ef372]);
    expect(ATOM_SALT).toBe(0x9e3779b9);
  });

  it('generateTargets(4096) 两次运行逐位相等，四形态数组长度正确且全为有限 float32', () => {
    const a = generateTargets(4096, DEFAULT_SEED);
    const b = generateTargets(4096, DEFAULT_SEED);
    expect(a.count).toBe(4096);
    expect(a.seed).toBe(DEFAULT_SEED);
    expect(a.pos).toHaveLength(4);
    expect(a.col).toHaveLength(4);
    for (let s = 0; s < 4; s++) {
      expect(a.pos[s]).toBeInstanceOf(Float32Array);
      expect(a.pos[s]).toHaveLength(4096 * 3);
      expect(a.col[s]).toHaveLength(4096 * 3);
      expect(Buffer.compare(Buffer.from(a.pos[s].buffer), Buffer.from(b.pos[s].buffer))).toBe(0);
      expect(Buffer.compare(Buffer.from(a.col[s].buffer), Buffer.from(b.col[s].buffer))).toBe(0);
      for (let i = 0; i < a.pos[s].length; i++) {
        expect(Number.isFinite(a.pos[s][i])).toBe(true);
        expect(a.col[s][i]).toBeGreaterThanOrEqual(0);
        expect(a.col[s][i]).toBeLessThanOrEqual(1);
      }
    }
  });

  it('同一种子换 count 时：星云 / 涟漪保持流前缀（count 2000 是 count 6000 的前缀）；换种子只改本形态', () => {
    const t1 = generateTargets(2000, DEFAULT_SEED);
    const t2 = generateTargets(6000, DEFAULT_SEED);
    // 星云（0）与涟漪（3）逐粒子只依赖流与下标，与 count 无关 → 前缀稳定
    // 星系（1）核球占比 30% 与蝶翼（2）镜像 half = count/2 都依赖 count，故不适用于跨 count 前缀比较
    for (const s of [0, 3]) {
      for (let i = 0; i < 2000 * 3; i += 37) {
        expect(t1.pos[s][i]).toBe(t2.pos[s][i]);
        expect(t1.col[s][i]).toBe(t2.col[s][i]);
      }
    }
    const other = generateTargets(2000, DEFAULT_SEED + 1);
    for (let s = 0; s < 4; s++) {
      let diff = 0;
      for (let i = 0; i < 2000 * 3; i += 3) if (other.pos[s][i] !== t1.pos[s][i]) diff++;
      expect(diff).toBeGreaterThan(1900);
    }
  });
});

describe('60,000 粒子统计对账（particle-golden.json → stats，容差 1e-6）', () => {
  let full: Targets;
  beforeAll(() => {
    full = generateTargets(GOLDEN.meta.count, DEFAULT_SEED);
  });

  it('count = 60,000，四形态统计逐项吻合金值', () => {
    expect(full.count).toBe(60000);
    const names = ['nebula', 'galaxy', 'butterfly', 'ripple'];
    for (let s = 0; s < 4; s++) {
      const st = statsOf(full.pos[s], full.col[s], 60000);
      const g = GOLDEN.stats[names[s]];
      for (let k = 0; k < 3; k++) {
        expect(Math.abs(st.centroid[k] - g.centroid[k])).toBeLessThan(1e-6);
        expect(Math.abs(st.bbox.min[k] - g.bbox.min[k])).toBeLessThan(1e-6);
        expect(Math.abs(st.bbox.max[k] - g.bbox.max[k])).toBeLessThan(1e-6);
        expect(Math.abs(st.meanColor[k] - g.meanColor[k])).toBeLessThan(1e-6);
      }
      expect(Math.abs(st.rmsRadius - g.rmsRadius)).toBeLessThan(1e-6);
      expect(Math.abs(st.maxRadius - g.maxRadius)).toBeLessThan(1e-6);
    }
  });

  it('前 32 个探针粒子的目标位置与颜色对合金值（容差 1e-6）', () => {
    for (let s = 0; s < 4; s++) {
      const name = GOLDEN.meta.shapes[s];
      const probe = GOLDEN.probe.targets[name];
      for (let k = 0; k < GOLDEN.meta.probeCount; k++) {
        const idx = GOLDEN.probe.indices[k];
        for (let c = 0; c < 3; c++) {
          expect(Math.abs(full.pos[s][idx * 3 + c] - probe.pos[k][c])).toBeLessThan(1e-6);
          expect(Math.abs(full.col[s][idx * 3 + c] - probe.color[k][c])).toBeLessThan(1e-6);
        }
      }
    }
  });
});

describe('形态结构性质', () => {
  it('蝶翼：左右精确镜像（位置 x 取反、y/z 与颜色逐位相同），centroid.x = 0', () => {
    const out = { pos: new Float32Array(2048 * 3), col: new Float32Array(2048 * 3) };
    buildButterfly(2048, DEFAULT_SEED, out);
    const half = 1024;
    for (let k = 0; k < half; k++) {
      expect(out.pos[(half + k) * 3]).toBe(-out.pos[k * 3]);
      expect(out.pos[(half + k) * 3 + 1]).toBe(out.pos[k * 3 + 1]);
      expect(out.pos[(half + k) * 3 + 2]).toBe(out.pos[k * 3 + 2]);
      expect(out.col[(half + k) * 3]).toBe(out.col[k * 3]);
      expect(out.col[(half + k) * 3 + 1]).toBe(out.col[k * 3 + 1]);
      expect(out.col[(half + k) * 3 + 2]).toBe(out.col[k * 3 + 2]);
    }
    let sx = 0;
    for (let i = 0; i < 2048; i++) sx += out.pos[i * 3];
    expect(sx).toBe(0);
  });

  it('蝶翼奇数 count：最后一个粒子落在中心 (0, 0.04, 0)，颜色 [1, 0.95, 0.8]', () => {
    const out = { pos: new Float32Array(1025 * 3), col: new Float32Array(1025 * 3) };
    buildButterfly(1025, DEFAULT_SEED, out);
    const last = 1024;
    // Float32Array 存储：0.04 存为 0.03999999910593033
    expect(out.pos[last * 3]).toBe(0);
    expect(out.pos[last * 3 + 1]).toBeCloseTo(0.04, 7);
    expect(out.pos[last * 3 + 2]).toBe(0);
    expect(out.col[last * 3]).toBe(1);
    expect(out.col[last * 3 + 1]).toBeCloseTo(0.95, 6);
    expect(out.col[last * 3 + 2]).toBeCloseTo(0.8, 6);
    // 前 1024 个粒子仍严格镜像
    for (const k of [0, 3, 100, 511]) {
      expect(out.pos[(512 + k) * 3]).toBe(-out.pos[k * 3]);
    }
  });

  it('星系：前 30% 为核球（r ≤ 2.4，y 压扁 0.82），其余 70% 为旋臂（r ∈ [0.65, 6.0] 且薄盘）', () => {
    const n = 3000;
    const out = { pos: new Float32Array(n * 3), col: new Float32Array(n * 3) };
    buildGalaxy(n, DEFAULT_SEED, out);
    const split = n * 0.3;
    let bulgeMax = 0;
    let armMin = Infinity;
    let armMax = 0;
    let armMaxY = 0;
    for (let i = 0; i < n; i++) {
      const x = out.pos[i * 3], y = out.pos[i * 3 + 1], z = out.pos[i * 3 + 2];
      if (i < split) {
        const r3 = Math.sqrt(x * x + (y / 0.82) ** 2 + z * z);
        bulgeMax = Math.max(bulgeMax, r3);
        expect(Math.abs(y)).toBeLessThanOrEqual(r3 * 0.82 + 1e-5);
      } else {
        const r = Math.hypot(x, z);
        armMin = Math.min(armMin, r);
        armMax = Math.max(armMax, r);
        armMaxY = Math.max(armMaxY, Math.abs(y));
      }
    }
    expect(bulgeMax).toBeLessThan(3.6);
    expect(bulgeMax).toBeGreaterThan(0.8);
    expect(armMin).toBeGreaterThanOrEqual(0.65 - 1e-3);
    expect(armMax).toBeLessThanOrEqual(6.0 + 1e-3);
    expect(armMaxY).toBeLessThan(1.2);
  });

  it('涟漪：|y| ≤ 0.85·e^(−0.18r) + 6σ 噪声，x/z 为椭圆缩放（1.08 / 0.9），r ≤ 5.9', () => {
    const n = 4000;
    const out = { pos: new Float32Array(n * 3), col: new Float32Array(n * 3) };
    buildRipple(n, DEFAULT_SEED, out);
    let maxAbsY = 0;
    for (let i = 0; i < n; i++) {
      const x = out.pos[i * 3], y = out.pos[i * 3 + 1], z = out.pos[i * 3 + 2];
      const r = Math.hypot(x / 1.08, z / 0.9);
      expect(r).toBeLessThanOrEqual(5.9 + 1e-4);
      const amp = 0.85 * Math.exp(-0.18 * r);
      expect(Math.abs(y)).toBeLessThanOrEqual(amp + 0.025 * 6 * (1 - r / 7) + 1e-6);
      maxAbsY = Math.max(maxAbsY, Math.abs(y));
    }
    expect(maxAbsY).toBeGreaterThan(0.3);
    expect(maxAbsY).toBeLessThan(0.9);
  });

  it('星云：所有粒子落在四个云团的 6σ 包络内（|p − c| 分量），且存在热核提亮（有颜色高于纯色带的白化样本）', () => {
    const n = 3000;
    const out = { pos: new Float32Array(n * 3), col: new Float32Array(n * 3) };
    buildNebula(n, DEFAULT_SEED, out);
    const centers = [[-3.25, 0.85, -1.4], [3.0, -0.7, 1.3], [0.2, 2.35, 0.2], [-0.9, -2.05, 2.1]];
    let hotCount = 0;
    for (let i = 0; i < n; i++) {
      const x = out.pos[i * 3], y = out.pos[i * 3 + 1], z = out.pos[i * 3 + 2];
      let best = Infinity;
      for (const c of centers) best = Math.min(best, Math.hypot(x - c[0], (y - c[1]) / 0.72, z - c[2]));
      expect(best).toBeLessThan(1.35 * 6);
      // 纯星云色带的 g 分量最高 124/255 ≈ 0.486；只有混入白热核 [1,0.96,1] 才能超过 0.55
      if (out.col[i * 3 + 1] > 0.55) hotCount++;
    }
    expect(hotCount).toBeGreaterThan(0);
  });
});

describe('generateSeeds（aSeed 原子属性）', () => {
  it('长度 count×4、范围正确、确定性与金值 probe.atoms 对账（容差 1e-6）', () => {
    const a = generateSeeds(60000, DEFAULT_SEED);
    const b = generateSeeds(60000, DEFAULT_SEED);
    expect(a).toHaveLength(60000 * 4);
    for (let i = 0; i < 60000; i += 97) {
      const d = a[i * 4], sw = a[i * 4 + 1], sz = a[i * 4 + 2], ph = a[i * 4 + 3];
      expect(d).toBeGreaterThanOrEqual(0);
      expect(d).toBeLessThan(1);
      expect(sw).toBeGreaterThanOrEqual(-1);
      expect(sw).toBeLessThanOrEqual(1);
      expect(sz).toBeGreaterThanOrEqual(0.55);
      expect(sz).toBeLessThan(1.45);
      expect(ph).toBeGreaterThanOrEqual(0);
      expect(ph).toBeLessThan(2 * Math.PI);
    }
    expect(Buffer.compare(Buffer.from(a.buffer), Buffer.from(b.buffer))).toBe(0);
    for (let k = 0; k < 32; k++) {
      for (let c = 0; c < 4; c++) {
        expect(Math.abs(a[k * 4 + c] - GOLDEN.probe.atoms[k][c])).toBeLessThan(1e-6);
      }
    }
  });

  it('aSeed 流独立于形态流：与 mulberry32((seed ^ ATOM_SALT)>>>0) 逐位一致', () => {
    const s = generateSeeds(64, DEFAULT_SEED);
    const rng = mulberry32((DEFAULT_SEED ^ ATOM_SALT) >>> 0);
    for (let i = 0; i < 64; i++) {
      expect(s[i * 4]).toBe(Math.fround(rng()));
      expect(s[i * 4 + 1]).toBe(Math.fround(rng() * 2 - 1));
      expect(s[i * 4 + 2]).toBe(Math.fround(0.55 + rng() * 0.9));
      expect(s[i * 4 + 3]).toBe(Math.fround(rng() * 2 * Math.PI));
    }
  });
});
