import type { Contract, ForceGroup, GuestRecord, RaidFrontId } from '../types/game';
import { headcount } from './forces';
import { STAGE_1, freeGuests, rivalLine } from './stage';

/**
 * 산적왕 추적도(0~100)와 3개 전선 총력 출격 규칙.
 * stage.ts 와 서로 불러 쓰므로, 두 파일 모두 상대의 값은 함수 안에서만 읽는다.
 */
export const CLUE_MILESTONES = { midBoss: 40, stageBoss: 100 } as const;
/** 성문·측면 전선을 이길 때마다 본진 적 전력이 약해지는 % */
export const RAID_WING_DEBUFF_PCT = 12;
export const CLUE_REWARD_BY_DIFFICULTY: Record<number, number> = { 1: 8, 2: 11, 3: 15, 4: 20, 5: 25 };
export const BANDIT_FACTION_CLUE_BONUS = 5;
export const MIDBOSS_CLUE_BONUS = 25;
export const INVASION_CLUE_BONUS = 16;
export const INTEL_ROOM_CLUE_PER_LEVEL = 3;
export const SCOUT_STAFF_CLUE_BONUS = 2;

const BANDIT_FACTION = '검은 송곳니 산적단';

/** 의뢰에 이겼을 때 오르는 추적도 */
export function clueGainForContract(contract: Contract): number {
  if (contract.kind === 'midboss') return MIDBOSS_CLUE_BONUS;
  if (contract.kind === 'invasion') return INVASION_CLUE_BONUS;
  if ((contract.kind ?? 'normal') !== 'normal') return 0;
  return (
    (CLUE_REWARD_BY_DIFFICULTY[contract.difficulty] ?? 8) +
    (contract.factionName === BANDIT_FACTION ? BANDIT_FACTION_CLUE_BONUS : 0)
  );
}

export function isMidBossUnlocked(turn: number, bossClues: number): boolean {
  return bossClues >= CLUE_MILESTONES.midBoss || turn >= STAGE_1.midBoss.from;
}

export function isStageBossUnlocked(turn: number, bossClues: number): boolean {
  return bossClues >= CLUE_MILESTONES.stageBoss || turn >= STAGE_1.boss.from;
}

export interface RaidFrontMeta {
  id: RaidFrontId;
  order: number;
  name: string;
  subtitle: string;
  roleDesc: string;
  required: boolean;
  maxSlots: number;
}

export const STAGE_1_RAID_FRONTS: Record<RaidFrontId, RaidFrontMeta> = {
  gate: {
    id: 'gate',
    order: 1,
    name: '제1전선 · 성문 돌파조',
    subtitle: '정면 성벽 방어선',
    roleDesc: `승리 시 본진 적 전력 -${RAID_WING_DEBUFF_PCT}% 약화`,
    required: false,
    maxSlots: 3,
  },
  citadel: {
    id: 'citadel',
    order: 2,
    name: '제2전선 · 요새 본진',
    subtitle: '산적왕 크라그 직접 격파',
    roleDesc: '필수 편성(1~4명) · 승리 시 스테이지 1 클리어!',
    required: true,
    maxSlots: 4,
  },
  flank: {
    id: 'flank',
    order: 3,
    name: '제3전선 · 측면 협곡 기습조',
    subtitle: '산악 우회로 · 비행 괴수 저지',
    roleDesc: `승리 시 본진 적 전력 -${RAID_WING_DEBUFF_PCT}% 약화`,
    required: false,
    maxSlots: 3,
  },
};

type FrontDetail = Pick<
  Contract,
  | 'title'
  | 'description'
  | 'requestNote'
  | 'thanksNote'
  | 'terrainId'
  | 'difficulty'
  | 'enemyPowerPerUnit'
  | 'enemyPowerMult'
  | 'enemies'
  | 'allies'
  | 'namedBoss'
  | 'rewardGold'
  | 'rewardRenown'
  | 'fatigueCost'
>;

function toContract(frontId: RaidFrontId, turn: number, detail: FrontDetail): Contract {
  return {
    ...detail,
    id: `c_raid_${frontId}_${turn}`,
    client: '왕도 수비대',
    factionName: BANDIT_FACTION,
    travelTurns: 0,
    returnTurns: 0,
    slots: STAGE_1_RAID_FRONTS[frontId].maxSlots,
    enemyCount: headcount(detail.enemies.filter((g) => !g.hidden)),
    isBlind: false,
    expiresTurn: STAGE_1.endTurn,
    kind: 'stageboss',
  };
}

function createGate(): FrontDetail {
  return {
    title: '요새 성문 돌파전',
    description: '정면 성벽을 지키는 산적 수비대를 뚫습니다. 이기면 본진의 적이 약해집니다.',
    requestNote: '성문을 붙잡아 두면 본진으로 가는 증원이 끊긴다.',
    thanksNote: '성문이 무너졌다. 놈들의 증원은 더 오지 않는다.',
    terrainId: 'rampart',
    difficulty: 4,
    enemyPowerPerUnit: 115,
    enemies: [
      { kind: 'bandit', count: 6 },
      { kind: 'dark_knight', count: 2 },
      { kind: 'crossbow', count: 3 },
      { kind: 'assassin', count: 2, hidden: true, hint: '순찰병이 소리 없이 사라지고 있습니다.' },
    ],
    allies: [
      { kind: 'spear', count: 6 },
      { kind: 'ranger', count: 2 },
    ],
    rewardGold: 220,
    rewardRenown: 20,
    fatigueCost: 34,
  };
}

function createFlank(): FrontDetail {
  return {
    title: '측면 협곡 기습전',
    description: '산악 우회로의 오크 용병과 비행 괴수를 막습니다. 이기면 본진의 적이 약해집니다.',
    requestNote: '협곡의 괴수가 본진에 날아들기 전에 잡아 두어야 한다.',
    thanksNote: '협곡의 하늘이 비었다. 본진은 등 뒤를 걱정하지 않아도 된다.',
    terrainId: 'mountain',
    difficulty: 4,
    enemyPowerPerUnit: 115,
    enemies: [
      { kind: 'orc', count: 3 },
      { kind: 'wyvern', count: 2 },
      { kind: 'crossbow', count: 3 },
      { kind: 'gargoyle', count: 2, hidden: true, hint: '한밤에 날갯짓 소리를 들은 사람이 있습니다.' },
    ],
    allies: [
      { kind: 'guard', count: 5 },
      { kind: 'sky_rider', count: 2 },
    ],
    rewardGold: 220,
    rewardRenown: 20,
    fatigueCost: 34,
  };
}

function createCitadel(guests: Record<string, GuestRecord>, debuffPct: number): FrontDetail {
  // 마지막 싸움에는 낯익은 얼굴이 저마다 한쪽 편에 선다
  const [friend, rival] = freeGuests(guests, []).sort(
    (a, b) => (guests[b.id]?.together ?? 0) - (guests[a.id]?.together ?? 0)
  );
  const hidden: ForceGroup = rival
    ? {
        kind: 'merc',
        count: 1,
        guest: rival,
        hidden: true,
        line: rivalLine(guests[rival.id]),
        bounty: 150,
        hint: '산적왕이 이름난 용병을 사들였다는 소문이 있습니다.',
      }
    : { kind: 'assassin', count: 3, hidden: true, hint: '순찰병이 소리 없이 사라지고 있습니다.' };

  return {
    title: '산적왕의 요새 공략',
    namedBoss: STAGE_1.boss.name,
    description: `산적왕의 본진입니다. ${STAGE_1.endTurn}턴 안에 쓰러뜨려야 스테이지를 넘어갑니다.`,
    requestNote: '산적왕의 본거지를 찾았다. 이 싸움에 변경의 운명이 걸려 있다.',
    thanksNote: '산적왕의 깃발이 내려갔다. 변경은 그대들을 잊지 않을 것이다.',
    terrainId: 'rampart',
    difficulty: 5,
    enemyPowerPerUnit: 148,
    enemyPowerMult: debuffPct > 0 ? Number((1 - debuffPct / 100).toFixed(2)) : 1,
    enemies: [
      { kind: 'bandit_king', count: 1, name: STAGE_1.boss.name },
      { kind: 'bandit', count: 7 },
      { kind: 'crossbow', count: 3 },
      { kind: 'dark_knight', count: 1 },
      hidden,
    ],
    allies: [
      ...(friend ? [{ kind: 'merc', count: 1, guest: friend }] : []),
      { kind: 'spear', count: 7 },
      { kind: 'ranger', count: 3 },
    ],
    rewardGold: 1200,
    rewardRenown: 100,
    fatigueCost: 42,
  };
}

/** 전선 하나의 실전 의뢰서. citadelDebuffPct 는 본진에만 적용된다 */
export function createStage1RaidContract(
  frontId: RaidFrontId,
  turn: number,
  guests: Record<string, GuestRecord>,
  citadelDebuffPct = 0
): Contract {
  const detail =
    frontId === 'gate' ? createGate() : frontId === 'flank' ? createFlank() : createCitadel(guests, citadelDebuffPct);
  return toContract(frontId, turn, detail);
}

export function createStage1RaidContracts(
  turn: number,
  guests: Record<string, GuestRecord>,
  citadelDebuffPct = 0
): Record<RaidFrontId, Contract> {
  return {
    gate: createStage1RaidContract('gate', turn, guests, citadelDebuffPct),
    citadel: createStage1RaidContract('citadel', turn, guests, citadelDebuffPct),
    flank: createStage1RaidContract('flank', turn, guests, citadelDebuffPct),
  };
}
