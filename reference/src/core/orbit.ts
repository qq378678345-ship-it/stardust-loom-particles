// 轨道相机（纯逻辑，不依赖 Three.js）：拖拽改变目标偏航/俯仰，滚轮指数缩放，阻尼跟随，自动旋转。
import { clamp } from './rng';

export const ORBIT_MIN_DIST = 7;
export const ORBIT_MAX_DIST = 36;
export const ORBIT_MIN_PITCH = -1.25;
export const ORBIT_MAX_PITCH = 1.35;
export const ORBIT_ROT_SPEED = 0.0055; // rad / px
export const ORBIT_ZOOM_RATE = 0.0012; // 每单位 wheel deltaY 的指数缩放
export const ORBIT_AUTO_SPEED = 0.12; // rad / s
export const ORBIT_DAMPING = 8; // 1/s
export const ORBIT_DEFAULTS = { yaw: 0.55, pitch: 0.26, dist: 14.5 } as const;

export interface OrbitState {
  yaw: number;
  pitch: number;
  dist: number;
  goalYaw: number;
  goalPitch: number;
  goalDist: number;
  dragging: boolean;
}

export class OrbitCamera {
  yaw: number;
  pitch: number;
  dist: number;
  goalYaw: number;
  goalPitch: number;
  goalDist: number;
  dragging = false;

  constructor(init: Partial<Pick<OrbitState, 'yaw' | 'pitch' | 'dist'>> = {}) {
    this.yaw = this.goalYaw = init.yaw ?? ORBIT_DEFAULTS.yaw;
    this.pitch = this.goalPitch = clamp(init.pitch ?? ORBIT_DEFAULTS.pitch, ORBIT_MIN_PITCH, ORBIT_MAX_PITCH);
    this.dist = this.goalDist = clamp(init.dist ?? ORBIT_DEFAULTS.dist, ORBIT_MIN_DIST, ORBIT_MAX_DIST);
  }

  /** 指针拖拽 (dx, dy) 像素：向右拖 → 偏航反向（画面跟随手指）；向下拖 → 俯仰抬高（夹到极限）。 */
  drag(dx: number, dy: number): void {
    this.goalYaw -= dx * ORBIT_ROT_SPEED;
    this.goalPitch = clamp(this.goalPitch + dy * ORBIT_ROT_SPEED, ORBIT_MIN_PITCH, ORBIT_MAX_PITCH);
  }

  /** 滚轮：deltaY > 0（向下滚）拉远，指数缩放并夹到 [7, 36]。 */
  zoom(deltaY: number): void {
    this.goalDist = clamp(this.goalDist * Math.exp(deltaY * ORBIT_ZOOM_RATE), ORBIT_MIN_DIST, ORBIT_MAX_DIST);
  }

  /** 每帧推进：autoRotate 时目标偏航匀速增加；当前值以 1 − e^(−8·dt) 的阻尼系数追随目标。 */
  update(dt: number, autoRotate: boolean): void {
    if (autoRotate) this.goalYaw += ORBIT_AUTO_SPEED * dt;
    const k = 1 - Math.exp(-ORBIT_DAMPING * dt);
    this.yaw += (this.goalYaw - this.yaw) * k;
    this.pitch += (this.goalPitch - this.pitch) * k;
    this.dist += (this.goalDist - this.dist) * k;
  }

  /** 相机在目标系（原点）中的位置：dist·(cos p·sin y, sin p, cos p·cos y)。 */
  eye(): [number, number, number] {
    const cp = Math.cos(this.pitch);
    return [this.dist * cp * Math.sin(this.yaw), this.dist * Math.sin(this.pitch), this.dist * cp * Math.cos(this.yaw)];
  }

  reset(): void {
    this.goalYaw = ORBIT_DEFAULTS.yaw;
    this.goalPitch = ORBIT_DEFAULTS.pitch;
    this.goalDist = ORBIT_DEFAULTS.dist;
  }

  /** 直接设置目标与当前（URL 深链 / 测试用）。 */
  set(v: Partial<Pick<OrbitState, 'yaw' | 'pitch' | 'dist'>>): void {
    if (typeof v.yaw === 'number') this.yaw = this.goalYaw = v.yaw;
    if (typeof v.pitch === 'number') this.pitch = this.goalPitch = clamp(v.pitch, ORBIT_MIN_PITCH, ORBIT_MAX_PITCH);
    if (typeof v.dist === 'number') this.dist = this.goalDist = clamp(v.dist, ORBIT_MIN_DIST, ORBIT_MAX_DIST);
  }

  /** 立即到位（跳过阻尼，短暂冻结时用）。 */
  snap(): void {
    this.yaw = this.goalYaw;
    this.pitch = this.goalPitch;
    this.dist = this.goalDist;
  }

  getState(): OrbitState {
    return {
      yaw: this.yaw,
      pitch: this.pitch,
      dist: this.dist,
      goalYaw: this.goalYaw,
      goalPitch: this.goalPitch,
      goalDist: this.goalDist,
      dragging: this.dragging,
    };
  }
}
