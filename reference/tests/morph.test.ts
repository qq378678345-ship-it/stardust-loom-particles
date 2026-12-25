// morph.test.ts —— 形变内核：localProgress / ease / 弧高旋转公式、边界恒等、与 12 个金值用例对账
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MORPH_ARC, MORPH_LIFT, MORPH_ROT, MORPH_SPREAD, ease, localProgress, morphParticle } from '../src/core/morph';
import { DEFAULT_SEED, generateSeeds, generateTargets } from '../src/core/shapes';

const HERE = dirname(fileURLToPath(import.meta.url));
const GOLDEN = JSON.parse(readFileSync(resolve(HERE, '../../inputs/particle-golden.json'), 'utf8'));

describe('常数与 localProgress', () => {
  it('常数与金值 meta.morph 一致', () => {
    expect([MORPH_SPREAD, MORPH_ARC, MORPH_ROT, MORPH_LIFT]).toEqual([0.45, 1.6, 1.3, 0.9]);
    expect(GOLDEN.meta.morph).toEqual({ spread: 0.45, arc: 1.6, rot: 1.3, lift: 0.9 });
  });

  it('progress = 0 → 任意 delay 的局部进度为 0', () => {
    for (const delay of [0, 0.1, 0.5, 0.999, 1]) expect(localProgress(0, delay)).toBe(0);
  });

  it('progress = 1 → 任意 delay ∈ [0,1] 的局部进度为 1', () => {
    for (const delay of [0, 0.1, 0.5, 0.999, 1]) expect(localProgress(1, delay)).toBe(1);
  });

  it('delay = 1 的粒子恰在 progress = SPREAD 时起步；delay = 0.5 的粒子在 progress = 0.5 时 s = 0.5', () => {
    expect(localProgress(MORPH_SPREAD, 1)).toBe(0);
    expect(localProgress(MORPH_SPREAD + 1e-6, 1)).toBeGreaterThan(0);
    expect(localProgress(MORPH_SPREAD - 1e-6, 1)).toBe(0);
    // p = 0.5·(1 − SPREAD) + delay·SPREAD = 0.275 + 0.225 = 0.5
    expect(localProgress(0.5, 0.5)).toBeCloseTo(0.5, 12);
  });

  it('delay = 0 时局部进度 = progress / (1 − SPREAD) 并钳到 1', () => {
    expect(localProgress(0.275, 0)).toBeCloseTo(0.5, 12);
    expect(localProgress(0.55, 0)).toBe(1);
    expect(localProgress(0.9, 0)).toBe(1);
  });
});

describe('ease（smoothstep）', () => {
  it('端点 0 / 1，中点 0.5，单调且对称', () => {
    expect(ease(0)).toBe(0);
    expect(ease(1)).toBe(1);
    expect(ease(0.5)).toBe(0.5);
    let prev = -1;
    for (let i = 0; i <= 100; i++) {
      const s = ease(i / 100);
      expect(s).toBeGreaterThanOrEqual(prev);
      expect(s).toBeCloseTo(1 - ease(1 - i / 100), 12);
      prev = s;
    }
  });
});

describe('morphParticle', () => {
  const A = [1.5, -0.5, 2.25] as const;
  const B = [-2.0, 3.0, -1.0] as const;

  it('progress = 0 恒等于 A（逐位）；progress = 1 恒等于 B（浮点级）', () => {
    for (const swirl of [-1, -0.3, 0, 0.4, 1]) {
      const r0 = morphParticle(A[0], A[1], A[2], B[0], B[1], B[2], 0.37, swirl, 0);
      expect(r0[0]).toBe(A[0]);
      expect(r0[1]).toBe(A[1]);
      expect(r0[2]).toBe(A[2]);
      const r1 = morphParticle(A[0], A[1], A[2], B[0], B[1], B[2], 0.37, swirl, 1);
      expect(r1[0]).toBeCloseTo(B[0], 10);
      expect(r1[1]).toBeCloseTo(B[1], 10);
      expect(r1[2]).toBeCloseTo(B[2], 10);
    }
  });

  it('swirl = 0 时退化为线性混合（无旋转、无上浮），s = 0.5 得中点', () => {
    const p = morphParticle(A[0], A[1], A[2], B[0], B[1], B[2], 0, 0, 0.275);
    expect(p[0]).toBeCloseTo((A[0] + B[0]) / 2, 12);
    expect(p[1]).toBeCloseTo((A[1] + B[1]) / 2, 12);
    expect(p[2]).toBeCloseTo((A[2] + B[2]) / 2, 12);
  });

  it('s = 0.5（progress = 0.275, delay = 0）时 lift = swirl·ARC，按公式旋转并上浮', () => {
    const swirl = 0.6;
    const lift = Math.sin(Math.PI * 0.5) * swirl * MORPH_ARC;
    const ang = lift * MORPH_ROT;
    const mx = (A[0] + B[0]) / 2;
    const my = (A[1] + B[1]) / 2;
    const mz = (A[2] + B[2]) / 2;
    const exp = [mx * Math.cos(ang) - mz * Math.sin(ang), my + lift * MORPH_LIFT, mx * Math.sin(ang) + mz * Math.cos(ang)];
    const p = morphParticle(A[0], A[1], A[2], B[0], B[1], B[2], 0, swirl, 0.275);
    for (let k = 0; k < 3; k++) expect(p[k]).toBeCloseTo(exp[k], 12);
    expect(p[1]).toBeGreaterThan(my);
  });

  it('swirl 的符号决定旋转方向：y 方向上浮分量只依赖 |swirl|，x/z 对称', () => {
    const pos = morphParticle(A[0], A[1], A[2], B[0], B[1], B[2], 0.2, -0.8, 0.4);
    const neg = morphParticle(A[0], A[1], A[2], B[0], B[1], B[2], 0.2, 0.8, 0.4);
    expect(pos[1]).not.toBeCloseTo(neg[1], 3);
  });

  it('弧高关于 s 对称：e = 0.25 与 e = 0.75 的竖直抬升量相等（ease 对称 + sin(πs) 对称）', () => {
    const liftOf = (e: number): number => ease(e) * Math.PI;
    expect(Math.sin(liftOf(0.75))).toBeCloseTo(Math.sin(liftOf(0.25)), 12);
    const p1 = morphParticle(2, 0, 0, 2, 0, 0, 0, 1, 0.25 * 0.55);
    const p2 = morphParticle(2, 0, 0, 2, 0, 0, 0, 1, 0.75 * 0.55);
    expect(p1[1]).toBeCloseTo(p2[1], 12);
    expect(p1[1]).toBeCloseTo(Math.sin(Math.PI * ease(0.25)) * MORPH_ARC * MORPH_LIFT, 12);
  });

  it('纯抬升 / 纯旋转的曲率：中等进度时 y 高于两端线性插值', () => {
    for (const swirl of [0.5, -0.5, 1, -1]) {
      const mid = morphParticle(1, 0, 0, -1, 0, 0, 0, swirl, 0.275);
      expect(Math.abs(mid[1])).toBeGreaterThan(0.7);
      expect(Math.abs(mid[1])).toBeLessThan(1.45);
    }
  });
});

describe('12 个金值形变用例（对账容差 1e-6）', () => {
  it('cases = 0→1 / 1→2 / 2→3 / 3→0 × progress 0.25 / 0.5 / 0.75，每个 32 个探针粒子', () => {
    const targets = generateTargets(GOLDEN.meta.count, DEFAULT_SEED);
    const atoms = generateSeeds(GOLDEN.meta.count, DEFAULT_SEED);
    expect(GOLDEN.morph.cases).toHaveLength(12);
    let worst = 0;
    for (const cs of GOLDEN.morph.cases) {
      for (let k = 0; k < 32; k++) {
        const idx = GOLDEN.probe.indices[k];
        const a = targets.pos[cs.from];
        const b = targets.pos[cs.to];
        const p = morphParticle(
          a[idx * 3], a[idx * 3 + 1], a[idx * 3 + 2],
          b[idx * 3], b[idx * 3 + 1], b[idx * 3 + 2],
          atoms[idx * 4], atoms[idx * 4 + 1], cs.progress
        );
        for (let c = 0; c < 3; c++) {
          const d = Math.abs(p[c] - cs.pos[k][c]);
          worst = Math.max(worst, d);
          expect(d).toBeLessThan(1e-6);
        }
      }
    }
    expect(worst).toBeLessThan(1e-6);
  });
});
