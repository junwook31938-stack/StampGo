import { WEAPONS } from '../data/weapons';
import type { ClassId, Mercenary, PerkId, RaceId } from '../types/game';

export interface PerkSpec {
  name: string;
  desc: string;
  icon: string;
  /** 배울 수 있는 직업. 없으면 누구나 */
  classes?: ClassId[];
}

export const MAX_PERK_LEVEL = 10;
export const MIN_TRAIT_SLOTS = 1;
export const MAX_TRAITS = 3;

/** 전투 수치 기준값 (Lv.1 기본 및 레벨당 증가폭 — 설명 문구와 시뮬레이터가 같은 값을 쓴다) */
export const PERK_TUNING = {
  chainCooldownCut: 1.2,
  chainCooldownStep: 0.3,
  vampireRate: 0.02,
  vampireStep: 0.005,
  giantMult: 1.35,
  giantStep: 0.07,
  backstabMult: 1.4,
  backstabStep: 0.08,
  skyMult: 1.4,
  skyStep: 0.08,
  firstStrikeHp: 0.7,
  firstStrikeMult: 1.2,
  firstStrikeStep: 0.05,
  finisherHp: 0.35,
  finisherMult: 1.35,
  finisherStep: 0.07,
  frenzyPerKill: 0.05,
  frenzyPerKillStep: 0.01,
  frenzyMax: 0.45,
  frenzyMaxStep: 0.09,
  guardianShield: 0.18,
  guardianStep: 0.035,
  thornsRate: 0.35,
  thornsStep: 0.08,
  unyieldingHp: 0.25,
  unyieldingStep: 0.05,
  armorBreakMult: 1.08,
  armorBreakStep: 0.03,
  quickCastRate: 0.85,
  quickCastStep: 0.038,
  quickCastMin: 0.5,
  comboBonus: 1.2,
  comboStep: 0.06,
  tirelessRate: 0.72,
  tirelessStep: 0.05,
  tirelessMin: 0.25,
} as const;

const T = PERK_TUNING;
const clampLv = (level: number) => Math.max(1, Math.min(MAX_PERK_LEVEL, Math.round(level)));
const pct = (mult: number) => Math.round((mult - 1) * 100);

/** 레벨(1~10)에 따른 특성별 실효 수치 계산 */
export function perkScaledValue(id: PerkId, rawLevel = 1): number {
  const n = clampLv(rawLevel) - 1;
  switch (id) {
    case 'chain_strike':
      return Number((T.chainCooldownCut + n * T.chainCooldownStep).toFixed(1));
    case 'vampire':
      return Number((T.vampireRate + n * T.vampireStep).toFixed(4));
    case 'giant_hunter':
      return Number((T.giantMult + n * T.giantStep).toFixed(3));
    case 'backstab':
      return Number((T.backstabMult + n * T.backstabStep).toFixed(3));
    case 'sky_piercer':
      return Number((T.skyMult + n * T.skyStep).toFixed(3));
    case 'first_strike':
      return Number((T.firstStrikeMult + n * T.firstStrikeStep).toFixed(3));
    case 'finisher':
      return Number((T.finisherMult + n * T.finisherStep).toFixed(3));
    case 'frenzy':
      return Number((T.frenzyPerKill + n * T.frenzyPerKillStep).toFixed(3));
    case 'guardian':
      return Number((T.guardianShield + n * T.guardianStep).toFixed(3));
    case 'thorns':
      return Number((T.thornsRate + n * T.thornsStep).toFixed(3));
    case 'unyielding':
      return Number((T.unyieldingHp + n * T.unyieldingStep).toFixed(3));
    case 'armor_break':
      return Number((T.armorBreakMult + n * T.armorBreakStep).toFixed(3));
    case 'quick_cast':
      return Number(Math.max(T.quickCastMin, T.quickCastRate - n * T.quickCastStep).toFixed(3));
    case 'combo_master':
      return Number((T.comboBonus + n * T.comboStep).toFixed(3));
    case 'tireless':
      return Number(Math.max(T.tirelessMin, T.tirelessRate - n * T.tirelessStep).toFixed(3));
  }
}

export function frenzyMaxAt(rawLevel = 1): number {
  const n = clampLv(rawLevel) - 1;
  return Number((T.frenzyMax + n * T.frenzyMaxStep).toFixed(3));
}

/** 레벨별 특성 설명 문구 */
export function perkDesc(id: PerkId, rawLevel = 1): string {
  const lv = clampLv(rawLevel);
  const v = perkScaledValue(id, lv);
  switch (id) {
    case 'chain_strike':
      return `적을 쓰러뜨리면 곧바로 한 번 더 공격하고, 무기 스킬이 ${v}초 빨리 돌아옵니다.`;
    case 'vampire':
      return `준 피해의 ${(v * 100).toFixed(1)}%만큼 체력을 회복합니다.`;
    case 'giant_hunter':
      return `우두머리와 정예에게 주는 피해 +${pct(v)}%.`;
    case 'backstab':
      return `뒤에서 쏘는 적에게 주는 피해 +${pct(v)}%.`;
    case 'sky_piercer':
      return `나는 적에게 주는 피해 +${pct(v)}%. 근접 무기도 나는 적을 제대로 맞힙니다.`;
    case 'first_strike':
      return `체력이 ${Math.round(T.firstStrikeHp * 100)}% 넘게 남은 적에게 주는 피해 +${pct(v)}%.`;
    case 'finisher':
      return `체력이 ${Math.round(T.finisherHp * 100)}% 아래인 적에게 주는 피해 +${pct(v)}%.`;
    case 'frenzy':
      return `적을 쓰러뜨릴 때마다 그 전투 동안 공격력 +${Math.round(v * 100)}% (최대 +${Math.round(frenzyMaxAt(lv) * 100)}%).`;
    case 'guardian':
      return `전투가 시작되면 동료 모두에게 자기 체력의 ${Math.round(v * 100)}%만큼 보호막을 씌웁니다.`;
    case 'thorns':
      return `맞을 때마다 때린 적에게 자기 공격력의 ${Math.round(v * 100)}%를 돌려줍니다.`;
    case 'unyielding':
      return `전투마다 한 번, 쓰러질 순간에 체력 ${Math.round(v * 100)}%로 다시 일어섭니다.`;
    case 'armor_break':
      return `철갑을 무시하고, 모든 적에게 주는 피해 +${pct(v)}%.`;
    case 'quick_cast':
      return `무기 스킬을 ${Math.round((1 / v - 1) * 100)}% 더 자주 씁니다.`;
    case 'combo_master':
      return `COMBO로 주는 피해 +${pct(v)}%.`;
    case 'tireless':
      return `출격으로 쌓이는 피로가 ${Math.round((1 - v) * 100)}% 줄어듭니다.`;
  }
}

/** 무기에 깃들거나 용병이 배우는 특별한 능력 (desc는 Lv.1 기준) */
export const PERKS: Record<PerkId, PerkSpec> = {
  chain_strike: {
    name: '연속 처형',
    icon: '⚔️',
    desc: perkDesc('chain_strike', 1),
    classes: ['rogue', 'archer', 'barbarian', 'warrior'],
  },
  vampire: {
    name: '흡혈',
    icon: '🩸',
    desc: perkDesc('vampire', 1),
  },
  giant_hunter: {
    name: '거인 사냥',
    icon: '👑',
    desc: perkDesc('giant_hunter', 1),
  },
  backstab: {
    name: '배후 습격',
    icon: '🗡️',
    desc: perkDesc('backstab', 1),
  },
  sky_piercer: {
    name: '하늘 꿰뚫기',
    icon: '🦅',
    desc: perkDesc('sky_piercer', 1),
  },
  first_strike: {
    name: '첫 일격',
    icon: '💥',
    desc: perkDesc('first_strike', 1),
  },
  finisher: {
    name: '숨통 끊기',
    icon: '💀',
    desc: perkDesc('finisher', 1),
  },
  frenzy: {
    name: '달아오르는 피',
    icon: '🔥',
    desc: perkDesc('frenzy', 1),
  },
  guardian: {
    name: '수호의 맹세',
    icon: '🛡️',
    desc: perkDesc('guardian', 1),
    classes: ['warrior', 'barbarian', 'mage'],
  },
  thorns: {
    name: '가시 갑옷',
    icon: '🌵',
    desc: perkDesc('thorns', 1),
    classes: ['warrior', 'barbarian'],
  },
  unyielding: {
    name: '꺼지지 않는 불',
    icon: '🕯️',
    desc: perkDesc('unyielding', 1),
  },
  armor_break: {
    name: '갑옷 부수기',
    icon: '🔨',
    desc: perkDesc('armor_break', 1),
  },
  quick_cast: {
    name: '빠른 손놀림',
    icon: '⏳',
    desc: perkDesc('quick_cast', 1),
  },
  combo_master: {
    name: '연계의 달인',
    icon: '⚡',
    desc: perkDesc('combo_master', 1),
  },
  tireless: {
    name: '지치지 않는 몸',
    icon: '🥾',
    desc: perkDesc('tireless', 1),
  },
};

const RACE_SLOT_MOD: Record<RaceId, { delta: number; label?: string }> = {
  human: { delta: 1, label: '인간 적응력 +1' },
  elf: { delta: 0 },
  dwarf: { delta: 0 },
  orc: { delta: -1, label: '오크 한 우물 집중 -1' },
  beastkin: { delta: 0 },
  tiefling: { delta: 0 },
};

/**
 * 용병별 개인 특성 슬롯 상한(1~3칸)과 산출 근거.
 * 기본 2칸 + 종족 보정(인간 +1, 오크 -1) + 성격 보정(냉철함·수련광 +1 / 고독주의·겁쟁이·유품 거부 -1).
 */
export function perkSlotCapDetail(merc: Mercenary): { cap: number; reasons: string[] } {
  let slots = 2;
  const reasons: string[] = ['기본 2칸'];

  const raceMod = RACE_SLOT_MOD[merc.raceId];
  if (raceMod && raceMod.delta !== 0) {
    slots += raceMod.delta;
    if (raceMod.label) reasons.push(raceMod.label);
  }

  const p = merc.personality;
  if (p) {
    if (p.combatTemperament === 'stoic_mind') {
      slots += 1;
      reasons.push('냉철함 +1');
    } else if (p.combatTemperament === 'cowardly') {
      slots -= 1;
      reasons.push('겁쟁이 -1');
    }

    if (p.loungeHabit === 'train_maniac') {
      slots += 1;
      reasons.push('수련광 +1');
    } else if (p.loungeHabit === 'loner') {
      slots -= 1;
      reasons.push('고독주의 -1');
    }

    if (p.quirks.includes('heirloom_refusal')) {
      slots -= 1;
      reasons.push('유품 거부 -1');
    }
  }

  const cap = Math.max(MIN_TRAIT_SLOTS, Math.min(MAX_TRAITS, slots));
  return { cap, reasons };
}

export function perkSlotCap(merc: Mercenary): number {
  return perkSlotCapDetail(merc).cap;
}

/** 용병이 직접 배운 개인 특성 목록 (중복 제거) */
export function learnedPerksOf(merc: Mercenary): PerkId[] {
  const fromList = merc.perks ?? [];
  const fromMap = merc.perkLevels
    ? (Object.entries(merc.perkLevels)
        .filter(([, lv]) => typeof lv === 'number' && lv > 0)
        .map(([id]) => id as PerkId))
    : [];
  const set = new Set<PerkId>([...fromList, ...fromMap]);
  return Array.from(set);
}

/** 용병이 직접 배운 특성 레벨 (미습득 시 0) */
export function learnedPerkLevelOf(merc: Mercenary, id: PerkId): number {
  const explicit = merc.perkLevels?.[id];
  if (typeof explicit === 'number' && explicit > 0) return clampLv(explicit);
  return (merc.perks ?? []).includes(id) ? 1 : 0;
}

/** 무기 특성 보너스(+1레벨, 슬롯 미차지)까지 합친 최종 실효 레벨 (미보유 시 0) */
export function perkLevelOf(merc: Mercenary, id: PerkId): number {
  const learned = learnedPerkLevelOf(merc, id);
  const weaponBonus = WEAPONS[merc.weaponId]?.perk === id ? 1 : 0;
  const total = learned + weaponBonus;
  return total > 0 ? Math.min(MAX_PERK_LEVEL, total) : 0;
}

/** 배운 특성과 무기에 깃든 능력을 합친 목록 */
export function perksOf(merc: Mercenary): PerkId[] {
  const own = learnedPerksOf(merc);
  const fromWeapon = WEAPONS[merc.weaponId]?.perk;
  return fromWeapon && !own.includes(fromWeapon) ? [...own, fromWeapon] : own;
}

/** 전투 시뮬레이터 전달용 특성→실효 레벨 맵 */
export function perkLevelMapOf(merc: Mercenary): Partial<Record<PerkId, number>> {
  const out: Partial<Record<PerkId, number>> = {};
  for (const id of perksOf(merc)) {
    out[id] = perkLevelOf(merc, id);
  }
  return out;
}

export interface MercPerkEntry {
  id: PerkId;
  level: number;
  learnedLevel: number;
  fromWeapon: boolean;
}

/** UI 표시용 상세 특성 엔트리 목록 */
export function perkEntriesOf(merc: Mercenary): MercPerkEntry[] {
  const weaponPerk = WEAPONS[merc.weaponId]?.perk;
  return perksOf(merc).map((id) => ({
    id,
    level: perkLevelOf(merc, id),
    learnedLevel: learnedPerkLevelOf(merc, id),
    fromWeapon: weaponPerk === id,
  }));
}

export const hasPerk = (merc: Mercenary, id: PerkId): boolean => perksOf(merc).includes(id);
