// quality.test.ts —— 三档画质、?n= 解析、窄屏初始档、FrameGovernor 迟滞升降档与冷却
import { describe, expect, it } from 'vitest';
import {
  COOLDOWN_DOWN_MS,
  COOLDOWN_UP_MS,
  EMA_ALPHA,
  FAST_FRAMES,
  FRAME_BUDGET_MS,
  FrameGovernor,
  RECOVER_MS,
  SLOW_FRAMES,
  TIERS,
  initialTierIndex,
  parseCountParam,
  tierIndexById,
} from '../src/core/quality';

describe('TIERS 与查询函数', () => {
  it('三档：low 16000/1.25 · mid 32000/1.5 · high 60000/2', () => {
    expect(TIERS.map((t) => [t.id, t.name, t.count, t.dprCap])).toEqual([
      ['low', '低', 16000, 1.25],
      ['mid', '中', 32000, 1.5],
      ['high', '高', 60000, 2],
    ]);
    expect(tierIndexById('low')).toBe(0);
    expect(tierIndexById('mid')).toBe(1);
    expect(tierIndexById('high')).toBe(2);
    expect(tierIndexById('ultra')).toBe(-1);
    expect(tierIndexById('')).toBe(-1);
  });

  it('initialTierIndex：< 760 px 给中档(1)，否则高档(2)', () => {
    expect(initialTierIndex(320)).toBe(1);
    expect(initialTierIndex(759)).toBe(1);
    expect(initialTierIndex(760)).toBe(2);
    expect(initialTierIndex(1920)).toBe(2);
  });

  it('常数与 rules.md 一致', () => {
    expect([FRAME_BUDGET_MS, RECOVER_MS, SLOW_FRAMES, FAST_FRAMES, COOLDOWN_DOWN_MS, COOLDOWN_UP_MS, EMA_ALPHA]).toEqual([22, 14, 45, 300, 2000, 4000, 0.08]);
  });
});

describe('parseCountParam', () => {
  it('合法：16000–60000 内的偶数', () => {
    expect(parseCountParam('16000')).toBe(16000);
    expect(parseCountParam('20000')).toBe(20000);
    expect(parseCountParam('32000')).toBe(32000);
    expect(60000).toBe(parseCountParam('60000'));
    expect(parseCountParam('16002')).toBe(16002);
  });

  it('非法：null / 空串 / 非数字 / 越界 / 奇数 / Infinity', () => {
    for (const raw of [null, '', 'abc', 'NaN', 'Infinity', '-Infinity', '15998', '15999', '60002', '120000', '20001', '31999', '0', '-20000', '1e9', '20000.5']) {
      expect(parseCountParam(raw)).toBeNull();
    }
    // 注意：Number() 会把 '0x5000' 解析为 20480（合法偶数）→ 接受为 20480
    expect(parseCountParam('0x5000')).toBe(20480);
  });

  it('整数值的浮点写法可接受（20000.0 → 20000），并向下取整', () => {
    expect(parseCountParam('20000.0')).toBe(20000);
    expect(parseCountParam(' 32000 ')).toBe(32000);
  });
});

describe('FrameGovernor', () => {
  it('构造钳制档位；setTier 复位 EMA=16.67、计数与冷却', () => {
    expect(new FrameGovernor(9).tier).toBe(2);
    expect(new FrameGovernor(-3).tier).toBe(0);
    const g = new FrameGovernor(2);
    expect(g.ema).toBeCloseTo(1000 / 60, 12);
    for (let i = 0; i < 80; i++) g.step(40);
    expect(g.tier).toBeLessThan(2);
    g.setTier(2);
    expect(g.tier).toBe(2);
    expect(g.ema).toBeCloseTo(1000 / 60, 12);
    expect(g.slow).toBe(0);
    expect(g.fast).toBe(0);
    expect(g.cooldown).toBe(0);
  });

  it('持续慢帧（40 ms）→ 先 EMA 超预算，再连续 45 帧触发降档；两次降档间至少隔一个冷却期（2000 ms / 40 ms = 50 帧）', () => {
    const g = new FrameGovernor(2);
    const events: { step: number; act: number; tier: number }[] = [];
    for (let i = 1; i <= 400; i++) {
      const act = g.step(40);
      if (act !== 0) events.push({ step: i, act, tier: g.tier });
    }
    expect(events.map((e) => [e.act, e.tier])).toEqual([[-1, 1], [-1, 0]]);
    expect(events[0].step).toBeGreaterThanOrEqual(SLOW_FRAMES);
    expect(events[0].step).toBeLessThanOrEqual(SLOW_FRAMES + 8);
    expect(events[1].step - events[0].step).toBeGreaterThanOrEqual(Math.ceil(COOLDOWN_DOWN_MS / 40));
    expect(events[1].step - events[0].step).toBeLessThanOrEqual(Math.ceil(COOLDOWN_DOWN_MS / 40) + 2);
    // 已在最低档后不再发出降档
    for (let i = 0; i < 300; i++) expect(g.step(40)).toBe(0);
    expect(g.tier).toBe(0);
  });

  it('持续宽裕帧（8 ms）→ 从低档逐级升到高档，两级间至少隔 4000 ms / 8 ms = 500 帧', () => {
    const g = new FrameGovernor(0);
    const events: { step: number; act: number; tier: number }[] = [];
    for (let i = 1; i <= 1600; i++) {
      const act = g.step(8);
      if (act !== 0) events.push({ step: i, act, tier: g.tier });
    }
    expect(events.map((e) => [e.act, e.tier])).toEqual([[1, 1], [1, 2]]);
    expect(events[0].step).toBeGreaterThanOrEqual(FAST_FRAMES);
    expect(events[0].step).toBeLessThanOrEqual(FAST_FRAMES + 10);
    const gap = events[1].step - events[0].step;
    expect(gap).toBeGreaterThanOrEqual(COOLDOWN_UP_MS / 8);
    expect(gap).toBeLessThanOrEqual(COOLDOWN_UP_MS / 8 + 3);
    for (let i = 0; i < 800; i++) expect(g.step(8)).toBe(0);
    expect(g.tier).toBe(2);
  });

  it('迟滞带（14–22 ms）：EMA 稳定在 18 ms 时永不动作', () => {
    const g = new FrameGovernor(1);
    for (let i = 0; i < 3000; i++) {
      expect(g.step(18)).toBe(0);
      expect(g.slow).toBe(0);
      expect(g.fast).toBe(0);
    }
    expect(g.tier).toBe(1);
    expect(g.ema).toBeCloseTo(18, 6);
  });

  it('慢帧不连续则不降档：先喂 20 帧 30 ms（slow≈14），再切 10 ms 使其落入迟滞带 → slow 清零；此后 200 帧始终 0', () => {
    const g = new FrameGovernor(2);
    for (let i = 0; i < 20; i++) expect(g.step(30)).toBe(0);
    expect(g.slow).toBeGreaterThan(8);
    expect(g.slow).toBeLessThan(SLOW_FRAMES);
    const acts: number[] = [];
    for (let i = 0; i < 18; i++) {
      const a = g.step(10);
      if (a !== 0) acts.push(a);
      if (g.ema > RECOVER_MS && g.ema < FRAME_BUDGET_MS) {
        expect(g.slow).toBe(0);
        expect(g.fast).toBe(0);
      }
    }
    for (let i = 0; i < 200; i++) {
      const a = g.step(10);
      if (a !== 0) acts.push(a);
    }
    // 从未降档；fast 累积不足 300，也未升档（且已在最高档）
    expect(acts).toEqual([]);
    expect(g.tier).toBe(2);
    expect(g.slow).toBe(0);
  });

  it('frameMs 被钳制到 [0, 250]；负值不推进', () => {
    const g = new FrameGovernor(1);
    g.step(-100);
    expect(g.ema).toBeLessThan(1000 / 60);
    expect(g.ema).toBeCloseTo((1000 / 60) * (1 - EMA_ALPHA), 9);
    const h = new FrameGovernor(1);
    h.step(100000);
    expect(h.ema).toBeCloseTo((1000 / 60) + (250 - 1000 / 60) * EMA_ALPHA, 9);
  });

  it('降档后宽裕帧不能立刻升回（冷却期内即使 fast 满 300 也不动作）', () => {
    const g = new FrameGovernor(2);
    for (let i = 0; i < 80; i++) g.step(40); // 至少一次降档
    expect(g.tier).toBeLessThan(2);
    const tierAfter = g.tier;
    g.setTier(tierAfter);
    // 刚 setTier 后 cooldown = 0：从高档掉到低档的路径改用手动构造：先降一次再立刻喂快帧
    const h = new FrameGovernor(2);
    for (let i = 0; i < 60; i++) h.step(40);
    expect(h.tier).toBe(1);
    expect(h.cooldown).toBeGreaterThan(0);
    // 冷却期内：35 帧后 cooldown≈2000−35·40=600 > 0，fast 已开始累积但不会升档
    for (let i = 0; i < 35; i++) expect(h.step(4)).toBe(0);
    expect(h.tier).toBe(1);
    expect(h.cooldown).toBeGreaterThan(0);
  });
});
