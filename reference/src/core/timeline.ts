// 形态时间线：自动巡演（每形态停留 HOLD 秒 → 形变 MORPH 秒进入下一形态，四形态循环）与手动切形态。
import { clamp } from './rng';

export const SHAPE_SLOTS = 4;
export const TOUR_HOLD = 2.6;
export const TOUR_MORPH = 1.9;
export const TOUR_CYCLE = SHAPE_SLOTS * (TOUR_HOLD + TOUR_MORPH); // 18.0 s

export interface MorphState {
  /** 起始形态下标 */
  from: number;
  /** 目标形态下标 */
  to: number;
  /** 形变总进度 0..1（停留阶段恒为 0） */
  progress: number;
  phase: 'hold' | 'morph';
  /** 当前应高亮的形态下标：形变前半程为 from，后半程为 to */
  index: number;
}

export class Timeline {
  auto = true;
  paused = false;
  private slot = 0;
  private tau = 0;
  private mFrom = 0;
  private mTo = 0;
  private mP = 1;

  constructor(startSlot = 0, auto = true) {
    this.slot = ((startSlot % SHAPE_SLOTS) + SHAPE_SLOTS) % SHAPE_SLOTS;
    this.auto = auto;
    this.mFrom = this.mTo = this.slot;
    this.mP = 1;
  }

  sample(): MorphState {
    if (this.auto) {
      const next = (this.slot + 1) % SHAPE_SLOTS;
      if (this.tau < TOUR_HOLD) return { from: this.slot, to: next, progress: 0, phase: 'hold', index: this.slot };
      const p = clamp((this.tau - TOUR_HOLD) / TOUR_MORPH, 0, 1);
      return { from: this.slot, to: next, progress: p, phase: 'morph', index: p < 0.5 ? this.slot : next };
    }
    if (this.mP >= 1) return { from: this.mTo, to: this.mTo, progress: 1, phase: 'hold', index: this.mTo };
    return { from: this.mFrom, to: this.mTo, progress: this.mP, phase: 'morph', index: this.mP < 0.5 ? this.mFrom : this.mTo };
  }

  advance(dt: number): void {
    if (this.paused || !(dt > 0)) return;
    if (this.auto) {
      this.tau += dt;
      const len = TOUR_HOLD + TOUR_MORPH;
      while (this.tau >= len) {
        this.tau -= len;
        this.slot = (this.slot + 1) % SHAPE_SLOTS;
      }
    } else if (this.mP < 1) {
      this.mP = Math.min(1, this.mP + dt / TOUR_MORPH);
    }
  }

  /** 手动切到形态 i：从当前显示形态出发做一次完整形变（已在目标则不动）。 */
  setShape(i: number): void {
    const target = ((Math.floor(i) % SHAPE_SLOTS) + SHAPE_SLOTS) % SHAPE_SLOTS;
    const cur = this.sample().index;
    this.auto = false;
    this.mFrom = cur;
    this.mTo = target;
    this.mP = cur === target ? 1 : 0;
  }

  /** 开关自动巡演：开 → 从当前显示形态的停留段开始；关 → 停在当前显示形态。 */
  setAuto(on: boolean): void {
    if (on === this.auto) return;
    const cur = this.sample().index;
    if (on) {
      this.slot = cur;
      this.tau = 0;
      this.auto = true;
    } else {
      this.mFrom = this.mTo = cur;
      this.mP = 1;
      this.auto = false;
    }
  }

  /** 冻结在指定形变状态（验收探针 / 截图用），同时暂停推进。 */
  freeze(from: number, to: number, progress: number): void {
    this.auto = false;
    this.paused = true;
    this.mFrom = from;
    this.mTo = to;
    this.mP = clamp(progress, 0, 1);
  }

  release(): void {
    this.paused = false;
  }

  /** 自动巡演跳到指定秒（0..TOUR_CYCLE），仅 auto 模式有效。 */
  seekAuto(seconds: number): void {
    const s = ((seconds % TOUR_CYCLE) + TOUR_CYCLE) % TOUR_CYCLE;
    const len = TOUR_HOLD + TOUR_MORPH;
    this.auto = true;
    this.slot = Math.floor(s / len) % SHAPE_SLOTS;
    this.tau = s - Math.floor(s / len) * len;
  }

  get elapsedInSlot(): number {
    return this.tau;
  }
}
