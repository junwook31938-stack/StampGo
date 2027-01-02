import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  GUILD_ROOM_META,
  ROOM_CAPACITY_BY_LEVEL,
  createInitialGuildRooms,
} from '../data/guildRooms';
import { sealFromWinRate } from '../engine/battleSetup';
import { computeStaffBuffs, evaluateReadinessSeal } from '../engine/readinessSeal';
import {
  EMPTY_STAGE_STATS,
  STAGE_1,
  checkStageFail,
  refreshContracts,
  resolveCasualties,
  settlePayday,
  survivorGold,
} from '../rules/stage';
import { WEAPONS } from '../data/weapons';
import { LOUNGE_HABITS } from '../data/traits';
import { handOverWeapon } from '../rules/armory';
import { PERKS, PERK_TUNING, hasPerk } from '../rules/perks';
import { JOIN_CHANCE, guestById, hireCostOf, recordGuests, toCandidate } from '../rules/guests';
import { createRng } from '../utils/rng';
import { FEAST_RELIEF, PURSE_GOLD, rollRewards } from '../rules/rewards';
import { FACILITY_CAPACITIES, settleRooms } from '../rules/guildRooms';
import { computeVeteranTier, getStatSum } from '../utils/veteranSystem';
import type { BattleResult } from '../types/battle';
import type {
  Contract,
  Expedition,
  FacilitySlot,
  FacilityTarget,
  FallenMercenary,
  GuildRoomState,
  GuildRoomType,
  MainTab,
  Mercenary,
  MercenaryStats,
  Relationship,
  RewardOption,
  StaffRole,
  StaffSlotState,
  StageFailReason,
  StageStats,
  StageStatus,
  UpcomingWorldEvent,
  WorldEventForecast,
  GuestRecord,
} from '../types/game';

const STAFF_ROLE_IDS: StaffRole[] = ['instructor', 'healer', 'blacksmith', 'scout', 'counselor'];

function isStaffRole(target: FacilityTarget): target is StaffRole {
  return (STAFF_ROLE_IDS as string[]).includes(target);
}

const INITIAL_ROSTER: Mercenary[] = [
  {
    id: 'm1',
    name: '가렌드',
    epithet: '철벽의 선봉장',
    raceId: 'human',
    classId: 'warrior',
    level: 2,
    exp: 35,
    weaponId: 'heirloom_dawnbreaker',
    fatigue: 10,
    injury: 0,
    personality: {
      combatTemperament: 'cautious',
      loungeHabit: 'chatterbox',
      quirks: ['giant_slayer'],
    },
    stats: { str: 48, agi: 32, int: 24, vit: 56, per: 34, wil: 52, cha: 46, tec: 44 },
    facility: 'lounge',
    staffRole: null,
    expeditionId: null,
    kills: 18,
    battles: 4,
    grudges: [
      {
        id: 'g_init_1',
        factionName: '검은 송곳니 산적단',
        nemesisName: '외눈박이 크라그',
        intensity: 45,
        reason: '과거 호위 임무 중 기습당해 동료를 잃음',
        lastTurn: 1,
      },
    ],
    chronicle: [
      { id: 'ch_1', turn: 1, category: 'heirloom', summary: '선대 길드장의 [유품 1G] 성광의 여명 대검을 계승함.' },
    ],
  },
  {
    id: 'm2',
    name: '실바나',
    epithet: '덩굴 장궁 명사수',
    raceId: 'elf',
    classId: 'archer',
    level: 2,
    exp: 40,
    weaponId: 'hunter_bow',
    fatigue: 15,
    injury: 0,
    personality: {
      combatTemperament: 'stoic_mind',
      loungeHabit: 'loner',
      quirks: ['nocturnal', 'altitude_sickness'],
    },
    stats: { str: 28, agi: 58, int: 38, vit: 30, per: 64, wil: 42, cha: 35, tec: 54 },
    facility: 'lounge',
    staffRole: null,
    expeditionId: null,
    kills: 24,
    battles: 4,
    grudges: [],
    chronicle: [
      { id: 'ch_2', turn: 1, category: 'relation', summary: '가렌드와 전장에서 등을 맞대며 연인 관계로 발전.' },
    ],
  },
  {
    id: 'm3',
    name: '토르그림',
    epithet: '황금 망치 장인',
    raceId: 'dwarf',
    classId: 'warrior',
    level: 2,
    exp: 20,
    weaponId: 'golden_warhammer',
    fatigue: 18,
    injury: 0,
    personality: {
      combatTemperament: 'aggressive',
      loungeHabit: 'drunkard',
      quirks: ['swamp_immune', 'heirloom_refusal'],
    },
    stats: { str: 60, agi: 22, int: 28, vit: 66, per: 30, wil: 54, cha: 40, tec: 50 },
    facility: 'idle',
    staffRole: 'blacksmith',
    expeditionId: null,
    kills: 14,
    battles: 3,
    grudges: [],
    chronicle: [
      { id: 'ch_3', turn: 1, category: 'autonomous', summary: '길드 주점 개업 날 흑맥주 세 통을 비우고 대장간을 맡음.' },
    ],
  },
  {
    id: 'm4',
    name: '그롬쉬',
    epithet: '피울음 분쇄자',
    raceId: 'orc',
    classId: 'barbarian',
    level: 2,
    exp: 50,
    weaponId: 'heirloom_bloodhowl',
    fatigue: 24,
    injury: 0,
    personality: {
      combatTemperament: 'berserker',
      loungeHabit: 'train_maniac',
      quirks: ['giant_slayer', 'swamp_immune'],
    },
    stats: { str: 68, agi: 36, int: 18, vit: 62, per: 28, wil: 50, cha: 22, tec: 46 },
    facility: 'training',
    staffRole: null,
    expeditionId: null,
    kills: 39,
    battles: 5,
    grudges: [
      {
        id: 'g_init_2',
        factionName: '잿빛 언데드 군단',
        nemesisName: '부패군주 모르가',
        intensity: 60,
        reason: '부족의 성지를 훼손한 원수',
        lastTurn: 1,
      },
    ],
    chronicle: [
      { id: 'ch_4', turn: 1, category: 'heirloom', summary: '3세대 전설 유품 [피울음의 전쟁도끼]의 주인이 됨.' },
    ],
  },
  {
    id: 'm5',
    name: '카이라',
    epithet: '밤그림자 발톱',
    raceId: 'beastkin',
    classId: 'rogue',
    level: 2,
    exp: 30,
    weaponId: 'shadow_dagger',
    fatigue: 8,
    injury: 0,
    personality: {
      combatTemperament: 'aggressive',
      loungeHabit: 'gambler',
      quirks: ['nocturnal', 'greedy'],
    },
    stats: { str: 36, agi: 66, int: 26, vit: 32, per: 58, wil: 34, cha: 42, tec: 56 },
    facility: 'lounge',
    staffRole: null,
    expeditionId: null,
    kills: 27,
    battles: 4,
    grudges: [],
    chronicle: [
      { id: 'ch_5', turn: 1, category: 'relation', summary: '말자라와 처치 수 내기를 하며 라이벌이 됨.' },
    ],
  },
  {
    id: 'm6',
    name: '말자라',
    epithet: '잿빛 화염술사',
    raceId: 'tiefling',
    classId: 'mage',
    level: 2,
    exp: 60,
    weaponId: 'heirloom_ash_staff',
    fatigue: 26,
    injury: 0,
    personality: {
      combatTemperament: 'stoic_mind',
      loungeHabit: 'loner',
      quirks: ['nocturnal'],
    },
    stats: { str: 20, agi: 34, int: 68, vit: 28, per: 46, wil: 56, cha: 30, tec: 58 },
    facility: 'lounge',
    staffRole: null,
    expeditionId: null,
    kills: 42,
    battles: 5,
    grudges: [],
    chronicle: [
      { id: 'ch_6', turn: 1, category: 'heirloom', summary: '2세대 유품 [잿빛 대현자의 홀]을 계승함.' },
    ],
  },
  {
    id: 'm7',
    name: '리안나',
    epithet: '서리결정의 치유사',
    raceId: 'elf',
    classId: 'cleric',
    level: 1,
    exp: 10,
    weaponId: 'holy_scepter',
    fatigue: 12,
    injury: 0,
    personality: {
      combatTemperament: 'cautious',
      loungeHabit: 'chatterbox',
      quirks: ['swamp_immune'],
    },
    stats: { str: 18, agi: 40, int: 64, vit: 26, per: 50, wil: 52, cha: 54, tec: 52 },
    facility: 'idle',
    staffRole: 'healer',
    expeditionId: null,
    kills: 9,
    battles: 2,
    grudges: [],
    chronicle: [
      { id: 'ch_7', turn: 1, category: 'facility', summary: '신성 홀을 들고 치유사 직책으로 합류함.' },
    ],
  },
  {
    id: 'm8',
    name: '브룬힐다',
    epithet: '폭풍의 기수',
    raceId: 'dwarf',
    classId: 'bannerman',
    level: 1,
    exp: 15,
    weaponId: 'war_banner',
    fatigue: 58,
    injury: 32,
    personality: {
      combatTemperament: 'berserker',
      loungeHabit: 'drunkard',
      quirks: ['giant_slayer', 'altitude_sickness'],
    },
    stats: { str: 58, agi: 28, int: 20, vit: 58, per: 26, wil: 48, cha: 38, tec: 42 },
    facility: 'clinic',
    staffRole: null,
    expeditionId: null,
    kills: 19,
    battles: 3,
    grudges: [],
    chronicle: [
      { id: 'ch_8', turn: 1, category: 'facility', summary: '이전 원정에서 어깨 부상을 입고 의무실에서 요양 중.' },
    ],
  },
];

const INITIAL_SCOUTS: Mercenary[] = [
  {
    id: 'sc_1',
    name: '발렌틴',
    epithet: '신성 축복의 사제기사',
    raceId: 'human',
    classId: 'cleric',
    level: 2,
    exp: 0,
    weaponId: 'holy_scepter',
    fatigue: 0,
    injury: 0,
    personality: {
      combatTemperament: 'cautious',
      loungeHabit: 'chatterbox',
      quirks: ['swamp_immune'],
    },
    stats: { str: 30, agi: 32, int: 58, vit: 42, per: 40, wil: 62, cha: 60, tec: 48 },
    facility: 'idle',
    staffRole: null,
    expeditionId: null,
    kills: 0,
    battles: 0,
    grudges: [],
    chronicle: [],
  },
  {
    id: 'sc_2',
    name: '니라',
    epithet: '용뼈 석궁 척후병',
    raceId: 'beastkin',
    classId: 'archer',
    level: 2,
    exp: 0,
    weaponId: 'dragonbone_crossbow',
    fatigue: 0,
    injury: 0,
    personality: {
      combatTemperament: 'cowardly',
      loungeHabit: 'loner',
      quirks: ['nocturnal', 'greedy'],
    },
    stats: { str: 34, agi: 62, int: 24, vit: 30, per: 66, wil: 32, cha: 28, tec: 54 },
    facility: 'idle',
    staffRole: null,
    expeditionId: null,
    kills: 0,
    battles: 0,
    grudges: [],
    chronicle: [],
  },
  {
    id: 'sc_3',
    name: '자르가스',
    epithet: '영혼낫의 암살자',
    raceId: 'tiefling',
    classId: 'rogue',
    level: 3,
    exp: 0,
    weaponId: 'cursed_scythe',
    fatigue: 0,
    injury: 0,
    personality: {
      combatTemperament: 'aggressive',
      loungeHabit: 'gambler',
      quirks: ['nocturnal', 'giant_slayer'],
    },
    stats: { str: 46, agi: 60, int: 44, vit: 36, per: 52, wil: 46, cha: 26, tec: 60 },
    facility: 'idle',
    staffRole: null,
    expeditionId: null,
    kills: 0,
    battles: 0,
    grudges: [],
    chronicle: [],
  },
  {
    id: 'sc_4',
    name: '울가르',
    epithet: '붉은 갈기 선봉장',
    raceId: 'beastkin',
    classId: 'warrior',
    level: 2,
    exp: 0,
    weaponId: 'royal_greatsword',
    fatigue: 0,
    injury: 0,
    personality: {
      combatTemperament: 'aggressive',
      loungeHabit: 'train_maniac',
      quirks: ['giant_slayer'],
    },
    stats: { str: 56, agi: 44, int: 20, vit: 54, per: 42, wil: 46, cha: 34, tec: 46 },
    facility: 'idle',
    staffRole: null,
    expeditionId: null,
    kills: 0,
    battles: 0,
    grudges: [],
    chronicle: [],
  },
  {
    id: 'sc_5',
    name: '브루노',
    epithet: '냄비 투구의 먹보 장사',
    raceId: 'beastkin',
    classId: 'barbarian',
    level: 2,
    exp: 0,
    weaponId: 'raider_greataxe',
    fatigue: 0,
    injury: 0,
    personality: {
      combatTemperament: 'cautious',
      loungeHabit: 'chatterbox',
      quirks: ['altitude_sickness'],
    },
    stats: { str: 64, agi: 24, int: 20, vit: 68, per: 30, wil: 44, cha: 56, tec: 34 },
    facility: 'idle',
    staffRole: null,
    expeditionId: null,
    kills: 0,
    battles: 0,
    grudges: [],
    chronicle: [],
  },
  {
    id: 'sc_6',
    name: '그루마',
    epithet: '누더기 늪지 주술사',
    raceId: 'orc',
    classId: 'mage',
    level: 2,
    exp: 0,
    weaponId: 'oak_staff',
    fatigue: 0,
    injury: 0,
    personality: {
      combatTemperament: 'stoic_mind',
      loungeHabit: 'loner',
      quirks: ['swamp_immune'],
    },
    stats: { str: 40, agi: 26, int: 60, vit: 50, per: 38, wil: 60, cha: 24, tec: 46 },
    facility: 'idle',
    staffRole: null,
    expeditionId: null,
    kills: 0,
    battles: 0,
    grudges: [],
    chronicle: [],
  },
  {
    id: 'sc_7',
    name: '하르빈',
    epithet: '은퇴를 미룬 사냥꾼',
    raceId: 'human',
    classId: 'archer',
    level: 3,
    exp: 0,
    weaponId: 'hunter_bow',
    fatigue: 0,
    injury: 0,
    personality: {
      combatTemperament: 'stoic_mind',
      loungeHabit: 'gambler',
      quirks: ['altitude_sickness', 'giant_slayer'],
    },
    stats: { str: 36, agi: 50, int: 38, vit: 34, per: 70, wil: 56, cha: 44, tec: 62 },
    facility: 'idle',
    staffRole: null,
    expeditionId: null,
    kills: 0,
    battles: 0,
    grudges: [],
    chronicle: [],
  },
  {
    id: 'sc_8',
    name: '벨리스',
    epithet: '별을 훔친 서리 마법사',
    raceId: 'tiefling',
    classId: 'mage',
    level: 2,
    exp: 0,
    weaponId: 'frost_staff',
    fatigue: 0,
    injury: 0,
    personality: {
      combatTemperament: 'aggressive',
      loungeHabit: 'chatterbox',
      quirks: ['nocturnal'],
    },
    stats: { str: 22, agi: 42, int: 66, vit: 26, per: 44, wil: 38, cha: 58, tec: 54 },
    facility: 'idle',
    staffRole: null,
    expeditionId: null,
    kills: 0,
    battles: 0,
    grudges: [],
    chronicle: [],
  },
];

const INITIAL_RELATIONSHIPS: Relationship[] = [
  {
    id: 'rel_1',
    sourceId: 'm1',
    targetId: 'm2',
    type: 'lover',
    label: '연인',
    affinity: 82,
    chemiSkillName: '여명의 쌍성 베기',
    quote: '“네 등 뒤는 내가 지킨다. 지금이다, 실바나!”',
  },
  {
    id: 'rel_2',
    sourceId: 'm3',
    targetId: 'm4',
    type: 'best_friend',
    label: '절친',
    affinity: 74,
    chemiSkillName: '산맥 분쇄 대지진',
    quote: '“하하! 누가 더 많이 날려버리나 내기하자고!”',
  },
  {
    id: 'rel_3',
    sourceId: 'm5',
    targetId: 'm6',
    type: 'rival',
    label: '라이벌',
    affinity: 48,
    chemiSkillName: '칠흑의 업화 난무',
    quote: '“흥, 네 불꽃보다 내 칼날이 한 발 빠르지!”',
  },
  {
    id: 'rel_4',
    sourceId: 'm2',
    targetId: 'm4',
    type: 'nemesis',
    label: '원수',
    affinity: -65,
    chemiSkillName: '불협화음',
    quote: '“저 무모한 오크와 같은 전장에 서라니…”',
  },
];

const INITIAL_STAFF_SLOTS: StaffSlotState[] = [
  {
    roleId: 'instructor',
    roleTitle: '수석 교관',
    statKeys: ['tec', 'str'],
    assignedMercId: null,
    description: 'TEC·STR 비례 훈련장 EXP 대폭 증가',
  },
  {
    roleId: 'healer',
    roleTitle: '치유사',
    statKeys: ['int'],
    assignedMercId: 'm7',
    description: 'INT 비례 치료소 부상·피로 회복 증가',
  },
  {
    roleId: 'blacksmith',
    roleTitle: '대장장이',
    statKeys: ['str', 'vit'],
    assignedMercId: 'm3',
    description: 'STR·VIT 비례 전체 무기 공격력 보너스',
  },
  {
    roleId: 'scout',
    roleTitle: '스카우트',
    statKeys: ['agi', 'per'],
    assignedMercId: null,
    description: 'AGI·PER 비례 출격 피로 감소 및 ? 의뢰 해독',
  },
  {
    roleId: 'counselor',
    roleTitle: '상담가',
    statKeys: ['cha', 'wil'],
    assignedMercId: null,
    description: 'CHA·WIL 비례 케미 상승 및 갈등 중재 강화',
  },
];

export interface FeedEntry {
  id: string;
  turn: number;
  text: string;
  tone: 'info' | 'arrival' | 'victory' | 'defeat' | 'autonomous';
}

export interface ToastNotice {
  id: number;
  text: string;
  tone: 'info' | 'warn' | 'success';
}

interface GameState {
  turn: number;
  maxTurns: number;
  gold: number;
  renown: number;
  activeTab: MainTab;
  modal: 'none' | 'scout' | 'forge';
  selectedRosterMercId: string;
  roster: Mercenary[];
  scoutCandidates: Mercenary[];
  relationships: Relationship[];
  contracts: Contract[];
  selectedContractId: string;
  partyIds: string[];
  guildRooms: GuildRoomState[];
  lastRoomFx: { roomId: string; kind: 'build' | 'upgrade'; ts: number } | null;
  expeditions: Expedition[];
  staffSlots: StaffSlotState[];
  /** 아무도 들고 있지 않은 무기 */
  armory: string[];
  /** 이긴 뒤 아직 고르지 않은 보상 */
  pendingRewards: RewardOption[];
  worldForecast: WorldEventForecast;
  upcomingEvents: UpcomingWorldEvent[];
  eventFeed: FeedEntry[];
  lastSettled: {
    expeditionTitle: string;
    contract: Contract;
    survivorIds: string[];
    result: BattleResult;
    casualties: FallenMercenary[];
    rewardGold: number;
    /** rewardGold 가운데 살려 낸 병사와 현상금의 몫 */
    soldierGold: number;
    bountyGold: number;
    /** 영입 후보로 찾아온 다른 용병 */
    joiners: string[];
  } | null;
  stageStatus: StageStatus;
  stageFailReason: StageFailReason | null;
  stageStats: StageStats;
  midBossDone: boolean;
  /** 다른 길드의 용병과 쌓인 인연 */
  guests: Record<string, GuestRecord>;
  unpaidStreak: number;
  fallen: FallenMercenary[];
  /** 급여일에 떠난 용병처럼, 확인하기 전까지 화면에 띄워 둘 소식 */
  leaverNotice: FallenMercenary[];
  toast: ToastNotice | null;

  // Actions
  setActiveTab: (tab: MainTab) => void;
  setModal: (modal: GameState['modal']) => void;
  selectContract: (contractId: string) => void;
  selectRosterMerc: (mercId: string) => void;
  openRosterForMercenary: (mercId: string) => void;
  togglePartyMember: (mercId: string) => void;
  buildGuildRoom: (roomId: string, type: GuildRoomType) => boolean;
  upgradeGuildRoom: (roomId: string) => boolean;
  equipWeapon: (mercId: string, weaponId: string) => void;
  assignMercenaryFacility: (
    mercId: string,
    target: FacilityTarget
  ) => { ok: boolean; message?: string };
  adviseMercenary: (mercId: string) => void;
  clearToast: () => void;
  dispatchExpedition: (forecastWinRate?: number) => void;
  newGame: () => void;
  endTurn: () => void;
  settleBattle: (expeditionId: string, result: BattleResult) => void;
  mediateConflict: (relId: string) => void;
  hireScout: (candidateId: string) => void;
  takeReward: (index: number, wielderId?: string) => void;
  dismissLastSettled: () => void;
  dismissLeaverNotice: () => void;
}

const INITIAL_UPCOMING_EVENTS: UpcomingWorldEvent[] = [
  {
    id: 'ue_famine',
    tag: '기근',
    title: '식량 가격 폭등',
    description: '보급품 및 원정 식량 단가가 상승합니다.',
    status: 'upcoming',
    turnsLeft: 2,
    iconKind: 'plague',
  },
  {
    id: 'ue_monster',
    tag: '마물',
    title: '남부 괴수 출현',
    description: '남부 전선 의뢰의 보스 출현 확률과 보상이 증가합니다.',
    status: 'active',
    turnsLeft: 4,
    iconKind: 'monster',
  },
  {
    id: 'ue_blizzard',
    tag: '한파',
    title: '혹한 주의보',
    description: '산악·야간 원정 시 피로 소모가 소폭 증가합니다.',
    status: 'active',
    turnsLeft: 3,
    iconKind: 'blizzard',
  },
  {
    id: 'ue_festival',
    tag: '축제',
    title: '왕국 수확 축제',
    description: '의뢰 보상 골드 및 명성 획득량이 15% 상승합니다.',
    status: 'upcoming',
    turnsLeft: 5,
    iconKind: 'festival',
  },
  {
    id: 'ue_war',
    tag: '전쟁',
    title: '동부 국경 분쟁',
    description: '고난도 대규모 전투 의뢰가 다수 출현합니다.',
    status: 'upcoming',
    turnsLeft: 7,
    iconKind: 'war',
  },
];

function growStatsOnLevelUp(stats: MercenaryStats): MercenaryStats {
  const keys = Object.keys(stats) as (keyof MercenaryStats)[];
  const next = { ...stats };
  for (let i = 0; i < 3; i++) {
    const k = keys[Math.floor(Math.random() * keys.length)];
    next[k] = Math.min(99, next[k] + 2);
  }
  return next;
}

type GameData = {
  [K in keyof GameState as GameState[K] extends (...args: never[]) => unknown ? never : K]: GameState[K];
};

/** 새 게임의 시작 상태. 의뢰 게시판은 매번 새로 뽑는다 */
function createInitialState(): GameData {
  const contracts = refreshContracts(1, [], [], false, {});
  return {
    turn: 1,
    maxTurns: 200,
    gold: STAGE_1.startGold,
    renown: 40,
    activeTab: 'map',
    modal: 'none',
    selectedRosterMercId: 'm1',
    roster: INITIAL_ROSTER,
    scoutCandidates: INITIAL_SCOUTS,
    relationships: INITIAL_RELATIONSHIPS,
    contracts,
    selectedContractId: contracts[0].id,
    partyIds: [],
    guildRooms: createInitialGuildRooms(),
    lastRoomFx: null,
    expeditions: [],
    staffSlots: INITIAL_STAFF_SLOTS,
    armory: ['frost_staff'],
    pendingRewards: [],
    worldForecast: {
      id: 'wf_1',
      title: '독안개 늪지 언데드 대이동',
      description: '3턴 후 늪지 지형에 대규모 언데드 호드 의뢰가 출현합니다.',
      terrainId: 'swamp',
      turnsUntil: 3,
    },
    upcomingEvents: INITIAL_UPCOMING_EVENTS,
    eventFeed: [
      {
        id: 'feed_0',
        turn: 1,
        text: '스테이지 1이 시작되었습니다. 50턴 안에 산적왕 크라그를 쓰러뜨리세요. 7턴마다 급여가 나갑니다.',
        tone: 'info',
      },
    ],
    lastSettled: null,
    leaverNotice: [],
    stageStatus: 'playing' as const,
    stageFailReason: null,
    stageStats: { ...EMPTY_STAGE_STATS },
    midBossDone: false,
    guests: {},
    unpaidStreak: 0,
    fallen: [],
    toast: null,
  };
}

/** 길드를 떠난 용병을 명단과 관계, 직책, 편성에서 지운다 */
function removeFromGuild(
  state: Pick<GameState, 'roster' | 'relationships' | 'staffSlots' | 'partyIds' | 'selectedRosterMercId'>,
  ids: string[]
) {
  const gone = new Set(ids);
  const roster = state.roster.filter((m) => !gone.has(m.id));
  return {
    roster,
    relationships: state.relationships.filter((r) => !gone.has(r.sourceId) && !gone.has(r.targetId)),
    staffSlots: state.staffSlots.map((s) =>
      s.assignedMercId && gone.has(s.assignedMercId) ? { ...s, assignedMercId: null } : s
    ),
    partyIds: state.partyIds.filter((id) => !gone.has(id)),
    selectedRosterMercId: gone.has(state.selectedRosterMercId)
      ? roster[0]?.id ?? ''
      : state.selectedRosterMercId,
  };
}

export const useGameStore = create<GameState>()(
  persist(
    (set, get) => ({
  ...createInitialState(),

  newGame: () => set(createInitialState()),
  setActiveTab: (activeTab) => set({ activeTab }),
  setModal: (modal) => set({ modal }),
  selectContract: (selectedContractId) =>
    set((state) => ({
      selectedContractId,
      activeTab: 'contracts',
      // 의뢰마다 보낼 수 있는 자리가 다르다
      partyIds: state.partyIds.slice(0, state.contracts.find((c) => c.id === selectedContractId)?.slots),
    })),
  selectRosterMerc: (selectedRosterMercId) => set({ selectedRosterMercId }),

  buildGuildRoom: (roomId, type) => {
    const state = get();
    const room = state.guildRooms.find((r) => r.id === roomId);
    const meta = GUILD_ROOM_META[type];
    if (!room || room.type !== 'excavation' || state.gold < meta.buildCost) return false;
    set({
      gold: state.gold - meta.buildCost,
      guildRooms: state.guildRooms.map((r) =>
        r.id === roomId
          ? { ...r, type, level: 1, capacity: ROOM_CAPACITY_BY_LEVEL[1] }
          : r
      ),
      lastRoomFx: { roomId, kind: 'build', ts: Date.now() },
      toast: { id: Date.now(), text: `🔨 [${meta.name}] 증축 완료! (-${meta.buildCost}G)`, tone: 'success' },
      eventFeed: [
        {
          id: `feed_build_${Date.now()}`,
          turn: state.turn,
          text: `🔨 길드 시설 증축: [${meta.name}] 완공 (-${meta.buildCost}G)`,
          tone: 'info' as const,
        },
        ...state.eventFeed,
      ].slice(0, 24),
    });
    return true;
  },

  upgradeGuildRoom: (roomId) => {
    const state = get();
    const room = state.guildRooms.find((r) => r.id === roomId);
    if (!room || room.type === 'excavation' || room.level >= 3) return false;
    const meta = GUILD_ROOM_META[room.type];
    const cost = meta.upgradeCosts[room.level - 1];
    if (state.gold < cost) return false;
    const nextLevel = (room.level + 1) as 2 | 3;
    set({
      gold: state.gold - cost,
      guildRooms: state.guildRooms.map((r) =>
        r.id === roomId
          ? { ...r, level: nextLevel, capacity: ROOM_CAPACITY_BY_LEVEL[nextLevel] }
          : r
      ),
      lastRoomFx: { roomId, kind: 'upgrade', ts: Date.now() },
      toast: {
        id: Date.now(),
        text: `✨ [${meta.name}] Lv.${nextLevel} 업그레이드 완료! (-${cost}G)`,
        tone: 'success',
      },
      eventFeed: [
        {
          id: `feed_upg_${Date.now()}`,
          turn: state.turn,
          text: `✨ [${meta.name}] Lv.${nextLevel} 증축 완료 (수용 ${ROOM_CAPACITY_BY_LEVEL[nextLevel]}명)`,
          tone: 'info' as const,
        },
        ...state.eventFeed,
      ].slice(0, 24),
    });
    return true;
  },

  openRosterForMercenary: (mercId) => set({ selectedRosterMercId: mercId, activeTab: 'roster' }),
  clearToast: () => set({ toast: null }),

  togglePartyMember: (mercId) =>
    set((state) => {
      const merc = state.roster.find((m) => m.id === mercId);
      if (!merc || merc.expeditionId) return state;
      const exists = state.partyIds.includes(mercId);
      if (exists) {
        return { partyIds: state.partyIds.filter((id) => id !== mercId) };
      }
      const contract = state.contracts.find((c) => c.id === state.selectedContractId) ?? state.contracts[0];
      if (state.partyIds.length >= contract.slots) return state;
      return { partyIds: [...state.partyIds, mercId] };
    }),

  equipWeapon: (mercId, weaponId) =>
    set((state) => handOverWeapon(state.roster, state.armory, mercId, weaponId) ?? state),

  assignMercenaryFacility: (mercId, target) => {
    const state = get();
    const merc = state.roster.find((m) => m.id === mercId);
    if (!merc) return { ok: false, message: '용병을 찾을 수 없습니다.' };

    if (merc.expeditionId) {
      const msg = `${merc.name}은(는) 현재 원정 중이라 재배치할 수 없습니다.`;
      set({ toast: { id: Date.now(), text: msg, tone: 'warn' } });
      return { ok: false, message: msg };
    }

    // 스태프 5직책 배치
    if (isStaffRole(target)) {
      const slot = state.staffSlots.find((s) => s.roleId === target);
      if (!slot) return { ok: false };

      if (slot.assignedMercId === mercId) {
        return { ok: true };
      }

      const prevOccupantId = slot.assignedMercId;
      const prevOccupant = prevOccupantId
        ? state.roster.find((m) => m.id === prevOccupantId)
        : null;

      const updatedStaffSlots = state.staffSlots.map((s) => {
        if (s.roleId === target) return { ...s, assignedMercId: mercId };
        if (s.assignedMercId === mercId) return { ...s, assignedMercId: null };
        return s;
      });

      const updatedRoster = state.roster.map((m) => {
        if (m.id === mercId) {
          return { ...m, facility: 'idle' as FacilitySlot, staffRole: target };
        }
        if (prevOccupantId && m.id === prevOccupantId) {
          return { ...m, facility: 'idle' as FacilitySlot, staffRole: null };
        }
        return m;
      });

      const msg = prevOccupant
        ? `${merc.name}을(를) [${slot.roleTitle}]에 배치했습니다. (${prevOccupant.name} → 대기석)`
        : `${merc.name}을(를) [${slot.roleTitle}] 직책에 배치했습니다.`;

      set({
        staffSlots: updatedStaffSlots,
        roster: updatedRoster,
        partyIds: state.partyIds.filter((id) => id !== mercId),
        toast: { id: Date.now(), text: msg, tone: 'success' },
      });
      return { ok: true, message: msg };
    }

    // 시설(IDLE / TRAINING / CLINIC / LOUNGE) 배치
    const facilityMap: Record<'IDLE' | 'TRAINING' | 'CLINIC' | 'LOUNGE', FacilitySlot> = {
      IDLE: 'idle',
      TRAINING: 'training',
      CLINIC: 'clinic',
      LOUNGE: 'lounge',
    };
    const nextFacility = facilityMap[target];

    if (merc.facility === nextFacility && merc.staffRole === null) {
      return { ok: true };
    }

    // 정원 체크 (IDLE 제외)
    if (nextFacility !== 'idle') {
      const cap = FACILITY_CAPACITIES[nextFacility];
      const currentCount = state.roster.filter(
        (m) => !m.expeditionId && m.staffRole === null && m.facility === nextFacility && m.id !== mercId
      ).length;
      if (currentCount >= cap) {
        const label =
          nextFacility === 'training' ? '훈련장' : nextFacility === 'clinic' ? '치료소' : '라운지';
        const msg = `${label} 정원(${cap}명)이 가득 찼습니다. 먼저 다른 용병을 이동시켜 주세요.`;
        set({ toast: { id: Date.now(), text: msg, tone: 'warn' } });
        return { ok: false, message: msg };
      }
    }

    const updatedStaffSlots = state.staffSlots.map((s) =>
      s.assignedMercId === mercId ? { ...s, assignedMercId: null } : s
    );

    const updatedRoster = state.roster.map((m) =>
      m.id === mercId ? { ...m, facility: nextFacility, staffRole: null, facilityPinned: true } : m
    );

    const targetLabel =
      nextFacility === 'training'
        ? '훈련장'
        : nextFacility === 'clinic'
        ? '치료소'
        : nextFacility === 'lounge'
        ? '라운지'
        : '대기석';

    const msg = `${merc.name} → [${targetLabel}] 이동 완료`;
    set({
      staffSlots: updatedStaffSlots,
      roster: updatedRoster,
      toast: { id: Date.now(), text: msg, tone: 'info' },
    });
    return { ok: true, message: msg };
  },

  adviseMercenary: (mercId) =>
    set((state) => {
      const merc = state.roster.find((m) => m.id === mercId);
      if (!merc || merc.expeditionId) return state;
      const buffs = computeStaffBuffs(state.staffSlots, state.roster);
      const fatigueDrop = 12 + Math.round(buffs.chemiGainBonusPct * 0.15);

      return {
        roster: state.roster.map((m) =>
          m.id === mercId
            ? {
                ...m,
                fatigue: Math.max(0, m.fatigue - fatigueDrop),
                exp: Math.min(99, m.exp + 8),
                chronicle: [
                  {
                    id: `ch_adv_${Date.now()}_${m.id}`,
                    turn: state.turn,
                    category: 'facility' as const,
                    summary: `길드장과 개별 면담을 진행해 피로(-${fatigueDrop})를 풀고 사기를 다졌습니다.`,
                  },
                  ...m.chronicle,
                ].slice(0, 20),
              }
            : m
        ),
        toast: {
          id: Date.now(),
          text: `💬 ${merc.name}과(와) 면담 완료 (피로 -${fatigueDrop}, EXP +8)`,
          tone: 'success',
        },
      };
    }),

  dispatchExpedition: (forecastWinRate) =>
    set((state) => {
      const contract = state.contracts.find((c) => c.id === state.selectedContractId);
      if (!contract) return state;

      const availablePartyIds = state.partyIds.filter((id) => {
        const m = state.roster.find((r) => r.id === id);
        return m && !m.expeditionId;
      }).slice(0, contract.slots);
      if (availablePartyIds.length === 0) return state;

      const buffs = computeStaffBuffs(state.staffSlots, state.roster);
      const partyMembers = availablePartyIds
        .map((id) => state.roster.find((r) => r.id === id))
        .filter((m): m is Mercenary => Boolean(m));
      const sealRes = evaluateReadinessSeal(partyMembers, contract, state.relationships, buffs);

      const expId = `exp_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
      const newExp: Expedition = {
        id: expId,
        contract,
        partyIds: availablePartyIds,
        phase: 'arrived',
        turnsRemaining: 0,
        totalPhaseTurns: 1,
        dispatchedTurn: state.turn,
        battleSeed: Math.floor(Math.random() * 2 ** 32),
        sealKind: forecastWinRate === undefined ? sealRes.seal : sealFromWinRate(forecastWinRate),
      };

      const nextContracts = state.contracts.filter((c) => c.id !== contract.id);
      const replenished =
        nextContracts.length > 0
          ? nextContracts
          : refreshContracts(state.turn, [], [...state.expeditions, newExp], state.midBossDone, state.guests);

      // 스태프 근무 중이던 용병이 출격에 포함되었다면 스태프 슬롯 해제
      const updatedStaffSlots = state.staffSlots.map((s) =>
        s.assignedMercId && availablePartyIds.includes(s.assignedMercId)
          ? { ...s, assignedMercId: null }
          : s
      );

      return {
        expeditions: [...state.expeditions, newExp],
        staffSlots: updatedStaffSlots,
        roster: state.roster.map((m) =>
          availablePartyIds.includes(m.id)
            ? {
                ...m,
                expeditionId: expId,
                facility: 'idle',
                staffRole: null,
                chronicle: [
                  {
                    id: `ch_${Date.now()}_${m.id}`,
                    turn: state.turn,
                    category: 'battle' as const,
                    summary: `[${contract.title}] 의뢰를 받고 출격`,
                  },
                  ...m.chronicle,
                ].slice(0, 20),
              }
            : m
        ),
        partyIds: [],
        stageStats: { ...state.stageStats, sorties: state.stageStats.sorties + 1 },
        contracts: replenished,
        selectedContractId: replenished[0].id,
        eventFeed: [
          {
            id: `feed_${Date.now()}`,
            turn: state.turn,
            text: `도장을 찍었습니다. [${contract.title}] 의뢰에 ${availablePartyIds.length}명이 출격합니다.`,
            tone: 'info' as const,
          },
          ...state.eventFeed,
        ].slice(0, 20),
      };
    }),

  endTurn: () =>
    set((state) => {
      if (state.stageStatus !== 'playing') return state;
      if (state.expeditions.some((e) => e.phase === 'arrived')) return state;
      const nextTurn = state.turn + 1;
      const newFeed: FeedEntry[] = [];
      let goldDelta = 0;

      const buffs = computeStaffBuffs(state.staffSlots, state.roster);

      // 1) 이번 턴에 출격했던 용병은 다음 턴부터 다시 쓸 수 있다
      const returnedMercIds = new Set(state.expeditions.flatMap((e) => e.partyIds));

      // 2) 대기/시설/스태프 용병 처리
      const loungeMercs: Mercenary[] = [];
      const updatedRoster = state.roster.map((m) => {
        if (returnedMercIds.has(m.id)) {
          return { ...m, expeditionId: null, facility: 'lounge' as FacilitySlot };
        }
        if (m.expeditionId) return m;

        // 스태프 근무 중 용병: 피로 소폭 회복 + 소량 경험치
        if (m.staffRole) {
          return {
            ...m,
            fatigue: Math.max(0, m.fatigue - 8),
            injury: Math.max(0, m.injury - 5),
            exp: Math.min(99, m.exp + 10),
          };
        }

        if (m.facility === 'training') {
          const baseExp = 32;
          const expGain = Math.round(baseExp * (1 + buffs.trainingExpBonusPct / 100));
          const totalExp = m.exp + expGain;
          const levelUp = totalExp >= 100 ? 1 : 0;
          const nextStats = levelUp ? growStatsOnLevelUp(m.stats) : m.stats;
          const nextChronicle = levelUp
            ? [
                {
                  id: `ch_tr_${nextTurn}_${m.id}`,
                  turn: nextTurn,
                  category: 'facility' as const,
                  summary: `훈련장에서 단련 끝에 Lv.${m.level + 1}로 성장했습니다!`,
                },
                ...m.chronicle,
              ].slice(0, 20)
            : m.chronicle;
          if (levelUp) {
            newFeed.push({
              id: `feed_lv_${nextTurn}_${m.id}`,
              turn: nextTurn,
              text: `💪 ${m.name}이(가) 훈련장에서 Lv.${m.level + 1}로 승급했습니다!`,
              tone: 'autonomous',
            });
          }
          return {
            ...m,
            level: m.level + levelUp,
            exp: totalExp % 100,
            stats: nextStats,
            fatigue: Math.min(100, m.fatigue + 9),
            chronicle: nextChronicle,
          };
        }

        if (m.facility === 'clinic') {
          const healFatigue = Math.round(24 * (1 + buffs.clinicHealBonusPct / 100));
          const healInjury = Math.round(22 * (1 + buffs.clinicHealBonusPct / 100));
          return {
            ...m,
            fatigue: Math.max(0, m.fatigue - healFatigue),
            injury: Math.max(0, m.injury - healInjury),
            chronicle:
              m.injury > 0
                ? [
                    {
                      id: `ch_cl_${nextTurn}_${m.id}`,
                      turn: nextTurn,
                      category: 'facility' as const,
                      summary: `치료소에서 전문 치료를 받았습니다 (부상 -${healInjury}).`,
                    },
                    ...m.chronicle,
                  ].slice(0, 20)
                : m.chronicle,
          };
        }

        if (m.facility === 'idle') {
          return {
            ...m,
            fatigue: Math.max(0, m.fatigue - 10),
            injury: Math.max(0, m.injury - 4),
          };
        }

        // LOUNGE -> loungeHabit 기반 자율 행동
        loungeMercs.push(m);
        const habit = m.personality.loungeHabit;
        let fDelta = -16;
        let expGain = 0;
        let autoText = `${m.name}: ${LOUNGE_HABITS[habit].shortDesc}`;

        if (habit === 'drunkard') {
          fDelta = -24;
          autoText = `${m.name}이(가) 주점에서 에일을 마시며 호쾌하게 피로를 풀었습니다.`;
        } else if (habit === 'train_maniac') {
          fDelta = -10;
          expGain = 14;
          autoText = `${m.name}이(가) 라운지에서 모의 대련을 벌이며 경험치를 쌓았습니다.`;
        } else if (habit === 'chatterbox') {
          fDelta = -16;
          autoText = `${m.name}이(가) 동료들과 이야기꽃을 피우며 분위기를 띄웠습니다.`;
        } else if (habit === 'gambler') {
          fDelta = -14;
          const won = Math.random() < 0.6;
          goldDelta += won ? 18 : -8;
          autoText = won
            ? `${m.name}이(가) 주사위 내기에서 +18G를 땄습니다!`
            : `${m.name}이(가) 주사위 내기에서 8G를 잃고 투덜거렸습니다.`;
        } else {
          fDelta = -22;
          autoText = `${m.name}이(가) 구석 자리에서 조용히 휴식을 취했습니다.`;
        }

        const logAuto = Math.random() < 0.35;
        if (logAuto && newFeed.length < 4) {
          newFeed.push({
            id: `feed_auto_${nextTurn}_${m.id}`,
            turn: nextTurn,
            text: `🍺 ${autoText}`,
            tone: 'autonomous',
          });
        }

        const nextExp = m.exp + expGain;
        const lvUp = nextExp >= 100 ? 1 : 0;

        return {
          ...m,
          level: m.level + lvUp,
          exp: nextExp % 100,
          stats: lvUp ? growStatsOnLevelUp(m.stats) : m.stats,
          fatigue: Math.max(0, m.fatigue + fDelta),
          injury: Math.max(0, m.injury - 7),
          chronicle: logAuto
            ? [
                {
                  id: `ch_auto_${nextTurn}_${m.id}`,
                  turn: nextTurn,
                  category: 'autonomous' as const,
                  summary: autoText,
                },
                ...m.chronicle,
              ].slice(0, 20)
            : m.chronicle,
        };
      });

      // 라운지 자율 상호작용 (수다쟁이 + CHA + 상담가 버프 연동)
      let updatedRelationships = state.relationships;
      if (loungeMercs.length >= 2) {
        const hasChatter = loungeMercs.some((m) => m.personality.loungeHabit === 'chatterbox');
        const prob = Math.min(0.85, 0.35 + (hasChatter ? 0.2 : 0) + buffs.chemiGainBonusPct * 0.004);
        if (Math.random() < prob) {
          const a = loungeMercs[0];
          const b = loungeMercs[1];
          const chaBonus = Math.round((a.stats.cha + b.stats.cha) / 40);
          const isHostile =
            a.personality.combatTemperament === 'berserker' && b.personality.loungeHabit === 'gambler';
          const delta = isHostile
            ? -4
            : Math.round((5 + chaBonus) * (1 + buffs.chemiGainBonusPct / 100));
          updatedRelationships = applyAffinityDelta(updatedRelationships, a, b, delta);
          newFeed.push({
            id: `feed_rel_${nextTurn}`,
            turn: nextTurn,
            text:
              delta > 0
                ? `💬 라운지에서 ${a.name}와(과) ${b.name}이(가) 가까워졌습니다 (+${delta}).`
                : `💢 라운지에서 ${a.name}와(과) ${b.name} 사이에 말다툼이 벌어졌습니다 (${delta}).`,
            tone: 'autonomous',
          });
        }
      }

      // 3) 대륙 사건 예고 카운트다운 (worldForecast + upcomingEvents)
      let nextForecast = { ...state.worldForecast, turnsUntil: state.worldForecast.turnsUntil - 1 };
      if (nextForecast.turnsUntil <= 0) {
        newFeed.push({
          id: `feed_wf_${nextTurn}`,
          turn: nextTurn,
          text: `🔥 대륙 사건 발생: [${nextForecast.title}]!`,
          tone: 'arrival',
        });
        nextForecast = {
          id: `wf_${nextTurn}`,
          title: nextTurn % 2 === 0 ? '철벽 성벽 야습 경보' : '칠흑 계곡 마군 출몰',
          description: '새로운 대규모 전장 의뢰가 곧 게시판에 등록됩니다.',
          terrainId: nextTurn % 2 === 0 ? 'rampart' : 'night',
          turnsUntil: 4,
        };
      }

      const nextUpcomingEvents = (state.upcomingEvents ?? INITIAL_UPCOMING_EVENTS).map((ev, idx) => {
        const nextLeft = ev.turnsLeft - 1;
        if (nextLeft <= 0) {
          if (ev.status === 'upcoming') {
            newFeed.push({
              id: `feed_ue_on_${nextTurn}_${ev.id}`,
              turn: nextTurn,
              text: `📣 대륙 정세 변동: [${ev.tag}] ${ev.title} 발효!`,
              tone: 'arrival',
            });
            return { ...ev, status: 'active' as const, turnsLeft: 3 };
          }
          newFeed.push({
            id: `feed_ue_off_${nextTurn}_${ev.id}`,
            turn: nextTurn,
            text: `🌤️ [${ev.tag}] ${ev.title} 영향이 진정되었습니다.`,
            tone: 'info',
          });
          return { ...ev, status: 'upcoming' as const, turnsLeft: 5 + (idx % 3) };
        }
        return { ...ev, turnsLeft: nextLeft };
      });

      const nextContracts = refreshContracts(
        nextTurn,
        state.contracts,
        [],
        state.midBossDone,
        state.guests
      );
      if (nextContracts.some((c) => c.kind === 'stageboss') && !state.contracts.some((c) => c.kind === 'stageboss')) {
        newFeed.unshift({
          id: `feed_boss_${nextTurn}`,
          turn: nextTurn,
          text: `👑 [${STAGE_1.boss.name}]의 요새가 발견되었습니다! ${STAGE_1.endTurn}턴 안에 쓰러뜨려야 합니다.`,
          tone: 'arrival',
        });
      } else if (nextContracts.some((c) => c.kind === 'midboss') && !state.contracts.some((c) => c.kind === 'midboss')) {
        newFeed.unshift({
          id: `feed_mid_boss_${nextTurn}`,
          turn: nextTurn,
          text: '⚔️ 고블린 족장 스크릭이 나타났습니다. 위험하지만 보상이 큽니다.',
          tone: 'arrival',
        });
      }

      const base = {
        roster: updatedRoster,
        relationships: updatedRelationships,
        staffSlots: state.staffSlots,
        partyIds: state.partyIds,
        selectedRosterMercId: state.selectedRosterMercId,
      };
      let guild = base;
      let armory = state.armory;
      let gold = Math.max(0, state.gold + goldDelta);
      let fallen = state.fallen;
      let leaverNotice = state.leaverNotice;
      let unpaidStreak = state.unpaidStreak;
      let stageStats = state.stageStats;
      let failReason: StageFailReason | null = null;
      let toast = state.toast;

      // 급여일: 방금 끝낸 턴이 7의 배수면 급여가 나간다
      if (state.turn % STAGE_1.payInterval === 0) {
        const pay = settlePayday(gold, updatedRoster, unpaidStreak);
        gold = pay.gold;
        unpaidStreak = pay.unpaidStreak;
        stageStats = { ...stageStats, wagesPaid: stageStats.wagesPaid + pay.paid };
        if (pay.unpaidStreak === 0) {
          newFeed.unshift({
            id: `feed_pay_${nextTurn}`,
            turn: nextTurn,
            text: `💰 급여일: 용병 ${updatedRoster.length}명에게 ${pay.paid}G를 지급했습니다.`,
            tone: 'info',
          });
          toast = { id: Date.now(), text: `💰 급여 ${pay.paid}G 지급`, tone: 'info' };
        } else if (pay.bankrupt) {
          failReason = 'bankrupt';
        } else {
          const leaver = updatedRoster.find((m) => m.id === pay.leaverId);
          if (leaver) {
            guild = removeFromGuild(base, [leaver.id]);
            armory = [...armory, leaver.weaponId];
            const entry = {
              merc: leaver,
              fate: 'retired' as const,
              turn: state.turn,
              cause: '급여를 받지 못해 은퇴',
            };
            fallen = [entry, ...fallen];
            leaverNotice = [entry, ...leaverNotice];
          }
          const text = `급여가 밀렸습니다!${leaver ? ` ${leaver.name}이(가) 은퇴했습니다.` : ''} 다음 급여일에도 밀리면 파산합니다.`;
          newFeed.unshift({ id: `feed_pay_${nextTurn}`, turn: nextTurn, text: `🚨 ${text}`, tone: 'defeat' });
          toast = { id: Date.now(), text, tone: 'warn' };
        }
      }

      failReason ??= checkStageFail({
        turn: nextTurn,
        gold,
        roster: guild.roster,
        scoutCount: state.scoutCandidates.length,
      });

      return {
        ...guild,
        armory,
        // 직접 옮긴 자리는 그 턴까지만 지키고, 다음 턴부터 다시 스스로 방을 고른다
        roster: guild.roster.map((m) => (m.facilityPinned ? { ...m, facilityPinned: false } : m)),
        turn: failReason === 'timeout' ? state.turn : nextTurn,
        gold,
        fallen,
        leaverNotice,
        unpaidStreak,
        stageStats,
        toast,
        ...(failReason ? { stageStatus: 'failed' as const, stageFailReason: failReason } : {}),
        expeditions: [],
        contracts: nextContracts,
        selectedContractId: nextContracts.some((c) => c.id === state.selectedContractId)
          ? state.selectedContractId
          : nextContracts[0].id,
        worldForecast: nextForecast,
        upcomingEvents: nextUpcomingEvents,
        eventFeed: [...newFeed, ...state.eventFeed].slice(0, 30),
      };
    }),

  settleBattle: (expeditionId, result) =>
    set((state) => {
      const exp = state.expeditions.find((e) => e.id === expeditionId);
      if (!exp || exp.phase !== 'arrived') return state;

      const buffs = computeStaffBuffs(state.staffSlots, state.roster);
      const greedyCount = exp.partyIds.filter((id) =>
        state.roster.find((m) => m.id === id)?.personality.quirks.includes('greedy')
      ).length;

      const baseGold = result.victory ? exp.contract.rewardGold : 0;
      const contractGold = Math.round(baseGold * (1 + greedyCount * 0.12));
      // 살려 낸 병사와 쓰러뜨린 이름난 적만큼 더 받는다
      const soldierGold = result.victory ? survivorGold(exp.contract, result.soldiersAlive, result.soldiersTotal) : 0;
      const bountyGold = result.victory ? result.bountyGold : 0;
      const rewardGold = contractGold + soldierGold + bountyGold;

      // 함께 살아남은 다른 용병이 길드에 관심을 보이기도 한다. 전투 시드로 정해 다시 뽑을 수 없다
      const guests = recordGuests(state.guests, result);
      const joinRng = createRng(exp.battleSeed ^ 0x2545f491);
      const joiners = result.victory
        ? result.guestsSurvived.filter(() => joinRng() < JOIN_CHANCE).flatMap((id) => guestById(id) ?? [])
        : [];
      const topLevel = Math.max(1, ...state.roster.map((m) => m.level));
      for (const g of joiners) guests[g.id] = { ...guests[g.id], fate: 'joined' };
      const rewardRenown = result.victory ? exp.contract.rewardRenown : 0;
      const fatigueAdd = Math.round(exp.contract.fatigueCost * (1 - buffs.sortieFatigueReductionPct / 100));

      let updatedRelationships = [...state.relationships];
      for (const rd of result.relationDeltas) {
        const mA = state.roster.find((m) => m.id === rd.sourceMercId);
        const mB = state.roster.find((m) => m.id === rd.targetMercId);
        if (mA && mB) {
          const scaledDelta =
            rd.delta > 0
              ? Math.round(rd.delta * (1 + buffs.chemiGainBonusPct / 100))
              : rd.delta;
          updatedRelationships = applyAffinityDelta(updatedRelationships, mA, mB, scaledDelta);
        }
      }

      const updatedRoster = state.roster.map((m) => {
        if (!exp.partyIds.includes(m.id)) return m;
        const gainedKills = result.allyKillMap[m.id] ?? 0;
        const injuryAdd = result.allyInjuryMap[m.id] ?? 0;
        const expGain = result.victory ? STAGE_1.winExp + Math.min(20, gainedKills * 2) : STAGE_1.loseExp;
        const totalExp = m.exp + expGain;
        const levelUp = totalExp >= 100 ? 1 : 0;

        const nextGrudges = [...m.grudges];
        const mercGrudgeEvents = result.grudgeEvents.filter((g) => g.mercId === m.id);
        for (const ge of mercGrudgeEvents) {
          const existing = nextGrudges.find((g) => g.factionName === ge.factionName);
          if (existing) {
            existing.intensity = Math.min(100, existing.intensity + ge.intensityDelta);
            existing.reason = ge.reason;
            existing.lastTurn = state.turn;
          } else {
            nextGrudges.unshift({
              id: `gr_${Date.now()}_${m.id}`,
              factionName: ge.factionName,
              nemesisName: ge.nemesisName,
              intensity: Math.min(100, ge.intensityDelta + 15),
              reason: ge.reason,
              lastTurn: state.turn,
            });
          }
        }

        const battleChronicleEntry = {
          id: `ch_bt_${Date.now()}_${m.id}`,
          turn: state.turn,
          category: 'battle' as const,
          summary: `${result.victory ? '[승리]' : '[패배]'} ${exp.contract.title} 참전 — ${gainedKills}처치${
            injuryAdd > 0 ? `, 부상 +${injuryAdd}` : ''
          }${result.weaponSkillCount > 0 ? `, 무기스킬 ${result.weaponSkillCount}회` : ''}`,
        };

        const prevCompleted = m.missionsCompleted ?? 0;
        const nextCompleted = prevCompleted + 1;
        const nextVetTier = computeVeteranTier(nextCompleted);
        const initSum = m.initialStatSum ?? getStatSum(m.stats);
        const prevVetTier = m.veteranTier ?? computeVeteranTier(prevCompleted);

        const nextChronicle = [battleChronicleEntry, ...m.chronicle];
        if (nextVetTier > prevVetTier) {
          const vetLabels = ['', '노련병', '역전의 베테랑', '백전노장'];
          nextChronicle.unshift({
            id: `ch_vet_${Date.now()}_${m.id}`,
            turn: state.turn,
            category: 'battle' as const,
            summary: `🎖️ [${vetLabels[nextVetTier]}] 각성 달성! (출격 ${nextCompleted}회 누적)`,
          });
        }

        return {
          ...m,
          level: m.level + levelUp,
          exp: totalExp % 100,
          stats: levelUp ? growStatsOnLevelUp(m.stats) : m.stats,
          kills: m.kills + gainedKills,
          battles: m.battles + 1,
          missionsCompleted: nextCompleted,
          veteranTier: nextVetTier,
          initialStatSum: initSum,
          fatigue: Math.min(
            100,
            m.fatigue + Math.round(fatigueAdd * (hasPerk(m, 'tireless') ? PERK_TUNING.tirelessRate : 1))
          ),
          injury: Math.min(100, m.injury + injuryAdd),
          grudges: nextGrudges,
          chronicle: nextChronicle.slice(0, 20),
        };
      });

      // 쓰러진 용병은 사망, 부상이 한계까지 쌓인 용병은 은퇴
      const casualties = resolveCasualties(
        updatedRoster.filter((m) => exp.partyIds.includes(m.id)),
        result.fallenMercIds,
        exp.contract.title,
        state.turn
      );
      const goneIds = casualties.map((c) => c.merc.id);
      const guild = removeFromGuild(
        {
          roster: updatedRoster,
          relationships: updatedRelationships,
          staffSlots: state.staffSlots,
          partyIds: state.partyIds,
          selectedRosterMercId: state.selectedRosterMercId,
        },
        goneIds
      );
      const survivors = exp.partyIds.filter((id) => !goneIds.includes(id));

      const updatedExpeditions = state.expeditions.flatMap((e) =>
        e.id !== expeditionId
          ? [e]
          : survivors.length === 0
          ? []
          : [
              {
                ...e,
                partyIds: survivors,
                phase: 'returning' as const,
                victory: result.victory,
                turnsRemaining: 1,
              },
            ]
      );

      const gold = state.gold + rewardGold;
      const cleared = result.victory && exp.contract.kind === 'stageboss';
      const failReason = cleared
        ? null
        : checkStageFail({
            turn: state.turn,
            gold,
            roster: guild.roster,
            scoutCount: state.scoutCandidates.length,
          });

      return {
        ...guild,
        gold,
        guests,
        scoutCandidates: [...joiners.map((g) => toCandidate(g, state.turn, Math.max(1, topLevel - 1))), ...state.scoutCandidates],
        // 떠난 용병의 무기는 무기고에 남아 다음 사람에게 이어진다
        armory: [...state.armory, ...casualties.map((c) => c.merc.weaponId)],
        pendingRewards:
          result.victory && !cleared && !failReason
            ? rollRewards({
                seed: exp.battleSeed,
                theme: exp.contract.rewardTheme ?? 'trait',
                survivors: guild.roster.filter((m) => survivors.includes(m.id)),
                roster: guild.roster,
                armory: [...state.armory, ...casualties.map((c) => c.merc.weaponId)],
                scouts: state.scoutCandidates,
              })
            : [],
        renown: state.renown + rewardRenown,
        expeditions: updatedExpeditions,
        fallen: [...casualties, ...state.fallen],
        midBossDone: state.midBossDone || (result.victory && exp.contract.kind === 'midboss'),
        stageStats: {
          ...state.stageStats,
          wins: state.stageStats.wins + (result.victory ? 1 : 0),
          losses: state.stageStats.losses + (result.victory ? 0 : 1),
          goldEarned: state.stageStats.goldEarned + rewardGold,
        },
        ...(cleared
          ? { stageStatus: 'cleared' as const }
          : failReason
          ? { stageStatus: 'failed' as const, stageFailReason: failReason }
          : {}),
        modal: 'none' as const,
        activeTab: 'contracts' as const,
        lastSettled: {
          expeditionTitle: exp.contract.title,
          contract: exp.contract,
          survivorIds: survivors,
          result,
          casualties,
          rewardGold,
          soldierGold,
          bountyGold,
          joiners: joiners.map((g) => g.id),
        },
        eventFeed: [
          ...casualties.map((c) => ({
            id: `feed_fall_${Date.now()}_${c.merc.id}`,
            turn: state.turn,
            text: `${c.fate === 'dead' ? '🕯️' : '🎒'} ${c.merc.name}: ${c.cause}`,
            tone: 'defeat' as const,
          })),
          {
            id: `feed_settle_${Date.now()}`,
            turn: state.turn,
            text: result.victory
              ? `🏆 [${exp.contract.title}] 승리! (+${rewardGold}G, MVP ${result.mvpName})`
              : `🩸 [${exp.contract.title}] 패배. 보상 없이 철수했습니다.`,
            tone: (result.victory ? 'victory' : 'defeat') as FeedEntry['tone'],
          },
          ...state.eventFeed,
        ].slice(0, 24),
      };
    }),

  mediateConflict: (relId) =>
    set((state) => {
      if (state.gold < 50) return state;
      const targetRel = state.relationships.find((r) => r.id === relId);
      if (!targetRel) return state;

      const buffs = computeStaffBuffs(state.staffSlots, state.roster);
      const gain = 30 + buffs.mediationBonusAffinity;
      const nextAff = Math.min(100, targetRel.affinity + gain);
      const nextType = nextAff >= 30 ? 'rival' : targetRel.type;
      const nextLabel = nextType === 'rival' ? '라이벌' : targetRel.label;

      return {
        gold: state.gold - 50,
        relationships: state.relationships.map((r) =>
          r.id === relId
            ? {
                ...r,
                affinity: nextAff,
                type: nextType,
                label: nextLabel,
                chemiSkillName: nextType === 'rival' ? '화해의 교차 베기' : r.chemiSkillName,
              }
            : r
        ),
        toast: {
          id: Date.now(),
          text: `🕊️ 갈등 중재 완료 (-50G, 친밀도 +${gain})`,
          tone: 'success',
        },
        eventFeed: [
          {
            id: `feed_med_${Date.now()}`,
            turn: state.turn,
            text: `🕊️ 상담 중재 완료 (-50G): 적대감이 ${gain}만큼 완화되었습니다.`,
            tone: 'info' as const,
          },
          ...state.eventFeed,
        ].slice(0, 24),
      };
    }),

  hireScout: (candidateId) =>
    set((state) => {
      const cand = state.scoutCandidates.find((c) => c.id === candidateId);
      const cost = hireCostOf(candidateId);
      if (!cand || state.gold < cost) return state;

      const hiredMerc: Mercenary = {
        ...cand,
        chronicle: [
          {
            id: `ch_hire_${Date.now()}`,
            turn: state.turn,
            category: 'facility',
            summary: `스카우트 계약을 통해 용병단에 정식 합류 (${cost}G).`,
          },
        ],
      };

      return {
        gold: state.gold - cost,
        roster: [...state.roster, hiredMerc],
        scoutCandidates: state.scoutCandidates.filter((c) => c.id !== candidateId),
        toast: { id: Date.now(), text: `🤝 신규 용병 [${cand.name}] 영입 완료!`, tone: 'success' },
        eventFeed: [
          {
            id: `feed_hire_${Date.now()}`,
            turn: state.turn,
            text: `🤝 신규 용병 [${cand.name}] 영입 완료! (-${cost}G)`,
            tone: 'info' as const,
          },
          ...state.eventFeed,
        ].slice(0, 24),
      };
    }),

  takeReward: (index, wielderId) =>
    set((state) => {
      const option = state.pendingRewards[index];
      if (!option) return state;
      const done = (text: string) => ({
        pendingRewards: [],
        lastSettled: null,
        toast: { id: Date.now(), text, tone: 'success' as const },
        eventFeed: [
          { id: `feed_reward_${Date.now()}`, turn: state.turn, text: `🎁 ${text}`, tone: 'victory' as const },
          ...state.eventFeed,
        ].slice(0, 24),
      });

      if (option.kind === 'weapon') {
        const name = WEAPONS[option.weaponId].name;
        const armory = [...state.armory, option.weaponId];
        const wielder = state.roster.find((m) => m.id === wielderId);
        // 방금 돌아온 용병에게도 바로 쥐여 줄 수 있다
        if (wielder) {
          return {
            ...done(`${wielder.name}에게 [${name}]을(를) 주었습니다.`),
            roster: state.roster.map((m) => (m.id === wielder.id ? { ...m, weaponId: option.weaponId } : m)),
            armory: [...state.armory, wielder.weaponId],
          };
        }
        return { ...done(`[${name}]을(를) 무기고에 넣었습니다.`), armory };
      }
      if (option.kind === 'trait') {
        const merc = state.roster.find((m) => m.id === option.mercId);
        if (!merc) return { pendingRewards: [] };
        return {
          ...done(`${merc.name}이(가) [${PERKS[option.perk].name}]을(를) 배웠습니다.`),
          roster: state.roster.map((m) =>
            m.id === merc.id ? { ...m, perks: [...(m.perks ?? []), option.perk] } : m
          ),
        };
      }
      if (option.kind === 'recruit') {
        const scout = state.scoutCandidates.find((c) => c.id === option.scoutId);
        if (!scout) return { pendingRewards: [] };
        return {
          ...done(`[${PERKS[option.perk].name}] ${scout.name}이(가) 길드에 들어왔습니다.`),
          roster: [...state.roster, { ...scout, perks: [...(scout.perks ?? []), option.perk] }],
          scoutCandidates: state.scoutCandidates.filter((c) => c.id !== scout.id),
        };
      }
      if (option.kind === 'feast') {
        return {
          ...done(`잔치를 열어 모두의 피로가 ${FEAST_RELIEF} 줄었습니다.`),
          roster: state.roster.map((m) => ({ ...m, fatigue: Math.max(0, m.fatigue - FEAST_RELIEF) })),
        };
      }
      return { ...done(`사례금 ${PURSE_GOLD}G를 더 받았습니다.`), gold: state.gold + PURSE_GOLD };
    }),

  dismissLastSettled: () => set({ lastSettled: null }),
  dismissLeaverNotice: () => set({ leaverNotice: [] }),
    }),
    {
      // 경제와 전투 규칙이 바뀌어 새 이름으로 저장한다. 예전 저장(stampgo-save-v1)은 지우지 않고 남겨 둔다
      name: 'stampgo-stage-save',
      version: 3,
      migrate: (persisted, version) => {
        const old = persisted as GameData;
        if (version >= 3) return old;
        // v2 이전: 아군 부대와 적 구성이 없던 의뢰를 새로 뽑고, 전투 전이던 원정대는 길드로 돌려보낸다
        const waiting = old.expeditions.filter((e) => e.phase !== 'returning').map((e) => e.id);
        const contracts = refreshContracts(old.turn, [], [], old.midBossDone, {});
        return {
          ...old,
          guests: {},
          contracts,
          selectedContractId: contracts[0].id,
          partyIds: [],
          expeditions: old.expeditions.filter((e) => !waiting.includes(e.id)),
          roster: old.roster.map((m) => (m.expeditionId && waiting.includes(m.expeditionId) ? { ...m, expeditionId: null } : m)),
        };
      },
      partialize: (state) => ({
        turn: state.turn,
        gold: state.gold,
        renown: state.renown,
        roster: state.roster,
        scoutCandidates: state.scoutCandidates,
        relationships: state.relationships,
        contracts: state.contracts,
        partyIds: state.partyIds,
        guildRooms: state.guildRooms,
        expeditions: state.expeditions,
        staffSlots: state.staffSlots,
        armory: state.armory,
        pendingRewards: state.pendingRewards,
        worldForecast: state.worldForecast,
        upcomingEvents: state.upcomingEvents,
        eventFeed: state.eventFeed,
        stageStatus: state.stageStatus,
        stageFailReason: state.stageFailReason,
        stageStats: state.stageStats,
        midBossDone: state.midBossDone,
        guests: state.guests,
        unpaidStreak: state.unpaidStreak,
        fallen: state.fallen,
        leaverNotice: state.leaverNotice,
      }),
    }
  )
);

function applyAffinityDelta(
  relationships: Relationship[],
  a: Mercenary,
  b: Mercenary,
  delta: number
): Relationship[] {
  const idx = relationships.findIndex(
    (r) => (r.sourceId === a.id && r.targetId === b.id) || (r.sourceId === b.id && r.targetId === a.id)
  );

  if (idx >= 0) {
    const cur = relationships[idx];
    const nextAff = Math.max(-100, Math.min(100, cur.affinity + delta));
    let nextType = cur.type;
    let nextLabel = cur.label;
    if (nextAff >= 80) {
      nextType = 'lover';
      nextLabel = '연인';
    } else if (nextAff >= 55) {
      nextType = 'best_friend';
      nextLabel = '절친';
    } else if (nextAff <= -45) {
      nextType = 'nemesis';
      nextLabel = '원수';
    }
    const copy = [...relationships];
    copy[idx] = { ...cur, affinity: nextAff, type: nextType, label: nextLabel };
    return copy;
  }

  if (Math.abs(delta) >= 5) {
    const isNeg = delta < 0;
    return [
      ...relationships,
      {
        id: `rel_dyn_${Date.now()}_${a.id}_${b.id}`,
        sourceId: a.id,
        targetId: b.id,
        type: isNeg ? 'nemesis' : 'best_friend',
        label: isNeg ? '원수' : '절친',
        affinity: isNeg ? -48 : 58,
        chemiSkillName: isNeg ? '불협화음' : '전우의 일격',
        quote: isNeg
          ? `“${b.name}, 다음엔 내 앞길 막지 마!”`
          : `“${b.name}! 방금 호흡 완벽했어!”`,
      },
    ];
  }
  return relationships;
}

/** 피로, 부상, 출격, 영입이 바뀔 때마다 길드에 남은 용병이 알맞은 방으로 옮겨 간다 */
function applyRooms({ roster }: { roster: Mercenary[] }) {
  const settled = settleRooms(roster);
  if (settled !== roster) useGameStore.setState({ roster: settled });
}
useGameStore.subscribe(applyRooms);
applyRooms(useGameStore.getState());
