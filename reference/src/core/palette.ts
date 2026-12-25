// 色彩工具 + 形态元数据（与 inputs/design-tokens.json 的 palettes 保持一致）。
export type RGB = [number, number, number];

export function hexToRgb(hex: string): RGB {
  const h = hex.replace('#', '');
  const n = parseInt(h, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export function rgbToHex(rgb: RGB): string {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255))).toString(16).padStart(2, '0');
  return `#${c(rgb[0])}${c(rgb[1])}${c(rgb[2])}`;
}

export function mixRgb(a: RGB, b: RGB, t: number): RGB {
  const k = t < 0 ? 0 : t > 1 ? 1 : t;
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
}

/** 多段色带：stops = [[t, '#rrggbb'], …]（t 升序），返回该 t 处的 RGB（0..1）。 */
export function rampColor(stops: ReadonlyArray<readonly [number, string]>, t: number): RGB {
  const x = t <= stops[0][0] ? stops[0][0] : t >= stops[stops.length - 1][0] ? stops[stops.length - 1][0] : t;
  for (let i = 1; i < stops.length; i++) {
    const [t1, h1] = stops[i];
    if (x <= t1) {
      const [t0, h0] = stops[i - 1];
      const k = t1 === t0 ? 0 : (x - t0) / (t1 - t0);
      return mixRgb(hexToRgb(h0), hexToRgb(h1), k);
    }
  }
  return hexToRgb(stops[stops.length - 1][1]);
}

export interface ShapeMeta {
  id: 'nebula' | 'galaxy' | 'butterfly' | 'ripple';
  index: number;
  name: string;
  en: string;
  glyph: string;
  accent: string;
  desc: string;
}

export const SHAPES: ReadonlyArray<ShapeMeta> = [
  { id: 'nebula', index: 0, name: '星云', en: 'Nebula', glyph: '✷', accent: '#8b7bff', desc: '四团发光星云，紫青渐变' },
  { id: 'galaxy', index: 1, name: '螺旋星系', en: 'Spiral Galaxy', glyph: '🌀', accent: '#ffc46b', desc: '三条对数旋臂 + 金色核球' },
  { id: 'butterfly', index: 2, name: '蝶翼', en: 'Butterfly', glyph: '🦋', accent: '#ff7aa8', desc: '左右镜像的前后翅 + 触角' },
  { id: 'ripple', index: 3, name: '涟漪', en: 'Ripple', glyph: '◎', accent: '#38d9f5', desc: '阻尼环形水波，波峰泛白' },
];

export const SHAPE_IDS = SHAPES.map((s) => s.id);

/** 色带上界：shape -> stops（供单测与契约核对）。 */
export const PALETTES: Record<string, ReadonlyArray<readonly [number, string]>> = {
  nebula: [
    [0, '#22d3ee'],
    [0.45, '#6d7cff'],
    [1, '#b06bff'],
  ],
  galaxy: [
    [0, '#ffe7b0'],
    [0.22, '#ffbe63'],
    [0.55, '#67c8ff'],
    [1, '#9a7dff'],
  ],
  butterflyFore: [
    [0, '#ffb347'],
    [0.55, '#ff7a59'],
    [1, '#ff3d7f'],
  ],
  butterflyHind: [
    [0, '#8b5cf6'],
    [0.55, '#5b8cff'],
    [1, '#2dd4bf'],
  ],
  ripple: [
    [0, '#1e3a8a'],
    [0.5, '#38bdf8'],
    [1, '#e8fbff'],
  ],
};
