import type { ClassId, ForceGroup, GuestMerc, MercenaryPersonality, WeaponStyle } from '../types/game';

/**
 * 전장에 나오는 부대의 표. 적과 아군 병사의 수치, 누구를 노리는지, 의뢰 화면에 적는 설명을 한곳에 둔다.
 * 체력과 공격력은 의뢰의 기준 전력(power)에 곱하는 배율이다.
 */

/** 누구를 먼저 노리는가 */
export type HuntRule = 'near' | 'backline' | 'strong' | 'weak';

export const HUNT_TEXT: Record<HuntRule, string> = {
  near: '가까운 상대부터',
  backline: '뒷열부터',
  strong: '가장 강한 상대부터',
  weak: '다친 상대부터',
};

/** 종류마다 다른 공격 방식 */
export type SpecialId = 'slam' | 'fireball' | 'aim' | 'pounce' | 'charge' | 'vanish' | 'swarm' | 'rise' | 'drain';

/** 준비 시간(cast)이 있는 공격은 떨어질 자리를 미리 보여 준다 */
export const SPECIALS: Record<SpecialId, { every: number; cast: number; radius: number; mult: number; call: string }> = {
  slam: { every: 6, cast: 0.9, radius: 112, mult: 2, call: '땅 내려치기!' },
  fireball: { every: 5, cast: 1, radius: 78, mult: 1.9, call: '주술 불덩이!' },
  aim: { every: 5, cast: 0.9, radius: 0, mult: 2.4, call: '조준 사격!' },
  pounce: { every: 5, cast: 0, radius: 34, mult: 1.5, call: '덮치기!' },
  charge: { every: 6.5, cast: 0.45, radius: 54, mult: 1.6, call: '돌진!' },
  vanish: { every: 11, cast: 0, radius: 0, mult: 1, call: '등 뒤!' },
  swarm: { every: 999, cast: 0, radius: 90, mult: 0.08, call: '' },
  rise: { every: 999, cast: 0, radius: 0, mult: 0.35, call: '다시 일어남' },
  drain: { every: 999, cast: 0, radius: 0, mult: 0.7, call: '' },
};

/** 높이 규칙 */
export const AIR = {
  /** 평소 나는 높이와, 땅의 상대를 공격하러 내려오는 높이 */
  cruise: 72,
  swoop: 10,
  /** 땅에서 휘두른 무기가 닿는 높이 차이 */
  reach: 36,
  /** 하늘의 적에게 뛰어오르는 힘과, 그때 무기를 휘두르는 순간 */
  leapVz: 350,
  leapStrike: 0.36,
  /** 맞아서 떨어지거나 지쳐 내려앉아 있는 시간 */
  downed: 2.4,
  rest: 3.2,
  strikesBeforeRest: 3,
  /** 궁수의 화살이 나는 적을 떨어뜨릴 확률 */
  arrowDown: 0.35,
} as const;

export interface UnitSpec {
  name: string;
  /** minion_ 으로 시작하면 아군 병사 그림 */
  sprite: string;
  /** 산적 한 명을 1로 본 위협량 */
  cost: number;
  hp: number;
  atk: number;
  spd: number;
  range: number;
  hunt: HuntRule;
  classId: ClassId;
  weapon: WeaponStyle;
  size: number;
  cleave?: number;
  interval?: number;
  flying?: boolean;
  special?: SpecialId;
  /** 일반 공격을 많이 막는다 */
  armored?: boolean;
  healer?: boolean;
  /** 야만전사와 거인 사냥꾼이 강한 상대 */
  strong?: boolean;
  boss?: boolean;
  desc: string;
}

export const ENEMY_KINDS = {
  goblin: { name: '고블린', sprite: 'enemy_goblin_infantry', cost: 0.75, hp: 0.75, atk: 0.8, spd: 118, range: 36, hunt: 'near', classId: 'rogue', weapon: 'dagger', size: 1, special: 'swarm', desc: '동료 고블린이 곁에 많을수록 세게 때립니다.' },
  wolf: { name: '늑대', sprite: 'enemy_wild_wolf', cost: 1, hp: 0.6, atk: 1, spd: 175, range: 34, hunt: 'backline', classId: 'rogue', weapon: 'dagger', size: 1.05, special: 'pounce', desc: '앞줄을 뛰어넘어 뒷열을 덮칩니다.' },
  goblin_shaman: { name: '고블린 주술사', sprite: 'enemy_goblin_shaman', cost: 1.5, hp: 0.8, atk: 0.6, spd: 96, range: 190, hunt: 'weak', classId: 'mage', weapon: 'fire_staff', size: 1.05, healer: true, desc: '다친 적을 계속 살려 냅니다. 도적에게 맞으면 치유를 멈춥니다.' },
  bandit: { name: '산적', sprite: 'enemy_bandit_raider', cost: 1, hp: 1, atk: 1, spd: 108, range: 36, hunt: 'near', classId: 'warrior', weapon: 'sword', size: 1.05, desc: '가까운 상대와 맞붙습니다.' },
  crossbow: { name: '산적 석궁병', sprite: 'enemy_mountain_crossbow', cost: 1.3, hp: 0.7, atk: 1.15, spd: 92, range: 250, hunt: 'weak', classId: 'archer', weapon: 'crossbow', size: 1.05, special: 'aim', desc: '멀리서 다친 상대를 겨눠 큰 피해를 줍니다.' },
  assassin: { name: '그림자 암살자', sprite: 'enemy_shadow_assassin', cost: 1.7, hp: 0.8, atk: 1.7, spd: 165, range: 36, hunt: 'backline', classId: 'rogue', weapon: 'dagger', size: 1.05, special: 'vanish', desc: '사라졌다가 궁수, 마법사, 사제의 등 뒤에 나타납니다. 전사가 가까이 있으면 붙잡힙니다.' },
  dark_knight: { name: '흑기사', sprite: 'enemy_dark_knight_captain', cost: 2.4, hp: 1.5, atk: 1.4, spd: 88, range: 44, hunt: 'strong', classId: 'warrior', weapon: 'sword', size: 1.25, armored: true, strong: true, desc: '철갑이 일반 공격을 많이 막습니다. 무기 스킬은 통합니다.' },
  orc: { name: '오크', sprite: 'enemy_orc_warrior', cost: 1.5, hp: 1.4, atk: 1.2, spd: 98, range: 40, hunt: 'near', classId: 'barbarian', weapon: 'greataxe', size: 1.15, desc: '튼튼하고 아프게 때립니다.' },
  berserker: { name: '오크 광전사', sprite: 'enemy_orc_berserker', cost: 2.2, hp: 1.5, atk: 1.9, spd: 122, range: 42, hunt: 'strong', classId: 'barbarian', weapon: 'greataxe', size: 1.2, cleave: 52, strong: true, special: 'charge', desc: '가장 강한 사람에게 돌진해 둘레까지 밀쳐 냅니다.' },
  skeleton: { name: '해골병', sprite: 'enemy_undead_skeleton', cost: 0.75, hp: 0.65, atk: 0.75, spd: 94, range: 36, hunt: 'near', classId: 'warrior', weapon: 'sword', size: 1, special: 'rise', desc: '한 번 쓰러져도 다시 일어납니다. 무기 스킬로 끝내면 못 일어납니다.' },
  leech: { name: '늪 거머리', sprite: 'enemy_swamp_leech', cost: 1.5, hp: 1.9, atk: 0.8, spd: 74, range: 38, hunt: 'weak', classId: 'warrior', weapon: 'sword', size: 1.15, special: 'drain', desc: '느리고 질깁니다. 때린 만큼 피를 빨아 회복합니다.' },
  gargoyle: { name: '가고일', sprite: 'enemy_gargoyle', cost: 1.5, hp: 0.9, atk: 1, spd: 140, range: 40, hunt: 'backline', classId: 'rogue', weapon: 'dagger', size: 1.15, flying: true, desc: '하늘로 앞줄을 넘어 뒷열을 덮칩니다. 내려올 때만 땅에서 닿습니다.' },
  griffin: { name: '그리핀', sprite: 'enemy_griffin', cost: 2, hp: 1.3, atk: 1.3, spd: 150, range: 42, hunt: 'weak', classId: 'rogue', weapon: 'dagger', size: 1.3, flying: true, desc: '날아다니며 다친 상대를 낚아챕니다. 내려올 때만 땅에서 닿습니다.' },
  wyvern: { name: '와이번', sprite: 'enemy_wyvern', cost: 2.5, hp: 1.3, atk: 1.2, spd: 112, range: 170, hunt: 'near', classId: 'mage', weapon: 'fire_staff', size: 1.4, cleave: 70, interval: 1.7, flying: true, desc: '높은 하늘에서 불을 뿜습니다. 쏘거나 뛰어올라야 닿고, 지치면 잠시 내려앉습니다.' },
  golem: { name: '바위 골렘', sprite: 'enemy_rock_golem', cost: 5.5, hp: 6, atk: 2.4, spd: 62, range: 58, hunt: 'near', classId: 'barbarian', weapon: 'hammer', size: 1.9, cleave: 84, interval: 1.9, strong: true, boss: true, special: 'slam', desc: '땅을 내려쳐 둘레를 한꺼번에 쓰러뜨립니다. 도적과 야만전사는 뛰어서 피합니다.' },
  goblin_chief: { name: '고블린 족장', sprite: 'enemy_goblin_shaman', cost: 6, hp: 8, atk: 1.9, spd: 84, range: 180, hunt: 'weak', classId: 'mage', weapon: 'fire_staff', size: 1.6, cleave: 66, interval: 1.5, strong: true, boss: true, special: 'fireball', desc: '사람이 몰린 곳에 주술 불덩이를 떨어뜨립니다.' },
  bandit_king: { name: '산적왕', sprite: 'enemy_orc_warchief', cost: 9, hp: 12, atk: 2.4, spd: 92, range: 58, hunt: 'strong', classId: 'barbarian', weapon: 'greataxe', size: 1.7, cleave: 78, interval: 1.35, armored: true, strong: true, boss: true, special: 'slam', desc: '철갑을 두르고 가장 강한 용병을 상대합니다. 땅을 내려쳐 둘레를 쓰러뜨립니다.' },
} satisfies Record<string, UnitSpec>;

export const SOLDIER_KINDS = {
  spear: { name: '왕국 창병', sprite: 'minion_kingdom_squire', cost: 1, hp: 1.15, atk: 0.9, spd: 100, range: 52, hunt: 'near', classId: 'warrior', weapon: 'sword', size: 1.05, desc: '앞줄에서 버팁니다.' },
  guard: { name: '상단 호위병', sprite: 'minion_merchant_guard', cost: 0.75, hp: 0.8, atk: 0.8, spd: 106, range: 38, hunt: 'near', classId: 'warrior', weapon: 'sword', size: 1, desc: '수는 많지만 금방 쓰러집니다.' },
  ranger: { name: '숲 순찰대', sprite: 'minion_forest_ranger', cost: 1, hp: 0.6, atk: 0.85, spd: 104, range: 235, hunt: 'near', classId: 'archer', weapon: 'bow', size: 1, desc: '활을 쏘고, 나는 적도 잡습니다. 붙으면 약합니다.' },
  acolyte: { name: '종군 수도사', sprite: 'minion_temple_acolyte', cost: 1.3, hp: 0.6, atk: 0.4, spd: 96, range: 190, hunt: 'near', classId: 'cleric', weapon: 'holy_staff', size: 1, healer: true, desc: '다친 사람을 조금씩 치유합니다.' },
  sky_rider: { name: '왕국 그리핀', sprite: 'minion_sky_griffin', cost: 2, hp: 1.3, atk: 1.5, spd: 150, range: 42, hunt: 'backline', classId: 'rogue', weapon: 'dagger', size: 1.3, flying: true, desc: '하늘로 앞줄을 넘어 적의 궁수와 주술사를 덮치고, 나는 적과 맞붙습니다.' },
} satisfies Record<string, UnitSpec>;

export type EnemyKindId = keyof typeof ENEMY_KINDS;
export type SoldierKindId = keyof typeof SOLDIER_KINDS;

/** 전투 수치 */
export const FORCE_TUNING = {
  enemyHp: 69,
  enemyAtk: 0.94,
  soldierHp: 11,
  soldierAtk: 1.7,
  /** 부대 싸움에서 내 용병이 쉽게 죽지 않도록 하는 체력 배율 */
  mercHp: 1.4,
  /** 의뢰에 이미 와 있는 다른 용병 */
  guestHp: 20,
  guestAtk: 2.4,
  rivalHp: 260,
  rivalAtk: 1.6,
  rivalCost: 4.5,
  armoredMult: 0.4,
  rogueVsBackline: 3,
  archerVsFlying: 3,
  barbarianVsStrong: 2.4,
  /** 한 번 치유할 때 대상 최대 체력의 비율 */
  clericHeal: 0.085,
  acolyteHeal: 0.07,
  shamanHeal: 0.14,
  bossHealRate: 0.15,
  /** 기수 둘레 아군의 공격력과 빠르기 */
  bannerRadius: 250,
  bannerAtk: 1.42,
  bannerSpeed: 1.15,
  /** 전사 둘레 아군이 받는 피해 */
  guardRadius: 180,
  guardTaken: 0.6,
  /** 뒷열을 노리던 적이 전사에게 붙잡히는 거리 */
  tauntRadius: 150,
  /** 아군 전체가 이 비율 이하로 남으면 철수한다 */
  retreatRatio: 0.25,
  /** 병사가 모두 살아 돌아왔을 때 보수의 이 비율을 더 받는다 */
  survivorBonus: 0.4,
} as const;

/** 다른 길드 용병의 성격. 어디서 만나든 생김새가 같도록 한 값만 쓴다 */
export const GUEST_PERSONALITY: MercenaryPersonality = { combatTemperament: 'aggressive', loungeHabit: 'loner', quirks: [] };

/** 다른 길드의 용병. 아군으로 먼저 와 있거나, 적에게 고용되어 나타난다 */
export const GUEST_MERCS: GuestMerc[] = [
  { id: 'gst_hagen', name: '하겐', epithet: '떠돌이 방패', raceId: 'human', classId: 'warrior', weaponId: 'iron_sword' },
  { id: 'gst_sera', name: '세라', epithet: '은빛 시위', raceId: 'elf', classId: 'archer', weaponId: 'hunter_bow' },
  { id: 'gst_morgan', name: '모르간', epithet: '잿불 점술가', raceId: 'tiefling', classId: 'mage', weaponId: 'oak_staff' },
  { id: 'gst_rokk', name: '로크', epithet: '빚쟁이 도끼', raceId: 'orc', classId: 'barbarian', weaponId: 'raider_greataxe' },
  { id: 'gst_finn', name: '핀', epithet: '웃는 칼', raceId: 'beastkin', classId: 'rogue', weaponId: 'shadow_dagger' },
  { id: 'gst_dagna', name: '다그나', epithet: '갱도의 망치', raceId: 'dwarf', classId: 'warrior', weaponId: 'golden_warhammer' },
  { id: 'gst_ilse', name: '일제', epithet: '서리 손끝', raceId: 'human', classId: 'mage', weaponId: 'frost_staff' },
  { id: 'gst_odile', name: '오딜', epithet: '맨발의 사제', raceId: 'elf', classId: 'cleric', weaponId: 'holy_scepter' },
  { id: 'gst_brandt', name: '브란트', epithet: '찢어진 깃발', raceId: 'human', classId: 'bannerman', weaponId: 'war_banner' },
  { id: 'gst_vargo', name: '바르고', epithet: '늑대 사냥꾼', raceId: 'beastkin', classId: 'archer', weaponId: 'hunter_bow' },
];

export function specOf(group: ForceGroup, side: 'ally' | 'enemy'): UnitSpec | undefined {
  const table: Record<string, UnitSpec> = side === 'ally' ? SOLDIER_KINDS : ENEMY_KINDS;
  return table[group.kind];
}

export const groupName = (group: ForceGroup, side: 'ally' | 'enemy'): string =>
  group.name ?? group.guest?.name ?? specOf(group, side)?.name ?? '';

export const headcount = (groups: ForceGroup[]): number => groups.reduce((sum, g) => sum + g.count, 0);

/** 부대가 풀어야 할 문제. 보이는 적에서만 뽑는다 */
export interface Threat {
  id: 'flying' | 'healer' | 'armored' | 'backline' | 'strong' | 'swarm';
  text: string;
  /** 이 문제를 잘 푸는 직업 */
  classes: ClassId[];
}

export function threatsOf(enemies: ForceGroup[]): Threat[] {
  const seen = enemies.filter((g) => !g.hidden);
  const some = (test: (s: UnitSpec) => boolean | undefined) =>
    seen.some((g) => {
      const s = specOf(g, 'enemy');
      return s ? test(s) : false;
    });
  const out: Threat[] = [];
  if (some((s) => s.flying)) out.push({ id: 'flying', text: '하늘을 나는 적', classes: ['archer', 'mage', 'barbarian', 'rogue'] });
  if (some((s) => s.healer)) out.push({ id: 'healer', text: '치유하는 적', classes: ['rogue'] });
  if (some((s) => s.armored)) out.push({ id: 'armored', text: '철갑을 두른 적', classes: ['mage'] });
  if (some((s) => s.hunt === 'backline')) out.push({ id: 'backline', text: '뒷열을 노리는 적', classes: ['warrior'] });
  if (some((s) => s.strong) || seen.some((g) => g.guest)) out.push({ id: 'strong', text: '유난히 강한 적', classes: ['barbarian'] });
  if (headcount(seen) >= 12) out.push({ id: 'swarm', text: '많은 수', classes: ['mage', 'bannerman'] });
  return out;
}

/** 이미 와 있는 부대가 스스로 맡을 수 있는 문제인지 */
export function coveredByAllies(threat: Threat, allies: ForceGroup[]): boolean {
  if (allies.some((g) => g.guest && threat.classes.includes(g.guest.classId))) return true;
  return threat.id === 'flying' && allies.some((g) => (g.kind === 'ranger' && g.count >= 3) || g.kind === 'sky_rider');
}

export const canHeal = (allies: ForceGroup[]): boolean => allies.some((g) => g.kind === 'acolyte');
