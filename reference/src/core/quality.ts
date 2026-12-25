// 帧率预算：三档粒子规模 + 迟滞帧时调速器（EMA 帧时连续超预算 → 降档；长时间宽裕 → 升档）。
export interface Tier {
  id: 'low' | 'mid' | 'high';
  name: string;
  count: number;
  dprCap: number;
}

export const TIERS: ReadonlyArray<Tier> = [
  { id: 'low', name: '低', count: 16000, dprCap: 1.25 },
  { id: 'mid', name: '中', count: 32000, dprCap: 1.5 },
  { id: 'high', name: '高', count: 60000, dprCap: 2 },
];

export const FRAME_BUDGET_MS = 22; // 降档阈值（≈45 fps）
export const RECOVER_MS = 14; // 升档阈值（≈71 fps）
export const SLOW_FRAMES = 45; // 连续超预算帧数达到即降档
export const FAST_FRAMES = 300; // 连续宽裕帧数达到才考虑升档
export const COOLDOWN_DOWN_MS = 2000;
export const COOLDOWN_UP_MS = 4000;
export const EMA_ALPHA = 0.08;

export function tierIndexById(id: string): number {
  const i = TIERS.findIndex((t) => t.id === id);
  return i < 0 ? -1 : i;
}

/** 窄屏（< 760 px）初始给中档，避免移动端一上来就 6 万粒子。 */
export function initialTierIndex(width: number): number {
  return width < 760 ? 1 : 2;
}

/** 解析 URL ?n=：只接受 [16000, 60000] 内且为 2 的倍数的粒子数，否则返回 null。 */
export function parseCountParam(raw: string | null): number | null {
  if (!raw) return null;
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  if (n < 16000 || n > 60000 || n % 2 !== 0) return null;
  return Math.floor(n);
}

/**
 * 调速器：step(frameMs) 每帧调用一次，返回 -1 降档 / +1 升档 / 0 不变。
 * 迟滞：降档后 COOLDOWN_DOWN_MS 内不再动作；升档需连续 FAST_FRAMES 帧 EMA < RECOVER_MS 且冷却期已过。
 */
export class FrameGovernor {
  tier: number;
  ema = 1000 / 60;
  slow = 0;
  fast = 0;
  cooldown = 0;

  constructor(tier = 2) {
    this.tier = Math.max(0, Math.min(TIERS.length - 1, tier));
  }

  step(frameMs: number): -1 | 0 | 1 {
    const ms = Math.max(0, Math.min(frameMs, 250));
    this.ema += (ms - this.ema) * EMA_ALPHA;
    if (this.cooldown > 0) this.cooldown -= ms;
    if (this.ema > FRAME_BUDGET_MS) {
      this.slow++;
      this.fast = 0;
    } else if (this.ema < RECOVER_MS) {
      this.fast++;
      this.slow = 0;
    } else {
      this.slow = 0;
      this.fast = 0;
    }
    if (this.cooldown <= 0 && this.slow >= SLOW_FRAMES && this.tier > 0) {
      this.tier--;
      this.cooldown = COOLDOWN_DOWN_MS;
      this.slow = 0;
      this.fast = 0;
      return -1;
    }
    if (this.cooldown <= 0 && this.fast >= FAST_FRAMES && this.tier < TIERS.length - 1) {
      this.tier++;
      this.cooldown = COOLDOWN_UP_MS;
      this.fast = 0;
      this.slow = 0;
      return 1;
    }
    return 0;
  }

  /** 手动选档 / 重建后重置。 */
  setTier(tier: number): void {
    this.tier = Math.max(0, Math.min(TIERS.length - 1, tier));
    this.ema = 1000 / 60;
    this.slow = 0;
    this.fast = 0;
    this.cooldown = 0;
  }
}
