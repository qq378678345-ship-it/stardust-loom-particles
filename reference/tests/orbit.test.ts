// orbit.test.ts —— 轨道相机纯逻辑：拖拽方向与夹取、指数缩放、阻尼收敛、自动旋转、复位与 eye()
import { describe, expect, it } from 'vitest';
import {
  ORBIT_AUTO_SPEED,
  ORBIT_DAMPING,
  ORBIT_DEFAULTS,
  ORBIT_MAX_DIST,
  ORBIT_MAX_PITCH,
  ORBIT_MIN_DIST,
  ORBIT_MIN_PITCH,
  ORBIT_ROT_SPEED,
  ORBIT_ZOOM_RATE,
  OrbitCamera,
} from '../src/core/orbit';

describe('默认值与构造', () => {
  it('ORBIT_DEFAULTS = { yaw: 0.55, pitch: 0.26, dist: 14.5 }，其余常数与 rules.md 一致', () => {
    expect(ORBIT_DEFAULTS).toEqual({ yaw: 0.55, pitch: 0.26, dist: 14.5 });
    expect([ORBIT_MIN_DIST, ORBIT_MAX_DIST, ORBIT_MIN_PITCH, ORBIT_MAX_PITCH]).toEqual([7, 36, -1.25, 1.35]);
    expect(ORBIT_ROT_SPEED).toBe(0.0055);
    expect(ORBIT_ZOOM_RATE).toBe(0.0012);
    expect(ORBIT_AUTO_SPEED).toBe(0.12);
    expect(ORBIT_DAMPING).toBe(8);
  });

  it('新相机当前值 = 目标值 = 默认值；构造入参被夹到合法范围', () => {
    const c = new OrbitCamera();
    expect(c.getState()).toEqual({ yaw: 0.55, pitch: 0.26, dist: 14.5, goalYaw: 0.55, goalPitch: 0.26, goalDist: 14.5, dragging: false });
    const d = new OrbitCamera({ yaw: 1, pitch: 9, dist: 0.1 });
    expect(d.pitch).toBe(ORBIT_MAX_PITCH);
    expect(d.dist).toBe(ORBIT_MIN_DIST);
    expect(d.yaw).toBe(1);
    const e = new OrbitCamera({ pitch: -9, dist: 999 });
    expect(e.pitch).toBe(ORBIT_MIN_PITCH);
    expect(e.dist).toBe(ORBIT_MAX_DIST);
  });
});

describe('drag / zoom', () => {
  it('向右拖（dx>0）→ goalYaw 减小；向左拖增大；灵敏度 0.0055 rad/px', () => {
    const c = new OrbitCamera();
    c.drag(100, 0);
    expect(c.goalYaw).toBeCloseTo(0.55 - 0.55, 12);
    c.drag(-200, 0);
    expect(c.goalYaw).toBeCloseTo(0.55 + 0.55, 12);
  });

  it('向下拖（dy>0）→ goalPitch 增大并夹在 [−1.25, 1.35]', () => {
    const c = new OrbitCamera();
    c.drag(0, 50);
    expect(c.goalPitch).toBeCloseTo(0.26 + 50 * ORBIT_ROT_SPEED, 12);
    c.drag(0, 100000);
    expect(c.goalPitch).toBe(ORBIT_MAX_PITCH);
    c.drag(0, -100000);
    expect(c.goalPitch).toBe(ORBIT_MIN_PITCH);
  });

  it('滚轮向下（deltaY>0）拉远：goalDist·e^(deltaY·0.0012)，并夹在 [7, 36]', () => {
    const c = new OrbitCamera();
    c.zoom(200);
    expect(c.goalDist).toBeCloseTo(14.5 * Math.exp(0.24), 10);
    c.zoom(100000);
    expect(c.goalDist).toBe(ORBIT_MAX_DIST);
    c.zoom(-100000);
    expect(c.goalDist).toBe(ORBIT_MIN_DIST);
  });

  it('zoom 是乘性的：连续两次 zoom(100) 等于一次 zoom(200)', () => {
    const a = new OrbitCamera();
    const b = new OrbitCamera();
    a.zoom(100);
    a.zoom(100);
    b.zoom(200);
    expect(a.goalDist).toBeCloseTo(b.goalDist, 12);
  });
});

describe('update 阻尼与自动旋转', () => {
  it('不自动旋转时当前值按 k = 1 − e^(−8dt) 向目标趋近并收敛', () => {
    const c = new OrbitCamera();
    c.drag(120, 40);
    const gy = c.goalYaw;
    const dt = 1 / 60;
    const before = c.yaw;
    c.update(dt, false);
    expect(c.yaw - before).toBeCloseTo((gy - before) * (1 - Math.exp(-ORBIT_DAMPING * dt)), 12);
    for (let i = 0; i < 120; i++) c.update(dt, false);
    expect(c.yaw).toBeCloseTo(gy, 6);
    expect(c.pitch).toBeCloseTo(c.goalPitch, 6);
  });

  it('autoRotate 时 goalYaw 每帧 + 0.12·dt，一分钟后约转一圈（7.2 rad）', () => {
    const c = new OrbitCamera();
    const y0 = c.goalYaw;
    c.update(0.5, true);
    expect(c.goalYaw).toBeCloseTo(y0 + 0.12 * 0.5, 12);
    for (let i = 0; i < 119; i++) c.update(0.5, true);
    expect(c.goalYaw - y0).toBeCloseTo(7.2, 9);
    expect(Math.abs(c.goalYaw - y0)).toBeGreaterThan(2 * Math.PI - 0.2);
  });

  it('dt = 0 不改变任何值（不自动旋转时）', () => {
    const c = new OrbitCamera();
    c.drag(10, 10);
    const s0 = c.getState();
    c.update(0, false);
    expect(c.getState()).toEqual(s0);
  });
});

describe('reset / set / snap / eye', () => {
  it('reset 只改目标，当前值阻尼回位；snap 立即到位', () => {
    const c = new OrbitCamera();
    c.set({ yaw: 2, pitch: 0.9, dist: 30 });
    expect(c.yaw).toBe(2);
    c.reset();
    expect(c.goalYaw).toBe(ORBIT_DEFAULTS.yaw);
    expect(c.goalPitch).toBe(ORBIT_DEFAULTS.pitch);
    expect(c.goalDist).toBe(ORBIT_DEFAULTS.dist);
    expect(c.yaw).toBe(2);
    for (let i = 0; i < 240; i++) c.update(1 / 60, false);
    expect(c.yaw).toBeCloseTo(ORBIT_DEFAULTS.yaw, 5);
    expect(c.dist).toBeCloseTo(ORBIT_DEFAULTS.dist, 5);
    c.set({ yaw: 2, dist: 30 });
    c.reset();
    c.snap();
    expect(c.yaw).toBe(ORBIT_DEFAULTS.yaw);
    expect(c.pitch).toBe(ORBIT_DEFAULTS.pitch);
    expect(c.dist).toBe(ORBIT_DEFAULTS.dist);
  });

  it('set 同时设当前与目标并夹取；未提供的字段不变', () => {
    const c = new OrbitCamera();
    c.set({ pitch: 99 });
    expect(c.pitch).toBe(ORBIT_MAX_PITCH);
    expect(c.goalPitch).toBe(ORBIT_MAX_PITCH);
    expect(c.yaw).toBe(0.55);
    expect(c.dist).toBe(14.5);
    c.set({ dist: 1 });
    expect(c.dist).toBe(7);
    expect(c.goalDist).toBe(7);
  });

  it('eye() 距原点恒为 dist；yaw = 0, pitch = 0 时在 +Z 轴；俯仰抬高则 y 增大', () => {
    for (const s of [{ yaw: 0, pitch: 0, dist: 10 }, { yaw: 1.2, pitch: 0.6, dist: 20 }, { yaw: -2, pitch: -1.1, dist: 8 }]) {
      const c = new OrbitCamera();
      c.set(s);
      const [x, y, z] = c.eye();
      expect(Math.hypot(x, y, z)).toBeCloseTo(s.dist, 10);
    }
    const c = new OrbitCamera({ yaw: 0, pitch: 0, dist: 10 });
    expect(c.eye()[0]).toBeCloseTo(0, 12);
    expect(c.eye()[1]).toBeCloseTo(0, 12);
    expect(c.eye()[2]).toBeCloseTo(10, 12);
    const hi = new OrbitCamera({ yaw: 0, pitch: 0.6, dist: 10 });
    expect(hi.eye()[1]).toBeCloseTo(10 * Math.sin(0.6), 12);
    expect(hi.eye()[2]).toBeCloseTo(10 * Math.cos(0.6), 12);
  });

  it('getState 返回副本（修改不影响相机）且含 dragging 标记', () => {
    const c = new OrbitCamera();
    const s = c.getState();
    s.yaw = 99;
    expect(c.yaw).toBe(0.55);
    c.dragging = true;
    expect(c.getState().dragging).toBe(true);
  });
});
