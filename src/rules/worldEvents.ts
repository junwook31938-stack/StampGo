import type { UpcomingWorldEvent, WorldEventModifiers } from '../types/game';

export const WORLD_EVENT_EFFECT_LABELS: Record<UpcomingWorldEvent['tag'], string> = {
  축제: '의뢰 보수 +20% · 명성 +20% · 장물 시세 +15%',
  한파: '출격 피로 +25%',
  기근: '길드 결재·상점 구매비 +25%',
  마물: '적 전력 +10% · 의뢰 보수 +15%',
  전쟁: '의뢰 보수 +25% · 출격 피로 +15% · 용병 이적가 +20%',
};

type Multipliers = Omit<WorldEventModifiers, 'activeLabels'>;

const EVENT_EFFECTS: Record<UpcomingWorldEvent['tag'], Partial<Multipliers>> = {
  축제: { goldRewardMult: 1.2, renownMult: 1.2, lootSellMult: 1.15 },
  한파: { fatigueMult: 1.25 },
  기근: { careCostMult: 1.25 },
  마물: { enemyPowerMult: 1.1, goldRewardMult: 1.15 },
  전쟁: { goldRewardMult: 1.25, fatigueMult: 1.15, mercSaleMult: 1.2 },
};

/** 발효 중(active)인 대륙 사건의 배율을 곱해 소수 둘째 자리로 맞춘다 */
export function computeWorldEventModifiers(events: UpcomingWorldEvent[]): WorldEventModifiers {
  const total: Multipliers = {
    goldRewardMult: 1,
    renownMult: 1,
    fatigueMult: 1,
    careCostMult: 1,
    lootSellMult: 1,
    mercSaleMult: 1,
    enemyPowerMult: 1,
  };
  const keys = Object.keys(total) as (keyof Multipliers)[];
  const active = events.filter((e) => e.status === 'active');
  for (const event of active) {
    for (const key of keys) total[key] *= EVENT_EFFECTS[event.tag][key] ?? 1;
  }
  for (const key of keys) total[key] = Math.round(total[key] * 100) / 100;
  return { ...total, activeLabels: active.map((e) => `[${e.tag}] ${WORLD_EVENT_EFFECT_LABELS[e.tag]}`) };
}
