// e2e/stardust.spec.ts —— 星尘织机 Stardust Loom 端到端验收（真实 Edge 无头 + 真实 click / 鼠标拖拽 / 滚轮 / 键盘 / 触摸）
// 覆盖：首屏与真实渲染、CPU/GPU 金值对账、自动巡演、按钮与键盘切形态、形变中景、轨道相机、鼠标力场、
//       种子可复现与 URL 深链、泛光与三档画质、reduced-motion 降级、无障碍三态、390 px 移动端。
import { test, expect, type Page, type BrowserContext } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const SCREENS = resolve(HERE, '../evidence/screens');
mkdirSync(SCREENS, { recursive: true });
const GOLDEN = JSON.parse(readFileSync(resolve(HERE, '../../inputs/particle-golden.json'), 'utf8'));
const BASE = 'http://127.0.0.1:4178';

interface OrbitState {
  yaw: number;
  pitch: number;
  dist: number;
  goalYaw: number;
  goalPitch: number;
  goalDist: number;
  dragging: boolean;
}
interface State {
  ready: boolean;
  webgl: boolean;
  gpu: string;
  seed: number;
  seedHex: string;
  count: number;
  tier: string;
  tierName: string;
  shape: string;
  shapeIndex: number;
  from: number;
  to: number;
  progress: number;
  phase: 'hold' | 'morph';
  autoTour: boolean;
  paused: boolean;
  reducedMotion: boolean;
  bloom: boolean;
  orbit: OrbitState;
  field: { strength: number; target: number; x: number; y: number; z: number; active: boolean };
  fps: number;
  frameMs: number;
  frames: number;
  rafActive: boolean;
  dpr: number;
  width: number;
  height: number;
  canvasWidth: number;
  canvasHeight: number;
  stats: { computeMs: number; bootMs: number; firstFrameMs: number; buildMs: number };
}
interface StageInfo {
  gpu: string;
  glVersion: string;
  maxPointSize: number;
  width: number;
  height: number;
  dpr: number;
  bloom: boolean;
}
type Vec3 = [number, number, number];
interface Loom {
  version: string;
  topicId: string;
  defaultSeed: number;
  shapes: string[];
  probeCount: number;
  state(): State;
  setShape(i: number): void;
  setAutoTour(on: boolean): boolean;
  setPaused(on: boolean): boolean;
  freeze(from: number, to: number, p: number): void;
  release(): void;
  setField(x: number, y: number, z: number, strength: number): void;
  clearField(): void;
  setBloom(on: boolean): boolean;
  setTier(id: string): string;
  setSeed(v: number | string): number;
  orbit: { get(): OrbitState; set(v: { yaw?: number; pitch?: number; dist?: number }): void; reset(): void };
  probeMorph(i: number, from: number, to: number, progress: number): Vec3;
  probeField(i: number, from: number, to: number, progress: number, fx: number, fy: number, fz: number, strength: number): Vec3;
  gpuProbe(): number[][] | null;
  target(i: number, shape: number): Vec3;
  color(i: number, shape: number): Vec3;
  fingerprint(): string;
  stats(): { computeMs: number; bootMs: number; firstFrameMs: number; buildMs: number; frames: number; targetsBytes: number };
  info(): StageInfo | null;
}

const loom = (page: Page): Promise<State> => page.evaluate(() => (window as unknown as { __loom: Loom }).__loom.state());
const stats = (page: Page) => page.evaluate(() => (window as unknown as { __loom: Loom }).__loom.stats());
const info = (page: Page) => page.evaluate(() => (window as unknown as { __loom: Loom }).__loom.info());
const fp = (page: Page) => page.evaluate(() => (window as unknown as { __loom: Loom }).__loom.fingerprint());

interface Tracker {
  errors: string[];
  external: string[];
}
function track(page: Page): Tracker {
  const t: Tracker = { errors: [], external: [] };
  page.on('console', (m) => {
    if (m.type() === 'error') t.errors.push(m.text());
  });
  page.on('pageerror', (e) => t.errors.push(`pageerror: ${e.message}`));
  page.on('request', (r) => {
    const u = r.url();
    if (!u.startsWith(BASE) && !u.startsWith('data:') && !u.startsWith('blob:')) t.external.push(u);
  });
  page.on('requestfailed', (r) => t.errors.push(`requestfailed: ${r.url()}`));
  return t;
}
function expectClean(t: Tracker): void {
  expect(t.external, '不得请求任何外链资源').toEqual([]);
  expect(t.errors, '不得有 console.error / pageerror / 请求失败').toEqual([]);
}

async function open(page: Page, path = '/'): Promise<void> {
  await page.goto(path);
  await page.waitForSelector('html[data-ready="1"]', { timeout: 20_000 });
}
async function waitState(page: Page, pred: (s: State) => boolean, timeout = 8000): Promise<State> {
  const t0 = Date.now();
  let s = await loom(page);
  while (!pred(s)) {
    if (Date.now() - t0 > timeout) throw new Error(`waitState 超时：${JSON.stringify({ shape: s.shape, phase: s.phase, progress: s.progress, auto: s.autoTour })}`);
    await page.waitForTimeout(80);
    s = await loom(page);
  }
  return s;
}
const canvasBox = async (page: Page) => {
  const b = await page.locator('#loom-canvas').boundingBox();
  if (!b) throw new Error('canvas 不可见');
  return b;
};
/** 把 WebGL 画布缩绘到 160×90 的 2D 画布，统计亮度与「点亮」像素比例（依赖 preserveDrawingBuffer）。 */
async function sampleCanvas(page: Page): Promise<{ mean: number; lit: number; bg: number[]; total: number }> {
  return page.evaluate(() => {
    const src = document.getElementById('loom-canvas') as HTMLCanvasElement;
    const c = document.createElement('canvas');
    c.width = 160;
    c.height = 90;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(src, 0, 0, 160, 90);
    const d = ctx.getImageData(0, 0, 160, 90).data;
    const bg = [d[0], d[1], d[2]];
    let sum = 0;
    let lit = 0;
    for (let i = 0; i < d.length; i += 4) {
      const l = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
      sum += l;
      if (Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]) > 36) lit++;
    }
    return { mean: sum / (160 * 90), lit: lit / (160 * 90), bg, total: 160 * 90 };
  });
}
function fnv1a(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}
const hex8 = (n: number): string => (n >>> 0).toString(16).padStart(8, '0').toUpperCase();

// =====================================================================================
test('01 首屏：标题与标识、HUD 初始读数、WebGL2 真实出图、无外链无报错、无横向溢出', async ({ page }) => {
  const t = track(page);
  await open(page);
  await expect(page).toHaveTitle(/星尘织机 Stardust Loom/);
  await expect(page.locator('meta[name="topic-id"]')).toHaveAttribute('content', 'StardustLoom-Particles3D-v1');
  await expect(page.locator('html')).toHaveAttribute('data-ready', '1');
  await expect(page.locator('html')).toHaveAttribute('data-shape', 'nebula');
  await expect(page.locator('html')).toHaveAttribute('data-reduced-motion', '0');
  await expect(page.locator('html')).toHaveAttribute('data-bloom', '1');
  await expect(page.locator('[data-testid="hud-shape"]')).toHaveText('星云');
  await expect(page.locator('[data-testid="hud-count"]')).toHaveText('60,000');
  await expect(page.locator('[data-testid="hud-tier"]')).toHaveText('高 · 60,000');
  await expect(page.locator('[data-testid="hud-seed"]')).toHaveText('57A2D057');
  await expect(page.locator('[data-testid="sr-status"]')).toContainText('星尘织机已就绪：60,000 个粒子');

  const s = await loom(page);
  expect(s.ready).toBe(true);
  expect(s.webgl).toBe(true);
  expect(s.seed).toBe(1470287959);
  expect(s.seedHex).toBe('57A2D057');
  expect(s.count).toBe(60000);
  expect(s.tier).toBe('high');
  expect(s.shape).toBe('nebula');
  expect(s.autoTour).toBe(true);
  expect(s.paused).toBe(false);
  expect(s.reducedMotion).toBe(false);
  expect(s.bloom).toBe(true);
  expect(s.rafActive).toBe(true);
  expect(['hold', 'morph']).toContain(s.phase);
  expect(s.from).toBe(0);
  expect(s.to).toBe(1);
  expect(s.width).toBeGreaterThan(800);
  expect(s.height).toBeGreaterThan(400);
  expect(s.canvasWidth).toBe(Math.round(s.width * s.dpr));
  expect(s.canvasHeight).toBe(Math.round(s.height * s.dpr));
  expect(s.stats.computeMs).toBeGreaterThan(0);
  expect(s.stats.bootMs).toBeGreaterThan(s.stats.computeMs);
  expect((await stats(page)).targetsBytes).toBe(60000 * 96);

  const inf = await info(page);
  expect(inf).not.toBeNull();
  expect(inf!.glVersion).toContain('WebGL 2.0');
  expect(inf!.gpu.length).toBeGreaterThan(4);
  expect(inf!.maxPointSize).toBeGreaterThanOrEqual(26);
  expect(inf!.bloom).toBe(true);
  expect(inf!.width).toBe(s.width);

  // 真实出图：等待进入形变（掩食后）再采样，点亮像素应占可观的星尘比例、背景保持深色
  await page.waitForTimeout(1400);
  const px = await sampleCanvas(page);
  expect(px.lit).toBeGreaterThan(0.02);
  expect(px.lit).toBeLessThan(0.75);
  expect(px.bg[0]).toBeLessThan(90);
  expect(px.bg[2]).toBeLessThan(120);
  expect(px.mean).toBeGreaterThan(6);

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await page.screenshot({ path: resolve(SCREENS, 'initial-nebula.png') });
  expectClean(t);
});

// =====================================================================================
test('02 金值对账：CPU 参考 12 形变 + 4 力场逐项 <1e-9；GPU 着色器探针 纯形态/形变/力场 误差在阈值内', async ({ page }) => {
  const t = track(page);
  await open(page);
  const r = await page.evaluate((G) => {
    const w = (window as unknown as { __loom: Loom }).__loom;
    const shapes = ['nebula', 'galaxy', 'butterfly', 'ripple'] as const;
    const out: Record<string, number> = {};
    // ---- CPU：目标 / 颜色 / 探针形变 / 探针力场 ----
    let mTarget = 0;
    let mColor = 0;
    for (let s = 0; s < 4; s++) {
      const p = G.probe.targets[shapes[s]];
      for (let k = 0; k < 32; k++) {
        const tp = w.target(k, s);
        const tc = w.color(k, s);
        for (let c = 0; c < 3; c++) {
          mTarget = Math.max(mTarget, Math.abs(tp[c] - p.pos[k][c]));
          mColor = Math.max(mColor, Math.abs(tc[c] - p.color[k][c]));
        }
      }
    }
    out.cpu_target = mTarget;
    out.cpu_color = mColor;
    let mMorph = 0;
    for (const cs of G.morph.cases) {
      for (let k = 0; k < 32; k++) {
        const q = w.probeMorph(G.probe.indices[k], cs.from, cs.to, cs.progress);
        for (let c = 0; c < 3; c++) mMorph = Math.max(mMorph, Math.abs(q[c] - cs.pos[k][c]));
      }
    }
    out.cpu_morph = mMorph;
    let mField = 0;
    for (const cs of G.field.cases) {
      for (let k = 0; k < 32; k++) {
        const q = w.probeField(G.probe.indices[k], cs.from, cs.to, cs.progress, cs.pointer[0], cs.pointer[1], cs.pointer[2], cs.strength);
        for (let c = 0; c < 3; c++) mField = Math.max(mField, Math.abs(q[c] - cs.pos[k][c]));
      }
    }
    out.cpu_field = mField;
    // ---- GPU：独立探针材质（与主渲染同一份 GLSL）回读 ----
    const gpuDiff = (gold: number[][]): number => {
      const g = w.gpuProbe();
      if (!g) return Number.POSITIVE_INFINITY;
      let m = 0;
      for (let k = 0; k < 32; k++) for (let c = 0; c < 3; c++) m = Math.max(m, Math.abs(g[k][c] - gold[k][c]));
      return m;
    };
    w.setField(0, 0, 0, 0);
    const pure: Record<string, number> = {};
    for (let s = 0; s < 4; s++) {
      w.freeze(s, s, 0);
      pure[shapes[s]] = gpuDiff(G.probe.targets[shapes[s]].pos);
    }
    out.gpu_nebula = pure.nebula;
    out.gpu_galaxy = pure.galaxy;
    out.gpu_butterfly = pure.butterfly;
    out.gpu_ripple = pure.ripple;
    // 形变中景 galaxy→butterfly @0.5
    const mc = G.morph.cases.find((c: { from: number; to: number; progress: number }) => c.from === 1 && c.to === 2 && c.progress === 0.5);
    w.freeze(1, 2, 0.5);
    out.gpu_morph = gpuDiff(mc.pos);
    // 力场用例 galaxy→butterfly @0.5, F=[2.4,0.6,−1.2], S=0.85
    const fc = G.field.cases[0];
    w.freeze(fc.from, fc.to, fc.progress);
    w.setField(fc.pointer[0], fc.pointer[1], fc.pointer[2], fc.strength);
    out.gpu_field = gpuDiff(fc.pos);
    w.clearField();
    w.release();
    return out;
  }, GOLDEN);
  // CPU 侧
  expect(r.cpu_target).toBeLessThan(1e-6);
  expect(r.cpu_color).toBeLessThan(1e-6);
  expect(r.cpu_morph).toBeLessThan(1e-9);
  expect(r.cpu_field).toBeLessThan(1e-9);
  // GPU 侧（float32 渲染目标回读；纯形态 ~1e-9，形变/力场因纹理坐标 float32 截断 ~1e-5）
  expect(r.gpu_nebula).toBeLessThan(1e-4);
  expect(r.gpu_galaxy).toBeLessThan(1e-4);
  expect(r.gpu_butterfly).toBeLessThan(1e-4);
  expect(r.gpu_ripple).toBeLessThan(1e-4);
  expect(r.gpu_morph).toBeGreaterThan(0);
  expect(r.gpu_morph).toBeLessThan(1e-4);
  expect(r.gpu_field).toBeGreaterThan(0);
  expect(r.gpu_field).toBeLessThan(1e-3);
  expectClean(t);
});

// =====================================================================================
test('03 自动巡演：停留 → 形变推进、帧循环持续推进、实测帧率 ≥ 30 fps、HUD 与胶囊随相位更新', async ({ page }) => {
  const t = track(page);
  await open(page);
  const s0 = await loom(page);
  expect(s0.autoTour).toBe(true);
  expect(s0.from).toBe(0);
  expect(s0.to).toBe(1);
  // 等到进入首个形变（tau ≥ 2.6 s）后立刻取一次状态：进度应刚过 0 且尚未走完
  const s1 = await waitState(page, (s) => s.phase === 'morph' && s.from === 0 && s.to === 1, 6000);
  expect(s1.autoTour).toBe(true);
  expect(s1.progress).toBeGreaterThan(0);
  expect(s1.progress).toBeLessThan(0.95);
  expect(s1.frames - s0.frames).toBeGreaterThan(30);
  expect(s1.fps).toBeGreaterThanOrEqual(30);
  await expect(page.locator('[data-testid="hud-phase"]')).toHaveText(/星云→螺旋星系 \d+%/);
  await expect(page.locator('[data-testid="hud-fps"]')).toHaveText(/^\d+ fps$/);
  const fpsShown = Number((await page.locator('[data-testid="hud-fps"]').innerText()).split(' ')[0]);
  expect(fpsShown).toBeGreaterThanOrEqual(30);

  // 越过形变中点：高亮切到 1 号形态（胶囊 aria-pressed、hud-shape、html data-shape）
  const s2 = await waitState(page, (s) => s.shapeIndex === 1);
  expect(s2.shape).toBe('galaxy');
  expect(s2.progress).toBeGreaterThanOrEqual(0.5);
  await expect(page.locator('#btn-shape-1')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#btn-shape-0')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('[data-testid="hud-shape"]')).toHaveText('螺旋星系');
  await expect(page.locator('html')).toHaveAttribute('data-shape', 'galaxy');
  // 进一步进入星系停留段：相位文案回到「巡演 · 停留 X s」
  const s3 = await waitState(page, (s) => s.phase === 'hold' && s.shapeIndex === 1, 5000);
  expect(s3.from).toBe(1);
  expect(s3.to).toBe(2);
  await expect(page.locator('[data-testid="hud-phase"]')).toHaveText(/巡演 · 停留 \d\.\d s/);
  expectClean(t);
});

// =====================================================================================
test('04 形态按钮与键盘：点击 2 号胶囊 / 4 键切到目标形态，暂停巡演；输入框内按键不误触；Space 开合巡演', async ({ page }) => {
  const t = track(page);
  await open(page);
  await page.click('#btn-shape-2');
  const a = await loom(page);
  expect(a.autoTour).toBe(false);
  expect(a.to).toBe(2);
  expect(a.phase).toBe('morph');
  await expect(page.locator('[data-testid="sr-status"]')).toHaveText('已切换到蝶翼形态');
  const a1 = await waitState(page, (s) => s.shape === 'butterfly' && s.phase === 'hold' && s.progress === 1, 6000);
  expect(a1.from).toBe(2);
  expect(a1.to).toBe(2);
  expect(a1.autoTour).toBe(false);
  await expect(page.locator('#btn-shape-2')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#btn-shape-1')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('html')).toHaveAttribute('data-shape', 'butterfly');
  await expect(page.locator('[data-testid="hud-shape"]')).toHaveText('蝶翼');
  await expect(page.locator('[data-testid="hud-phase"]')).toHaveText('定格 · 蝶翼');

  // 键盘 4 → 涟漪（3 号键对应下标 2 的蝶翼，此处验证 1–4 与下标的映射）
  await page.locator('#btn-shape-2').focus();
  await page.keyboard.press('4');
  await expect(page.locator('[data-testid="sr-status"]')).toHaveText('已切换到涟漪形态');
  await waitState(page, (s) => s.shape === 'ripple' && s.phase === 'hold', 6000);
  await expect(page.locator('#btn-shape-3')).toHaveAttribute('aria-pressed', 'true');

  // 输入框聚焦时按 2 不应切形态，而是把字符打进输入框
  await page.click('#seed-input');
  await page.keyboard.press('End');
  await page.keyboard.type('2');
  const inp = await page.locator('#seed-input').inputValue();
  expect(inp.endsWith('2')).toBe(true);
  const b = await loom(page);
  expect(b.shape).toBe('ripple');
  expect(b.to).toBe(3);

  // 焦点在按钮上按 Space：原生 click 只触发一次（开 → 关 → 开，不会双触发）
  await page.locator('#btn-tour').focus();
  const before = (await loom(page)).autoTour;
  expect(before).toBe(false);
  await page.keyboard.press('Space');
  const c = await loom(page);
  expect(c.autoTour).toBe(true);
  expect(c.from).toBe(3);
  await expect(page.locator('#btn-tour')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#btn-tour')).toHaveText('⟳ 自动巡演：开');
  expect(await page.locator('[data-testid="sr-status"]').innerText()).toContain('自动巡演已开启，从涟漪继续');

  // 焦点移出按钮后在页面空白处按 Space → 关闭巡演并停在当前显示形态
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press('Space');
  const d = await loom(page);
  expect(d.autoTour).toBe(false);
  await expect(page.locator('#btn-tour')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#btn-tour')).toHaveText('⟳ 自动巡演：关');
  expectClean(t);
});

// =====================================================================================
test('05 形变中景：freeze(1,2,0.5) 定格在星系→蝶翼 50%，中景画面与两端及另一形变可区分；release 后收敛到终态', async ({ page }) => {
  const t = track(page);
  await open(page);
  const s = await page.evaluate(() => {
    const w = (window as unknown as { __loom: Loom }).__loom;
    w.freeze(1, 2, 0.5);
    return w.state();
  });
  expect(s.paused).toBe(true);
  expect(s.autoTour).toBe(false);
  expect(s.phase).toBe('morph');
  expect(s.progress).toBe(0.5);
  expect(s.from).toBe(1);
  expect(s.to).toBe(2);
  expect(s.shape).toBe('butterfly'); // progress ≥ 0.5 → 高亮 to
  await expect(page.locator('[data-testid="hud-phase"]')).toHaveText('螺旋星系→蝶翼 50%');
  await expect(page.locator('html')).toHaveAttribute('data-shape', 'butterfly');
  await page.waitForTimeout(220);
  const mid = await page.locator('#stage').screenshot({ path: resolve(SCREENS, 'morph-galaxy-butterfly.png') });

  // 暂停期间进度不推进（rAF 仍在出帧，但时间线冻结）
  const f0 = (await stats(page)).frames;
  await page.waitForTimeout(350);
  const f1 = (await stats(page)).frames;
  expect(f1).toBeGreaterThan(f0);
  expect((await loom(page)).progress).toBe(0.5);

  // 终点（纯蝶翼）与起点（纯星系）与中景像素显著不同
  await page.evaluate(() => (window as unknown as { __loom: Loom }).__loom.freeze(2, 2, 0));
  await page.waitForTimeout(160);
  const bf = await page.locator('#stage').screenshot();
  await page.evaluate(() => (window as unknown as { __loom: Loom }).__loom.freeze(1, 1, 0));
  await page.waitForTimeout(160);
  const gal = await page.locator('#stage').screenshot();
  expect(Buffer.compare(mid, bf)).not.toBe(0);
  expect(Buffer.compare(mid, gal)).not.toBe(0);
  expect(Buffer.compare(bf, gal)).not.toBe(0);
  // 另一组形变中景（星云→星系 50%）与 星系→蝶翼 50% 不同
  await page.evaluate(() => (window as unknown as { __loom: Loom }).__loom.freeze(0, 1, 0.5));
  await page.waitForTimeout(160);
  const other = await page.locator('#stage').screenshot();
  expect(Buffer.compare(mid, other)).not.toBe(0);
  await expect(page.locator('[data-testid="hud-phase"]')).toHaveText('星云→螺旋星系 50%');

  // 释放：从 0.5 继续推进到终态（蝶翼），随后进入 hold
  await page.evaluate(() => {
    const w = (window as unknown as { __loom: Loom }).__loom;
    w.freeze(1, 2, 0.5);
    w.release();
  });
  const done = await waitState(page, (x) => x.progress === 1 && x.phase === 'hold', 4000);
  expect(done.shape).toBe('butterfly');
  expect(done.paused).toBe(false);
  await expect(page.locator('[data-testid="hud-phase"]')).toHaveText('定格 · 蝶翼');
  expectClean(t);
});

// =====================================================================================
test('06 轨道相机：拖拽改变偏航/俯仰、滚轮指数缩放并夹取 [7,36]、按钮 / R 键 / 双击复位到默认机位', async ({ page }) => {
  const t = track(page);
  await open(page);
  // 冻结自动巡演与自动旋转，便于核对相机数值
  await page.evaluate(() => {
    const w = (window as unknown as { __loom: Loom }).__loom;
    w.freeze(0, 0, 1);
    w.orbit.set({ yaw: 0.55, pitch: 0.26, dist: 14.5 });
  });
  const box = await canvasBox(page);
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;

  // 向右拖 120 px → goalYaw −= 120·0.0055 = 0.66；同时向下拖 100 px → goalPitch += 0.55
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 60, cy + 50, { steps: 6 });
  const during = await loom(page);
  expect(during.orbit.dragging).toBe(true);
  expect(during.field.target).toBe(0); // 拖拽时不施力场
  await page.mouse.move(cx + 120, cy + 100, { steps: 6 });
  await page.mouse.up();
  const o1 = await page.evaluate(() => (window as unknown as { __loom: Loom }).__loom.orbit.get());
  expect(o1.dragging).toBe(false);
  expect(o1.goalYaw).toBeCloseTo(0.55 - 120 * 0.0055, 4);
  expect(o1.goalPitch).toBeCloseTo(0.26 + 100 * 0.0055, 4);
  await page.waitForTimeout(650); // 阻尼收敛（τ = 1/8 s）
  const o2 = await page.evaluate(() => (window as unknown as { __loom: Loom }).__loom.orbit.get());
  expect(o2.yaw).toBeCloseTo(o1.goalYaw, 2);
  expect(o2.pitch).toBeCloseTo(o1.goalPitch, 2);

  // 俯仰夹取：向上拖猛（dy 很负）→ 夹到 −1.25
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx, cy - 100000, { steps: 2 });
  await page.mouse.up();
  expect((await loom(page)).orbit.goalPitch).toBe(-1.25);

  // 滚轮：向下滚 300 → ×e^0.36 ≈ 20.77；继续猛滚夹到 36；反向猛滚夹到 7
  await page.mouse.move(cx, cy);
  await page.mouse.wheel(0, 300);
  expect((await loom(page)).orbit.goalDist).toBeCloseTo(14.5 * Math.exp(300 * 0.0012), 3);
  await page.mouse.wheel(0, 100000);
  expect((await loom(page)).orbit.goalDist).toBe(36);
  await page.mouse.wheel(0, -100000);
  expect((await loom(page)).orbit.goalDist).toBe(7);
  await page.waitForTimeout(650);
  const o3 = await page.evaluate(() => (window as unknown as { __loom: Loom }).__loom.orbit.get());
  expect(o3.dist).toBeLessThan(7.4);
  expect(o3.dist).toBeGreaterThanOrEqual(7);

  // 按钮复位：目标回默认值，当前值阻尼回位
  await page.click('#btn-reset');
  await expect(page.locator('[data-testid="sr-status"]')).toHaveText('视角已复位到默认机位');
  const o4 = await page.evaluate(() => (window as unknown as { __loom: Loom }).__loom.orbit.get());
  expect(o4.goalYaw).toBe(0.55);
  expect(o4.goalPitch).toBe(0.26);
  expect(o4.goalDist).toBe(14.5);
  await page.waitForTimeout(900);
  const o5 = await page.evaluate(() => (window as unknown as { __loom: Loom }).__loom.orbit.get());
  expect(o5.yaw).toBeCloseTo(0.55, 2);
  expect(o5.pitch).toBeCloseTo(0.26, 2);
  expect(o5.dist).toBeCloseTo(14.5, 1);

  // R 键复位
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 200, cy, { steps: 4 });
  await page.mouse.up();
  const moved = await page.evaluate(() => (window as unknown as { __loom: Loom }).__loom.orbit.get());
  expect(moved.goalYaw).toBeLessThan(0.4);
  await page.keyboard.press('r');
  const o6 = await page.evaluate(() => (window as unknown as { __loom: Loom }).__loom.orbit.get());
  expect(o6.goalYaw).toBe(0.55);
  expect(o6.goalDist).toBe(14.5);

  // 双击画布复位
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx - 150, cy + 40, { steps: 4 });
  await page.mouse.up();
  expect((await loom(page)).orbit.goalYaw).toBeGreaterThan(0.6);
  await page.mouse.dblclick(cx, cy);
  const o7 = await page.evaluate(() => (window as unknown as { __loom: Loom }).__loom.orbit.get());
  expect(o7.goalYaw).toBe(0.55);
  expect(o7.goalPitch).toBe(0.26);
  expect(o7.goalDist).toBe(14.5);
  expect((await page.locator('[data-testid="sr-status"]').innerText()).length).toBeGreaterThan(0);
  expectClean(t);
});

// =====================================================================================
test('07 鼠标力场：悬停使强度低通升至 0.6 并写入指针世界坐标，移出画布后衰减归零；期间帧率仍 ≥ 30 fps', async ({ page }) => {
  const t = track(page);
  await open(page);
  await page.evaluate(() => {
    const w = (window as unknown as { __loom: Loom }).__loom;
    w.freeze(0, 0, 1);
  });
  const box = await canvasBox(page);
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  // 先移到画布外再进入：保证触发 pointermove / pointerleave 序列
  await page.mouse.move(5, 5);
  await page.mouse.move(cx, cy);
  await page.waitForTimeout(120);
  let s = await loom(page);
  expect(s.field.target).toBe(0.6);
  expect(s.field.strength).toBeGreaterThan(0.1);
  expect(s.field.strength).toBeLessThan(0.6);
  await page.waitForTimeout(800);
  s = await loom(page);
  expect(s.field.target).toBe(0.6);
  expect(s.field.active).toBe(true);
  expect(s.field.strength).toBeGreaterThan(0.57);
  expect(s.field.strength).toBeLessThanOrEqual(0.6);
  // 画布中心的指针射线落在过原点、垂直视线的平面 → 交点贴近原点
  expect(Math.hypot(s.field.x, s.field.y, s.field.z)).toBeLessThan(0.25);
  await page.screenshot({ path: resolve(SCREENS, 'field-hover.png') });

  // 移到画布右侧：指针世界坐标 x 增大，且 z 随相机偏航旋转（长度为有限值）
  await page.mouse.move(cx + 160, cy);
  await page.waitForTimeout(120);
  const s2 = await loom(page);
  expect(s2.field.strength).toBeGreaterThan(0.5);
  expect(Math.hypot(s2.field.x, s2.field.y, s2.field.z)).toBeGreaterThan(0.8);
  expect(s2.field.x).not.toBeCloseTo(s.field.x, 2);
  expect(s2.field.active).toBe(true);

  // 帧率：力场激活时 rAF 仍在推进，帧率不低于 30
  const f0 = await stats(page);
  await page.waitForTimeout(700);
  const f1 = await stats(page);
  expect(f1.frames - f0.frames).toBeGreaterThan(20);
  const s3 = await loom(page);
  expect(s3.fps).toBeGreaterThanOrEqual(30);

  // 移出画布（移到顶部 HUD）→ 目标归零，强度指数衰减到 0，active 变 false
  await page.mouse.move(40, 30);
  await page.waitForTimeout(120);
  const s4 = await loom(page);
  expect(s4.field.target).toBe(0);
  await page.waitForTimeout(900);
  const s5 = await loom(page);
  expect(s5.field.strength).toBeLessThan(0.02);
  expect(s5.field.active).toBe(false);

  // API 直接置力场 / 清除：立即可读回
  const s6 = await page.evaluate(() => {
    const w = (window as unknown as { __loom: Loom }).__loom;
    w.setField(1.5, -0.5, 0.25, 0.8);
    const a = w.state().field;
    w.clearField();
    const b = w.state().field;
    return { a, b };
  });
  expect(s6.a.strength).toBe(0.8);
  expect(s6.a.target).toBe(0.8);
  expect(s6.a.x).toBe(1.5);
  expect(s6.a.y).toBe(-0.5);
  expect(s6.a.z).toBe(0.25);
  expect(s6.a.active).toBe(true);
  expect(s6.b.strength).toBe(0);
  expect(s6.b.active).toBe(false);
  expectClean(t);
});

// =====================================================================================
test('08 种子可复现：同一种子指纹逐位一致（跨重载 / URL 深链），输入框 / Enter / 文本种子 / 空串 / 随机 / API 均正确', async ({ page }) => {
  const t = track(page);
  await open(page);
  const fp0 = await fp(page);
  expect(fp0).toMatch(/^[0-9A-F]{8}$/);

  // URL 深链 ?seed=57a2d057（小写）与默认同指纹；重载后重建也一致
  await open(page, '/?seed=57a2d057');
  expect(await fp(page)).toBe(fp0);
  const sd = await loom(page);
  expect(sd.seed).toBe(1470287959);
  expect(sd.seedHex).toBe('57A2D057');
  await expect(page.locator('[data-testid="hud-seed"]')).toHaveText('57A2D057');
  await expect(page.locator('#seed-input')).toHaveValue('57A2D057');

  // 应用十六进制种子 DEADBEEF
  await page.fill('#seed-input', 'DEADBEEF');
  await page.click('#btn-apply-seed');
  const s1 = await loom(page);
  expect(s1.seed).toBe(0xdeadbeef);
  expect(s1.seedHex).toBe('DEADBEEF');
  expect(s1.count).toBe(60000);
  expect(page.url()).toContain('seed=DEADBEEF');
  await expect(page.locator('[data-testid="hud-seed"]')).toHaveText('DEADBEEF');
  const status1 = await page.locator('[data-testid="sr-status"]').innerText();
  expect(status1).toMatch(/^种子已设为 DEADBEEF，60,000 个粒子已重建（[\d.]+ ms）$/);
  const fp1 = await fp(page);
  expect(fp1).not.toBe(fp0);

  // 重载带 ?seed=DEADBEEF → 指纹与重建后一致（确定性跨会话）
  await open(page, '/?seed=DEADBEEF');
  expect(await fp(page)).toBe(fp1);

  // 再次应用同一种子 → 不重建
  await page.fill('#seed-input', 'DEADBEEF');
  await page.click('#btn-apply-seed');
  await expect(page.locator('[data-testid="sr-status"]')).toHaveText('种子未变（DEADBEEF），粒子未重建');

  // 文本种子 → FNV-1a；Enter 键应用。先等 300 ms（跨过两个 160 ms HUD 节拍）确认编辑中的输入不会被回写冲掉
  await page.fill('#seed-input', 'stardust loom');
  await page.waitForTimeout(300);
  await expect(page.locator('#seed-input')).toHaveValue('stardust loom');
  await page.press('#seed-input', 'Enter');
  const hs = fnv1a('stardust loom');
  const s2 = await loom(page);
  expect(s2.seed).toBe(hs);
  expect(s2.seedHex).toBe(hex8(hs));
  expect(page.url()).toContain(`seed=${hex8(hs)}`);
  await expect(page.locator('[data-testid="sr-status"]')).toHaveText(new RegExp(`^种子已设为 ${hex8(hs)}，`));
  const fp2 = await fp(page);
  expect(fp2).not.toBe(fp1);

  // 空输入 → 不改
  await page.fill('#seed-input', '   ');
  await page.click('#btn-apply-seed');
  await expect(page.locator('[data-testid="sr-status"]')).toHaveText('种子为空，未更改');
  expect((await loom(page)).seed).toBe(hs);

  // API setSeed('hello') = 0x4f9f2cab（已知 FNV 向量），并同步 HUD / URL / 输入框
  const n = await page.evaluate(() => (window as unknown as { __loom: Loom }).__loom.setSeed('hello'));
  expect(n).toBe(0x4f9f2cab);
  await expect(page.locator('[data-testid="hud-seed"]')).toHaveText('4F9F2CAB');
  await expect(page.locator('#seed-input')).toHaveValue('4F9F2CAB');
  expect(page.url()).toContain('seed=4F9F2CAB');
  const fp3 = await fp(page);
  expect(fp3).not.toBe(fp2);

  // 随机：种子变化且为 8 位 HEX
  await page.click('#btn-random-seed');
  const s3 = await loom(page);
  expect(s3.seed).not.toBe(0x4f9f2cab);
  expect(s3.seedHex).toMatch(/^[0-9A-F]{8}$/);
  await expect(page.locator('[data-testid="hud-seed"]')).toHaveText(s3.seedHex);
  expect(page.url()).toContain(`seed=${s3.seedHex}`);
  expect(await fp(page)).not.toBe(fp3);

  // 改种子不改变当前形态进度结构（仍在巡演或定格，无报错）
  expect(s3.count).toBe(60000);
  expectClean(t);
});

// =====================================================================================
test('09 泛光开关与三档画质：关闭泛光画面变暗、切低/中档重建粒子数并同步 HUD 与 targetsBytes，URL 参数生效', async ({ page }) => {
  const t = track(page);
  await open(page);
  // 定格在蝶翼（高密度、发光明显）对比泛光开 / 关的亮度
  await page.evaluate(() => (window as unknown as { __loom: Loom }).__loom.freeze(2, 2, 0));
  await page.evaluate(() => (window as unknown as { __loom: Loom }).__loom.setField(0, 0, 0, 0));
  await page.waitForTimeout(260);
  const on = await sampleCanvas(page);
  await expect(page.locator('#btn-bloom')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#btn-bloom')).toHaveText('✦ 泛光：开');
  await page.click('#btn-bloom');
  const bs = await loom(page);
  expect(bs.bloom).toBe(false);
  await expect(page.locator('html')).toHaveAttribute('data-bloom', '0');
  await expect(page.locator('#btn-bloom')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#btn-bloom')).toHaveText('✧ 泛光：关');
  await expect(page.locator('[data-testid="sr-status"]')).toHaveText('泛光后处理已关闭');
  await page.waitForTimeout(260);
  const off = await sampleCanvas(page);
  await page.screenshot({ path: resolve(SCREENS, 'bloom-off.png') });
  expect(off.mean).toBeLessThan(on.mean);
  expect(on.mean - off.mean).toBeGreaterThan(0.15);
  // B 键再切回
  await page.keyboard.press('b');
  expect((await loom(page)).bloom).toBe(true);
  await expect(page.locator('#btn-bloom')).toHaveAttribute('aria-pressed', 'true');
  expect((await info(page))?.bloom).toBe(true);

  // 画质档位：low → 16,000
  const low = await page.evaluate(() => {
    const w = (window as unknown as { __loom: Loom }).__loom;
    w.freeze(0, 0, 0);
    w.setTier('low');
    return { st: w.state(), stats: w.stats(), tierSel: (document.getElementById('tier-select') as HTMLSelectElement).value };
  });
  expect(low.st.count).toBe(16000);
  expect(low.st.tier).toBe('low');
  expect(low.st.tierName).toBe('低');
  expect(low.stats.targetsBytes).toBe(16000 * 96);
  expect(low.tierSel).toBe('low');
  await expect(page.locator('[data-testid="hud-count"]')).toHaveText('16,000');
  await expect(page.locator('[data-testid="hud-tier"]')).toHaveText('低 · 16,000');
  await expect(page.locator('[data-testid="sr-status"]')).toHaveText('画质已切换为低档，16,000 粒子');
  await expect(page.locator('#loom-canvas')).toHaveAttribute('aria-label', /16,000 个粒子的/);
  expect((await sampleCanvas(page)).lit).toBeGreaterThan(0.01);

  // 中档 32,000
  await page.evaluate(() => (window as unknown as { __loom: Loom }).__loom.setTier('mid'));
  const mid = await loom(page);
  expect(mid.count).toBe(32000);
  expect(mid.tier).toBe('mid');
  expect(mid.stats.computeMs).toBeGreaterThan(0);
  expect(await stats(page).then((x) => x.targetsBytes)).toBe(32000 * 96);
  await expect(page.locator('[data-testid="hud-tier"]')).toHaveText('中 · 32,000');
  await expect(page.locator('[data-testid="sr-status"]')).toHaveText('画质已切换为中档，32,000 粒子');
  await expect(page.locator('#tier-select')).toHaveValue('mid');

  // 下拉框手动回高档
  await page.selectOption('#tier-select', 'high');
  const hi = await loom(page);
  expect(hi.count).toBe(60000);
  expect(hi.tier).toBe('high');
  await expect(page.locator('[data-testid="sr-status"]')).toHaveText('画质已切换为高档，60,000 粒子');
  expect(await stats(page).then((x) => x.targetsBytes)).toBe(60000 * 96);
  await expect(page.locator('#loom-canvas')).toHaveAttribute('aria-label', /60,000 个粒子的/);

  // URL 参数：?tier=mid → 32,000；?n=20000 → 覆盖粒子数（tier 仍 high）；?n=20001（奇数）忽略；?bloom=0 启动即关；?shape=ripple 定格
  await open(page, '/?tier=mid');
  const pMid = await loom(page);
  expect([pMid.tier, pMid.count]).toEqual(['mid', 32000]);
  await open(page, '/?n=20000');
  const pN = await loom(page);
  expect(pN.tier).toBe('high');
  expect(pN.count).toBe(20000);
  expect((await stats(page)).targetsBytes).toBe(20000 * 96);
  await expect(page.locator('[data-testid="hud-count"]')).toHaveText('20,000');
  await open(page, '/?n=20001');
  expect((await loom(page)).count).toBe(60000);
  await open(page, '/?bloom=0');
  const pB = await loom(page);
  expect(pB.bloom).toBe(false);
  await expect(page.locator('html')).toHaveAttribute('data-bloom', '0');
  await expect(page.locator('#btn-bloom')).toHaveAttribute('aria-pressed', 'false');
  expect((await info(page))?.bloom).toBe(false);
  await open(page, '/?shape=ripple');
  const pS = await loom(page);
  expect(pS.shape).toBe('ripple');
  expect(pS.shapeIndex).toBe(3);
  expect(pS.autoTour).toBe(false);
  expect(pS.phase).toBe('hold');
  expect(pS.progress).toBe(1);
  await expect(page.locator('[data-testid="hud-shape"]')).toHaveText('涟漪');
  await expect(page.locator('#btn-shape-3')).toHaveAttribute('aria-pressed', 'true');
  expectClean(t);
});

// =====================================================================================
test('10 reduced-motion：无 rAF 静态渲染、巡演禁用、切换形态直达终态、过渡时长 0 s、只按需补帧', async ({ browser }) => {
  const ctx: BrowserContext = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  const t = track(page);
  await open(page);
  const s0 = await loom(page);
  expect(s0.reducedMotion).toBe(true);
  expect(s0.rafActive).toBe(false);
  expect(s0.autoTour).toBe(false);
  expect(s0.bloom).toBe(true);
  expect(s0.shape).toBe('nebula');
  expect(s0.phase).toBe('hold');
  expect(s0.progress).toBe(1);
  expect(s0.from).toBe(0);
  expect(s0.to).toBe(0);
  expect(s0.fps).toBe(0);
  await expect(page.locator('html')).toHaveAttribute('data-reduced-motion', '1');
  await expect(page.locator('#btn-tour')).toBeDisabled();
  await expect(page.locator('#btn-tour')).toHaveText('⟳ 自动巡演：关（降级）');
  await expect(page.locator('#btn-tour')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('[data-testid="hud-fps"]')).toHaveText('静态渲染');
  await expect(page.locator('[data-testid="hud-phase"]')).toHaveText('定格 · 星云');
  await expect(page.locator('[data-testid="sr-status"]')).toContainText('已按减少动态效果加载：60,000 个粒子，星云形态，静态渲染');
  // 禁用态样式 + 过渡时长为 0
  const dis = await page.locator('#btn-tour').evaluate((el) => {
    const cs = getComputedStyle(el);
    return { opacity: cs.opacity, cursor: cs.cursor, dur: cs.transitionDuration };
  });
  expect(dis.opacity).toBe('0.42');
  expect(dis.cursor).toBe('not-allowed');
  expect(dis.dur.split(',').every((x) => x.trim() === '0s')).toBe(true);
  const durBtn = await page.locator('#btn-shape-0').evaluate((el) => getComputedStyle(el).transitionDuration);
  expect(durBtn.split(',').every((x) => x.trim() === '0s')).toBe(true);

  // 静态：等待 600 ms，frames 不增长（没有 rAF 循环）
  const f0 = (await stats(page)).frames;
  await page.waitForTimeout(600);
  const f1 = (await stats(page)).frames;
  expect(f1).toBe(f0);

  // 切形态：立刻到终态（无过程动画），只补一帧
  await page.click('#btn-shape-2');
  await page.waitForTimeout(120);
  const s1 = await loom(page);
  expect(s1.shape).toBe('butterfly');
  expect(s1.from).toBe(2);
  expect(s1.to).toBe(2);
  expect(s1.progress).toBe(1);
  expect(s1.phase).toBe('hold');
  expect(s1.autoTour).toBe(false);
  expect(s1.rafActive).toBe(false);
  const f2 = (await stats(page)).frames;
  expect(f2).toBeGreaterThan(f1);
  expect(f2 - f1).toBeLessThanOrEqual(2);
  await expect(page.locator('[data-testid="hud-phase"]')).toHaveText('定格 · 蝶翼');
  await expect(page.locator('html')).toHaveAttribute('data-shape', 'butterfly');

  // 键盘 4 → 涟漪；再等 400 ms frames 不再增长
  await page.keyboard.press('4');
  await page.waitForTimeout(150);
  expect((await loom(page)).shape).toBe('ripple');
  const f3 = (await stats(page)).frames;
  await page.waitForTimeout(400);
  expect((await stats(page)).frames).toBe(f3);
  await page.screenshot({ path: resolve(SCREENS, 'reduced-motion.png') });

  // 泛光切换也会补一帧（仍不启动循环）
  await page.click('#btn-bloom');
  await page.waitForTimeout(120);
  const s2 = await loom(page);
  expect(s2.bloom).toBe(false);
  expect(s2.rafActive).toBe(false);
  expect((await stats(page)).frames).toBe(f3 + 1);
  expectClean(t);
  await ctx.close();
});

// =====================================================================================
test('11 无障碍三态：skip-link 聚焦显现并跳转画布、键盘焦点环 3px #9fb0ff offset 2px、悬停态、按下态、aria-label 随形态更新', async ({ page }) => {
  const t = track(page);
  await open(page);
  // Tab 第一站 = skip-link，:focus 时从 top −60px 滑到 12px
  await page.keyboard.press('Tab');
  await page.waitForFunction(
    () => {
      const el = document.activeElement as HTMLElement | null;
      return !!el && el.classList.contains('skip-link') && el.getBoundingClientRect().top >= 10;
    },
    undefined,
    { timeout: 4000 }
  );
  const skip = await page.evaluate(() => {
    const el = document.activeElement as HTMLElement;
    const r = el.getBoundingClientRect();
    return { cls: el.className, top: Math.round(r.top), text: el.textContent };
  });
  expect(skip.cls).toBe('skip-link');
  expect(skip.top).toBeGreaterThanOrEqual(10);
  expect(skip.top).toBeLessThanOrEqual(14);
  await page.keyboard.press('Enter');
  expect(page.url()).toContain('#loom-canvas');
  await page.waitForTimeout(120);
  const afterSkip = await page.evaluate(() => {
    const el = document.activeElement as HTMLElement;
    const cs = getComputedStyle(el);
    return { id: el.id, outline: `${cs.outlineWidth} ${cs.outlineStyle} ${cs.outlineColor}`, offset: cs.outlineOffset };
  });
  expect(afterSkip.id).toBe('loom-canvas');
  expect(afterSkip.outline).toBe('3px solid rgb(159, 176, 255)');
  expect(afterSkip.offset).toBe('-3px');

  // Tab 下一站 = 第一个形态胶囊：焦点环 3px solid #9fb0ff，offset 2px
  await page.keyboard.press('Tab');
  const ring = await page.evaluate(() => {
    const el = document.activeElement as HTMLElement;
    const cs = getComputedStyle(el);
    return { id: el.id, outline: `${cs.outlineWidth} ${cs.outlineStyle} ${cs.outlineColor}`, offset: cs.outlineOffset };
  });
  expect(ring.id).toBe('btn-shape-0');
  expect(ring.outline).toBe('3px solid rgb(159, 176, 255)');
  expect(ring.offset).toBe('2px');

  // 悬停态：背景变 --btn-hover #1f2b55，边框变 --accent #7c8cff，光标 pointer
  const before = await page.locator('#btn-reset').evaluate((el) => {
    const cs = getComputedStyle(el);
    return { bg: cs.backgroundColor, border: cs.borderTopColor, cursor: cs.cursor };
  });
  expect(before.cursor).toBe('pointer');
  await page.hover('#btn-reset');
  await expect
    .poll(async () => page.locator('#btn-reset').evaluate((el) => {
      const cs = getComputedStyle(el);
      return `${cs.backgroundColor}|${cs.borderTopColor}`;
    }), { timeout: 3000 })
    .toBe('rgb(31, 43, 85)|rgb(124, 140, 255)');
  const hov = await page.locator('#btn-reset').evaluate((el) => {
    const cs = getComputedStyle(el);
    return { bg: cs.backgroundColor, border: cs.borderTopColor };
  });
  expect(hov.bg).toBe('rgb(31, 43, 85)');
  expect(hov.border).toBe('rgb(124, 140, 255)');
  expect(before.bg).not.toBe(hov.bg);

  // 按下态：点击 2 号胶囊，形变过半后高亮切到 2 号（aria-pressed=true）→ 填充 accent #7c8cff、文字 accent-ink #070a1a
  await page.click('#btn-shape-2');
  await waitState(page, (s) => s.shapeIndex === 2, 4000);
  // 鼠标仍悬停在按下态胶囊上时，:hover 覆盖为更亮的 focus 色 #9fb0ff（159,176,255）
  await expect
    .poll(async () => page.locator('#btn-shape-2').evaluate((el) => getComputedStyle(el).backgroundColor), { timeout: 3000 })
    .toBe('rgb(159, 176, 255)');
  // 移开鼠标：回到静息按下态 accent #7c8cff + accent-ink #070a1a
  await page.mouse.move(40, 30);
  await expect
    .poll(async () => page.locator('#btn-shape-2').evaluate((el) => {
      const cs = getComputedStyle(el);
      return `${el.getAttribute('aria-pressed')}|${cs.backgroundColor}|${cs.color}`;
    }), { timeout: 3000 })
    .toBe('true|rgb(124, 140, 255)|rgb(7, 10, 26)');

  // aria-label 随形态与相位更新（切形态后停巡演 → 已定格；含千分位粒子数与偏航角）
  const label1 = await page.locator('#loom-canvas').getAttribute('aria-label');
  expect(label1).toMatch(/^粒子舞台：60,000 个粒子的(星云|螺旋星系|蝶翼|涟漪)形态，(自动巡演中|形变中|已定格)，轨道偏航 -?\d\.\d{2} 弧度$/);
  await waitState(page, (s) => s.shape === 'butterfly' && s.phase === 'hold', 6000);
  await page.waitForTimeout(220);
  const label2 = await page.locator('#loom-canvas').getAttribute('aria-label');
  expect(label2).toMatch(/^粒子舞台：60,000 个粒子的蝶翼形态，已定格，轨道偏航 -?\d\.\d{2} 弧度$/);

  // 语义角色：sr-status 为 polite 状态区；fatal 为隐藏 alert；h1 唯一
  await expect(page.locator('#sr-status')).toHaveAttribute('role', 'status');
  await expect(page.locator('#sr-status')).toHaveAttribute('aria-live', 'polite');
  await expect(page.locator('#fatal')).toHaveAttribute('role', 'alert');
  await expect(page.locator('#fatal')).toBeHidden();
  expect(await page.locator('h1').count()).toBe(1);
  // 可交互控件均有可读名称（按钮文字或 aria-label）
  const nameless = await page.evaluate(() =>
    [...document.querySelectorAll('button, input, select')].filter((el) => {
      const name = (el.getAttribute('aria-label') || el.textContent || '').trim();
      return name.length === 0;
    }).length
  );
  expect(nameless).toBe(0);
  expectClean(t);
});

// =====================================================================================
test('12 移动端 390×844（触屏、DPR 2）：默认中档 32,000、无横向溢出、HUD 2 列、胶囊 2 列、控件单列、触控 ≥ 44 px、点按切形态', async ({ browser }) => {
  const ctx: BrowserContext = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const t = track(page);
  await open(page);
  const s = await loom(page);
  expect(s.count).toBe(32000);
  expect(s.tier).toBe('mid');
  expect(s.dpr).toBeCloseTo(1.5, 6); // min(devicePixelRatio 2, mid.dprCap 1.5)
  expect(s.width).toBeLessThanOrEqual(390);
  expect(s.width).toBeGreaterThanOrEqual(340);
  expect(await page.locator('[data-testid="hud-count"]').innerText()).toBe('32,000');
  expect(await page.locator('[data-testid="hud-tier"]').innerText()).toBe('中 · 32,000');

  // 无横向溢出
  const ov = await page.evaluate(() => ({
    doc: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    body: document.body.scrollWidth - document.body.clientWidth,
  }));
  expect(ov.doc).toBeLessThanOrEqual(0);
  expect(ov.body).toBeLessThanOrEqual(0);

  // 断点布局：HUD 2 列、胶囊 2 列、控件单列、提示隐藏、舞台 4:5
  const cols = await page.evaluate(() => {
    const n = (sel: string): number => getComputedStyle(document.querySelector(sel) as Element).gridTemplateColumns.split(' ').length;
    const stage = document.getElementById('stage')!.getBoundingClientRect();
    const hint = getComputedStyle(document.querySelector('.hint') as Element).display;
    const footKeys = getComputedStyle(document.querySelector('footer.foot .keys') as Element).display;
    return { hud: n('.hud'), chips: n('.chips'), controls: n('.controls'), stageW: stage.width, stageH: stage.height, hint, footKeys };
  });
  expect(cols.hud).toBe(2);
  expect(cols.chips).toBe(2);
  expect(cols.controls).toBe(1);
  expect(cols.hint).toBe('none');
  expect(cols.footKeys).toBe('none');
  expect(cols.stageH / cols.stageW).toBeGreaterThan(1.2);
  expect(cols.stageH / cols.stageW).toBeLessThan(1.3);

  // 触控尺寸：所有可见按钮 ≥ 44×44；输入框与下拉框高度 ≥ 44
  const sizes = await page.evaluate(() => [...document.querySelectorAll('button, input, select')].map((el) => {
    const r = el.getBoundingClientRect();
    return { id: el.id, w: r.width, h: r.height, vis: r.width > 0 && r.height > 0 };
  }));
  for (const b of sizes) {
    expect(b.vis, `${b.id} 应可见`).toBe(true);
    expect(b.w, `${b.id} 宽`).toBeGreaterThanOrEqual(44);
    expect(b.h, `${b.id} 高`).toBeGreaterThanOrEqual(44);
  }

  // 初始态截图（仍是窄屏保守的中档 32,000）：先截再等，避免随后调速器自动升档改变 HUD
  await page.screenshot({ path: resolve(SCREENS, 'mobile-390.png'), fullPage: true });

  // 样本像素：画布区域确实有星尘被点亮
  const px = await sampleCanvas(page);
  expect(px.lit).toBeGreaterThan(0.01);
  expect(px.lit).toBeLessThan(0.8);

  // 窄屏只影响「初始」档位：本机无头 Edge 在 390×844 下约 86 fps，连续 300 帧 EMA < 14 ms → 自动升到高档 60,000
  const up = await waitState(page, (x) => x.tier === 'high' && x.count === 60000, 12000);
  expect(up.tierName).toBe('高');
  expect((await stats(page)).targetsBytes).toBe(60000 * 96);
  await expect(page.locator('[data-testid="sr-status"]')).toHaveText('帧率余量充足，画质已自动升为高档（60,000 粒子）');
  await expect(page.locator('[data-testid="hud-count"]')).toHaveText('60,000');
  await expect(page.locator('[data-testid="hud-tier"]')).toHaveText('高 · 60,000');
  await expect(page.locator('#tier-select')).toHaveValue('high');
  expect(up.fps).toBeGreaterThanOrEqual(30);

  // 触摸点按 1 号胶囊 → 切到螺旋星系（形变 1.9 s 后 hold）
  await page.locator('#btn-shape-1').tap();
  const a = await loom(page);
  expect(a.autoTour).toBe(false);
  expect(a.to).toBe(1);
  await expect(page.locator('[data-testid="sr-status"]')).toHaveText('已切换到螺旋星系形态');
  const end = await waitState(page, (x) => x.shape === 'galaxy' && x.phase === 'hold', 7000);
  expect(end.autoTour).toBe(false);
  await expect(page.locator('#btn-shape-1')).toHaveAttribute('aria-pressed', 'true');
  expectClean(t);
  await ctx.close();
});
