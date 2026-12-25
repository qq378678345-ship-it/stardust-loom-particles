#!/usr/bin/env node
// tools/golden.mjs —— 独立金值校验器（仅用 Node 标准库；不 import src/，不复用任何被测实现）
//
// 用法：node tools/golden.mjs --verify
//   · 从 inputs/particle-targets.bin（原始 float32 目标点云）朴素重算四形态统计量
//   · 独立重写 mulberry32 流校验探针粒子的形变属性 aSeed
//   · 按 inputs/rules.md §3 的定义式独立重算 12 组形变 + 4 组力场位置
//   · 逐项与 inputs/particle-golden.json 比对，打印 MATCH/DIFF 与 SUMMARY n/n MATCH，退出码 0/1
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const GOLDEN = join(ROOT, 'inputs', 'particle-golden.json');
const BIN = join(ROOT, 'inputs', 'particle-targets.bin');

const SHAPES = ['nebula', 'galaxy', 'butterfly', 'ripple'];
const ATOM_SALT = 0x9e3779b9;

function fail(msg) {
  console.error('FATAL ' + msg);
  process.exit(2);
}

// ---------- 独立 RNG（重写一遍 mulberry32，只用于取探针粒子的 aSeed） ----------
function makeRng(seed) {
  let s = seed >>> 0;
  return function () {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp01(x) {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

// ---------- 定义式：形变 ----------
function localE(progress, delay, spread) {
  const raw = (progress - delay * spread) / (1 - spread);
  return raw < 0 ? 0 : raw > 1 ? 1 : raw;
}
function smooth(e) {
  return e * e * (3 - 2 * e);
}
function cpuMorph(A, B, atom, progress, M) {
  const e = smooth(localE(progress, atom[0], M.spread));
  const x = A[0] + (B[0] - A[0]) * e;
  const y = A[1] + (B[1] - A[1]) * e;
  const z = A[2] + (B[2] - A[2]) * e;
  const lift = Math.sin(Math.PI * e) * atom[1] * M.arc;
  const th = lift * M.rot;
  const c = Math.cos(th);
  const s = Math.sin(th);
  return [x * c - z * s, y + lift * M.lift, x * s + z * c];
}

// ---------- 定义式：鼠标力场 ----------
function cpuField(P, F, strength, K) {
  const S = clamp01(strength);
  if (S <= 0) return [P[0], P[1], P[2]];
  const dx = P[0] - F[0];
  const dy = P[1] - F[1];
  const dz = P[2] - F[2];
  const r = Math.sqrt(dx * dx + dy * dy + dz * dz + 1e-6);
  const w = Math.exp(-(dx * dx + dy * dy + dz * dz) / (2 * K.sigma * K.sigma)) * S;
  let x = P[0] + (dx / r) * (K.push * w);
  let y = P[1] + (dy / r) * (K.push * w) + K.lift * w;
  let z = P[2] + (dz / r) * (K.push * w);
  const th = K.swirl * w;
  const c = Math.cos(th);
  const s = Math.sin(th);
  const ux = x - F[0];
  const uz = z - F[2];
  x = F[0] + ux * c - uz * s;
  z = F[2] + ux * s + uz * c;
  return [x, y, z];
}

function verify() {
  const t0 = performance.now();
  let g;
  try {
    g = JSON.parse(readFileSync(GOLDEN, 'utf8'));
  } catch (e) {
    fail('无法读取金值 ' + e.message);
  }
  let bin;
  try {
    bin = readFileSync(BIN);
  } catch (e) {
    fail('无法读取 ' + BIN + '：' + e.message + '（先运行 npm run golden:build）');
  }
  const count = g.meta.count;
  const probeCount = g.meta.probeCount;
  const expectBytes = SHAPES.length * count * 6 * 4;
  if (bin.length !== expectBytes) fail(`targets.bin 字节数 ${bin.length} ≠ 期望 ${expectBytes}`);

  // 用 DataView 逐 float 读，避免对齐/端序假设之外的东西
  const dv = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
  const at = (shape, i, k) => dv.getFloat32(((shape * count + i) * 6 + k) * 4, true);

  const checks = [];
  const add = (name, max, tol, atInfo = '') => checks.push({ name, max, tol, ok: max <= tol, atInfo });
  const diff3 = (a, b) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));

  // 1) 目标文件本身
  add('targets.bytes', Math.abs(bin.length - g.meta.targets.bytes), 0);
  const sha = createHash('sha256').update(bin).digest('hex');
  add('targets.sha256', sha === g.meta.targets.sha256 ? 0 : 1, 0);

  // 2) 四形态统计（朴素 O(N) 重算）
  for (let s = 0; s < SHAPES.length; s++) {
    const name = SHAPES[s];
    const st = g.stats[name];
    let sx = 0, sy = 0, sz = 0, mr = 0, mg = 0, mb = 0;
    for (let i = 0; i < count; i++) {
      sx += at(s, i, 0);
      sy += at(s, i, 1);
      sz += at(s, i, 2);
      mr += at(s, i, 3);
      mg += at(s, i, 4);
      mb += at(s, i, 5);
    }
    const c = [sx / count, sy / count, sz / count];
    let sumR2 = 0, maxR = 0;
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < count; i++) {
      const x = at(s, i, 0), y = at(s, i, 1), z = at(s, i, 2);
      const dx = x - c[0], dy = y - c[1], dz = z - c[2];
      sumR2 += dx * dx + dy * dy + dz * dz;
      const r = Math.sqrt(x * x + y * y + z * z);
      if (r > maxR) maxR = r;
      const v = [x, y, z];
      for (let k = 0; k < 3; k++) {
        if (v[k] < lo[k]) lo[k] = v[k];
        if (v[k] > hi[k]) hi[k] = v[k];
      }
    }
    add(`stats.${name}.centroid`, diff3(c, st.centroid), 1e-6);
    add(`stats.${name}.rmsRadius`, Math.abs(Math.sqrt(sumR2 / count) - st.rmsRadius), 1e-6);
    add(`stats.${name}.maxRadius`, Math.abs(maxR - st.maxRadius), 1e-6);
    add(
      `stats.${name}.bbox`,
      Math.max(
        Math.abs(lo[0] - st.bbox.min[0]), Math.abs(lo[1] - st.bbox.min[1]), Math.abs(lo[2] - st.bbox.min[2]),
        Math.abs(hi[0] - st.bbox.max[0]), Math.abs(hi[1] - st.bbox.max[1]), Math.abs(hi[2] - st.bbox.max[2])
      ),
      1e-6
    );
    add(`stats.${name}.meanColor`, diff3([mr / count, mg / count, mb / count], st.meanColor), 1e-6);
  }

  // 3) 探针粒子：目标点云对 bin、aSeed 对独立 RNG 流
  const idx = g.probe.indices;
  if (idx.length !== probeCount || idx[0] !== 0 || idx[probeCount - 1] !== probeCount - 1) fail('probe.indices 不是 0..' + (probeCount - 1));
  for (let s = 0; s < SHAPES.length; s++) {
    const t = g.probe.targets[SHAPES[s]];
    let mp = 0, mc = 0;
    for (let j = 0; j < probeCount; j++) {
      const i = idx[j];
      for (let k = 0; k < 3; k++) {
        mp = Math.max(mp, Math.abs(t.pos[j][k] - at(s, i, k)));
        mc = Math.max(mc, Math.abs(t.color[j][k] - at(s, i, 3 + k)));
      }
    }
    add(`probe.${SHAPES[s]}.pos`, mp, 1e-6);
    add(`probe.${SHAPES[s]}.color`, mc, 1e-6);
  }
  const rng = makeRng((g.meta.seed ^ ATOM_SALT) >>> 0);
  let ms = 0;
  for (let i = 0; i < probeCount; i++) {
    const want = [rng(), rng() * 2 - 1, 0.55 + rng() * 0.9, rng() * 2 * Math.PI];
    for (let k = 0; k < 4; k++) ms = Math.max(ms, Math.abs(want[k] - g.probe.atoms[i][k]));
  }
  // aSeed 在浏览器里以 Float32 属性存储；金值记录其 float32 值（r9 小数），这里与 double 流相比，容差 1e-6
  add('probe.atoms(seed stream, float32)', ms, 1e-6);

  // 4) 形变金值：以存储的探针目标为输入，独立重算
  const M = g.meta.morph;
  for (const c of g.morph.cases) {
    const A = g.probe.targets[SHAPES[c.from]].pos;
    const B = g.probe.targets[SHAPES[c.to]].pos;
    let mx = 0;
    for (let j = 0; j < probeCount; j++) {
      const q = cpuMorph(A[j], B[j], g.probe.atoms[j], c.progress, M);
      mx = Math.max(mx, diff3(q, c.pos[j]));
    }
    add(`morph.${SHAPES[c.from]}→${SHAPES[c.to]}@${c.progress}`, mx, 1e-6);
  }

  // 5) 力场金值
  const K = g.meta.field;
  for (const c of g.field.cases) {
    const A = g.probe.targets[SHAPES[c.from]].pos;
    const B = g.probe.targets[SHAPES[c.to]].pos;
    let mx = 0;
    for (let j = 0; j < probeCount; j++) {
      const m = cpuMorph(A[j], B[j], g.probe.atoms[j], c.progress, M);
      const q = cpuField(m, c.pointer, c.strength, K);
      mx = Math.max(mx, diff3(q, c.pos[j]));
    }
    add(`field.${SHAPES[c.from]}→${SHAPES[c.to]}@${c.progress}·S${c.strength}`, mx, 1e-6);
  }

  // 输出
  let bad = 0;
  for (const c of checks) {
    const tag = c.ok ? 'MATCH' : 'DIFF ';
    if (!c.ok) bad++;
    const maxTxt = Number.isInteger(c.max) && c.tol === 0 ? String(c.max) : String(Number(c.max.toExponential(3)));
    console.log(`${tag} ${c.name.padEnd(46)} max=${maxTxt.padEnd(10)} tol=${c.tol}`);
  }
  const dt = performance.now() - t0;
  console.log(`SUMMARY ${checks.length - bad}/${checks.length} ${bad ? 'DIFF' : 'MATCH'} · targetsSha256=${sha.slice(0, 16)}… · ${dt.toFixed(0)}ms`);
  return bad === 0;
}

const arg = process.argv[2];
if (arg === '--verify') {
  let ok = false;
  try {
    ok = verify();
  } catch (e) {
    fail(e && e.stack ? e.stack : String(e));
  }
  process.exit(ok ? 0 : 1);
} else {
  console.error('用法：node tools/golden.mjs --verify');
  process.exit(2);
}
