// golden.test.ts —— 金值包完整性：meta / 统计自洽 / bin 字节数与 sha256 / 独立工具 golden.mjs --verify 实跑
import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_SEED, SHAPE_COUNT } from '../src/core/shapes';
import { FIELD_LIFT, FIELD_PUSH, FIELD_SIGMA, FIELD_SWIRL } from '../src/core/field';
import { MORPH_ARC, MORPH_LIFT, MORPH_ROT, MORPH_SPREAD } from '../src/core/morph';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '../..');
const GOLDEN_PATH = resolve(ROOT, 'inputs/particle-golden.json');
const BIN_PATH = resolve(ROOT, 'inputs/particle-targets.bin');
const GOLDEN = JSON.parse(readFileSync(GOLDEN_PATH, 'utf8'));
const TOOL = resolve(HERE, '../tools/golden.mjs');

describe('particle-golden.json 结构与 meta', () => {
  it('标识、版本、种子、粒子数、形态表、探针数', () => {
    expect(GOLDEN.meta.topicId).toBe('StardustLoom-Particles3D-v1');
    expect(GOLDEN.meta.version).toBe('1.0');
    expect(GOLDEN.meta.seed).toBe(DEFAULT_SEED);
    expect(GOLDEN.meta.count).toBe(60000);
    expect(GOLDEN.meta.shapes).toEqual(['nebula', 'galaxy', 'butterfly', 'ripple']);
    expect(GOLDEN.meta.shapes).toHaveLength(SHAPE_COUNT);
    expect(GOLDEN.meta.probeCount).toBe(32);
  });

  it('meta 中的形变 / 力场常数与 TS 源码一致', () => {
    expect(GOLDEN.meta.morph).toEqual({ spread: MORPH_SPREAD, arc: MORPH_ARC, rot: MORPH_ROT, lift: MORPH_LIFT });
    expect(GOLDEN.meta.field).toEqual({ sigma: FIELD_SIGMA, push: FIELD_PUSH, lift: FIELD_LIFT, swirl: FIELD_SWIRL });
  });

  it('探针索引为 0..31，targets / atoms / morph / field 用例数量与尺寸正确', () => {
    expect(GOLDEN.probe.indices).toEqual(Array.from({ length: 32 }, (_, i) => i));
    for (const name of GOLDEN.meta.shapes) {
      expect(GOLDEN.probe.targets[name].pos).toHaveLength(32);
      expect(GOLDEN.probe.targets[name].color).toHaveLength(32);
      for (const v of [...GOLDEN.probe.targets[name].pos.flat(), ...GOLDEN.probe.targets[name].color.flat()]) {
        expect(Number.isFinite(v)).toBe(true);
      }
    }
    expect(GOLDEN.probe.atoms).toHaveLength(32);
    expect(GOLDEN.probe.atoms.every((a: number[]) => a.length === 4)).toBe(true);
    expect(GOLDEN.morph.cases).toHaveLength(12);
    for (const cs of GOLDEN.morph.cases) {
      expect(cs.pos).toHaveLength(32);
      expect(cs.from).not.toBe(cs.to);
      expect([0.25, 0.5, 0.75]).toContain(cs.progress);
    }
    const pairs = new Set(GOLDEN.morph.cases.map((c: { from: number; to: number }) => `${c.from}>${c.to}`));
    expect([...pairs].sort()).toEqual(['0>1', '1>2', '2>3', '3>0']);
    expect(GOLDEN.field.cases).toHaveLength(4);
    for (const cs of GOLDEN.field.cases) {
      expect(cs.pos).toHaveLength(32);
      expect(cs.pointer).toHaveLength(3);
      expect(cs.strength).toBeGreaterThan(0);
      expect(cs.strength).toBeLessThanOrEqual(1);
    }
  });

  it('47 项校验 = 2（bin 字节/sha256）+ 4×5 统计 + 4×2 探针 + 1 atoms + 12 形变 + 4 力场', () => {
    expect(2 + 4 * 5 + 4 * 2 + 1 + 12 + 4).toBe(47);
  });
});

describe('particle-targets.bin', () => {
  it('存在、大小 5,760,000 字节（4 × 60,000 × 6 × float32）且 sha256 与 meta 一致', () => {
    expect(existsSync(BIN_PATH)).toBe(true);
    const buf = readFileSync(BIN_PATH);
    const expectBytes = 4 * 60000 * 6 * 4;
    expect(expectBytes).toBe(5760000);
    expect(buf.length).toBe(expectBytes);
    expect(statSync(BIN_PATH).size).toBe(GOLDEN.meta.targets.bytes);
    expect(GOLDEN.meta.targets.bytes).toBe(expectBytes);
    expect(GOLDEN.meta.targets.file).toBe('inputs/particle-targets.bin');
    const sha = createHash('sha256').update(buf).digest('hex');
    expect(sha).toBe(GOLDEN.meta.targets.sha256);
  });

  it('bin 中前 32 个粒子的 nebula 位置与探针金值吻合（float32 → 9 位小数，容差 1e-6）', () => {
    const buf = readFileSync(BIN_PATH);
    const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    const probe = GOLDEN.probe.targets.nebula.pos;
    for (let k = 0; k < 32; k++) {
      for (let c = 0; c < 3; c++) {
        const v = dv.getFloat32((k * 6 + c) * 4, true);
        expect(Math.abs(v - probe[k][c])).toBeLessThan(1e-6);
      }
      // 第 2 个形态（galaxy）首粒子的位置在偏移 (60000*6 + k*6)*4
      const vg = dv.getFloat32(((60000 * 6 + k * 6) + 0) * 4, true);
      expect(Math.abs(vg - GOLDEN.probe.targets.galaxy.pos[k][0])).toBeLessThan(1e-6);
    }
  });
});

describe('tools/golden.mjs 独立校验', () => {
  it('工具源码只依赖 Node 标准库，不 import 项目 src（独立重写 RNG / 形变 / 力场）', () => {
    const src = readFileSync(TOOL, 'utf8');
    const imports = [...src.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]);
    expect(imports.sort()).toEqual(['node:crypto', 'node:fs', 'node:path', 'node:url']);
    expect(src).not.toMatch(/\.\.\/src\//);
    expect(src).not.toMatch(/from\s+['"]three['"]/);
  });

  it('实跑 node tools/golden.mjs --verify：退出码 0，SUMMARY 47/47 MATCH，含 12 项 PAIR 与 4 项 FIELD', () => {
    const r = spawnSync(process.execPath, ['tools/golden.mjs', '--verify'], { cwd: resolve(HERE, '..'), encoding: 'utf8', timeout: 60000 });
    expect(r.status).toBe(0);
    const out = r.stdout + r.stderr;
    expect(out).toMatch(/SUMMARY 47\/47 MATCH/);
    expect(out).not.toMatch(/\bDIFF\b/);
    expect((out.match(/^MATCH /gm) || []).length).toBe(47);
    expect((out.match(/^MATCH morph\./gm) || []).length).toBe(12);
    expect((out.match(/^MATCH field\./gm) || []).length).toBe(4);
    expect(out).toContain(`targetsSha256=${String(GOLDEN.meta.targets.sha256).slice(0, 16)}…`);
  });

  it('不带 --verify 只打印用法并以非零退出（防止误当构建脚本调用）', () => {
    const r = spawnSync(process.execPath, ['tools/golden.mjs'], { cwd: resolve(HERE, '..'), encoding: 'utf8', timeout: 60000 });
    expect(r.status).not.toBe(0);
    expect(r.stdout + r.stderr).toMatch(/verify/i);
  });
});

describe('统计自洽性', () => {
  it('每个形态：centroid 在 bbox 内、rmsRadius ≤ maxRadius、maxRadius ≈ bbox 对角，meanColor ∈ [0,1]', () => {
    for (const name of GOLDEN.meta.shapes) {
      const s = GOLDEN.stats[name];
      for (let k = 0; k < 3; k++) {
        expect(s.centroid[k]).toBeGreaterThanOrEqual(s.bbox.min[k]);
        expect(s.centroid[k]).toBeLessThanOrEqual(s.bbox.max[k]);
        expect(s.meanColor[k]).toBeGreaterThanOrEqual(0);
        expect(s.meanColor[k]).toBeLessThanOrEqual(1);
        expect(s.bbox.max[k]).toBeGreaterThanOrEqual(s.bbox.min[k]);
      }
      expect(s.rmsRadius).toBeLessThanOrEqual(s.maxRadius);
      expect(s.maxRadius).toBeGreaterThan(s.rmsRadius * 0.8);
      const diag = Math.hypot(...s.bbox.max.map((v: number, k: number) => v - s.bbox.min[k]));
      expect(s.maxRadius).toBeLessThanOrEqual(diag);
    }
    // 蝶翼严格对称：centroid.x = 0
    expect(GOLDEN.stats.butterfly.centroid[0]).toBe(0);
  });
});
