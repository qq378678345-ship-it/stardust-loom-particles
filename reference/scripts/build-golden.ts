// 生成输入素材：粒子目标点云二进制 + 金值 JSON（用 src 的生成器与 CPU 参考实现产出「被测值」）。
// 运行：node scripts/run-build-golden.mjs（内部用 esbuild 把本文件打成单文件再执行）
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DEFAULT_SEED, SHAPE_COUNT, generateSeeds, generateTargets } from '../src/core/shapes';
import { SHAPE_IDS } from '../src/core/palette';
import { MORPH_ARC, MORPH_LIFT, MORPH_ROT, MORPH_SPREAD, morphParticle } from '../src/core/morph';
import { FIELD_LIFT, FIELD_PUSH, FIELD_SIGMA, FIELD_SWIRL, applyField } from '../src/core/field';

// 注意：本文件经 esbuild 打包后在 scripts/.tmp/ 下执行，import.meta.url 指向临时产物；
// 因此以运行目录（npm script 在 reference/ 下执行）为基准定位仓库。
const ROOT = process.cwd();
const COUNT = 60000;
const SEED = DEFAULT_SEED;
const PROBE = 32;

const r9 = (x: number) => Math.round(x * 1e9) / 1e9;

function main(): void {
  const t0 = performance.now();
  const targets = generateTargets(COUNT, SEED);
  const atomSeeds = generateSeeds(COUNT, SEED);

  // 1) 目标点云二进制：按形态分块，每粒子 6 个 little-endian float32（pos xyz, col rgb）
  const floats = new Float32Array(SHAPE_COUNT * COUNT * 6);
  let o = 0;
  for (let s = 0; s < SHAPE_COUNT; s++) {
    const p = targets.pos[s];
    const c = targets.col[s];
    for (let i = 0; i < COUNT; i++) {
      floats[o++] = p[i * 3];
      floats[o++] = p[i * 3 + 1];
      floats[o++] = p[i * 3 + 2];
      floats[o++] = c[i * 3];
      floats[o++] = c[i * 3 + 1];
      floats[o++] = c[i * 3 + 2];
    }
  }
  const bin = Buffer.from(floats.buffer, floats.byteOffset, floats.byteLength);
  mkdirSync(join(ROOT, '..', 'inputs'), { recursive: true });
  writeFileSync(join(ROOT, '..', 'inputs', 'particle-targets.bin'), bin);
  const sha256 = createHash('sha256').update(bin).digest('hex');

  // 2) 每形态统计
  const stats: Record<string, unknown> = {};
  for (let s = 0; s < SHAPE_COUNT; s++) {
    const p = targets.pos[s];
    const c = targets.col[s];
    let cx = 0;
    let cy = 0;
    let cz = 0;
    let mr = 0;
    let mg = 0;
    let mb = 0;
    for (let i = 0; i < COUNT; i++) {
      cx += p[i * 3];
      cy += p[i * 3 + 1];
      cz += p[i * 3 + 2];
      mr += c[i * 3];
      mg += c[i * 3 + 1];
      mb += c[i * 3 + 2];
    }
    cx /= COUNT;
    cy /= COUNT;
    cz /= COUNT;
    let sumR2 = 0;
    let maxR = 0;
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < COUNT; i++) {
      const x = p[i * 3];
      const y = p[i * 3 + 1];
      const z = p[i * 3 + 2];
      const dx = x - cx;
      const dy = y - cy;
      const dz = z - cz;
      sumR2 += dx * dx + dy * dy + dz * dz;
      const r = Math.sqrt(x * x + y * y + z * z);
      if (r > maxR) maxR = r;
      if (x < min[0]) min[0] = x;
      if (y < min[1]) min[1] = y;
      if (z < min[2]) min[2] = z;
      if (x > max[0]) max[0] = x;
      if (y > max[1]) max[1] = y;
      if (z > max[2]) max[2] = z;
    }
    stats[SHAPE_IDS[s]] = {
      centroid: [r9(cx), r9(cy), r9(cz)],
      rmsRadius: r9(Math.sqrt(sumR2 / COUNT)),
      maxRadius: r9(maxR),
      bbox: { min: min.map(r9), max: max.map(r9) },
      meanColor: [r9(mr / COUNT), r9(mg / COUNT), r9(mb / COUNT)],
    };
  }

  // 3) 探针粒子（下标 0..31）的目标值、颜色、形变属性
  const indices: number[] = [];
  for (let i = 0; i < PROBE; i++) indices.push(i);
  const probe: Record<string, unknown> = { indices };
  const probeTargets: Record<string, { pos: number[][]; color: number[][] }> = {};
  for (let s = 0; s < SHAPE_COUNT; s++) {
    const pos: number[][] = [];
    const color: number[][] = [];
    for (let i = 0; i < PROBE; i++) {
      pos.push([r9(targets.pos[s][i * 3]), r9(targets.pos[s][i * 3 + 1]), r9(targets.pos[s][i * 3 + 2])]);
      color.push([r9(targets.col[s][i * 3]), r9(targets.col[s][i * 3 + 1]), r9(targets.col[s][i * 3 + 2])]);
    }
    probeTargets[SHAPE_IDS[s]] = { pos, color };
  }
  probe.targets = probeTargets;
  const atom: number[][] = [];
  for (let i = 0; i < PROBE; i++) {
    atom.push([
      r9(atomSeeds[i * 4]),
      r9(atomSeeds[i * 4 + 1]),
      r9(atomSeeds[i * 4 + 2]),
      r9(atomSeeds[i * 4 + 3]),
    ]);
  }
  probe.atoms = atom;

  // 4) 形变金值：4 对相邻形态 × 3 个进度
  const pairs: [number, number][] = [
    [0, 1],
    [1, 2],
    [2, 3],
    [3, 0],
  ];
  const progresses = [0.25, 0.5, 0.75];
  const morphCases: unknown[] = [];
  for (const [from, to] of pairs) {
    for (const progress of progresses) {
      const pos: number[][] = [];
      for (let i = 0; i < PROBE; i++) {
        const a = targets.pos[from];
        const b = targets.pos[to];
        const q = morphParticle(
          a[i * 3],
          a[i * 3 + 1],
          a[i * 3 + 2],
          b[i * 3],
          b[i * 3 + 1],
          b[i * 3 + 2],
          atomSeeds[i * 4],
          atomSeeds[i * 4 + 1],
          progress
        );
        pos.push([r9(q[0]), r9(q[1]), r9(q[2])]);
      }
      morphCases.push({ from, to, progress, pos });
    }
  }

  // 5) 力场金值：形变之后叠加鼠标力场
  const fieldSpecs = [
    { from: 1, to: 2, progress: 0.5, pointer: [2.4, 0.6, -1.2], strength: 0.85 },
    { from: 2, to: 3, progress: 0.5, pointer: [-1.5, 0.3, 2.0], strength: 0.6 },
    { from: 0, to: 1, progress: 0.75, pointer: [0, 0, 0], strength: 1.0 },
    { from: 3, to: 0, progress: 0.25, pointer: [1.2, -0.4, 3.1], strength: 0.35 },
  ];
  const fieldCases: unknown[] = [];
  for (const fc of fieldSpecs) {
    const pos: number[][] = [];
    for (let i = 0; i < PROBE; i++) {
      const a = targets.pos[fc.from];
      const b = targets.pos[fc.to];
      const m = morphParticle(
        a[i * 3],
        a[i * 3 + 1],
        a[i * 3 + 2],
        b[i * 3],
        b[i * 3 + 1],
        b[i * 3 + 2],
        atomSeeds[i * 4],
        atomSeeds[i * 4 + 1],
        fc.progress
      );
      const q = applyField(m, fc.pointer[0], fc.pointer[1], fc.pointer[2], fc.strength);
      pos.push([r9(q[0]), r9(q[1]), r9(q[2])]);
    }
    fieldCases.push({ ...fc, pos });
  }

  const golden = {
    meta: {
      topicId: 'StardustLoom-Particles3D-v1',
      version: '1.0',
      seed: SEED,
      count: COUNT,
      shapes: SHAPE_IDS,
      probeCount: PROBE,
      morph: { spread: MORPH_SPREAD, arc: MORPH_ARC, rot: MORPH_ROT, lift: MORPH_LIFT },
      field: { sigma: FIELD_SIGMA, push: FIELD_PUSH, lift: FIELD_LIFT, swirl: FIELD_SWIRL },
      targets: {
        file: 'inputs/particle-targets.bin',
        bytes: bin.byteLength,
        sha256,
        layout: '4 shapes × count particles × 6 little-endian float32 (pos xyz, col rgb)',
      },
      generatedBy: 'scripts/build-golden.ts (src/core generators + CPU reference morph/field)',
      verifiedBy: 'tools/golden.mjs --verify (independent Node-stdlib re-implementation + raw bin read)',
    },
    stats,
    probe,
    morph: { pairs, progresses, cases: morphCases },
    field: { cases: fieldCases },
  };
  writeFileSync(join(ROOT, '..', 'inputs', 'particle-golden.json'), JSON.stringify(golden, null, 1) + '\n');
  console.log(
    `golden built in ${(performance.now() - t0).toFixed(0)} ms · bin ${bin.byteLength} B sha256 ${sha256.slice(0, 16)}… · probes ${PROBE} · morph ${morphCases.length} · field ${fieldCases.length}`
  );
}

main();
