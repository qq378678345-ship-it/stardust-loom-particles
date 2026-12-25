// rng.test.ts —— 确定性随机数、FNV-1a 种子折叠、Box–Muller 高斯与种子十六进制
import { describe, expect, it } from 'vitest';
import { clamp, gaussian, hashSeed, lerp, mulberry32, seedHex } from '../src/core/rng';

/** 独立重写的 mulberry32（作为规格参照，逐位比对被测实现）。 */
function refMulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('mulberry32', () => {
  it('前 64 个输出与独立参考实现逐位相等（默认种子 0x57a2d057）', () => {
    const a = mulberry32(0x57a2d057);
    const b = refMulberry(0x57a2d057);
    for (let i = 0; i < 64; i++) expect(a()).toBe(b());
  });

  it('前三个输出锁定为 0.4178000525571406 / 0.820752345956862 / 0.14771396783180535', () => {
    const r = mulberry32(0x57a2d057);
    expect(r()).toBe(0.4178000525571406);
    expect(r()).toBe(0.820752345956862);
    expect(r()).toBe(0.14771396783180535);
  });

  it('同一种子两次取流逐位一致，不同种子序列不同，输出恒在 [0,1)', () => {
    const s1 = 123456789;
    const a = mulberry32(s1);
    const b = mulberry32(s1);
    const c = mulberry32(s1 + 1);
    let diff = 0;
    for (let i = 0; i < 5000; i++) {
      const x = a();
      expect(x).toBe(b());
      if (x !== c()) diff++;
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
    expect(diff).toBeGreaterThan(4900);
  });

  it('种子 0 与 2^32 等价（>>> 0 归一）', () => {
    const a = mulberry32(0);
    const b = mulberry32(0x100000000);
    expect(a()).toBe(b());
  });
});

describe('hashSeed（FNV-1a 32 位）', () => {
  it('已知向量：空串 811c9dc5 · "hello" 4f9f2cab · "星尘" 20190102', () => {
    expect(hashSeed('')).toBe(0x811c9dc5);
    expect(hashSeed('hello')).toBe(0x4f9f2cab);
    expect(hashSeed('星尘')).toBe(0x20190102);
  });

  it('返回无符号 32 位整数，对大小写与顺序敏感', () => {
    for (const s of ['a', 'A', 'ab', 'ba', 'Stardust Loom', 'loom']) {
      const h = hashSeed(s);
      expect(Number.isInteger(h)).toBe(true);
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThanOrEqual(0xffffffff);
    }
    expect(hashSeed('a')).not.toBe(hashSeed('A'));
    expect(hashSeed('ab')).not.toBe(hashSeed('ba'));
  });
});

describe('gaussian（Box–Muller，每次恰好 2 个均匀数）', () => {
  it('每次调用恰好消耗 2 个 rng()', () => {
    let calls = 0;
    const src = mulberry32(7);
    const rng = () => {
      calls++;
      return src();
    };
    for (let i = 0; i < 25; i++) gaussian(rng);
    expect(calls).toBe(50);
  });

  it('u1 为 0 时被钳到 1e-12，结果有限；u2=0.5 时 cos(π)=−1', () => {
    let k = 0;
    const seq = [0, 0.5];
    const v = gaussian(() => seq[k++ % 2]);
    expect(Number.isFinite(v)).toBe(true);
    expect(v).toBeLessThan(0);
    expect(v).toBeCloseTo(-Math.sqrt(-2 * Math.log(1e-12)), 6);
  });

  it('大样本均值 ≈ 0、方差 ≈ 1（40000 次）', () => {
    const rng = mulberry32(0x57a2d057);
    let sum = 0;
    let sq = 0;
    const N = 40000;
    for (let i = 0; i < N; i++) {
      const g = gaussian(rng);
      sum += g;
      sq += g * g;
    }
    const mean = sum / N;
    const variance = sq / N - mean * mean;
    expect(Math.abs(mean)).toBeLessThan(0.03);
    expect(variance).toBeGreaterThan(0.94);
    expect(variance).toBeLessThan(1.06);
  });

  it('同一 rng 流上可逐位复现', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    for (let i = 0; i < 100; i++) expect(gaussian(a)).toBe(gaussian(b));
  });
});

describe('clamp / lerp / seedHex', () => {
  it('clamp 边界与内部', () => {
    expect(clamp(-1, 0, 1)).toBe(0);
    expect(clamp(2, 0, 1)).toBe(1);
    expect(clamp(0.25, 0, 1)).toBe(0.25);
  });

  it('lerp 端点与中点', () => {
    expect(lerp(2, 6, 0)).toBe(2);
    expect(lerp(2, 6, 1)).toBe(6);
    expect(lerp(2, 6, 0.5)).toBe(4);
  });

  it('seedHex 恒为 8 位大写 HEX；默认种子 = 57A2D057', () => {
    expect(seedHex(0x57a2d057)).toBe('57A2D057');
    expect(seedHex(0)).toBe('00000000');
    expect(seedHex(0xffffffff)).toBe('FFFFFFFF');
    expect(seedHex(-1)).toBe('FFFFFFFF');
    expect(seedHex(255)).toBe('000000FF');
  });
});
