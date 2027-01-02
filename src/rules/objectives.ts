import type { CombatTemperament, ContractObjective, QuirkId } from '../types/game';

export interface ObjectiveMeta {
  label: string;
  shortBadge: string;
  icon: string;
  desc: string;
  winHint: string;
  loseHint: string;
  defaultDurationSec: number;
  badgeClass: string;
}

export const OBJECTIVE_META: Record<ContractObjective, ObjectiveMeta> = {
  annihilate: {
    label: '섬멸전',
    shortBadge: '전원 격파',
    icon: '⚔️',
    desc: '적 부대를 모두 격파하면 승리합니다.',
    winHint: '모든 적 격파',
    loseHint: '내 용병 전멸 또는 아군 부대 철수',
    defaultDurationSec: 0,
    badgeClass: 'bg-rose-800 text-amber-100',
  },
  escort: {
    label: '상단 마차 호위',
    shortBadge: '마차 호위',
    icon: '🐎',
    desc: '상단 마차가 전장을 가로질러 안전 지대에 도착할 때까지 지키세요.',
    winHint: '마차가 도착 지점에 도달하거나 적 전원 격파',
    loseHint: '상단 마차 파괴 또는 내 용병 전멸',
    defaultDurationSec: 24,
    badgeClass: 'bg-amber-700 text-amber-50',
  },
  defend_gate: {
    label: '성문 방어전',
    shortBadge: '성문 방어',
    icon: '🏰',
    desc: '제한 시간 동안 성문 바리케이드가 무너지지 않게 방어하세요.',
    winHint: '제한 시간 방어 성공 또는 적 전원 격파',
    loseHint: '성문 함락 또는 내 용병 전멸',
    defaultDurationSec: 24,
    badgeClass: 'bg-sky-800 text-sky-50',
  },
};

export const OBJECTIVE_TUNING = {
  /** 마차 최대 HP = power × 이 배수 */
  wagonHpMult: 250,
  /** 성문 최대 HP = power × 이 배수 */
  gateHpMult: 310,
  /** 목표 오브젝트 치유 효율 (일반 유닛 대비) */
  objectiveHealRatio: 0.45,
  /** 마차 시작/목표 X 오프셋 */
  wagonStartX: 190,
  wagonGoalMargin: 170,
  /** 성문 X 위치 */
  gateX: 205,
} as const;

/** 적대 세력 원한 강도(1~100)에 따른 공격 보너스(%) */
export function computeGrudgeBonusPct(intensity: number): number {
  if (intensity <= 0) return 0;
  return Math.min(24, Math.round(8 + intensity * 0.16));
}

export const GRUDGE_OPENING_BARK = (faction: string) => `💢 ${faction}... 지난 빚을 갚아주마!`;
export const GRUDGE_KILL_BARK = '🔥 이게 내 원한이다!';

export const TEMPERAMENT_BARKS: Record<CombatTemperament, string> = {
  aggressive: '⚔️ 다음 놈 나와라!',
  cautious: '🛡️ 빈틈은 없다.',
  berserker: '🔥 피가 끓는다!!',
  cowardly: '💦 잠깐, 살려줘!',
  stoic_mind: '❄️ 계산대로다.',
};

export const QUIRK_BARKS: Partial<Record<QuirkId, string>> = {
  giant_slayer: '💥 큰 놈일수록 맛있다!',
  nocturnal: '🌙 밤은 내 무대지.',
  swamp_immune: '🌿 늪지 따위 거뜬해.',
  greedy: '💰 전리품은 내 차지!',
  heirloom_refusal: '😤 남의 유품은 찝찝해...',
};
