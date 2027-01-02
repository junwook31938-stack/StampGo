import type { FatigueTierId, Mercenary } from '../types/game';

/** 이 피로부터는 길드장이 강행 출격을 승인해야 나갈 수 있다 */
export const FATIGUE_FORCED_MARCH_THRESHOLD = 90;

export interface FatigueTier {
  id: FatigueTierId;
  label: string;
  shortDesc: string;
  /** 전투 능력치 배율 */
  statMult: number;
  /** 치명타·회피 배율 */
  critEvadeMult: number;
  /** 전투에서 입는 부상 배율 */
  injuryMult: number;
  /** 다치지 않아도 과로로 쌓이는 부상 */
  flatOverworkInjury: number;
  needsForcedMarch: boolean;
  /** 강행 출격 뒤 번아웃으로 은퇴할 확률 */
  burnoutChance: number;
  badgeClass: string;
}

const TIERS: Record<FatigueTierId, FatigueTier> = {
  fresh: {
    id: 'fresh',
    label: '양호',
    shortDesc: '제 실력을 모두 냅니다.',
    statMult: 1.0,
    critEvadeMult: 1.0,
    injuryMult: 1.0,
    flatOverworkInjury: 0,
    needsForcedMarch: false,
    burnoutChance: 0,
    badgeClass: 'bg-emerald-700 text-white',
  },
  tired: {
    id: 'tired',
    label: '지침',
    shortDesc: '능력이 떨어지고 더 크게 다칩니다.',
    statMult: 0.88,
    critEvadeMult: 0.85,
    injuryMult: 1.35,
    flatOverworkInjury: 0,
    needsForcedMarch: false,
    burnoutChance: 0,
    badgeClass: 'bg-amber-600 text-white',
  },
  exhausted: {
    id: 'exhausted',
    label: '탈진',
    shortDesc: '치명타·회피가 반으로 줄고, 이겨도 과로 부상을 입습니다.',
    statMult: 0.74,
    critEvadeMult: 0.5,
    injuryMult: 1.65,
    flatOverworkInjury: 14,
    needsForcedMarch: false,
    burnoutChance: 0,
    badgeClass: 'bg-orange-700 text-white',
  },
  critical: {
    id: 'critical',
    label: '한계',
    shortDesc: '강행 출격 승인이 필요하고, 번아웃으로 은퇴할 수 있습니다.',
    statMult: 0.62,
    critEvadeMult: 0.25,
    injuryMult: 2.0,
    flatOverworkInjury: 22,
    needsForcedMarch: true,
    burnoutChance: 0.4,
    badgeClass: 'bg-rose-800 text-white',
  },
};

export function getFatigueTier(fatigue: number): FatigueTier {
  if (fatigue >= FATIGUE_FORCED_MARCH_THRESHOLD) return TIERS.critical;
  if (fatigue >= 70) return TIERS.exhausted;
  if (fatigue >= 40) return TIERS.tired;
  return TIERS.fresh;
}

/** 강행 출격 승인이 필요한 용병만 골라낸다 */
export function hasForcedMarchMembers(party: Mercenary[]): Mercenary[] {
  return party.filter((m) => m.fatigue >= FATIGUE_FORCED_MARCH_THRESHOLD);
}
