// timeline.test.ts —— 形态时间线：自动巡演 hold/morph 相位、跨槽环绕、手动切形态、暂停/冻结/释放、seekAuto
import { describe, expect, it } from 'vitest';
import { SHAPE_SLOTS, TOUR_CYCLE, TOUR_HOLD, TOUR_MORPH, Timeline } from '../src/core/timeline';

describe('常数', () => {
  it('4 槽 · 停留 2.6 s · 形变 1.9 s · 周期 18.0 s', () => {
    expect(SHAPE_SLOTS).toBe(4);
    expect(TOUR_HOLD).toBe(2.6);
    expect(TOUR_MORPH).toBe(1.9);
    expect(TOUR_CYCLE).toBe(18);
    expect(SHAPE_SLOTS * (TOUR_HOLD + TOUR_MORPH)).toBe(TOUR_CYCLE);
  });

  it('起始槽取模归一（含负值）', () => {
    expect(new Timeline(6, true).sample()).toMatchObject({ from: 2, to: 3, index: 2 });
    expect(new Timeline(-1, true).sample()).toMatchObject({ from: 3, to: 0, index: 3 });
  });
});

describe('自动巡演', () => {
  it('初始为 hold：from=0, to=1, progress=0, index=0，elapsedInSlot=0', () => {
    const t = new Timeline();
    expect(t.auto).toBe(true);
    expect(t.paused).toBe(false);
    expect(t.sample()).toEqual({ from: 0, to: 1, progress: 0, phase: 'hold', index: 0 });
    expect(t.elapsedInSlot).toBe(0);
  });

  it('停留段结束前保持 hold；进入形变后 progress 线性推进，前半程 index=from、过中点 index=to', () => {
    const t = new Timeline();
    t.advance(2.5);
    expect(t.sample()).toMatchObject({ phase: 'hold', progress: 0, index: 0 });
    t.advance(0.2);
    const s1 = t.sample();
    expect(s1.phase).toBe('morph');
    expect(s1.progress).toBeCloseTo(0.1 / 1.9, 12);
    expect(s1.from).toBe(0);
    expect(s1.to).toBe(1);
    expect(s1.index).toBe(0);
    t.advance(0.85); // tau = 2.6 + 0.95 = 3.55 → progress = 0.5
    const s2 = t.sample();
    expect(s2.progress).toBeGreaterThanOrEqual(0.5);
    expect(s2.index).toBe(1);
  });

  it('走完 4.5 s 进入下一槽，18 s 回到起点；大 dt 一次跨多槽也能正确取模', () => {
    const t = new Timeline();
    t.advance(4.5);
    expect(t.elapsedInSlot).toBeCloseTo(0, 9);
    expect(t.sample()).toMatchObject({ from: 1, to: 2, phase: 'hold', index: 1, progress: 0 });
    t.advance(18);
    expect(t.sample()).toMatchObject({ from: 1, to: 2, index: 1 });
    t.advance(9.0); // 2 个整槽 → slot (1+2)%4 = 3
    expect(t.sample()).toMatchObject({ from: 3, to: 0, index: 3 });
    const u = new Timeline();
    u.advance(18); // 整周期
    expect(u.sample()).toEqual({ from: 0, to: 1, progress: 0, phase: 'hold', index: 0 });
    u.advance(40.5); // 9 槽 → 1 槽
    expect(u.sample()).toMatchObject({ from: 1, to: 2, index: 1 });
  });

  it('末尾形变进度不越界（≤1）；advance(0) / 负 dt 不推进', () => {
    const t = new Timeline();
    t.advance(4.49);
    expect(t.sample().progress).toBeLessThan(1);
    expect(t.sample().progress).toBeGreaterThan(0.98);
    const e0 = t.elapsedInSlot;
    t.advance(0);
    t.advance(-3);
    expect(t.elapsedInSlot).toBe(e0);
  });
});

describe('手动切形态与巡演开关', () => {
  it('setShape 停自动并从当前显示形态出发：from=当前、to=目标、progress=0', () => {
    const t = new Timeline();
    t.advance(3.0); // 形变前半程，index = 0
    t.setShape(2);
    expect(t.auto).toBe(false);
    expect(t.sample()).toEqual({ from: 0, to: 2, progress: 0, phase: 'morph', index: 0 });
    t.advance(0.95);
    expect(t.sample().progress).toBeCloseTo(0.5, 12);
    expect(t.sample().index).toBe(2); // 过中点切到 to
    t.advance(0.95);
    expect(t.sample()).toEqual({ from: 2, to: 2, progress: 1, phase: 'hold', index: 2 });
    t.advance(5);
    expect(t.sample()).toEqual({ from: 2, to: 2, progress: 1, phase: 'hold', index: 2 });
  });

  it('setShape 到当前形态时直接到位（progress=1）', () => {
    const t = new Timeline();
    t.setShape(0);
    expect(t.sample()).toEqual({ from: 0, to: 0, progress: 1, phase: 'hold', index: 0 });
  });

  it('setShape 负值 / 越界取模', () => {
    const t = new Timeline();
    t.setShape(-1);
    expect(t.sample()).toMatchObject({ from: 0, to: 3 });
    t.setShape(7); // 7 % 4 = 3；当前显示形态是 from=0 → 从 0 形变到 3
    expect(t.sample()).toMatchObject({ from: 0, to: 3, progress: 0, index: 0 });
    t.advance(1.0);
    t.setShape(3); // 已到 3 → 直接到位
    expect(t.sample()).toMatchObject({ from: 3, to: 3, progress: 1, index: 3 });
  });

  it('中途再切形态：从当前显示形态（过中点已是目标形态）出发', () => {
    const t = new Timeline();
    t.setShape(1);
    t.advance(1.0); // p > 0.5 → index 1
    t.setShape(3);
    expect(t.sample()).toMatchObject({ from: 1, to: 3, progress: 0 });
  });

  it('setAuto(false) 停在当前显示形态；setAuto(true) 从该形态重新进入停留段', () => {
    const t = new Timeline();
    t.advance(2.6 + 1.0); // morph，progress > 0.5 → index 1
    expect(t.sample().index).toBe(1);
    t.setAuto(false);
    expect(t.auto).toBe(false);
    expect(t.sample()).toEqual({ from: 1, to: 1, progress: 1, phase: 'hold', index: 1 });
    t.setAuto(false); // 幂等
    expect(t.sample()).toEqual({ from: 1, to: 1, progress: 1, phase: 'hold', index: 1 });
    t.setAuto(true);
    expect(t.auto).toBe(true);
    expect(t.elapsedInSlot).toBe(0);
    expect(t.sample()).toEqual({ from: 1, to: 2, progress: 0, phase: 'hold', index: 1 });
  });
});

describe('暂停、冻结与释放', () => {
  it('setPaused 期间 advance 不生效，sample 保持原相位；释放后继续', () => {
    const t = new Timeline();
    t.advance(2.8);
    const before = t.sample();
    t.paused = true;
    t.advance(1);
    expect(t.sample()).toEqual(before);
    t.paused = false;
    t.advance(0.2);
    expect(t.sample().progress).toBeGreaterThan(before.progress);
  });

  it('freeze 定格在任意 (from, to, progress) 且暂停；release 只解除暂停，进度从原地继续', () => {
    const t = new Timeline();
    t.advance(1);
    t.freeze(1, 2, 0.5);
    expect(t.auto).toBe(false);
    expect(t.paused).toBe(true);
    expect(t.sample()).toEqual({ from: 1, to: 2, progress: 0.5, phase: 'morph', index: 2 });
    t.advance(1);
    expect(t.sample().progress).toBe(0.5);
    t.release();
    expect(t.paused).toBe(false);
    expect(t.sample().progress).toBe(0.5);
    t.advance(0.95);
    expect(t.sample().progress).toBeCloseTo(1, 12);
    expect(t.sample().phase).toBe('hold');
  });

  it('freeze 钳制 progress 到 [0,1]；progress 恰为 0.5 时 index 取 to', () => {
    const t = new Timeline();
    t.freeze(2, 3, 5);
    expect(t.sample().progress).toBe(1);
    t.freeze(2, 3, -2);
    expect(t.sample().progress).toBe(0);
    expect(t.sample().phase).toBe('morph');
    t.freeze(0, 2, 0.5);
    expect(t.sample().index).toBe(2);
    t.freeze(0, 2, 0.4999);
    expect(t.sample().index).toBe(0);
  });
});

describe('seekAuto', () => {
  it('跳到指定秒：4.5 → 槽 1 停留起点；7.0 仍在停留（tau=2.5）；8.0 → 槽 1 形变中；18 取模回 0', () => {
    const t = new Timeline();
    t.seekAuto(4.5);
    expect(t.sample()).toMatchObject({ from: 1, to: 2, phase: 'hold', progress: 0 });
    expect(t.elapsedInSlot).toBeCloseTo(0, 9);
    t.seekAuto(7.0);
    expect(t.sample().phase).toBe('hold');
    expect(t.elapsedInSlot).toBeCloseTo(2.5, 9);
    t.seekAuto(8.0);
    expect(t.sample().phase).toBe('morph');
    expect(t.sample().from).toBe(1);
    expect(t.sample().progress).toBeCloseTo((8.0 - 4.5 - 2.6) / 1.9, 9);
    t.seekAuto(18);
    expect(t.sample()).toEqual({ from: 0, to: 1, progress: 0, phase: 'hold', index: 0 });
    t.seekAuto(13.5 + 18);
    expect(t.sample()).toMatchObject({ from: 3, to: 0, index: 3 });
  });

  it('负秒数按周期取模；seekAuto 会重新打开自动模式', () => {
    const t = new Timeline();
    t.setShape(2);
    expect(t.auto).toBe(false);
    t.seekAuto(-4.5);
    expect(t.auto).toBe(true);
    expect(t.sample()).toMatchObject({ from: 3, to: 0, phase: 'hold', index: 3 });
  });
});
