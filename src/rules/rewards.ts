import { WEAPONS } from '../data/weapons';
import type { Mercenary, PerkId, RewardOption, RewardTheme } from '../types/game';
import { createRng } from '../utils/rng';
import { MAX_TRAITS, PERKS } from './perks';

/** 보상 영입은 길드원이 이 수보다 적을 때만 나온다 */
const RECRUIT_ROSTER_LIMIT = 9;
export const FEAST_RELIEF = 25;
export const PURSE_GOLD = 90;

export const REWARD_THEMES: Record<RewardTheme, { name: string; icon: string; desc: string }> = {
  weapon: { name: '무기', icon: '🗡️', desc: '이기면 능력이 깃든 무기가 보상 후보에 꼭 나옵니다.' },
  trait: { name: '가르침', icon: '📜', desc: '이기면 용병이 배울 특성이 보상 후보에 꼭 나옵니다.' },
  recruit: { name: '인재', icon: '🤝', desc: '이기면 특성을 가진 용병 영입이 보상 후보에 꼭 나옵니다. 자리가 없으면 특성이 나옵니다.' },
};

const RELICS = Object.values(WEAPONS).filter((w) => w.perk);

/**
 * 이긴 뒤 고를 보상 세 가지. 전투 시드로 정해져 새로 고쳐도 바뀌지 않는다.
 * 첫 칸은 의뢰가 약속한 종류, 나머지는 서로 겹치지 않게 뽑는다.
 */
export function rollRewards(input: {
  seed: number;
  theme: RewardTheme;
  survivors: Mercenary[];
  roster: Mercenary[];
  armory: string[];
  scouts: Mercenary[];
}): RewardOption[] {
  const rng = createRng(input.seed ^ 0x5f3759df);
  const pick = <T,>(list: T[]): T | undefined => list[Math.floor(rng() * list.length)];
  const owned = new Set([...input.armory, ...input.roster.map((m) => m.weaponId)]);
  const out: RewardOption[] = [];

  const learnable = (m: Mercenary): PerkId[] =>
    (Object.keys(PERKS) as PerkId[]).filter(
      (id) =>
        !(m.perks ?? []).includes(id) &&
        WEAPONS[m.weaponId]?.perk !== id &&
        (!PERKS[id].classes || PERKS[id].classes.includes(m.classId)) &&
        !out.some((o) => (o.kind === 'trait' || o.kind === 'recruit') && o.perk === id)
    );

  const make = (kind: RewardOption['kind']): RewardOption | undefined => {
    if (kind === 'weapon') {
      const w = pick(RELICS.filter((r) => !owned.has(r.id) && !out.some((o) => o.kind === 'weapon' && o.weaponId === r.id)));
      return w && { kind: 'weapon', weaponId: w.id };
    }
    if (kind === 'trait') {
      const m = pick(
        input.survivors.filter(
          (s) => (s.perks ?? []).length < MAX_TRAITS && !out.some((o) => o.kind === 'trait' && o.mercId === s.id)
        )
      );
      const perk = m && pick(learnable(m));
      return m && perk && { kind: 'trait', mercId: m.id, perk };
    }
    if (kind === 'recruit') {
      if (input.roster.length >= RECRUIT_ROSTER_LIMIT || out.some((o) => o.kind === 'recruit')) return undefined;
      const s = pick(input.scouts);
      const perk = s && pick(learnable(s));
      return s && perk && { kind: 'recruit', scoutId: s.id, perk };
    }
    return out.some((o) => o.kind === kind) ? undefined : { kind };
  };

  const first = make(input.theme) ?? make('trait') ?? make('weapon');
  if (first) out.push(first);
  const pool: RewardOption['kind'][] = ['trait', 'trait', 'weapon', 'weapon', 'recruit', 'feast', 'purse'];
  for (let guard = 0; out.length < 3 && guard < 40; guard++) {
    const option = make(pick(pool)!);
    if (option) out.push(option);
  }
  return out;
}
