import { WEAPONS } from '../data/weapons';
import type { Contract, Mercenary, PerkId, RewardOption, RewardTheme } from '../types/game';
import { createRng } from '../utils/rng';
import { MAX_PERK_LEVEL, PERKS, learnedPerkLevelOf, learnedPerksOf, perkSlotCap } from './perks';

/** 할인 영입 추천서의 계약금 */
export const RECRUIT_VOUCHER_COST = 130;
export const FEAST_RELIEF = 18;
export const MEDKIT_HEAL = 16;
export const DRILL_EXP = 38;
export const PURSE_GOLD_LOW = 55;
export const PURSE_GOLD_HIGH = 80;
/** 예전 화면 코드가 읽는 이름. 실제 금액은 보상의 amount 를 쓴다 */
export const PURSE_GOLD = PURSE_GOLD_LOW;

const DEFAULT_ROSTER_CAP = 8;

export const REWARD_THEMES: Record<RewardTheme, { name: string; icon: string; desc: string }> = {
  weapon: { name: '무기', icon: '🗡️', desc: '★3 이상이나 우두머리 의뢰를 이기면 능력이 깃든 무기가 보상 후보에 나옵니다.' },
  trait: { name: '가르침', icon: '📜', desc: '★2 이상이나 우두머리 의뢰를 이기면 용병이 배울 특성이 보상 후보에 나옵니다.' },
  recruit: {
    name: '인재',
    icon: '🤝',
    desc: `이기면 할인 영입 추천서(${RECRUIT_VOUCHER_COST}G)가 보상 후보에 나옵니다. 자리가 없으면 다른 보상이 나옵니다.`,
  },
};

const RELICS = Object.values(WEAPONS).filter((w) => w.perk);

/**
 * 이긴 뒤 고를 보상 세 가지. 전투 시드로 정해져 새로 고쳐도 바뀌지 않는다.
 * 첫 칸은 의뢰가 약속한 종류(난도가 허락할 때), 나머지는 종류가 겹치지 않게 뽑는다.
 * 낮은 난도는 길드 살림에 보태는 보상이, 높은 난도는 유물 무기와 특성이 나온다.
 */
export function rollRewards(input: {
  seed: number;
  theme: RewardTheme;
  survivors: Mercenary[];
  roster: Mercenary[];
  armory: string[];
  scouts: Mercenary[];
  difficulty?: number;
  contractKind?: Contract['kind'];
  maxRosterCap?: number;
}): RewardOption[] {
  const rng = createRng(input.seed ^ 0x5f3759df);
  const pick = <T,>(list: T[]): T | undefined => list[Math.floor(rng() * list.length)];
  const owned = new Set([...input.armory, ...input.roster.map((m) => m.weaponId)]);
  const out: RewardOption[] = [];

  const difficulty = input.difficulty ?? 1;
  const boss = input.contractKind === 'midboss' || input.contractKind === 'stageboss';
  const weaponOpen = difficulty >= 3 || boss;
  const traitOpen = difficulty >= 2 || boss;

  /** 용병이 고를 수 있는 가르침: 빈 슬롯에 새로 배우거나, 배운 특성의 레벨을 올린다 */
  const teachable = (s: Mercenary) => {
    const learned = learnedPerksOf(s);
    const upgradeable = learned.filter((id) => learnedPerkLevelOf(s, id) < MAX_PERK_LEVEL);
    // 무기에 붙은 특성도 따로 배워 레벨을 쌓을 수 있다
    const newLearnable =
      learned.length < perkSlotCap(s)
        ? (Object.keys(PERKS) as PerkId[]).filter(
            (id) => !learned.includes(id) && (!PERKS[id].classes || PERKS[id].classes.includes(s.classId))
          )
        : [];
    return { upgradeable, newLearnable };
  };

  const make = (kind: RewardOption['kind']): RewardOption | undefined => {
    if (out.some((o) => o.kind === kind)) return undefined;
    switch (kind) {
      case 'weapon': {
        if (!weaponOpen) return undefined;
        const w = pick(RELICS.filter((r) => !owned.has(r.id)));
        return w && { kind, weaponId: w.id };
      }
      case 'trait': {
        if (!traitOpen) return undefined;
        const m = pick(
          input.survivors.filter((s) => {
            const t = teachable(s);
            return t.upgradeable.length > 0 || t.newLearnable.length > 0;
          })
        );
        if (!m) return undefined;
        const { upgradeable, newLearnable } = teachable(m);
        const isUpgrade = upgradeable.length > 0 && (newLearnable.length === 0 || rng() < 0.45);
        const perk = pick(isUpgrade ? upgradeable : newLearnable)!;
        const nextLevel = isUpgrade ? learnedPerkLevelOf(m, perk) + 1 : 1;
        return { kind, mercId: m.id, perk, nextLevel, isUpgrade };
      }
      case 'recruit': {
        if (input.roster.length >= (input.maxRosterCap ?? DEFAULT_ROSTER_CAP)) return undefined;
        const s = pick(input.scouts);
        return s && { kind, scoutId: s.id, cost: RECRUIT_VOUCHER_COST };
      }
      case 'medkit': {
        const hurt = [...input.survivors].sort((a, b) => b.injury - a.injury)[0];
        return hurt && { kind, mercId: hurt.id, healInjury: MEDKIT_HEAL };
      }
      case 'drill': {
        const m = pick(input.survivors);
        return m && { kind, mercId: m.id, expGain: DRILL_EXP };
      }
      case 'feast':
        return { kind, relief: FEAST_RELIEF };
      case 'purse':
        return { kind, amount: difficulty >= 3 ? PURSE_GOLD_HIGH : PURSE_GOLD_LOW };
    }
  };

  const add = (option: RewardOption | undefined) => {
    if (option) out.push(option);
  };

  add(make(input.theme));
  // 어려운 의뢰는 유물 무기나 특성이 적어도 하나 나온다
  if ((difficulty >= 3 || boss) && !out.some((o) => o.kind === 'weapon' || o.kind === 'trait')) {
    const first: RewardOption['kind'] = rng() < 0.5 ? 'weapon' : 'trait';
    add(make(first) ?? make(first === 'weapon' ? 'trait' : 'weapon'));
  }

  const pool: RewardOption['kind'][] =
    difficulty >= 3 || boss
      ? ['weapon', 'weapon', 'trait', 'trait', 'recruit', 'medkit', 'drill', 'feast', 'purse']
      : ['medkit', 'medkit', 'drill', 'drill', 'feast', 'feast', 'purse', 'purse', 'recruit', 'trait'];
  for (let guard = 0; out.length < 3 && guard < 40; guard++) add(make(pick(pool)!));
  // 뽑기가 빗나가도 만들 수 있는 보상으로 세 칸을 채운다
  for (const kind of pool) if (out.length < 3) add(make(kind));
  return out;
}
