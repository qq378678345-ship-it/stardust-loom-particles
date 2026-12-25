// field.test.ts —— 鼠标力场：高斯衰减、推离 / 上浮 / 涡旋公式、恒等与极限性质、4 个金值用例、强度低通
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  FIELD_HOVER,
  FIELD_LIFT,
  FIELD_PUSH,
  FIELD_SIGMA,
  FIELD_SWIRL,
  applyField,
  approachStrength,
  fieldGain,
} from '../src/core/field';
import { morphParticle, type Vec3 } from '../src/core/morph';
import { DEFAULT_SEED, generateSeeds, generateTargets } from '../src/core/shapes';

const HERE = dirname(fileURLToPath(import.meta.url));
const GOLDEN = JSON.parse(readFileSync(resolve(HERE, '../../inputs/particle-golden.json'), 'utf8'));

/** 独立按 rules.md §3.2 逐式重写（用于交叉核对实现）。 */
function refField(p: Vec3, F: Vec3, S0: number): Vec3 {
  const S = Math.max(0, Math.min(1, S0));
  const dx = p[0] - F[0], dy = p[1] - F[1], dz = p[2] - F[2];
  const r = Math.sqrt(dx * dx + dy * dy + dz * dz + 1e-6);
  const g = Math.exp(-(dx * dx + dy * dy + dz * dz) / (2 * FIELD_SIGMA * FIELD_SIGMA)) * S;
  const qx = p[0] + (dx / r) * (FIELD_PUSH * g);
  const qy = p[1] + (dy / r) * (FIELD_PUSH * g) + FIELD_LIFT * g;
  const qz = p[2] + (dz / r) * (FIELD_PUSH * g);
  const ang = FIELD_SWIRL * g;
  const ux = qx - F[0], uz = qz - F[2];
  return [F[0] + ux * Math.cos(ang) - uz * Math.sin(ang), qy, F[2] + ux * Math.sin(ang) + uz * Math.cos(ang)];
}

describe('常数与 fieldGain', () => {
  it('常数与金值 meta.field 一致', () => {
    expect([FIELD_SIGMA, FIELD_PUSH, FIELD_LIFT, FIELD_SWIRL]).toEqual([2.4, 1.6, 0.9, 2.2]);
    expect(GOLDEN.meta.field).toEqual({ sigma: 2.4, push: 1.6, lift: 0.9, swirl: 2.2 });
    expect(FIELD_HOVER).toBe(0.6);
  });

  it('fieldGain：中心为 1，r = σ 时为 e^(−1/2)，远处趋 0，各向同性', () => {
    expect(fieldGain(0, 0, 0)).toBe(1);
    expect(fieldGain(FIELD_SIGMA, 0, 0)).toBeCloseTo(Math.exp(-0.5), 12);
    expect(fieldGain(0, FIELD_SIGMA, 0)).toBeCloseTo(Math.exp(-0.5), 12);
    expect(fieldGain(0, 0, FIELD_SIGMA)).toBeCloseTo(Math.exp(-0.5), 12);
    expect(fieldGain(30, 0, 0)).toBeLessThan(1e-30);
    expect(fieldGain(1, 1, 1, 2)).toBe(fieldGain(-1, 1, -1, 2));
  });
});

describe('applyField', () => {
  it('strength ≤ 0 时逐位恒等返回；返回新数组不改入参', () => {
    const p: Vec3 = [1.25, -0.5, 3];
    expect(applyField(p, 0, 0, 0, 0)).toEqual(p);
    expect(applyField(p, 2, 1, -1, -0.4)).toEqual(p);
    const q = applyField(p, 0, 0, 0, 1);
    expect(p).toEqual([1.25, -0.5, 3]);
    expect(q).not.toBe(p);
  });

  it('strength > 1 被钳到 1（与 1 完全相同）', () => {
    const p: Vec3 = [0.8, 0.2, -0.4];
    expect(applyField(p, 0.3, 0, 0.1, 5)).toEqual(applyField(p, 0.3, 0, 0.1, 1));
    expect(applyField(p, 0.3, 0, 0.1, 1)).toEqual(refField(p, [0.3, 0, 0.1], 1));
  });

  it('与独立重写逐分量一致（随机 200 组输入）', () => {
    let s = 99;
    const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < 200; i++) {
      const p: Vec3 = [rnd() * 8 - 4, rnd() * 6 - 3, rnd() * 8 - 4];
      const F: Vec3 = [rnd() * 6 - 3, rnd() * 4 - 2, rnd() * 6 - 3];
      const S = rnd();
      const a = applyField(p, F[0], F[1], F[2], S);
      const b = refField(p, F, S);
      for (let k = 0; k < 3; k++) expect(a[k]).toBeCloseTo(b[k], 12);
    }
  });

  it('指针远处：结果趋近原点（差 < 1e-9）', () => {
    const p: Vec3 = [2, 1, -3];
    const q = applyField(p, 100, 0, 0, 1);
    for (let k = 0; k < 3; k++) expect(Math.abs(q[k] - p[k])).toBeLessThan(1e-9);
  });

  it('指针正中心处的粒子：g = S，y 上浮 LIFT·S，并在 xy 平面内向外推开 PUSH·S（含 1e-6 软化）', () => {
    const q = applyField([0, 0, 0], 0, 0, 0, 1);
    expect(q[1]).toBeCloseTo(FIELD_LIFT, 9);
    // d = 0 → 方向为 0，但旋转后仍为 0：只剩上浮
    expect(q[0]).toBeCloseTo(0, 12);
    expect(q[2]).toBeCloseTo(0, 12);
    // 极近但不为零的偏移：沿 p−F 方向推开每单位 PUSH·g，并绕竖轴涡旋 SWIRL·g，同时上浮
    const e = applyField([0.01, 0, 0], 0, 0, 0, 1);
    const g = Math.exp(-0.0001 / (2 * FIELD_SIGMA * FIELD_SIGMA));
    const r = Math.sqrt(0.0001 + 1e-6);
    const pushed = 0.01 + (0.01 / r) * (FIELD_PUSH * g);
    expect(e[0]).toBeCloseTo(pushed * Math.cos(FIELD_SWIRL * g), 9);
    expect(e[2]).toBeCloseTo(pushed * Math.sin(FIELD_SWIRL * g), 9);
    expect(Math.hypot(e[0], e[2])).toBeGreaterThan(1.5);
    expect(e[1]).toBeGreaterThan(FIELD_LIFT * 0.9);
  });

  it('上浮量与 strength 成正比（小偏移时 y 增量 ≈ LIFT·g）', () => {
    const p: Vec3 = [0, 0, 0];
    const F: Vec3 = [3, 0, 0];
    const g = fieldGain(-3, 0, 0) * 0.5;
    const q = applyField(p, F[0], F[1], F[2], 0.5);
    expect(q[1] - p[1]).toBeCloseTo(FIELD_LIFT * g, 12);
  });
});

describe('4 个金值力场用例（形变 → 力场，容差 1e-6）', () => {
  it('cases: 1→2@0.5 [2.4,0.6,−1.2] s0.85 · 2→3@0.5 [−1.5,0.3,2.0] s0.6 · 0→1@0.75 [0,0,0] s1.0 · 3→0@0.25 [1.2,−0.4,3.1] s0.35', () => {
    expect(GOLDEN.field.cases).toHaveLength(4);
    const targets = generateTargets(GOLDEN.meta.count, DEFAULT_SEED);
    const atoms = generateSeeds(GOLDEN.meta.count, DEFAULT_SEED);
    let worst = 0;
    for (const cs of GOLDEN.field.cases) {
      for (let k = 0; k < 32; k++) {
        const idx = GOLDEN.probe.indices[k];
        const a = targets.pos[cs.from];
        const b = targets.pos[cs.to];
        const morphed = morphParticle(
          a[idx * 3], a[idx * 3 + 1], a[idx * 3 + 2],
          b[idx * 3], b[idx * 3 + 1], b[idx * 3 + 2],
          atoms[idx * 4], atoms[idx * 4 + 1], cs.progress
        );
        const q = applyField(morphed, cs.pointer[0], cs.pointer[1], cs.pointer[2], cs.strength);
        for (let c = 0; c < 3; c++) {
          const d = Math.abs(q[c] - cs.pos[k][c]);
          worst = Math.max(worst, d);
          expect(d).toBeLessThan(1e-6);
        }
      }
    }
    expect(worst).toBeLessThan(1e-6);
  });
});

describe('approachStrength（一阶低通 rate = 7 /s）', () => {
  it('dt = 0 不变；按 1 − e^(−7dt) 推进；单调趋近目标且始终不越过', () => {
    expect(approachStrength(0.2, 0.6, 0)).toBe(0.2);
    const dt = 1 / 60;
    const k = 1 - Math.exp(-7 * dt);
    expect(approachStrength(0, 0.6, dt)).toBeCloseTo(0.6 * k, 12);
    let cur = 0;
    let prev = -1;
    for (let i = 0; i < 400; i++) {
      cur = approachStrength(cur, 0.6, dt);
      expect(cur).toBeGreaterThanOrEqual(prev);
      expect(cur).toBeLessThanOrEqual(0.6 + 1e-12);
      if (i < 60) expect(cur).toBeGreaterThan(prev);
      prev = cur;
    }
    expect(cur).toBeGreaterThan(0.5999);
  });

  it('向下收敛同样成立（0.6 → 0），约 0.8 s 内落到 0.002 以下', () => {
    let cur = 0.6;
    let t = 0;
    while (cur >= 0.002 && t < 5) {
      cur = approachStrength(cur, 0, 1 / 60);
      t += 1 / 60;
    }
    expect(cur).toBeLessThan(0.002);
    expect(t).toBeGreaterThan(0.6);
    expect(t).toBeLessThan(1.0);
  });

  it('自定义 rate 有效：rate = 0 恒等返回', () => {
    expect(approachStrength(0.3, 1, 0.5, 0)).toBe(0.3);
    expect(approachStrength(0, 1, 1, 100)).toBeCloseTo(1, 10);
  });
});
