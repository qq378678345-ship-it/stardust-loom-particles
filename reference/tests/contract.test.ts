// contract.test.ts —— 静态契约：设计令牌 ↔ styles.css、对比度实算、控件三态、index.html 结构、
// 依赖与许可边界、GLSL 常数注入与 TS 常量同源（不启动浏览器，全部读源码文本核对）
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REF = resolve(HERE, '..');
const ROOT = resolve(REF, '..');
const read = (p: string): string => readFileSync(p, 'utf8');
const CSS = read(resolve(REF, 'src/styles.css'));
const HTML = read(resolve(REF, 'index.html'));
const MAIN = read(resolve(REF, 'src/main.ts'));
const STAGE = read(resolve(REF, 'src/render/stage.ts'));
const PKG = JSON.parse(read(resolve(REF, 'package.json')));
const TOKENS = JSON.parse(read(resolve(ROOT, 'inputs/design-tokens.json')));

// ---------- WCAG 相对亮度 ----------
const lin = (v: number): number => {
  const s = v / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
};
const lum = (hex: string): number => {
  const n = parseInt(hex.slice(1), 16);
  return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
};
const contrast = (a: string, b: string): number => {
  const la = lum(a);
  const lb = lum(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
};

describe('设计令牌（Loom Nocturne，18 色）', () => {
  it('恰好 18 个颜色令牌，全部为 6 位小写 HEX', () => {
    const colors = Object.values(TOKENS.colors) as string[];
    expect(colors).toHaveLength(18);
    for (const c of colors) expect(c).toMatch(/^#[0-9a-f]{6}$/);
    expect(new Set(colors).size).toBe(18);
  });

  it('每个颜色令牌都以字面量出现在 styles.css 的 :root 变量声明中（--var 映射一致）', () => {
    expect(Object.keys(TOKENS.cssVars)).toHaveLength(18);
    for (const [cssVar, key] of Object.entries(TOKENS.cssVars) as [string, string][]) {
      const hex = TOKENS.colors[key];
      expect(hex, `token ${key}`).toBeTruthy();
      const re = new RegExp(`${cssVar.replace('-', '\\-')}:\\s*${hex};`);
      expect(CSS, `${cssVar} → ${hex}`).toMatch(re);
    }
  });

  it('25 组对比度实算与 design-tokens.json 记录一致（容差 0.01），全部通过各自下限', () => {
    expect(TOKENS.contrast).toHaveLength(25);
    let lowest = Infinity;
    for (const g of TOKENS.contrast) {
      const r = contrast(g.fg, g.bg);
      expect(Math.abs(r - g.ratio)).toBeLessThan(0.01);
      expect(g.ratio).toBeGreaterThanOrEqual(g.min);
      expect(g.pass).toBe(true);
      if (g.min >= 3) lowest = Math.min(lowest, r);
    }
    expect(lowest).toBeGreaterThanOrEqual(4.5);
    expect(TOKENS.contrastSummary.groups).toBe(25);
    expect(TOKENS.contrastSummary.passed).toBe(25);
    const text = TOKENS.contrast.filter((g: { kind: string }) => g.kind === 'text');
    expect(text.every((g: { ratio: number }) => g.ratio >= 4.5)).toBe(true);
    expect(text.length).toBeGreaterThanOrEqual(10);
  });

  it('记录的摘要（最低文本组 / 最低非文本组）可由实算复现', () => {
    const texts = TOKENS.contrast.filter((g: { kind: string }) => g.kind === 'text');
    const uis = TOKENS.contrast.filter((g: { kind: string; min: number }) => g.kind === 'ui' && g.min >= 3);
    const lowText = texts.reduce((a: { ratio: number }, b: { ratio: number }) => (b.ratio < a.ratio ? b : a));
    const lowUi = uis.reduce((a: { ratio: number }, b: { ratio: number }) => (b.ratio < a.ratio ? b : a));
    expect(TOKENS.contrastSummary.lowestText.pair).toBe(lowText.pair);
    expect(TOKENS.contrastSummary.lowestText.ratio).toBe(lowText.ratio);
    expect(TOKENS.contrastSummary.lowestUi.pair).toBe(lowUi.pair);
    expect(TOKENS.contrastSummary.lowestUi.ratio).toBe(lowUi.ratio);
  });
});

describe('styles.css 控件三态与无障碍规则', () => {
  it('焦点环：:focus-visible 3px solid var(--focus)，按钮 outline-offset 2px', () => {
    expect(CSS).toMatch(/\.btn:focus-visible\s*\{\s*outline:\s*3px solid var\(--focus\);\s*outline-offset:\s*2px;\s*\}/);
    expect(CSS).toMatch(/#loom-canvas:focus-visible\s*\{[^}]*outline:\s*3px solid var\(--focus\)/);
    expect(CSS).toMatch(/input\[type='text'\]:focus-visible,\s*select:focus-visible\s*\{[^}]*outline:\s*3px solid var\(--focus\);\s*outline-offset:\s*2px;/);
  });

  it('禁用态：opacity .42 与 cursor: not-allowed', () => {
    expect(CSS).toMatch(/\.btn:disabled\s*\{\s*opacity:\s*0\.42;\s*cursor:\s*not-allowed;\s*\}/);
  });

  it('悬停态：背景 var(--btn-hover)、边框 var(--accent)，且只在未禁用时生效', () => {
    expect(CSS).toMatch(/\.btn:hover:not\(:disabled\)\s*\{\s*background:\s*var\(--btn-hover\);\s*border-color:\s*var\(--accent\);\s*\}/);
  });

  it('按下态：胶囊 aria-pressed=true 用 accent 填充与 accent-ink 文字；非胶囊按下态用 cyan', () => {
    expect(CSS).toMatch(/\.btn\.chip\[aria-pressed='true'\]\s*\{[^}]*background:\s*var\(--accent\);[^}]*color:\s*var\(--accent-ink\);/);
    expect(CSS).toMatch(/\.btn\[aria-pressed='true'\]:not\(\.chip\)\s*\{\s*border-color:\s*var\(--cyan\);\s*color:\s*var\(--cyan\);\s*\}/);
  });

  it('触控尺寸：.btn 与输入 ≥ 44 px；胶囊桌面 40 px、≤700 px 44 px', () => {
    expect(CSS).toMatch(/\.btn\s*\{[^}]*min-height:\s*44px;[^}]*min-width:\s*44px;/);
    expect(CSS).toMatch(/input\[type='text'\], select\s*\{[^}]*min-height:\s*44px;/);
    expect(CSS).toMatch(/\.btn\.chip\s*\{[^}]*min-height:\s*40px;/);
    expect(CSS).toMatch(/\.btn\.chip\s*\{\s*width:\s*100%;\s*min-height:\s*44px;\s*\}/);
  });

  it('画布 touch-action: none 与 cursor: grab / grabbing；skip-link 聚焦时 top: 12px', () => {
    expect(CSS).toMatch(/#loom-canvas\s*\{[^}]*touch-action:\s*none;[^}]*cursor:\s*grab;/);
    expect(CSS).toMatch(/#loom-canvas\.grabbing\s*\{\s*cursor:\s*grabbing;\s*\}/);
    expect(CSS).toMatch(/\.skip-link\s*\{[^}]*top:\s*-60px;/);
    expect(CSS).toMatch(/\.skip-link:focus\s*\{\s*top:\s*12px;\s*\}/);
  });

  it('prefers-reduced-motion：过渡 / 动画时长置 0 s', () => {
    expect(CSS).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*\*,\s*\*::before,\s*\*::after\s*\{[^}]*transition-duration:\s*0s !important;[^}]*animation-duration:\s*0s !important;/);
  });

  it('断点：≤1080 px HUD 3 列 / 控件 2 列；≤700 px HUD 2 列 / 舞台 4:5 / 控件单列', () => {
    const m1080 = CSS.indexOf('@media (max-width: 1080px)');
    const m700 = CSS.indexOf('@media (max-width: 700px)');
    expect(m1080).toBeGreaterThan(0);
    expect(m700).toBeGreaterThan(m1080);
    const b1080 = CSS.slice(m1080, m700);
    const b700 = CSS.slice(m700);
    expect(b1080).toContain('.hud { grid-template-columns: repeat(3, minmax(0, 1fr)); }');
    expect(b1080).toContain('.controls { grid-template-columns: 1fr 1fr; }');
    expect(b1080).toContain('.controls .group.seed { grid-column: 1 / -1; }');
    expect(b700).toContain('.hud { grid-template-columns: repeat(2, minmax(0, 1fr)); }');
    expect(b700).toContain('.stage-box { aspect-ratio: 4 / 5; max-height: 76vh; }');
    expect(b700).toContain('.controls { grid-template-columns: 1fr; }');
    expect(b700).toContain('.hint { display: none; }');
    expect(b700).toContain('grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; width: 100%;');
  });

  it('桌面布局参数与令牌 layout 一致（shell / 舞台 16:9 / HUD 6 列 / 控件 1.32fr 1.42fr 0.72fr）', () => {
    expect(CSS).toContain('width: min(1240px, 100%);');
    expect(CSS).toContain('padding: 18px 20px 28px;');
    expect(CSS).toContain('.hud {\n  display: grid;\n  grid-template-columns: repeat(6, minmax(0, 1fr));');
    expect(CSS).toContain('aspect-ratio: 16 / 9;');
    expect(CSS).toContain('max-height: 70vh;');
    expect(CSS).toContain('grid-template-columns: 1.32fr 1.42fr 0.72fr;');
    expect(TOKENS.layout.shell).toBe('min(1240px, 100%)');
    expect(TOKENS.layout.controlsColumns.desktop).toBe('1.32fr 1.42fr 0.72fr');
  });
});

describe('index.html 结构与标识', () => {
  it('lang=zh-CN · data-ready=0 · charset / viewport / color-scheme / topic-id meta', () => {
    expect(HTML).toMatch(/<html lang="zh-CN" data-ready="0">/);
    expect(HTML).toContain('<meta charset="UTF-8" />');
    expect(HTML).toContain('name="viewport" content="width=device-width, initial-scale=1.0"');
    expect(HTML).toContain('name="color-scheme" content="dark"');
    expect(HTML).toContain(`<meta name="topic-id" content="${TOKENS.topic}" />`);
    expect(HTML).toContain('<title>星尘织机 Stardust Loom');
  });

  it('必需元素 id 全部存在且唯一', () => {
    const ids = [
      'loom-canvas', 'stage', 'fatal', 'sr-status', 'hud-shape', 'hud-phase', 'hud-count', 'hud-fps', 'hud-tier', 'hud-seed',
      'btn-tour', 'btn-bloom', 'btn-reset', 'btn-apply-seed', 'btn-random-seed', 'seed-input', 'tier-select',
      'btn-shape-0', 'btn-shape-1', 'btn-shape-2', 'btn-shape-3', 'h-stage',
    ];
    for (const id of ids) {
      const n = (HTML.match(new RegExp(`(?<![-\\w])id="${id}"`, 'g')) || []).length;
      expect(n, `#${id}`).toBe(1);
    }
  });

  it('可访问性结构：skip-link → #loom-canvas；canvas role=img tabindex=0 带 aria-label；sr-status 为 polite 状态区；fatal 为隐藏 alert', () => {
    expect(HTML).toContain('<a class="skip-link" href="#loom-canvas">');
    expect(HTML).toMatch(/<canvas\s+id="loom-canvas"[^>]*role="img"[^>]*tabindex="0"[^>]*aria-label="粒子舞台：/);
    expect(HTML).toMatch(/<p id="sr-status" class="sr-only" role="status" aria-live="polite" data-testid="sr-status"><\/p>/);
    expect(HTML).toMatch(/<p id="fatal" class="fatal" hidden role="alert"><\/p>/);
    expect(HTML).toMatch(/<h1>星尘织机 <span class="latin">Stardust Loom<\/span><\/h1>/);
  });

  it('形态胶囊与开关按钮的初始 aria-pressed 状态正确', () => {
    expect(HTML).toMatch(/id="btn-shape-0"[^>]*aria-pressed="true"/);
    for (const i of [1, 2, 3]) expect(HTML).toMatch(new RegExp(`id="btn-shape-${i}"[^>]*aria-pressed="false"`));
    expect(HTML).toMatch(/id="btn-tour"[^>]*aria-pressed="true"/);
    expect(HTML).toMatch(/id="btn-bloom"[^>]*aria-pressed="true"/);
    expect(HTML).toMatch(/<option value="low">/);
    expect(HTML).toMatch(/<option value="mid">/);
    expect(HTML).toMatch(/<option value="high" selected>/);
  });

  it('零外链资源：除内联 data: favicon 外不引用任何 http(s) 资源，脚本仅 /src/main.ts', () => {
    expect(HTML).not.toMatch(/(?:src|href)="https?:\/\//);
    expect(HTML).not.toMatch(/<script[^>]+src="http/);
    expect(HTML).not.toMatch(/@import\s+url/);
    expect((HTML.match(/<script/g) || []).length).toBe(1);
    expect(HTML).toContain('<script type="module" src="/src/main.ts"></script>');
    const icon = HTML.match(/<link rel="icon" href="([^"]+)"/);
    expect(icon && icon[1].startsWith('data:image/svg+xml,')).toBe(true);
  });
});

describe('依赖与许可边界', () => {
  it('运行时依赖只有 three（^0.170.0），其余全部是构建 / 测试期 devDependencies', () => {
    expect(Object.keys(PKG.dependencies)).toEqual(['three']);
    expect(PKG.dependencies.three).toBe('^0.170.0');
    expect(Object.keys(PKG.devDependencies).sort()).toEqual(['@playwright/test', '@types/node', '@types/three', 'typescript', 'vite', 'vitest']);
    expect(PKG.license).toBe('Apache-2.0');
    expect(PKG.type).toBe('module');
  });

  it('安装的 three 为 0.170.0 且许可为 MIT（node_modules/three/LICENSE）', () => {
    const ver = JSON.parse(read(resolve(REF, 'node_modules/three/package.json'))).version;
    expect(ver).toBe('0.170.0');
    const lic = read(resolve(REF, 'node_modules/three/LICENSE'));
    expect(lic).toContain('MIT License');
    expect(lic).toContain('Copyright © 2010-2024 three.js authors');
  });

  it('main.ts 的 import 只来自 ./ 相对路径或 three；不含任何 UI 框架', () => {
    const imports = [...MAIN.matchAll(/^import\s.+from\s+'([^']+)';/gm)].map((m) => m[1]);
    expect(imports.length).toBeGreaterThan(6);
    for (const i of imports) expect(i.startsWith('./') || i === 'three' || i.startsWith('./')).toBe(true);
    expect(MAIN).not.toMatch(/from '(react|vue|svelte|angular|jquery|d3|gsap)/i);
    expect(MAIN).not.toMatch(/https?:\/\//);
  });

  it('运行时脚本无网络请求与媒体 API：不出现 fetch / XMLHttpRequest / WebSocket / 动态 import 远程模块', () => {
    for (const f of ['src/main.ts', 'src/render/stage.ts', 'src/core/rng.ts', 'src/core/shapes.ts', 'src/core/morph.ts', 'src/core/field.ts', 'src/core/orbit.ts', 'src/core/timeline.ts', 'src/core/quality.ts', 'src/core/palette.ts']) {
      const s = read(resolve(REF, f));
      expect(s, f).not.toMatch(/\bfetch\s*\(/);
      expect(s, f).not.toMatch(/XMLHttpRequest|WebSocket|EventSource|sendBeacon/);
      expect(s, f).not.toMatch(/new Image\(|AudioContext|createObjectURL/);
    }
  });
});

describe('GLSL 与 TS 常量同源', () => {
  it('LOOM_COMMON 注入的形变 / 力场常数与 core 导出一致（导入模块取实际 GLSL 文本核对）', async () => {
    const glsl = await import('../src/render/stage');
    const block = glsl.LOOM_COMMON;
    const val = (name: string): string => {
      const m = block.match(new RegExp(`const float ${name} = ([0-9.]+);`));
      return m ? m[1] : '';
    };
    expect(val('SPREAD')).toBe('0.45');
    expect(val('ARC')).toBe('1.6');
    expect(val('ROT')).toBe('1.3');
    expect(val('LIFT')).toBe('0.9');
    expect(val('SIGMA')).toBe('2.4');
    expect(val('FPUSH')).toBe('1.6');
    expect(val('FLIFT')).toBe('0.9');
    expect(val('FSWIRL')).toBe('2.2');
    expect(val('PI')).toBe('3.141592653589793');
    // 数值确实由 TS 常量经 f() 注入（模板占位符），不是两处手写的字面量
    expect(STAGE).toContain('const float SPREAD = ${f(MORPH_SPREAD)};');
    expect(STAGE).toContain('const float ARC = ${f(MORPH_ARC)};');
    expect(STAGE).toContain('const float ROT = ${f(MORPH_ROT)};');
    expect(STAGE).toContain('const float LIFT = ${f(MORPH_LIFT)};');
    expect(STAGE).toContain('const float SIGMA = ${f(FIELD_SIGMA)};');
    expect(STAGE).toContain('const float FPUSH = ${f(FIELD_PUSH)};');
    expect(STAGE).toContain('const float FLIFT = ${f(FIELD_LIFT)};');
    expect(STAGE).toContain('const float FSWIRL = ${f(FIELD_SWIRL)};');
    expect(block).toContain('uniform float uFrom;');
    expect(block).toContain('uniform float uTo;');
    expect(block).toContain('uniform float uProgress;');
    expect(block).toContain('uniform vec3 uField;');
    expect(block).toContain('uniform float uFieldS;');
    expect(STAGE).toContain("import { MORPH_ARC, MORPH_LIFT, MORPH_ROT, MORPH_SPREAD } from '../core/morph';");
    expect(STAGE).toContain("import { FIELD_LIFT, FIELD_PUSH, FIELD_SIGMA, FIELD_SWIRL } from '../core/field';");
    // 运行时导出的其它常量
    expect(glsl.PROBE_K).toBe(32);
    expect(glsl.BLOOM).toEqual({ strength: 0.42, radius: 0.42, threshold: 0.55 });
    expect(glsl.POINT_SIZE).toBe(38);
    expect(glsl.CLEAR_COLOR).toBe(0x05060f);
  });

  it('主顶点着色器与探针顶点着色器共用 LOOM_COMMON（loomMorph / loomField / loomEase）', async () => {
    const glsl = await import('../src/render/stage');
    for (const chunk of [glsl.MAIN_VERT, glsl.PROBE_VERT]) {
      expect(chunk).toContain('loomMorph(');
      expect(chunk).toContain('loomField(');
    }
    // 主材质含呼吸抖动项与钳制点径；探针材质不含 uTime / uIdle（保证探针只反映形变 + 力场）
    expect(glsl.MAIN_VERT).toContain('uniform float uTime;');
    expect(glsl.MAIN_VERT).toContain('uniform float uIdle;');
    expect(glsl.MAIN_VERT).toContain('gl_PointSize = clamp(uSize * aSeed.z * uDpr');
    expect(glsl.MAIN_VERT).toContain('loomEase(aSeed)');
    expect(glsl.PROBE_VERT).not.toContain('uIdle');
    expect(glsl.PROBE_VERT).not.toContain('uTime');
    expect(glsl.PROBE_VERT).toContain('aIndex');
    // 片元：点内衰减与丢弃半径
    expect(glsl.MAIN_FRAG).toContain('if (d2 > 0.25) discard;');
    expect(glsl.MAIN_FRAG).toContain('(0.13 + 0.34 * glow) * vFade');
  });

  it('渲染层源码关键设定：后处理链、渲染器选项、相机参数、探针回读', () => {
    for (const k of ['EffectComposer', 'RenderPass', 'UnrealBloomPass', 'OutputPass']) expect(STAGE).toContain(k);
    expect(STAGE).toContain("powerPreference: 'high-performance'");
    expect(STAGE).toContain('preserveDrawingBuffer: true');
    expect(STAGE).toMatch(/new THREE\.PerspectiveCamera\(42,/);
    expect(STAGE).toContain('readRenderTargetPixels');
    expect(STAGE).toContain('FloatType');
  });

  it('渲染层关键常数：BLOOM / POINT_SIZE / CLEAR_COLOR / PROBE_K / 后处理链', () => {
    expect(STAGE).toMatch(/export const PROBE_K = 32;/);
    expect(STAGE).toMatch(/export const BLOOM = \{ strength: 0\.42, radius: 0\.42, threshold: 0\.55 \} as const;/);
    expect(STAGE).toMatch(/export const POINT_SIZE = 38;/);
    expect(STAGE).toMatch(/export const CLEAR_COLOR = 0x05060f;/);
    for (const k of ['EffectComposer', 'RenderPass', 'UnrealBloomPass', 'OutputPass']) expect(STAGE).toContain(k);
    expect(STAGE).toContain("powerPreference: 'high-performance'");
    expect(STAGE).toContain('preserveDrawingBuffer: true');
    expect(STAGE).toMatch(/new THREE\.PerspectiveCamera\(42,/);
  });

  it('main.ts 暴露 window.__loom 且字段与 rules.md §5.6 一致', () => {
    for (const key of ['version', 'topicId', 'defaultSeed', 'shapes', 'probeCount', 'state', 'setShape', 'setAutoTour', 'setPaused', 'freeze', 'release', 'setField', 'clearField', 'setBloom', 'setTier', 'setSeed', 'orbit', 'probeMorph', 'probeField', 'gpuProbe', 'target', 'color', 'fingerprint', 'stats', 'info']) {
      expect(MAIN, `__loom.${key}`).toMatch(new RegExp(`\\b${key}\\b`));
    }
    expect(MAIN).toContain('(window as unknown as { __loom: typeof api }).__loom = api;');
    expect(MAIN).toContain("topicId: 'StardustLoom-Particles3D-v1'");
    expect(MAIN).toContain("defaultSeed: DEFAULT_SEED");
  });
});
