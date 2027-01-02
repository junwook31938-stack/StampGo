import type {
  Contract,
  ContractObjective,
  Expedition,
  ForceGroup,
  GuestMerc,
  GuestRecord,
  FallenMercenary,
  InvasionPenalty,
  Mercenary,
  StageFailReason,
  StageStats,
  TerrainId,
  RewardTheme,
} from '../types/game';
import {
  ENEMY_KINDS,
  FORCE_TUNING,
  GUEST_MERCS,
  SOLDIER_KINDS,
  coveredByAllies,
  headcount,
  threatsOf,
  type EnemyKindId,
  type SoldierKindId,
} from './forces';
import { CLUE_MILESTONES, isMidBossUnlocked } from './raid';
import { OBJECTIVE_META } from './objectives';

/**
 * 스테이지 1 (1~50턴) 규칙.
 * 화면과 저장소에 의존하지 않는 순수 함수만 둔다. 난이도와 경제 수치는 모두 이 파일에서 조정한다.
 */
export const STAGE_1 = {
  number: 1,
  title: '변경의 산적왕',
  endTurn: 50,
  startGold: 680,
  hireCost: 240,
  payInterval: 7,
  boardSize: 4,
  midBoss: { from: 15, until: 25 },
  boss: { from: 35, name: '산적왕 크라그' },
  /** 누적 부상이 이 값 이상이면 은퇴 */
  retireInjury: 70,
  /** 출격 한 번으로 얻는 경험치. 한 턴에 여러 번 출격할 수 있어 낮게 잡는다 */
  winExp: 26,
  loseExp: 12,
} as const;

export const EMPTY_STAGE_STATS: StageStats = {
  sorties: 0,
  wins: 0,
  losses: 0,
  goldEarned: 0,
  wagesPaid: 0,
};

interface ContractTemplate {
  title: string;
  client: string;
  factionName: string;
  description: string;
  requestNote: string;
  thanksNote: string;
  terrainId: TerrainId;
  /** 늘 나오는 적 */
  grunt: EnemyKindId;
  /** 이 가운데 한두 가지가 섞여, 누구를 보낼지가 달라진다 */
  spices: EnemyKindId[];
  /** 특수 전투 목표 (미지정 시 annihilate) */
  objective?: ContractObjective;
  objectiveDurationSec?: number;
}

const TEMPLATES: ContractTemplate[] = [
  {
    title: '고블린 정찰대 소탕',
    client: '북부 변경 백작령',
    factionName: '푸른이빨 고블린 부족',
    description: '숲길의 보급 마차를 노리는 고블린 무리를 토벌합니다.',
    requestNote: '이번 달에만 마차를 세 대나 잃었소. 겨울 식량이 끊기기 전에 숲길을 열어 주시오.',
    thanksNote: '오늘 아침 첫 마차가 무사히 도착했소. 변경의 모두가 고마워하고 있소.',
    terrainId: 'forest',
    grunt: 'goblin',
    spices: ['wolf', 'goblin_shaman', 'griffin'],
  },
  {
    title: '약초꾼 호송',
    client: '회색 탑 마도회',
    factionName: '푸른이빨 고블린 부족',
    description: '늪지로 들어간 약초꾼들을 무사히 데리고 나옵니다.',
    requestNote: '약초를 캐러 간 제자 둘이 돌아오지 않습니다. 늪에서 고블린 발자국을 봤다는 사람이 있어요.',
    thanksNote: '두 아이 모두 진흙투성이로 돌아왔어요. 정말 고맙습니다.',
    terrainId: 'swamp',
    grunt: 'goblin',
    spices: ['wolf', 'goblin_shaman', 'griffin'],
  },
  {
    title: '성문 야간 방어전',
    client: '왕도 수비대',
    factionName: '검은 송곳니 산적단',
    description: '성벽 밖을 포위한 산적의 공세를 막아냅니다.',
    requestNote: '오늘 밤 산적이 성문을 친다는 첩보가 들어왔다. 해가 뜰 때까지만 버텨 다오.',
    thanksNote: '성문은 멀쩡하다. 덕분에 시민들은 아무것도 모르고 푹 잤다.',
    terrainId: 'rampart',
    grunt: 'bandit',
    spices: ['crossbow', 'assassin', 'dark_knight'],
    objective: 'defend_gate',
    objectiveDurationSec: OBJECTIVE_META.defend_gate.defaultDurationSec,
  },
  {
    title: '상단 보급 마차 호위',
    client: '상인 조합',
    factionName: '푸른이빨 고블린 부족',
    description: '보급품을 실은 상단 마차를 숲길 너머 안전 지대까지 호위합니다.',
    requestNote: '겨울을 날 물건이 이 마차 한 대에 전부 실려 있습니다. 바퀴 하나라도 성하게 숲을 빠져나가게 해 주십시오.',
    thanksNote: '마차가 무사히 장터에 들어섰습니다! 올겨울 마을 곳간은 걱정 없겠습니다.',
    terrainId: 'forest',
    grunt: 'goblin',
    spices: ['wolf', 'bandit', 'crossbow'],
    objective: 'escort',
    objectiveDurationSec: OBJECTIVE_META.escort.defaultDurationSec,
  },
  {
    title: '산길 통행세 분쟁',
    client: '상인 조합',
    factionName: '검은 송곳니 산적단',
    description: '산길을 막고 통행세를 뜯는 산적을 몰아냅니다.',
    requestNote: '통행세가 짐값보다 비싸졌습니다! 놈들을 쫓아내 주시면 섭섭지 않게 드리지요.',
    thanksNote: '오늘은 한 푼도 안 뜯기고 고개를 넘었습니다. 약속한 돈입니다!',
    terrainId: 'mountain',
    grunt: 'bandit',
    spices: ['crossbow', 'assassin', 'dark_knight'],
  },
  {
    title: '묘지기의 구조 요청',
    client: '성당 기사단',
    factionName: '잿빛 언데드 군단',
    description: '밤마다 일어나는 망자들을 다시 잠재웁니다.',
    requestNote: '묘지기 노인이 종탑에 갇혀 사흘째 종을 울리고 있습니다. 부디 서둘러 주십시오.',
    thanksNote: '종소리가 멎었습니다. 노인은 따뜻한 죽을 먹고 잠들었습니다.',
    terrainId: 'night',
    grunt: 'skeleton',
    spices: ['leech', 'gargoyle', 'dark_knight', 'assassin'],
  },
  {
    title: '오크 약탈대 추격',
    client: '북부 변경 백작령',
    factionName: '붉은도끼 오크 부족',
    description: '마을을 털고 달아나는 오크 약탈대를 따라잡습니다.',
    requestNote: '놈들이 마을의 씨앗 곡식까지 가져갔소. 산을 넘기 전에 따라잡아야 하오.',
    thanksNote: '곡식 자루를 되찾았소. 내년 봄에도 밭을 갈 수 있게 됐소.',
    terrainId: 'mountain',
    grunt: 'orc',
    spices: ['berserker', 'wyvern', 'goblin_shaman', 'wolf'],
  },
];

/** 침공 의뢰는 초반부가 지난 이 턴부터 나온다 */
export const INVASION_START_TURN = 10;

interface InvasionTemplate extends ContractTemplate {
  penalty: InvasionPenalty;
}

const INVASION_TEMPLATES: InvasionTemplate[] = [
  {
    title: '[침공] 산적단 성문 급습',
    client: '길드 방위대',
    factionName: '검은 송곳니 산적단',
    description: '산적단이 성문으로 몰려옵니다. 성문이 뚫리기 전에 막아야 합니다.',
    requestNote: '놈들이 성문 앞까지 왔습니다! 지금 막지 않으면 길드 창고까지 털립니다.',
    thanksNote: '놈들이 물러갔습니다. 창고도 사람도 무사합니다.',
    terrainId: 'rampart',
    objective: 'defend_gate',
    objectiveDurationSec: OBJECTIVE_META.defend_gate.defaultDurationSec,
    grunt: 'bandit',
    spices: ['crossbow', 'assassin', 'dark_knight'],
    penalty: { summary: '골드 -140G · 명성 -8 · 장물 1개 약탈', goldLoss: 140, renownLoss: 8, loseLootCount: 1 },
  },
  {
    title: '[침공] 오크 약탈대 변경 침공',
    client: '북부 변경 백작령',
    factionName: '붉은도끼 오크 부족',
    description: '산을 넘어온 오크 약탈대를 국경에서 섬멸합니다.',
    requestNote: '오크가 고개를 넘었소. 마을에 닿기 전에 쳐 주시오.',
    thanksNote: '약탈대가 흩어졌소. 변경이 그대들에게 빚을 졌소.',
    terrainId: 'mountain',
    objective: 'annihilate',
    grunt: 'orc',
    spices: ['berserker', 'wyvern'],
    penalty: { summary: '명성 -12 · 대기 용병 전원 피로 +12', renownLoss: 12, fatigueAll: 12 },
  },
  {
    title: '[침공] 고블린 화공대 수송 습격',
    client: '상인 조합',
    factionName: '푸른이빨 고블린 부족',
    description: '횃불을 든 고블린 화공대를 뚫고 수송 마차를 지켜 냅니다.',
    requestNote: '고블린들이 기름통을 들고 수송로에 진을 쳤습니다. 마차가 타 버리면 끝장입니다!',
    thanksNote: '마차에 그을음 하나 없습니다. 조합이 이 은혜를 기억하겠습니다.',
    terrainId: 'forest',
    objective: 'escort',
    objectiveDurationSec: OBJECTIVE_META.escort.defaultDurationSec,
    grunt: 'goblin',
    spices: ['wolf', 'goblin_shaman'],
    penalty: { summary: '골드 -100G · 용병 2명 부상 +14 · 추적도 -10%', goldLoss: 100, injuryRandom: 14, clueLoss: 10 },
  },
];

type Rank = 1 | 2 | 3 | 4;

/** 난이도별 위협량. 1.0 = 산적 1명 */
const RANK_THREAT: Record<Rank, [number, number]> = {
  1: [4, 5.4],
  2: [9.5, 12.5],
  3: [13, 16.5],
  4: [20, 25],
};

/** 턴이 지날수록 어려운 의뢰가 섞이는 비율 */
function rollRank(turn: number, slot: number): Rank {
  const r = Math.random();
  if (turn <= 10) return slot === 0 || r < 0.5 ? 1 : 2;
  if (turn <= 22) return r < 0.3 ? 1 : r < 0.75 ? 2 : 3;
  if (turn <= 34) return r < 0.15 ? 1 : r < 0.5 ? 2 : r < 0.85 ? 3 : 4;
  return r < 0.3 ? 2 : r < 0.7 ? 3 : 4;
}

/** 난이도별로 내 용병을 보낼 수 있는 자리 */
const RANK_SLOTS: Record<Rank, number> = { 1: 2, 2: 3, 3: 3, 4: 4 };
/** 숨은 적이 섞일 확률 */
const RANK_HIDDEN: Record<Rank, number> = { 1: 0.2, 2: 0.45, 3: 0.65, 4: 0.75 };

function enemyPowerAt(turn: number): number {
  return Math.round(52 + turn * 2.15);
}

const pick = <T,>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];
const between = (lo: number, hi: number) => lo + Math.random() * (hi - lo);
const countFor = (budget: number, cost: number) => Math.max(1, Math.round(budget / cost));

/** 먼저 와 있는 부대의 종류. 저마다 빠진 역할이 있다 */
const SQUADS: { kind: SoldierKindId; share: number }[][] = [
  [{ kind: 'spear', share: 0.7 }, { kind: 'guard', share: 0.3 }],
  [{ kind: 'ranger', share: 0.75 }, { kind: 'guard', share: 0.25 }],
  [{ kind: 'guard', share: 1 }],
  [{ kind: 'spear', share: 0.55 }, { kind: 'ranger', share: 0.45 }],
  [{ kind: 'guard', share: 0.7 }, { kind: 'acolyte', share: 0.3 }],
  [{ kind: 'spear', share: 0.55 }, { kind: 'sky_rider', share: 0.45 }],
];

function createSquad(budget: number, enemies: ForceGroup[], guest?: GuestMerc): ForceGroup[] {
  const rest = budget - (guest ? 3 : 0);
  const build = (squad: (typeof SQUADS)[number]): ForceGroup[] => [
    ...(guest ? [{ kind: 'merc', count: 1, guest }] : []),
    ...squad.map((s) => ({ kind: s.kind, count: countFor(rest * s.share, SOLDIER_KINDS[s.kind].cost) })),
  ];
  // 모자란 데가 있는 부대를 고른다. 그 자리를 내 용병이 채운다
  const threats = threatsOf(enemies);
  const options = SQUADS.map(build);
  const lacking = options.filter((o) => threats.some((t) => !coveredByAllies(t, o)));
  return pick(lacking.length > 0 ? lacking : options);
}

/** 의뢰에 나올 수 있는 다른 용병: 살아 있고, 우리 길드원이 아니며, 다른 의뢰에 없는 사람 */
export function freeGuests(guests: Record<string, GuestRecord>, board: Contract[]): GuestMerc[] {
  const busy = new Set(board.flatMap((c) => [...c.enemies, ...c.allies].map((g) => g.guest?.id)));
  return GUEST_MERCS.filter((g) => (guests[g.id]?.fate ?? 'free') === 'free' && !busy.has(g.id));
}

export const rivalLine = (rec?: GuestRecord): string =>
  rec && rec.together > 0
    ? '지난번엔 같은 편이었지. 오늘은 저쪽이 더 줬어.'
    : rec && rec.against > 0
    ? '또 너희냐. 이번엔 끝을 보자.'
    : '원한은 없어. 돈을 먼저 낸 쪽이 저쪽일 뿐이야.';

/** 의뢰서에 ? 로만 적히는 적. 소문이 정체를 넌지시 알려 준다 */
function createHidden(rank: Rank, threat: number, tpl: ContractTemplate, guests: Record<string, GuestRecord>, free: GuestMerc[]): ForceGroup {
  const roll = Math.random();
  const base = { hidden: true };
  if (rank >= 2 && roll < 0.35 && free.length > 0) {
    // 함께 싸웠던 사람이 적으로 돌아오는 일이 더 잦다
    const known = free.filter((g) => (guests[g.id]?.together ?? 0) + (guests[g.id]?.against ?? 0) > 0);
    const guest = pick(known.length > 0 && Math.random() < 0.7 ? known : free);
    return { ...base, kind: 'merc', count: 1, guest, line: rivalLine(guests[guest.id]), bounty: 60 + rank * 20, hint: '돈으로 산 칼잡이가 끼어 있다는 소문이 있습니다.' };
  }
  if (rank >= 3 && roll < 0.55) {
    return { ...base, kind: 'golem', count: 1, bounty: 50 + rank * 20, hint: '밤마다 땅이 쿵쿵 울린다고 합니다.' };
  }
  if (roll < 0.72) {
    return { ...base, kind: 'assassin', count: countFor(threat * 0.22, ENEMY_KINDS.assassin.cost), hint: '순찰병이 소리 없이 사라지고 있습니다.' };
  }
  if (roll < 0.86) {
    return { ...base, kind: 'gargoyle', count: countFor(threat * 0.22, ENEMY_KINDS.gargoyle.cost), hint: '한밤에 날갯짓 소리를 들은 사람이 있습니다.' };
  }
  return { ...base, kind: tpl.grunt, count: countFor(threat * 0.3, ENEMY_KINDS[tpl.grunt].cost), hint: '발자국이 눈에 보이는 수보다 많습니다.' };
}

/** 섬멸이 아닌 목표를 가진 템플릿 */
const SPECIAL_TEMPLATES = TEMPLATES.filter((t) => t.objective && t.objective !== 'annihilate');

const isSpecialObjective = (c: Contract) => c.objective === 'escort' || c.objective === 'defend_gate';

/** 의뢰의 적과 아군 부대를 뽑는다 */
function rollForces(
  turn: number,
  rank: Rank,
  tpl: ContractTemplate,
  board: Contract[],
  guests: Record<string, GuestRecord>
) {
  const threat = between(...RANK_THREAT[rank]);

  // 게시판에 같은 적이 겹치지 않게 해, 의뢰마다 보낼 사람이 달라지게 한다
  const onBoard = new Set(board.flatMap((c) => c.enemies.map((g) => g.kind)));
  const fresh = tpl.spices.filter((k) => !onBoard.has(k));
  const first = pick(fresh.length > 0 ? fresh : tpl.spices);
  const others = tpl.spices.filter((k) => k !== first);
  const spices = rank >= 3 ? [first, pick(others)] : [first];
  const spiceShare = spices.length === 2 ? 0.28 : 0.4;
  const enemies: ForceGroup[] = [
    { kind: tpl.grunt, count: countFor(threat * (1 - spiceShare * spices.length), ENEMY_KINDS[tpl.grunt].cost) },
    ...spices.map((kind) => ({ kind, count: countFor(threat * spiceShare, ENEMY_KINDS[kind].cost) })),
  ];

  const free = freeGuests(guests, board);
  const guest = rank >= 2 && free.length > 0 && Math.random() < 0.55 ? pick(free) : undefined;
  const allies = createSquad(threat * between(0.5, 0.66), enemies, guest);
  const hasHidden = turn > 1 && Math.random() < RANK_HIDDEN[rank];
  if (hasHidden) enemies.push(createHidden(rank, threat, tpl, guests, free.filter((g) => g !== guest)));
  return { threat, enemies, allies, hasHidden };
}

function createContract(
  turn: number,
  slot: number,
  board: Contract[],
  guests: Record<string, GuestRecord>,
  forced?: ContractTemplate
): Contract {
  const usedTitles = new Set(board.map((c) => c.title));
  const pool = TEMPLATES.filter((t) => !usedTitles.has(t.title));
  const tpl = forced ?? (pool.length > 0 ? pick(pool) : TEMPLATES[0]);
  const rank = rollRank(turn, slot);
  const { threat, enemies, allies, hasHidden } = rollForces(turn, rank, tpl, board, guests);

  const themes: RewardTheme[] = ['weapon', 'trait', 'recruit'];
  // 모르는 적이 있는 의뢰는 보수를 더 준다
  const rewardGold = Math.round(((30 + threat * 3.8) * (hasHidden ? 1.25 : 1)) / 10) * 10;

  return {
    id: `c_${turn}_${slot}_${Math.random().toString(36).slice(2, 7)}`,
    title: tpl.title,
    client: tpl.client,
    factionName: tpl.factionName,
    description: tpl.description,
    requestNote: tpl.requestNote,
    thanksNote: tpl.thanksNote,
    terrainId: tpl.terrainId,
    difficulty: rank,
    travelTurns: 0,
    returnTurns: 0,
    rewardTheme: pick(themes),
    enemies,
    allies,
    slots: RANK_SLOTS[rank],
    enemyCount: headcount(enemies.filter((g) => !g.hidden)),
    enemyPowerPerUnit: enemyPowerAt(turn),
    rewardGold,
    rewardRenown: 4 + rank * 4,
    fatigueCost: 22 + rank * 6,
    isBlind: false,
    expiresTurn: turn + 3 + Math.floor(Math.random() * 4),
    kind: 'normal',
    objective: tpl.objective ?? 'annihilate',
    objectiveDurationSec: tpl.objectiveDurationSec,
  };
}

function createMidBoss(turn: number, expiresTurn: number): Contract {
  const enemies: ForceGroup[] = [
    { kind: 'goblin_chief', count: 1, name: '족장 스크릭' },
    { kind: 'goblin', count: 9 },
    { kind: 'goblin_shaman', count: 2 },
    { kind: 'wolf', count: 3, hidden: true, hint: '숲에서 늑대 우는 소리가 가까워지고 있습니다.' },
  ];
  return {
    id: `c_mid_${turn}`,
    title: '고블린 족장 스크릭 토벌',
    client: '북부 변경 백작령',
    factionName: '푸른이빨 고블린 부족',
    namedBoss: '족장 스크릭',
    description: '흩어진 고블린을 규합한 족장을 칩니다. 위험하지만 보상이 큽니다.',
    terrainId: 'forest',
    difficulty: 4,
    requestNote: '흩어졌던 고블린이 족장 하나를 따라 모이고 있소. 더 커지기 전에 쳐야 하오.',
    thanksNote: '족장이 쓰러지자 고블린들이 뿔뿔이 흩어졌소. 변경이 한동안 조용하겠구려.',
    travelTurns: 0,
    returnTurns: 0,
    rewardTheme: 'weapon',
    enemies,
    allies: [
      { kind: 'spear', count: 6 },
      { kind: 'guard', count: 4 },
    ],
    slots: 4,
    enemyCount: headcount(enemies.filter((g) => !g.hidden)),
    enemyPowerPerUnit: 92,
    rewardGold: 350,
    rewardRenown: 40,
    fatigueCost: 45,
    isBlind: false,
    expiresTurn,
    kind: 'midboss',
  };
}

/** 기한 안에 막지 못하면 길드가 피해를 입는 침공 의뢰. 나온 턴과 다음 턴에만 나갈 수 있다 */
export function createInvasionContract(
  turn: number,
  board: Contract[],
  guests: Record<string, GuestRecord>
): Contract {
  const tpl = pick(INVASION_TEMPLATES);
  const rank: Rank = turn >= 24 ? 4 : turn >= 16 ? 3 : 2;
  const { threat, enemies, allies, hasHidden } = rollForces(turn, rank, tpl, board, guests);
  const themes: RewardTheme[] = ['trait', 'weapon'];
  // 같은 규모의 일반 의뢰보다 보수가 약 1.35배 많다
  const rewardGold = Math.round(((30 + threat * 3.8) * (hasHidden ? 1.25 : 1) * 1.35) / 10) * 10;

  return {
    id: `c_inv_${turn}_${Math.random().toString(36).slice(2, 7)}`,
    title: tpl.title,
    client: tpl.client,
    factionName: tpl.factionName,
    description: tpl.description,
    requestNote: tpl.requestNote,
    thanksNote: tpl.thanksNote,
    terrainId: tpl.terrainId,
    difficulty: rank,
    travelTurns: 0,
    returnTurns: 0,
    rewardTheme: pick(themes),
    enemies,
    allies,
    slots: RANK_SLOTS[rank],
    enemyCount: headcount(enemies.filter((g) => !g.hidden)),
    enemyPowerPerUnit: enemyPowerAt(turn),
    rewardGold,
    rewardRenown: 4 + rank * 4 + 10,
    fatigueCost: 22 + rank * 6,
    isBlind: false,
    expiresTurn: turn + 1,
    kind: 'invasion',
    objective: tpl.objective ?? 'annihilate',
    objectiveDurationSec: tpl.objectiveDurationSec,
    invasionPenalty: { ...tpl.penalty },
  };
}

/** 살려 낸 병사만큼 더 받는 보수 */
export function survivorGold(contract: Contract, soldiersAlive: number, soldiersTotal: number): number {
  if (soldiersTotal === 0) return 0;
  return Math.round(contract.rewardGold * FORCE_TUNING.survivorBonus * (soldiersAlive / soldiersTotal));
}

/**
 * 조건이 되면 게시판에 중간 보스를 올린다. 일반 의뢰는 건드리지 않아 턴 중간에도 쓸 수 있다.
 * 턴으로는 midBoss 기간에만, 추적도를 채웠다면 잡을 때까지 남는다.
 */
export function withMidBoss(
  turn: number,
  board: Contract[],
  expeditions: Expedition[],
  midBossDone: boolean,
  bossClues: number
): Contract[] {
  const tracked = bossClues >= CLUE_MILESTONES.midBoss;
  if (
    midBossDone ||
    !isMidBossUnlocked(turn, bossClues) ||
    (turn > STAGE_1.midBoss.until && !tracked) ||
    board.some((c) => c.kind === 'midboss') ||
    // 이번 턴에 이미 도전했다면 다음 턴에 다시 올린다
    expeditions.some((e) => e.contract.kind === 'midboss')
  ) {
    return board;
  }
  return [createMidBoss(turn, tracked ? STAGE_1.endTurn : STAGE_1.midBoss.until), ...board];
}

/** 마감된 의뢰를 내리고 빈자리를 채운다. 최종 보스는 게시판이 아니라 총력 출격(rules/raid.ts)으로 싸운다 */
export function refreshContracts(
  turn: number,
  board: Contract[],
  expeditions: Expedition[],
  midBossDone: boolean,
  guests: Record<string, GuestRecord>,
  bossClues = 0
): Contract[] {
  const kept = board.filter((c) => c.expiresTurn === undefined || c.expiresTurn >= turn);
  const normal = kept.filter((c) => !c.kind || c.kind === 'normal');
  const bosses = withMidBoss(
    turn,
    kept.filter((c) => c.kind === 'midboss'),
    expeditions,
    midBossDone,
    bossClues
  );
  const invasions = kept.filter((c) => c.kind === 'invasion');
  if (
    turn >= INVASION_START_TURN &&
    invasions.length === 0 &&
    !expeditions.some((e) => e.contract.kind === 'invasion') &&
    (turn === INVASION_START_TURN || turn % 5 === 0 || (turn >= 13 && Math.random() < 0.32))
  ) {
    invasions.push(createInvasionContract(turn, [...bosses, ...normal], guests));
  }

  // 첫 턴이거나 게시판이 비었을 때는 특수 목표 의뢰를 적어도 한 건 올린다
  const needsSpecial = turn === 1 || normal.length === 0;

  while (normal.length < STAGE_1.boardSize) {
    normal.push(createContract(turn, normal.length, [...invasions, ...bosses, ...normal], guests));
  }

  if (needsSpecial && !normal.some(isSpecialObjective)) {
    const last = normal.length - 1;
    normal[last] = createContract(
      turn,
      last,
      [...invasions, ...bosses, ...normal.slice(0, last)],
      guests,
      pick(SPECIAL_TEMPLATES)
    );
  }
  return [...invasions, ...bosses, ...normal];
}

/** 급여일마다 용병 한 명에게 주는 급여 */
export function wageOf(merc: Mercenary): number {
  return 28 + merc.level * 10;
}

/** 계약을 해지할 때 주는 퇴직금 */
export function severanceOf(merc: Mercenary): number {
  return wageOf(merc);
}

export function totalWages(roster: Mercenary[]): number {
  return roster.reduce((sum, m) => sum + wageOf(m), 0);
}

export function nextPayday(turn: number): number {
  return Math.ceil(turn / STAGE_1.payInterval) * STAGE_1.payInterval;
}

export interface PaydayResult {
  gold: number;
  paid: number;
  unpaidStreak: number;
  /** 급여를 받지 못해 은퇴한 용병 */
  leaverId: string | null;
  bankrupt: boolean;
}

/**
 * 급여일 정산. 처음 밀리면 급여가 가장 높은 용병이 은퇴하고, 두 번 연속 밀리면 파산한다.
 */
export function settlePayday(gold: number, roster: Mercenary[], unpaidStreak: number): PaydayResult {
  const due = totalWages(roster);
  if (gold >= due) {
    return { gold: gold - due, paid: due, unpaidStreak: 0, leaverId: null, bankrupt: false };
  }
  const streak = unpaidStreak + 1;
  const leaver = [...roster].sort((a, b) => wageOf(b) - wageOf(a))[0];
  return {
    gold: 0,
    paid: gold,
    unpaidStreak: streak,
    leaverId: streak < 2 ? leaver?.id ?? null : null,
    bankrupt: streak >= 2,
  };
}

/** 전투 뒤 길드를 떠나는 용병을 가려낸다: 쓰러지면 사망, 부상이 한계까지 쌓이거나 강행 출격 번아웃이면 은퇴 */
export function resolveCasualties(
  party: Mercenary[],
  fallenIds: string[],
  contractTitle: string,
  turn: number,
  forcedBurnoutIds: string[] = []
): FallenMercenary[] {
  const out: FallenMercenary[] = [];
  for (const merc of party) {
    if (fallenIds.includes(merc.id)) {
      out.push({ merc, fate: 'dead', turn, cause: `[${contractTitle}]에서 전사` });
    } else if (merc.injury >= STAGE_1.retireInjury) {
      out.push({ merc, fate: 'retired', turn, cause: `[${contractTitle}] 뒤 부상이 ${merc.injury}까지 쌓여 은퇴` });
    } else if (forcedBurnoutIds.includes(merc.id)) {
      out.push({ merc, fate: 'retired', turn, cause: `[${contractTitle}] 강행 출격 후 극심한 번아웃으로 은퇴` });
    }
  }
  return out;
}

/** 지금 상태로 더 진행할 수 없으면 실패 이유를 돌려준다 */
export function checkStageFail(s: {
  turn: number;
  gold: number;
  roster: Mercenary[];
  scoutCount: number;
}): StageFailReason | null {
  if (s.turn > STAGE_1.endTurn) return 'timeout';
  if (s.roster.length === 0 && (s.gold < STAGE_1.hireCost || s.scoutCount === 0)) return 'no_mercs';
  return null;
}
