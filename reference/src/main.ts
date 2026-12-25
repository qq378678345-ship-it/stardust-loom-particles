// 星尘织机 Stardust Loom · 页面编排：状态机、指针 / 键盘输入、走带与帧率预算、验收接口 window.__loom
import './styles.css';
import * as THREE from 'three';
import { SHAPES } from './core/palette';
import { DEFAULT_SEED, generateSeeds, generateTargets, type Targets } from './core/shapes';
import { hashSeed, seedHex } from './core/rng';
import { OrbitCamera } from './core/orbit';
import { Timeline, TOUR_MORPH } from './core/timeline';
import { FrameGovernor, TIERS, initialTierIndex, parseCountParam, tierIndexById } from './core/quality';
import { FIELD_HOVER, applyField, approachStrength } from './core/field';
import { morphParticle, type Vec3 } from './core/morph';
import { PROBE_K, Stage } from './render/stage';

const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;

const canvas = $<HTMLCanvasElement>('loom-canvas');
const box = $('stage');
const fatal = $('fatal');
const srStatus = $('sr-status');
const hudShape = $('hud-shape');
const hudPhase = $('hud-phase');
const hudCount = $('hud-count');
const hudFps = $('hud-fps');
const hudTier = $('hud-tier');
const hudSeed = $('hud-seed');
const tourBtn = $<HTMLButtonElement>('btn-tour');
const bloomBtn = $<HTMLButtonElement>('btn-bloom');
const resetBtn = $<HTMLButtonElement>('btn-reset');
const applyBtn = $<HTMLButtonElement>('btn-apply-seed');
const randomBtn = $<HTMLButtonElement>('btn-random-seed');
const seedInput = $<HTMLInputElement>('seed-input');
const tierSelect = $<HTMLSelectElement>('tier-select');
const shapeBtns = [0, 1, 2, 3].map((i) => $<HTMLButtonElement>('btn-shape-' + i));

// ---------------- 启动参数与环境 ----------------
const params = new URLSearchParams(location.search);
const reduceMq = window.matchMedia('(prefers-reduced-motion: reduce)');
let reducedMotion = reduceMq.matches;

let seed = DEFAULT_SEED;
const seedParam = params.get('seed');
if (seedParam) seed = /^[0-9a-fA-F]{1,8}$/.test(seedParam) ? parseInt(seedParam, 16) >>> 0 : hashSeed(seedParam);

let tierIdx = initialTierIndex(window.innerWidth);
const tierParam = params.get('tier');
if (tierParam && tierIndexById(tierParam) >= 0) tierIdx = tierIndexById(tierParam);
let countOverride = parseCountParam(params.get('n'));

let bloomOn = params.get('bloom') !== '0';

let startSlot = 0;
let startAuto = true;
const shapeParam = params.get('shape');
if (shapeParam) {
  let idx = SHAPES.findIndex((s) => s.id === shapeParam);
  if (idx < 0 && /^[0-3]$/.test(shapeParam)) idx = Number(shapeParam);
  if (idx >= 0) {
    startSlot = idx;
    startAuto = false;
  }
}
if (reducedMotion) startAuto = false;

// ---------------- 运行期状态 ----------------
let stage: Stage | null = null;
let timeline: Timeline;
let orbit: OrbitCamera;
let governor: FrameGovernor;
let targets: Targets;
let atomSeeds: Float32Array;
let currentCount = TIERS[tierIdx].count;

let computeMs = 0;
let bootMs = 0;
let firstFrameMs = 0;
let buildMs = 0;
let frames = 0;
let timeSec = 0;
let fpsEma = 1000 / 60;
let hudClock = 0;

let fieldPos: Vec3 = [0, 0, 0];
let fieldCur = 0;
let fieldTarget = 0;

let loopOn = false;
let rafId = 0;
let lastFrame = 0;
let pendingRender = false;
let pointerId = -1;
let dragX = 0;
let dragY = 0;

// 复用的数学对象
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const planeNormal = new THREE.Vector3();
const origin = new THREE.Vector3(0, 0, 0);
const hitPoint = new THREE.Vector3();
const casterPlane = new THREE.Plane();

function sample() {
  return timeline.sample();
}

function announce(msg: string): void {
  srStatus.textContent = msg;
}

// ---------------- HUD 与无障碍同步 ----------------
function syncUi(): void {
  const s = sample();
  const idx = s.index;
  shapeBtns.forEach((b, i) => b.setAttribute('aria-pressed', i === idx ? 'true' : 'false'));
  tourBtn.setAttribute('aria-pressed', timeline.auto ? 'true' : 'false');
  tourBtn.textContent = reducedMotion ? '⟳ 自动巡演：关（降级）' : timeline.auto ? '⟳ 自动巡演：开' : '⟳ 自动巡演：关';
  tourBtn.disabled = reducedMotion;
  bloomBtn.setAttribute('aria-pressed', bloomOn ? 'true' : 'false');
  bloomBtn.textContent = bloomOn ? '✦ 泛光：开' : '✧ 泛光：关';
  hudShape.textContent = SHAPES[idx].name;
  hudSeed.textContent = seedHex(seed);
  hudCount.textContent = currentCount.toLocaleString('en-US');
  hudTier.textContent = `${TIERS[tierIdx].name} · ${currentCount.toLocaleString('en-US')}`;
  // 输入框正在编辑时不回写，避免 160 ms 节拍把用户正在输入的种子冲掉（失焦后再同步）
  if (document.activeElement !== seedInput) seedInput.value = seedHex(seed);
  tierSelect.value = TIERS[tierIdx].id;
  const root = document.documentElement;
  root.dataset.shape = SHAPES[idx].id;
  root.dataset.reducedMotion = reducedMotion ? '1' : '0';
  root.dataset.bloom = bloomOn ? '1' : '0';
  const phaseTxt = timeline.auto ? '自动巡演中' : s.phase === 'morph' ? '形变中' : '已定格';
  canvas.setAttribute(
    'aria-label',
    `粒子舞台：${currentCount.toLocaleString('en-US')} 个粒子的${SHAPES[idx].name}形态，${phaseTxt}，轨道偏航 ${orbit.getState().yaw.toFixed(2)} 弧度`
  );
}

function updateDynamic(): void {
  const s = sample();
  if (s.phase === 'hold') {
    hudPhase.textContent = timeline.auto ? `巡演 · 停留 ${timeline.elapsedInSlot.toFixed(1)} s` : `定格 · ${SHAPES[s.index].name}`;
  } else {
    hudPhase.textContent = `${SHAPES[s.from].name}→${SHAPES[s.to].name} ${Math.round(s.progress * 100)}%`;
  }
  hudFps.textContent = reducedMotion ? '静态渲染' : `${Math.round(1000 / Math.max(0.01, fpsEma))} fps`;
  hudCount.textContent = currentCount.toLocaleString('en-US');
}

// ---------------- 渲染 ----------------
/** 把当前状态（相机 / 形变 / 力场 / 时间）写进着色器 uniform；不触发绘制。 */
function pushUniforms(): void {
  if (!stage) return;
  const s = sample();
  stage.placeCamera(orbit.eye());
  stage.setMorph(s.from, s.to, s.progress);
  stage.setField(fieldPos[0], fieldPos[1], fieldPos[2], fieldCur);
  stage.setTime(reducedMotion ? 0 : timeSec, !reducedMotion);
}

function applyVisual(): void {
  if (!stage) return;
  pushUniforms();
  stage.render();
  frames++;
}

/** 状态变更后立即出图：正常模式同步补一帧，降级模式合并到微任务单帧。 */
function kick(): void {
  if (reducedMotion) invalidate();
  else applyVisual();
}

/** 降级模式（reduced-motion）下不常驻 rAF：任何状态变化合并成一次微任务里的单帧渲染。 */
function invalidate(): void {
  if (!reducedMotion) return;
  if (pendingRender) return;
  pendingRender = true;
  queueMicrotask(() => {
    pendingRender = false;
    applyVisual();
    updateDynamic();
  });
}

function resize(): void {
  if (!stage) return;
  const r = box.getBoundingClientRect();
  const w = Math.max(200, Math.round(r.width));
  const h = Math.max(160, Math.round(r.height));
  const dpr = Math.min(window.devicePixelRatio || 1, TIERS[tierIdx].dprCap);
  stage.setSize(w, h, dpr);
  applyVisual();
}

function rebuild(n: number): void {
  const t0 = performance.now();
  currentCount = n;
  targets = generateTargets(n, seed);
  atomSeeds = generateSeeds(n, seed);
  buildMs = Math.round((performance.now() - t0) * 10) / 10;
  stage?.setTargets(targets, atomSeeds, n);
}

// ---------------- 帧循环（正常模式） ----------------
function startLoop(): void {
  if (loopOn || reducedMotion || !stage) return;
  loopOn = true;
  lastFrame = performance.now();
  rafId = requestAnimationFrame(frame);
}

function stopLoop(): void {
  loopOn = false;
  cancelAnimationFrame(rafId);
}

function frame(now: number): void {
  if (!loopOn) return;
  rafId = requestAnimationFrame(frame);
  const dtMs = Math.min(100, Math.max(0, now - lastFrame));
  lastFrame = now;
  step(dtMs);
}

function step(dtMs: number): void {
  const dt = dtMs / 1000;
  timeline.advance(dt);
  timeSec += dt;
  const autoRotate = timeline.auto && !orbit.dragging && !reducedMotion;
  orbit.update(dt, autoRotate);
  fieldCur = approachStrength(fieldCur, fieldTarget, dt, 7);
  if (fieldTarget === 0 && fieldCur < 0.002) fieldCur = 0;
  applyVisual();
  fpsEma += (dtMs - fpsEma) * 0.08;
  if (!countOverride && !timeline.paused && !reducedMotion) {
    const act = governor.step(dtMs);
    if (act !== 0 && governor.tier !== tierIdx) applyTier(governor.tier, 'auto', act);
  }
  hudClock += dtMs;
  if (hudClock >= 160) {
    hudClock = 0;
    updateDynamic();
    syncUi();
  }
}

function applyTier(idx: number, reason: 'auto' | 'manual', dir: -1 | 1 = -1): void {
  const t = Math.max(0, Math.min(TIERS.length - 1, idx));
  tierIdx = t;
  countOverride = null;
  governor.setTier(t);
  rebuild(TIERS[t].count);
  syncUi();
  updateDynamic();
  resize();
  const nTxt = TIERS[t].count.toLocaleString('en-US');
  announce(
    reason === 'manual'
      ? `画质已切换为${TIERS[t].name}档，${nTxt} 粒子`
      : dir > 0
        ? `帧率余量充足，画质已自动升为${TIERS[t].name}档（${nTxt} 粒子）`
        : `帧率低于预算，画质已自动降为${TIERS[t].name}档（${nTxt} 粒子）`
  );
}

// ---------------- 交互动作 ----------------
function selectShape(i: number): void {
  const k = ((Math.floor(i) % SHAPES.length) + SHAPES.length) % SHAPES.length;
  timeline.setShape(k);
  if (reducedMotion) timeline.advance(TOUR_MORPH * 4); // 降级：不做过程动画，直接到终态
  syncUi();
  updateDynamic();
  announce(`已切换到${SHAPES[k].name}形态`);
  kick();
}

function toggleTour(): void {
  if (reducedMotion) return;
  const on = !timeline.auto;
  timeline.setAuto(on);
  syncUi();
  updateDynamic();
  const cur = SHAPES[sample().index].name;
  announce(on ? `自动巡演已开启，从${cur}继续` : `自动巡演已关闭，停在${cur}`);
}

function toggleBloom(): void {
  bloomOn = !bloomOn;
  stage?.setBloom(bloomOn);
  syncUi();
  updateDynamic();
  announce(bloomOn ? '泛光后处理已开启' : '泛光后处理已关闭');
  kick();
}

function resetCamera(): void {
  orbit.reset();
  if (reducedMotion) orbit.snap();
  kick();
  announce('视角已复位到默认机位');
}

function setSeed(next: number): void {
  const ns = next >>> 0;
  if (ns === seed) {
    seedInput.value = seedHex(seed);
    announce(`种子未变（${seedHex(seed)}），粒子未重建`);
    return;
  }
  seed = ns;
  rebuild(currentCount);
  const url = new URL(location.href);
  url.searchParams.set('seed', seedHex(seed));
  history.replaceState(null, '', url);
  syncUi();
  updateDynamic();
  announce(`种子已设为 ${seedHex(seed)}，${currentCount.toLocaleString('en-US')} 个粒子已重建（${buildMs} ms）`);
  kick();
}

function applySeedFromInput(): void {
  const raw = seedInput.value.trim();
  if (!raw) {
    announce('种子为空，未更改');
    return;
  }
  const parsed = /^[0-9a-fA-F]{1,8}$/.test(raw) ? parseInt(raw, 16) >>> 0 : hashSeed(raw);
  setSeed(parsed);
}

function randomizeSeed(): void {
  let next = (Math.floor(Math.random() * 0xffffffff) ^ (Date.now() & 0xffffffff)) >>> 0;
  if (next === seed) next = (next + 1) >>> 0;
  setSeed(next);
}

// ---------------- 指针：力场 / 轨道 / 缩放 ----------------
function updateFieldFromEvent(e: PointerEvent): void {
  if (!stage) return;
  const rect = canvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;
  ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -(((e.clientY - rect.top) / rect.height) * 2 - 1));
  raycaster.setFromCamera(ndc, stage.camera);
  stage.camera.getWorldDirection(planeNormal);
  casterPlane.setFromNormalAndCoplanarPoint(planeNormal, origin);
  const hit = raycaster.ray.intersectPlane(casterPlane, hitPoint);
  if (hit) {
    fieldPos[0] = hit.x;
    fieldPos[1] = hit.y;
    fieldPos[2] = hit.z;
  }
}

function onPointerDown(e: PointerEvent): void {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  orbit.dragging = true;
  pointerId = e.pointerId;
  dragX = e.clientX;
  dragY = e.clientY;
  try {
    canvas.setPointerCapture(e.pointerId);
  } catch {
    /* 合成事件可能没有可捕获指针 */
  }
  canvas.classList.add('grabbing');
  fieldTarget = 0;
  if (reducedMotion) {
    fieldCur = 0;
    invalidate();
  }
}

function onPointerMove(e: PointerEvent): void {
  if (orbit.dragging && e.pointerId === pointerId) {
    const dx = e.clientX - dragX;
    const dy = e.clientY - dragY;
    dragX = e.clientX;
    dragY = e.clientY;
    orbit.drag(dx, dy);
    if (reducedMotion) {
      orbit.snap();
      invalidate();
    }
    return;
  }
  if (e.pointerType === 'mouse' && stage) {
    updateFieldFromEvent(e);
    fieldTarget = FIELD_HOVER;
    if (reducedMotion) {
      fieldCur = FIELD_HOVER;
      invalidate();
    }
  }
}

function onPointerUp(e: PointerEvent): void {
  if (!orbit.dragging || e.pointerId !== pointerId) return;
  orbit.dragging = false;
  pointerId = -1;
  try {
    canvas.releasePointerCapture(e.pointerId);
  } catch {
    /* 忽略 */
  }
  canvas.classList.remove('grabbing');
  if (e.pointerType === 'mouse') {
    updateFieldFromEvent(e);
    fieldTarget = FIELD_HOVER;
    if (reducedMotion) {
      fieldCur = FIELD_HOVER;
      invalidate();
    }
  } else {
    fieldTarget = 0;
    if (reducedMotion) {
      fieldCur = 0;
      invalidate();
    }
  }
}

function onPointerLeave(e: PointerEvent): void {
  if (e.pointerType === 'mouse' && !orbit.dragging) {
    fieldTarget = 0;
    if (reducedMotion) {
      fieldCur = 0;
      invalidate();
    }
  }
}

function onWheel(e: WheelEvent): void {
  e.preventDefault();
  orbit.zoom(e.deltaY);
  if (reducedMotion) {
    orbit.snap();
    invalidate();
  }
}

// ---------------- 键盘 ----------------
function onKeyDown(e: KeyboardEvent): void {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const t = e.target as HTMLElement | null;
  const tag = t ? t.tagName : '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable)) return;
  if (e.key === ' ') {
    if (tag === 'BUTTON') return; // 交给原生 click，避免双触发
    e.preventDefault();
    toggleTour();
    return;
  }
  if (e.key >= '1' && e.key <= '4') {
    e.preventDefault();
    selectShape(Number(e.key) - 1);
    return;
  }
  const k = e.key.toLowerCase();
  if (k === 'r') {
    e.preventDefault();
    resetCamera();
  } else if (k === 'b') {
    e.preventDefault();
    toggleBloom();
  }
}

// ---------------- reduced-motion 切换 ----------------
function onReduceChange(e: MediaQueryListEvent): void {
  reducedMotion = e.matches;
  if (reducedMotion) {
    stopLoop();
    if (timeline.auto) timeline.setAuto(false);
    fieldCur = 0;
    fieldTarget = 0;
    orbit.dragging = false;
    canvas.classList.remove('grabbing');
  } else {
    startLoop();
  }
  syncUi();
  updateDynamic();
  applyVisual();
  announce(reducedMotion ? '已按系统设置切换为减少动态效果：停止自动巡演与逐帧动画' : '已恢复完整动效');
}

// ---------------- 验收 / 调试接口 ----------------
function probeMorphAt(i: number, from: number, to: number, progress: number): Vec3 {
  const a = targets.pos[from];
  const b = targets.pos[to];
  const idx = Math.max(0, Math.min(currentCount - 1, Math.floor(i)));
  return morphParticle(
    a[idx * 3],
    a[idx * 3 + 1],
    a[idx * 3 + 2],
    b[idx * 3],
    b[idx * 3 + 1],
    b[idx * 3 + 2],
    atomSeeds[idx * 4],
    atomSeeds[idx * 4 + 1],
    progress
  );
}

const fpBuf = new Float32Array(1);
const fpBits = new Uint32Array(fpBuf.buffer);
function fingerprint(): string {
  let h = 0x811c9dc5;
  const mix = (v: number): void => {
    fpBuf[0] = v;
    h ^= fpBits[0];
    h = Math.imul(h, 0x01000193) >>> 0;
  };
  mix(seed);
  mix(currentCount);
  for (let s = 0; s < 4; s++) {
    const p = targets.pos[s];
    const c = targets.col[s];
    for (let i = 0; i < 64 * 3; i++) {
      mix(p[i]);
      mix(c[i]);
    }
  }
  for (let i = 0; i < 64 * 4; i++) mix(atomSeeds[i]);
  return (h >>> 0).toString(16).padStart(8, '0').toUpperCase();
}

function stateSnapshot(): Record<string, unknown> {
  const s = sample();
  return {
    ready: document.documentElement.dataset.ready === '1',
    webgl: !!stage,
    gpu: stage ? stage.gpu : '',
    seed,
    seedHex: seedHex(seed),
    count: currentCount,
    tier: TIERS[tierIdx].id,
    tierName: TIERS[tierIdx].name,
    shape: SHAPES[s.index].id,
    shapeIndex: s.index,
    from: s.from,
    to: s.to,
    progress: s.progress,
    phase: s.phase,
    autoTour: timeline.auto,
    paused: timeline.paused,
    reducedMotion,
    bloom: bloomOn,
    orbit: orbit.getState(),
    field: { strength: fieldCur, target: fieldTarget, x: fieldPos[0], y: fieldPos[1], z: fieldPos[2], active: fieldCur > 0.01 },
    fps: reducedMotion ? 0 : Math.round(1000 / Math.max(0.01, fpsEma)),
    frameMs: Math.round(fpsEma * 100) / 100,
    frames,
    rafActive: loopOn,
    dpr: stage ? stage.dpr : 0,
    width: stage ? stage.width : 0,
    height: stage ? stage.height : 0,
    canvasWidth: canvas.width,
    canvasHeight: canvas.height,
    stats: { computeMs, bootMs, firstFrameMs, buildMs },
  };
}

function exposeApi(): void {
  const api = {
    version: '1.0',
    topicId: 'StardustLoom-Particles3D-v1',
    defaultSeed: DEFAULT_SEED,
    shapes: SHAPES.map((x) => x.id),
    probeCount: PROBE_K,
    state: stateSnapshot,
    setShape: (i: number) => selectShape(i),
    setAutoTour: (on: boolean) => {
      if (on !== timeline.auto) toggleTour();
      return timeline.auto;
    },
    setPaused: (on: boolean) => {
      timeline.paused = on;
      return timeline.paused;
    },
    freeze: (from: number, to: number, p: number) => {
      timeline.freeze(from, to, p);
      syncUi();
      updateDynamic();
      kick();
    },
    release: () => {
      timeline.release();
      syncUi();
    },
    setField: (x: number, y: number, z: number, strength: number) => {
      fieldPos = [x, y, z];
      fieldCur = Math.max(0, Math.min(1, strength));
      fieldTarget = fieldCur;
      kick();
    },
    clearField: () => {
      fieldCur = 0;
      fieldTarget = 0;
      kick();
    },
    setBloom: (on: boolean) => {
      if (on !== bloomOn) toggleBloom();
      return bloomOn;
    },
    setTier: (id: string) => {
      const i = tierIndexById(id);
      if (i >= 0) applyTier(i, 'manual');
      return TIERS[tierIdx].id;
    },
    setSeed: (v: number | string) => {
      const n = typeof v === 'number' ? v >>> 0 : /^[0-9a-fA-F]{1,8}$/.test(v) ? parseInt(v, 16) >>> 0 : hashSeed(v);
      setSeed(n);
      return seed;
    },
    orbit: {
      get: () => orbit.getState(),
      set: (v: { yaw?: number; pitch?: number; dist?: number }) => {
        orbit.set(v);
        if (reducedMotion) {
          orbit.snap();
          invalidate();
        }
      },
      reset: () => resetCamera(),
    },
    probeMorph: (i: number, from: number, to: number, progress: number) => probeMorphAt(i, from, to, progress),
    probeField: (i: number, from: number, to: number, progress: number, fx: number, fy: number, fz: number, strength: number) =>
      applyField(probeMorphAt(i, from, to, progress), fx, fy, fz, strength),
    gpuProbe: () => {
      if (!stage) return null;
      pushUniforms(); // 保证探针反映调用瞬间的状态（不依赖下一帧 rAF 是否已跑）
      return stage.gpuProbe();
    },
    target: (i: number, shape: number) => [targets.pos[shape][i * 3], targets.pos[shape][i * 3 + 1], targets.pos[shape][i * 3 + 2]],
    color: (i: number, shape: number) => [targets.col[shape][i * 3], targets.col[shape][i * 3 + 1], targets.col[shape][i * 3 + 2]],
    fingerprint,
    stats: () => ({ computeMs, bootMs, firstFrameMs, buildMs, frames, targetsBytes: currentCount * 4 * 6 * 4 }),
    info: () => (stage ? stage.info() : null),
  };
  (window as unknown as { __loom: typeof api }).__loom = api;
}

// ---------------- 事件绑定与启动 ----------------
function bindEvents(): void {
  shapeBtns.forEach((b, i) => b.addEventListener('click', () => selectShape(i)));
  tourBtn.addEventListener('click', toggleTour);
  bloomBtn.addEventListener('click', toggleBloom);
  resetBtn.addEventListener('click', resetCamera);
  applyBtn.addEventListener('click', applySeedFromInput);
  randomBtn.addEventListener('click', randomizeSeed);
  seedInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      applySeedFromInput();
    }
  });
  tierSelect.addEventListener('change', () => {
    const i = tierIndexById(tierSelect.value);
    if (i >= 0) applyTier(i, 'manual');
  });
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('pointerleave', onPointerLeave);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('dblclick', resetCamera);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('resize', resize);
  new ResizeObserver(() => resize()).observe(box);
  reduceMq.addEventListener('change', onReduceChange);
}

function boot(): void {
  const t0 = performance.now();
  document.documentElement.dataset.reducedMotion = reducedMotion ? '1' : '0';
  timeline = new Timeline(startSlot, startAuto && !reducedMotion);
  orbit = new OrbitCamera();
  governor = new FrameGovernor(tierIdx);

  currentCount = countOverride ?? TIERS[tierIdx].count;
  targets = generateTargets(currentCount, seed);
  atomSeeds = generateSeeds(currentCount, seed);
  computeMs = Math.round((performance.now() - t0) * 10) / 10;

  try {
    stage = new Stage(canvas, targets, atomSeeds, currentCount);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    fatal.hidden = false;
    fatal.textContent = `当前环境无法创建 WebGL2 渲染上下文（${msg}）。请使用支持 WebGL2 的桌面或移动浏览器打开。`;
    document.documentElement.dataset.ready = 'nogpu';
    return;
  }
  stage.setBloom(bloomOn);
  bindEvents();
  syncUi();
  updateDynamic();
  resize();
  applyVisual();
  firstFrameMs = Math.round((performance.now() - t0) * 10) / 10;
  if (!reducedMotion) startLoop();
  document.documentElement.dataset.ready = '1';
  bootMs = Math.round((performance.now() - t0) * 10) / 10;
  exposeApi();
  announce(
    reducedMotion
      ? `已按减少动态效果加载：${currentCount.toLocaleString('en-US')} 个粒子，${SHAPES[sample().index].name}形态，静态渲染`
      : `星尘织机已就绪：${currentCount.toLocaleString('en-US')} 个粒子，自动巡演从${SHAPES[sample().index].name}开始`
  );
}

boot();
