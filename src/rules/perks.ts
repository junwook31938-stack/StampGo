import { WEAPONS } from '../data/weapons';
import type { ClassId, Mercenary, PerkId } from '../types/game';

export interface PerkSpec {
  name: string;
  desc: string;
  icon: string;
  /** 배울 수 있는 직업. 없으면 누구나 */
  classes?: ClassId[];
}

/** 전투 수치. 설명 문구와 시뮬레이터가 같은 값을 쓴다 */
export const PERK_TUNING = {
  chainCooldownCut: 2,
  vampireRate: 0.025,
  giantMult: 1.7,
  backstabMult: 1.8,
  skyMult: 1.8,
  firstStrikeHp: 0.7,
  firstStrikeMult: 1.35,
  finisherHp: 0.35,
  finisherMult: 1.7,
  frenzyPerKill: 0.08,
  frenzyMax: 0.8,
  guardianShield: 0.3,
  thornsRate: 0.6,
  unyieldingHp: 0.4,
  armorBreakMult: 1.15,
  quickCastRate: 0.75,
  comboBonus: 1.4,
  tirelessRate: 0.5,
} as const;

const pct = (mult: number) => Math.round((mult - 1) * 100);
const T = PERK_TUNING;

/** 무기에 깃들거나 용병이 배우는 특별한 능력 */
export const PERKS: Record<PerkId, PerkSpec> = {
  chain_strike: {
    name: '연속 처형',
    icon: '⚔️',
    desc: `적을 쓰러뜨리면 곧바로 한 번 더 공격하고, 무기 스킬이 ${T.chainCooldownCut}초 빨리 돌아옵니다.`,
    classes: ['rogue', 'archer', 'barbarian', 'warrior'],
  },
  vampire: {
    name: '흡혈',
    icon: '🩸',
    desc: `준 피해의 ${T.vampireRate * 100}%만큼 체력을 회복합니다.`,
  },
  giant_hunter: {
    name: '거인 사냥',
    icon: '👑',
    desc: `우두머리와 정예에게 주는 피해 +${pct(T.giantMult)}%.`,
  },
  backstab: {
    name: '배후 습격',
    icon: '🗡️',
    desc: `뒤에서 쏘는 적에게 주는 피해 +${pct(T.backstabMult)}%.`,
  },
  sky_piercer: {
    name: '하늘 꿰뚫기',
    icon: '🦅',
    desc: `나는 적에게 주는 피해 +${pct(T.skyMult)}%. 근접 무기도 나는 적을 제대로 맞힙니다.`,
  },
  first_strike: {
    name: '첫 일격',
    icon: '💥',
    desc: `체력이 ${T.firstStrikeHp * 100}% 넘게 남은 적에게 주는 피해 +${pct(T.firstStrikeMult)}%.`,
  },
  finisher: {
    name: '숨통 끊기',
    icon: '💀',
    desc: `체력이 ${T.finisherHp * 100}% 아래인 적에게 주는 피해 +${pct(T.finisherMult)}%.`,
  },
  frenzy: {
    name: '달아오르는 피',
    icon: '🔥',
    desc: `적을 쓰러뜨릴 때마다 그 전투 동안 공격력 +${T.frenzyPerKill * 100}% (최대 +${T.frenzyMax * 100}%).`,
  },
  guardian: {
    name: '수호의 맹세',
    icon: '🛡️',
    desc: `전투가 시작되면 동료 모두에게 자기 체력의 ${T.guardianShield * 100}%만큼 보호막을 씌웁니다.`,
    classes: ['warrior', 'barbarian', 'mage'],
  },
  thorns: {
    name: '가시 갑옷',
    icon: '🌵',
    desc: `맞을 때마다 때린 적에게 자기 공격력의 ${T.thornsRate * 100}%를 돌려줍니다.`,
    classes: ['warrior', 'barbarian'],
  },
  unyielding: {
    name: '꺼지지 않는 불',
    icon: '🕯️',
    desc: `전투마다 한 번, 쓰러질 순간에 체력 ${T.unyieldingHp * 100}%로 다시 일어섭니다.`,
  },
  armor_break: {
    name: '갑옷 부수기',
    icon: '🔨',
    desc: `철갑을 무시하고, 모든 적에게 주는 피해 +${pct(T.armorBreakMult)}%.`,
  },
  quick_cast: {
    name: '빠른 손놀림',
    icon: '⏳',
    desc: `무기 스킬을 ${Math.round((1 / T.quickCastRate - 1) * 100)}% 더 자주 씁니다.`,
  },
  combo_master: {
    name: '연계의 달인',
    icon: '⚡',
    desc: `COMBO로 주는 피해 +${pct(T.comboBonus)}%.`,
  },
  tireless: {
    name: '지치지 않는 몸',
    icon: '🥾',
    desc: '출격으로 쌓이는 피로가 절반입니다.',
  },
};

export const MAX_TRAITS = 3;

/** 배운 특성과 무기에 깃든 능력을 합친 목록 */
export function perksOf(merc: Mercenary): PerkId[] {
  const own = merc.perks ?? [];
  const fromWeapon = WEAPONS[merc.weaponId]?.perk;
  return fromWeapon && !own.includes(fromWeapon) ? [...own, fromWeapon] : own;
}

export const hasPerk = (merc: Mercenary, id: PerkId): boolean => perksOf(merc).includes(id);
