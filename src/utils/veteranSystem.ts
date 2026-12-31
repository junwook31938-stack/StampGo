import type { Mercenary, MercenaryStats } from '../types/game';

export type VeteranTier = 0 | 1 | 2 | 3;

export const VETERAN_THRESHOLDS = {
  1: 5,
  2: 12,
  3: 20,
} as const;

export function getStatSum(stats: MercenaryStats): number {
  return (
    stats.str +
    stats.agi +
    stats.int +
    stats.vit +
    stats.per +
    stats.wil +
    stats.cha +
    stats.tec
  );
}

export function computeVeteranTier(missionsCompleted: number): VeteranTier {
  if (missionsCompleted >= VETERAN_THRESHOLDS[3]) return 3;
  if (missionsCompleted >= VETERAN_THRESHOLDS[2]) return 2;
  if (missionsCompleted >= VETERAN_THRESHOLDS[1]) return 1;
  return 0;
}

export interface VeteranBonusInfo {
  tier: VeteranTier;
  badgeLabel: string;
  epithet: string;
  statBoostPct: number; // 초기 스탯 합계가 낮을수록 높은 보정 (+8% -> +16% -> +25% + 저스탯 보너스)
  accuracyBonus: number;
}

const TIER_META: Record<VeteranTier, { badge: string; epithet: string; basePct: number; acc: number }> = {
  0: { badge: '', epithet: '', basePct: 0, acc: 0 },
  1: { badge: '노련병', epithet: '산전수전', basePct: 8, acc: 3 },
  2: { badge: '역전의 베테랑', epithet: '불굴의 고참', basePct: 16, acc: 6 },
  3: { badge: '백전노장', epithet: '전설의 생존자', basePct: 25, acc: 10 },
};

/**
 * 저스탯 용병일수록 더 높은 각성 보정 계수를 부여해
 * 오래 키운 정든 용병이 후반에도 1군에서 활약할 수 있도록 계산.
 */
export function getVeteranBonus(merc: Pick<Mercenary, 'missionsCompleted' | 'veteranTier' | 'initialStatSum' | 'stats'>): VeteranBonusInfo {
  const completed = merc.missionsCompleted ?? 0;
  const tier = (merc.veteranTier ?? computeVeteranTier(completed)) as VeteranTier;
  const meta = TIER_META[tier];
  if (tier === 0) {
    return { tier: 0, badgeLabel: '', epithet: '', statBoostPct: 0, accuracyBonus: 0 };
  }
  const initSum = merc.initialStatSum ?? getStatSum(merc.stats);
  // 초기 스탯 합계 340 이하일수록 최대 +8% 추가 보정
  const underdogBonus = Math.max(0, Math.min(8, Math.round((360 - initSum) * 0.08)));
  return {
    tier,
    badgeLabel: meta.badge,
    epithet: meta.epithet,
    statBoostPct: meta.basePct + underdogBonus,
    accuracyBonus: meta.acc,
  };
}
