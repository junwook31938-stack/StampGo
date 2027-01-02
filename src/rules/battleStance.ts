import type { ClassId, Mercenary, MercenaryPersonality } from '../types/game';

/** 전투에서 누구를 먼저 노리는지. 플레이어가 고르지 않고 직업과 성향이 정한다 */
export type BattleStance = 'assassinate' | 'guard' | 'finisher' | 'bombard' | 'hunt_strong' | 'heal' | 'rally';

export const BATTLE_STANCES: Record<BattleStance, { name: string; desc: string; badge: string }> = {
  assassinate: {
    name: '후열 암살',
    desc: '뒤에 숨은 궁수와 주술사부터 노립니다.',
    badge: 'bg-violet-700 text-white',
  },
  guard: {
    name: '아군 엄호',
    desc: '가장 다친 동료 곁의 적부터 막아서고, 둘레 아군이 받는 피해를 줄입니다.',
    badge: 'bg-sky-700 text-white',
  },
  finisher: {
    name: '마무리 사격',
    desc: '체력이 가장 적게 남은 적을 골라 쓰러뜨립니다.',
    badge: 'bg-emerald-700 text-white',
  },
  bombard: {
    name: '무리 폭격',
    desc: '적이 가장 많이 모인 곳을 노립니다.',
    badge: 'bg-orange-600 text-white',
  },
  heal: {
    name: '부대 치유',
    desc: '싸우는 대신 가장 다친 아군을 살립니다.',
    badge: 'bg-lime-700 text-white',
  },
  rally: {
    name: '부대 강화',
    desc: '깃발 둘레의 아군을 더 세고 빠르게 만듭니다.',
    badge: 'bg-amber-700 text-white',
  },
  hunt_strong: {
    name: '강적 돌격',
    desc: '우두머리와 가장 강한 적에게 먼저 달려듭니다.',
    badge: 'bg-rose-700 text-white',
  },
};

const CLASS_STANCE: Record<ClassId, BattleStance> = {
  warrior: 'guard',
  rogue: 'assassinate',
  archer: 'finisher',
  mage: 'bombard',
  barbarian: 'hunt_strong',
  cleric: 'heal',
  bannerman: 'rally',
};

/** 거인 사냥꾼과 광전사는 직업보다 성향이 앞서 강한 적에게 달려든다 */
export function stanceFor(classId: ClassId, personality?: MercenaryPersonality): BattleStance {
  // 사제와 기수는 성향과 상관없이 부대를 돕는다
  if (classId === 'cleric' || classId === 'bannerman') return CLASS_STANCE[classId];
  if (personality?.quirks.includes('giant_slayer') || personality?.combatTemperament === 'berserker') {
    return 'hunt_strong';
  }
  return CLASS_STANCE[classId];
}

export const stanceOf = (merc: Mercenary): BattleStance => stanceFor(merc.classId, merc.personality);
