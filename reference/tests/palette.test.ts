// palette.test.ts —— 色彩工具、色带插值与形态元数据（与 inputs/design-tokens.json 对齐）
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PALETTES, SHAPES, SHAPE_IDS, hexToRgb, mixRgb, rampColor, rgbToHex, type RGB } from '../src/core/palette';

const HERE = dirname(fileURLToPath(import.meta.url));
const TOKENS = JSON.parse(readFileSync(resolve(HERE, '../../inputs/design-tokens.json'), 'utf8'));

describe('hexToRgb / rgbToHex', () => {
  it('hexToRgb 逐通道除以 255', () => {
    expect(hexToRgb('#000000')).toEqual([0, 0, 0]);
    expect(hexToRgb('#ffffff')).toEqual([1, 1, 1]);
    const c = hexToRgb('#7c8cff');
    expect(c[0]).toBeCloseTo(124 / 255, 12);
    expect(c[1]).toBeCloseTo(140 / 255, 12);
    expect(c[2]).toBeCloseTo(255 / 255, 12);
  });

  it('无 # 前缀也可解析', () => {
    expect(hexToRgb('7c8cff')).toEqual(hexToRgb('#7c8cff'));
  });

  it('rgbToHex 与 hexToRgb 在 18 个设计令牌上往返一致（小写）', () => {
    for (const hex of Object.values(TOKENS.colors) as string[]) {
      expect(rgbToHex(hexToRgb(hex))).toBe(hex.toLowerCase());
    }
  });

  it('rgbToHex 对越界分量做 0..255 钳制与四舍五入', () => {
    expect(rgbToHex([-0.5, 1.5, 0.5])).toBe('#00ff80');
    expect(rgbToHex([0.999, 0, 0])).toBe('#ff0000');
    expect(rgbToHex([0.5, 0.5, 0.5])).toBe('#808080');
  });
});

describe('mixRgb 与 rampColor', () => {
  it('mixRgb 端点恒等、中点平均、t 越界被钳制', () => {
    const a: RGB = [0, 0.2, 0.8];
    const b: RGB = [1, 0.6, 0];
    expect(mixRgb(a, b, 0)).toEqual(a);
    expect(mixRgb(a, b, 1)).toEqual(b);
    expect(mixRgb(a, b, 0.5)).toEqual([0.5, 0.4, 0.4]);
    expect(mixRgb(a, b, -3)).toEqual(a);
    expect(mixRgb(a, b, 9)).toEqual(b);
  });

  it('rampColor 在各 stop 处等于锚点色，在区间内线性插值，越界取端点色', () => {
    const stops: ReadonlyArray<readonly [number, string]> = [
      [0, '#000000'],
      [0.5, '#808080'],
      [1, '#ffffff'],
    ];
    expect(rgbToHex(rampColor(stops, 0))).toBe('#000000');
    expect(rgbToHex(rampColor(stops, 0.5))).toBe('#808080');
    expect(rgbToHex(rampColor(stops, 1))).toBe('#ffffff');
    expect(rgbToHex(rampColor(stops, -1))).toBe('#000000');
    expect(rgbToHex(rampColor(stops, 2))).toBe('#ffffff');
    expect(rampColor(stops, 0.25)[0]).toBeCloseTo(128 / 255 / 2, 12);
    expect(rampColor(stops, 0.75)[0]).toBeCloseTo((128 / 255 + 1) / 2, 12);
  });

  it('rampColor 支持非等距多段（nebula: 0 / 0.45 / 1）', () => {
    const r = rampColor(PALETTES.nebula, 0.45);
    expect(rgbToHex(r)).toBe('#6d7cff');
    const mid = rampColor(PALETTES.nebula, 0.225);
    const expectMid = mixRgb(hexToRgb('#22d3ee'), hexToRgb('#6d7cff'), 0.5);
    for (let k = 0; k < 3; k++) expect(mid[k]).toBeCloseTo(expectMid[k], 12);
  });

  it('重复 t 不产生 NaN（t1 === t0 的退化段在 x ≤ t1 时 k 取 0，取到该段起点色）', () => {
    const dup: ReadonlyArray<readonly [number, string]> = [
      [0, '#112233'],
      [0.5, '#112233'],
      [0.5, '#ff0000'],
      [1, '#ffffff'],
    ];
    const c = rampColor(dup, 0.5);
    expect(c.every((v) => Number.isFinite(v))).toBe(true);
    expect(rgbToHex(c)).toBe('#112233');
    expect(rgbToHex(rampColor(dup, 0.25))).toBe('#112233');
    expect(rgbToHex(rampColor(dup, 0.75))).toBe('#ff8080');
  });
});

describe('SHAPES / PALETTES 与设计令牌一致', () => {
  it('四形态的顺序、id、中文名、字形与语义色', () => {
    expect(SHAPE_IDS).toEqual(['nebula', 'galaxy', 'butterfly', 'ripple']);
    expect(SHAPES.map((s) => s.index)).toEqual([0, 1, 2, 3]);
    expect(SHAPES.map((s) => s.name)).toEqual(['星云', '螺旋星系', '蝶翼', '涟漪']);
    expect(SHAPES.map((s) => s.glyph)).toEqual(['✷', '🌀', '🦋', '◎']);
    expect(SHAPES.map((s) => s.en)).toEqual(['Nebula', 'Spiral Galaxy', 'Butterfly', 'Ripple']);
    for (const s of SHAPES) {
      expect(s.accent).toBe(TOKENS.particle.shapeAccent[s.id]);
      expect(s.desc.length).toBeGreaterThan(4);
    }
  });

  it('PALETTES 与 design-tokens.json 的 palettes 完全一致，stop 的 t 严格升序且在 [0,1]', () => {
    expect(Object.keys(PALETTES).sort()).toEqual(Object.keys(TOKENS.particle.palettes).sort());
    for (const [name, stops] of Object.entries(PALETTES)) {
      const ref = TOKENS.particle.palettes[name] as [number, string][];
      expect(stops.map((s) => [s[0], s[1]])).toEqual(ref);
      for (let i = 0; i < stops.length; i++) {
        expect(stops[i][1]).toMatch(/^#[0-9a-f]{6}$/);
        if (i > 0) expect(stops[i][0]).toBeGreaterThan(stops[i - 1][0]);
      }
      expect(stops[0][0]).toBe(0);
      expect(stops[stops.length - 1][0]).toBe(1);
    }
  });

  it('色带两端与热核混色的目标色为合法 RGB', () => {
    for (const [name, stops] of Object.entries(PALETTES)) {
      for (const [, hex] of stops) {
        const c = hexToRgb(hex);
        expect(c).toHaveLength(3);
        expect(c.every((v) => v >= 0 && v <= 1)).toBe(true);
      }
      expect(name.length).toBeGreaterThan(0);
    }
    for (const hex of Object.values(TOKENS.particle.hotMix) as string[]) {
      expect(hexToRgb(hex).every((v) => v >= 0 && v <= 1)).toBe(true);
    }
  });
});
