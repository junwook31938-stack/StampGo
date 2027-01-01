import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  GUILD_ROOM_META,
  ROOM_CAPACITY_BY_LEVEL,
  createInitialGuildRooms,
} from '../data/guildRooms';
import { BattleSimulator } from '../engine/BattleSimulator';
import { computeStaffBuffs, evaluateReadinessSeal } from '../engine/readinessSeal';
import { WEAPONS } from '../data/weapons';
import { LOUNGE_HABITS } from '../data/traits';
import { computeVeteranTier, getStatSum } from '../utils/veteranSystem';
import type { BattleResult } from '../types/battle';
import type {
  Contract,
  Expedition,
  ExpeditionMidEvent,
  FacilitySlot,
  FacilityTarget,
  GuildRoomState,
  GuildRoomType,
  MainTab,
  Mercenary,
  MercenaryStats,
  PartyTactic,
  Relationship,
  StaffRole,
  StaffSlotState,
  UpcomingWorldEvent,
  WorldEventForecast,
} from '../types/game';

export const FACILITY_CAPACITIES: Record<Exclude<FacilitySlot, 'idle'>, number> = {
  training: 4,
  clinic: 4,
  lounge: 6,
};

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
    epithet: '서리결정의 학자',
    raceId: 'elf',
    classId: 'mage',
    level: 1,
    exp: 10,
    weaponId: 'frost_staff',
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
      { id: 'ch_7', turn: 1, category: 'facility', summary: '서리결정의 지팡이를 들고 치유사 직책으로 합류함.' },
    ],
  },
  {
    id: 'm8',
    name: '브룬힐다',
    epithet: '폭풍의 광전사',
    raceId: 'dwarf',
    classId: 'barbarian',
    level: 1,
    exp: 15,
    weaponId: 'raider_greataxe',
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
    classId: 'mage',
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
    description: 'AGI·PER 비례 행군 단축 및 ? 의뢰 해독',
  },
  {
    roleId: 'counselor',
    roleTitle: '상담가',
    statKeys: ['cha', 'wil'],
    assignedMercId: null,
    description: 'CHA·WIL 비례 케미 상승 및 갈등 중재 강화',
  },
];

function generateContracts(turn: number): Contract[] {
  const isLateScale = turn >= 141;
  const scaleFactor = 1 + (turn - 1) * 0.015;

  return [
    {
      id: `c_${turn}_1`,
      title: '고블린 정찰대 소탕',
      client: '북부 변경 백작령',
      factionName: '푸른이빨 고블린 부족',
      namedBoss: '족장 스크릭',
      description: '가까운 숲길의 보급 마차를 습격하는 소규모 고블린 무리를 토벌합니다.',
      terrainId: 'forest',
      difficulty: 1,
      travelTurns: 1,
      returnTurns: 1,
      enemyCount: isLateScale ? 150 : 8,
      enemyPowerPerUnit: Math.round(50 * scaleFactor),
      enemyArchetype: 'goblin',
      rewardGold: Math.round(210 * scaleFactor),
      rewardRenown: 12,
      fatigueCost: 16,
      isBlind: false,
    },
    {
      id: `c_${turn}_2`,
      title: '철벽 성문 야간 방어전',
      client: '왕도 수비대',
      factionName: '검은 송곳니 산적단',
      namedBoss: '외눈박이 크라그',
      description: '성벽 외곽을 포위한 산적 연합의 공세를 막아내야 합니다. 편도 2턴 거리입니다.',
      terrainId: 'rampart',
      difficulty: 2,
      travelTurns: 2,
      returnTurns: 2,
      enemyCount: isLateScale ? 180 : 12,
      enemyPowerPerUnit: Math.round(62 * scaleFactor),
      enemyArchetype: 'bandit',
      rewardGold: Math.round(320 * scaleFactor),
      rewardRenown: 22,
      fatigueCost: 22,
      isBlind: false,
    },
    {
      id: `c_${turn}_3`,
      title: '독안개 늪지의 언데드 대군세',
      client: '회색 탑 마도회',
      factionName: '잿빛 언데드 군단',
      namedBoss: '부패군주 모르가',
      description: '젖은 늪지에서 몰려드는 200마리 대군세! 번개·광역 조합으로 쓸어버리십시오.',
      terrainId: 'swamp',
      difficulty: 4,
      travelTurns: 3,
      returnTurns: 3,
      enemyCount: 200,
      enemyPowerPerUnit: Math.round(30 * scaleFactor),
      enemyArchetype: 'undead_horde',
      rewardGold: Math.round(620 * scaleFactor),
      rewardRenown: 45,
      fatigueCost: 28,
      isBlind: false,
    },
    {
      id: `c_${turn}_4`,
      title: '[?] 칠흑 계곡의 미확인 신호',
      client: '익명의 의뢰인',
      factionName: '심연의 화염교단',
      namedBoss: '재앙의 사도 말라크',
      description: '정찰대가 전멸해 전력과 승률이 봉인(?)된 먼 거리의 고위험 특수 의뢰입니다.',
      terrainId: 'night',
      difficulty: 5,
      travelTurns: 4,
      returnTurns: 3,
      enemyCount: 26,
      enemyPowerPerUnit: Math.round(76 * scaleFactor),
      enemyArchetype: 'demon_swarm',
      rewardGold: Math.round(780 * scaleFactor),
      rewardRenown: 65,
      fatigueCost: 30,
      isBlind: true,
    },
  ];
}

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
  modal: 'none' | 'arrival' | 'scout' | 'forge';
  watchingExpeditionId: string | null;
  selectedRosterMercId: string;
  roster: Mercenary[];
  scoutCandidates: Mercenary[];
  relationships: Relationship[];
  contracts: Contract[];
  selectedContractId: string;
  partyIds: string[];
  partyTactic: PartyTactic;
  guildRooms: GuildRoomState[];
  lastRoomFx: { roomId: string; kind: 'build' | 'upgrade'; ts: number } | null;
  expeditions: Expedition[];
  staffSlots: StaffSlotState[];
  heirloomVault: string[];
  worldForecast: WorldEventForecast;
  upcomingEvents: UpcomingWorldEvent[];
  eventFeed: FeedEntry[];
  lastSettled: { expeditionTitle: string; result: BattleResult } | null;
  toast: ToastNotice | null;

  // Actions
  setActiveTab: (tab: MainTab) => void;
  setModal: (modal: GameState['modal']) => void;
  selectContract: (contractId: string) => void;
  selectRosterMerc: (mercId: string) => void;
  openRosterForMercenary: (mercId: string) => void;
  togglePartyMember: (mercId: string) => void;
  setPartyTactic: (tactic: PartyTactic) => void;
  buildGuildRoom: (roomId: string, type: GuildRoomType) => boolean;
  upgradeGuildRoom: (roomId: string) => boolean;
  assignInjuredToClinicBulk: () => number;
  resolveExpeditionMidEvent: (expeditionId: string, eventId: string, choice: 'bold' | 'safe') => void;
  equipWeapon: (mercId: string, weaponId: string) => void;
  assignMercenaryFacility: (
    mercId: string,
    target: FacilityTarget
  ) => { ok: boolean; message?: string };
  adviseMercenary: (mercId: string) => void;
  clearToast: () => void;
  dispatchExpedition: () => void;
  endTurn: () => void;
  watchArrivedBattle: (expeditionId: string) => void;
  skipArrivedBattle: (expeditionId: string) => void;
  settleBattle: (expeditionId: string, result: BattleResult) => void;
  mediateConflict: (relId: string) => void;
  hireScout: (candidateId: string) => void;
  inheritHeirloom: (weaponId: string, targetMercId: string) => void;
  dismissLastSettled: () => void;
}

const initialContracts = generateContracts(1);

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
    title: '원정 속도 감소',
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

function createMidEventsForExpedition(expId: string, totalTurns: number, contractTitle: string): ExpeditionMidEvent[] {
  if (totalTurns < 2) return [];
  const events: ExpeditionMidEvent[] = [];
  const firstTurn = Math.max(1, Math.floor(totalTurns * 0.45));
  events.push({
    id: `me_${expId}_1`,
    triggerTurn: firstTurn,
    type: Math.random() < 0.55 ? 'merchant' : 'choice',
    title: Math.random() < 0.55 ? '길목의 수상한 보급 상인' : '안개 낀 지름길 갈림길',
    description: `[${contractTitle}] 행군 중 뜻밖의 조우가 발생했습니다.`,
    resolved: false,
  });
  if (totalTurns >= 4) {
    const secondTurn = Math.min(totalTurns - 1, Math.max(firstTurn + 1, totalTurns - 1));
    events.push({
      id: `me_${expId}_2`,
      triggerTurn: secondTurn,
      type: 'ambush',
      title: '산적 정찰대의 매복 습격!',
      description: `[${contractTitle}] 목적지 직전 매복 부대가 마차를 노립니다.`,
      resolved: false,
    });
  }
  return events;
}

function growStatsOnLevelUp(stats: MercenaryStats): MercenaryStats {
  const keys = Object.keys(stats) as (keyof MercenaryStats)[];
  const next = { ...stats };
  for (let i = 0; i < 3; i++) {
    const k = keys[Math.floor(Math.random() * keys.length)];
    next[k] = Math.min(99, next[k] + 2);
  }
  return next;
}

export const useGameStore = create<GameState>()(
  persist(
    (set, get) => ({
  turn: 1,
  maxTurns: 200,
  gold: 680,
  renown: 40,
  activeTab: 'map',
  modal: 'none',
  watchingExpeditionId: null,
  selectedRosterMercId: 'm1',
  roster: INITIAL_ROSTER,
  scoutCandidates: INITIAL_SCOUTS,
  relationships: INITIAL_RELATIONSHIPS,
  contracts: initialContracts,
  selectedContractId: initialContracts[0].id,
  partyIds: ['m1', 'm2', 'm5', 'm6'],
  partyTactic: 'focus_boss',
  guildRooms: createInitialGuildRooms(),
  lastRoomFx: null,
  expeditions: [],
  staffSlots: INITIAL_STAFF_SLOTS,
  heirloomVault: ['heirloom_dawnbreaker', 'heirloom_ash_staff', 'heirloom_bloodhowl'],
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
      text: '200턴 원정 캠페인이 시작되었습니다. GUILD에서 용병을 시설·스태프에 배치하고 CONTRACTS에서 파견하세요.',
      tone: 'info',
    },
  ],
  lastSettled: null,
  toast: null,

  setActiveTab: (activeTab) => set({ activeTab }),
  setModal: (modal) => set({ modal }),
  selectContract: (selectedContractId) => set({ selectedContractId, activeTab: 'contracts' }),
  selectRosterMerc: (selectedRosterMercId) => set({ selectedRosterMercId }),
  setPartyTactic: (partyTactic) => set({ partyTactic }),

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

  assignInjuredToClinicBulk: () => {
    const state = get();
    const injured = state.roster.filter(
      (m) => !m.expeditionId && m.staffRole === null && m.facility !== 'clinic' && (m.injury > 0 || m.fatigue >= 60)
    );
    if (injured.length === 0) {
      set({ toast: { id: Date.now(), text: '의무실로 보낼 부상/피로 용병이 없습니다.', tone: 'info' } });
      return 0;
    }
    let moved = 0;
    for (const m of injured) {
      const res = get().assignMercenaryFacility(m.id, 'CLINIC');
      if (res.ok) moved++;
      else break;
    }
    set({
      toast: {
        id: Date.now(),
        text: moved > 0 ? `💚 부상/피로 용병 ${moved}명을 의무실로 일괄 배정했습니다.` : '의무실 정원이 가득 찼습니다.',
        tone: moved > 0 ? 'success' : 'warn',
      },
    });
    return moved;
  },

  resolveExpeditionMidEvent: (expeditionId, eventId, choice) =>
    set((state) => {
      const exp = state.expeditions.find((e) => e.id === expeditionId);
      const ev = exp?.midEvents?.find((m) => m.id === eventId);
      if (!exp || !ev || ev.resolved) return state;

      let goldDelta = 0;
      let renownDelta = 0;
      let fatigueDelta = 0;
      let turnCut = 0;
      let summary = '';

      if (ev.type === 'merchant') {
        if (choice === 'bold' && state.gold >= 60) {
          goldDelta = -60;
          fatigueDelta = -15;
          renownDelta = 5;
          summary = `보급 상인과 거래 (-60G, 파티 피로 -15, 명성 +5)`;
        } else {
          goldDelta = 25;
          summary = `상인과 정보를 교환해 소소한 이득 (+25G)`;
        }
      } else if (ev.type === 'ambush') {
        if (choice === 'bold') {
          goldDelta = 85;
          renownDelta = 8;
          fatigueDelta = 8;
          summary = `매복 산적을 정면 격파! (+85G, 명성 +8, 피로 +8)`;
        } else {
          fatigueDelta = 4;
          summary = `우회 기동으로 매복을 무사히 회피했습니다 (피로 +4)`;
        }
      } else {
        if (choice === 'bold') {
          goldDelta = 110;
          fatigueDelta = 6;
          summary = `지름길 유적에서 보급 상자 발견! (+110G, 피로 +6)`;
        } else {
          turnCut = 1;
          summary = `신속 행군으로 원정 도착 턴 단축 (-1턴)`;
        }
      }

      const nextExpeditions = state.expeditions.map((item) => {
        if (item.id !== expeditionId) return item;
        const nextRem = Math.max(1, item.turnsRemaining - turnCut);
        return {
          ...item,
          turnsRemaining: item.phase === 'outbound' ? nextRem : item.turnsRemaining,
          midEvents: (item.midEvents ?? []).map((me) =>
            me.id === eventId ? { ...me, resolved: true } : me
          ),
        };
      });

      const nextRoster =
        fatigueDelta !== 0
          ? state.roster.map((m) =>
              exp.partyIds.includes(m.id)
                ? { ...m, fatigue: Math.max(0, Math.min(100, m.fatigue + fatigueDelta)) }
                : m
            )
          : state.roster;

      return {
        gold: Math.max(0, state.gold + goldDelta),
        renown: state.renown + renownDelta,
        expeditions: nextExpeditions,
        roster: nextRoster,
        toast: { id: Date.now(), text: `🎲 ${summary}`, tone: 'success' },
        eventFeed: [
          {
            id: `feed_midres_${Date.now()}`,
            turn: state.turn,
            text: `🎲 [${exp.contract.title}] ${summary}`,
            tone: 'info' as const,
          },
          ...state.eventFeed,
        ].slice(0, 24),
      };
    }),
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
      if (state.partyIds.length >= 6) return state;
      return { partyIds: [...state.partyIds, mercId] };
    }),

  equipWeapon: (mercId, weaponId) =>
    set((state) => ({
      roster: state.roster.map((m) => (m.id === mercId ? { ...m, weaponId } : m)),
    })),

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
      m.id === mercId ? { ...m, facility: nextFacility, staffRole: null } : m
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

  dispatchExpedition: () =>
    set((state) => {
      const contract = state.contracts.find((c) => c.id === state.selectedContractId);
      if (!contract) return state;

      const availablePartyIds = state.partyIds.filter((id) => {
        const m = state.roster.find((r) => r.id === id);
        return m && !m.expeditionId;
      });
      if (availablePartyIds.length === 0) return state;

      const buffs = computeStaffBuffs(state.staffSlots, state.roster);
      const actualTravel = Math.max(1, contract.travelTurns - buffs.travelTurnReduction);
      const partyMembers = availablePartyIds
        .map((id) => state.roster.find((r) => r.id === id))
        .filter((m): m is Mercenary => Boolean(m));
      const sealRes = evaluateReadinessSeal(partyMembers, contract, state.relationships, buffs);

      const expId = `exp_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
      const newExp: Expedition = {
        id: expId,
        contract,
        partyIds: availablePartyIds,
        phase: 'outbound',
        turnsRemaining: actualTravel,
        totalPhaseTurns: actualTravel,
        dispatchedTurn: state.turn,
        sealKind: sealRes.seal,
        midEvents: createMidEventsForExpedition(expId, actualTravel, contract.title),
      };

      const nextContracts = state.contracts.filter((c) => c.id !== contract.id);
      const replenished = nextContracts.length > 0 ? nextContracts : generateContracts(state.turn);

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
                    summary: `[${contract.title}] 원정 출정 (편도 ${actualTravel}턴)`,
                  },
                  ...m.chronicle,
                ].slice(0, 20),
              }
            : m
        ),
        partyIds: [],
        contracts: replenished,
        selectedContractId: replenished[0].id,
        activeTab: 'map' as const,
        eventFeed: [
          {
            id: `feed_${Date.now()}`,
            turn: state.turn,
            text: `원정대 파견: [${contract.title}] (${availablePartyIds.length}명, 도착까지 ${actualTravel}턴)`,
            tone: 'info' as const,
          },
          ...state.eventFeed,
        ].slice(0, 20),
      };
    }),

  endTurn: () =>
    set((state) => {
      if (state.turn >= state.maxTurns) return state;
      const nextTurn = state.turn + 1;
      const newFeed: FeedEntry[] = [];
      let goldDelta = 0;

      const buffs = computeStaffBuffs(state.staffSlots, state.roster);

      // 1) 원정 큐 1턴 전진
      const returnedMercIds = new Set<string>();
      const updatedExpeditions: Expedition[] = [];

      for (const exp of state.expeditions) {
        if (exp.phase === 'outbound') {
          const left = exp.turnsRemaining - 1;
          if (left <= 0) {
            updatedExpeditions.push({ ...exp, phase: 'arrived', turnsRemaining: 0 });
            newFeed.push({
              id: `feed_arr_${exp.id}_${nextTurn}`,
              turn: nextTurn,
              text: `⚔️ ARRIVED! [${exp.contract.title}] 원정대가 목적지에 도착했습니다!`,
              tone: 'arrival',
            });
          } else {
            const elapsed = exp.totalPhaseTurns - left;
            const hitEvent = (exp.midEvents ?? []).find(
              (ev) => !ev.resolved && ev.triggerTurn === elapsed
            );
            if (hitEvent) {
              newFeed.push({
                id: `feed_mid_${exp.id}_${hitEvent.id}_${nextTurn}`,
                turn: nextTurn,
                text: `⚠️ [${exp.contract.title}] 마차 돌발 이벤트 발생: ${hitEvent.title}`,
                tone: 'arrival',
              });
            }
            updatedExpeditions.push({ ...exp, turnsRemaining: left });
          }
        } else if (exp.phase === 'returning') {
          const left = exp.turnsRemaining - 1;
          if (left <= 0) {
            exp.partyIds.forEach((id) => returnedMercIds.add(id));
            newFeed.push({
              id: `feed_ret_${exp.id}_${nextTurn}`,
              turn: nextTurn,
              text: `🏠 [${exp.contract.title}] 원정대가 길드 본부로 무사히 복귀했습니다.`,
              tone: 'info',
            });
          } else {
            updatedExpeditions.push({ ...exp, turnsRemaining: left });
          }
        } else {
          updatedExpeditions.push(exp);
        }
      }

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
      let nextContracts = state.contracts;
      if (nextForecast.turnsUntil <= 0) {
        newFeed.push({
          id: `feed_wf_${nextTurn}`,
          turn: nextTurn,
          text: `🔥 대륙 사건 발생: [${nextForecast.title}]! 의뢰 게시판이 갱신되었습니다.`,
          tone: 'arrival',
        });
        nextContracts = generateContracts(nextTurn);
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

      return {
        turn: nextTurn,
        gold: Math.max(0, state.gold + goldDelta),
        expeditions: updatedExpeditions,
        roster: updatedRoster,
        relationships: updatedRelationships,
        contracts: nextContracts,
        worldForecast: nextForecast,
        upcomingEvents: nextUpcomingEvents,
        eventFeed: [...newFeed, ...state.eventFeed].slice(0, 30),
      };
    }),

  watchArrivedBattle: (expeditionId) =>
    set({
      watchingExpeditionId: expeditionId,
      modal: 'none',
    }),

  skipArrivedBattle: (expeditionId) => {
    const state = get();
    const exp = state.expeditions.find((e) => e.id === expeditionId && e.phase === 'arrived');
    if (!exp) return;

    const buffs = computeStaffBuffs(state.staffSlots, state.roster);
    const party = exp.partyIds
      .map((id) => state.roster.find((m) => m.id === id))
      .filter((m): m is Mercenary => Boolean(m));

    const sim = new BattleSimulator(party, state.relationships, {
      arenaWidth: 1400,
      arenaHeight: 820,
      terrainId: exp.contract.terrainId,
      enemyCount: exp.contract.enemyCount,
      enemyPowerPerUnit: exp.contract.enemyPowerPerUnit,
      enemyArchetype: exp.contract.enemyArchetype,
      factionName: exp.contract.factionName,
      namedBoss: exp.contract.namedBoss,
      weaponAtkBonusPct: buffs.weaponAtkBonusPct,
      chemiGainBonusPct: buffs.chemiGainBonusPct,
      partyTactic: state.partyTactic,
    });

    const result = sim.runInstantSimulation();
    get().settleBattle(expeditionId, result);
  },

  settleBattle: (expeditionId, result) =>
    set((state) => {
      const exp = state.expeditions.find((e) => e.id === expeditionId);
      if (!exp) return { watchingExpeditionId: null };

      const buffs = computeStaffBuffs(state.staffSlots, state.roster);
      const greedyCount = exp.partyIds.filter((id) =>
        state.roster.find((m) => m.id === id)?.personality.quirks.includes('greedy')
      ).length;

      const baseGold = result.victory
        ? exp.contract.rewardGold
        : Math.round(exp.contract.rewardGold * 0.2);
      const rewardGold = Math.round(baseGold * (1 + greedyCount * 0.12));
      const rewardRenown = result.victory ? exp.contract.rewardRenown : 2;
      const fatigueAdd = exp.contract.fatigueCost;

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
        const expGain = result.victory ? 45 + Math.min(35, gainedKills * 2) : 18;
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
          fatigue: Math.min(100, m.fatigue + fatigueAdd),
          injury: Math.min(100, m.injury + injuryAdd),
          grudges: nextGrudges,
          chronicle: nextChronicle.slice(0, 20),
        };
      });

      const updatedExpeditions = state.expeditions.map((e) =>
        e.id === expeditionId
          ? {
              ...e,
              phase: 'returning' as const,
              turnsRemaining: e.contract.returnTurns,
              totalPhaseTurns: e.contract.returnTurns,
            }
          : e
      );

      return {
        gold: state.gold + rewardGold,
        renown: state.renown + rewardRenown,
        roster: updatedRoster,
        relationships: updatedRelationships,
        expeditions: updatedExpeditions,
        watchingExpeditionId: null,
        lastSettled: { expeditionTitle: exp.contract.title, result },
        eventFeed: [
          {
            id: `feed_settle_${Date.now()}`,
            turn: state.turn,
            text: result.victory
              ? `🏆 [${exp.contract.title}] 승리! (+${rewardGold}G, MVP ${result.mvpName}, 복귀 ${exp.contract.returnTurns}턴)`
              : `🩸 [${exp.contract.title}] 철수 (+${rewardGold}G, 복귀 ${exp.contract.returnTurns}턴)`,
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
      const cost = 240;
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

  inheritHeirloom: (weaponId, targetMercId) =>
    set((state) => {
      const weapon = WEAPONS[weaponId];
      if (!weapon) return state;
      return {
        roster: state.roster.map((m) =>
          m.id === targetMercId
            ? {
                ...m,
                weaponId,
                chronicle: [
                  {
                    id: `ch_hl_${Date.now()}`,
                    turn: state.turn,
                    category: 'heirloom' as const,
                    summary: `대장간 유품 보관함에서 [${weapon.name}]을(를) 계승받았습니다.`,
                  },
                  ...m.chronicle,
                ].slice(0, 20),
              }
            : m
        ),
        toast: { id: Date.now(), text: `⚒️ 유품 [${weapon.name}] 계승 완료`, tone: 'success' },
        eventFeed: [
          {
            id: `feed_hl_${Date.now()}`,
            turn: state.turn,
            text: `⚒️ 유품 인계: [${weapon.name}]이(가) 새 주인에게 전달되었습니다.`,
            tone: 'info' as const,
          },
          ...state.eventFeed,
        ].slice(0, 24),
      };
    }),

  dismissLastSettled: () => set({ lastSettled: null }),
    }),
    {
      name: 'stampgo-save-v1',
      version: 3,
      partialize: (state) => ({
        turn: state.turn,
        gold: state.gold,
        renown: state.renown,
        roster: state.roster,
        scoutCandidates: state.scoutCandidates,
        relationships: state.relationships,
        contracts: state.contracts,
        partyIds: state.partyIds,
        partyTactic: state.partyTactic,
        guildRooms: state.guildRooms,
        expeditions: state.expeditions,
        staffSlots: state.staffSlots,
        heirloomVault: state.heirloomVault,
        worldForecast: state.worldForecast,
        upcomingEvents: state.upcomingEvents,
        eventFeed: state.eventFeed,
      }),
      migrate: (persisted: unknown, version: number) => {
        const data = (persisted ?? {}) as Partial<GameState>;
        // v3: 영입 후보 5명이 늘었다. 이미 저장된 게임에도 아직 만나지 않은 후보를 더한다
        const metIds = new Set([...(data.roster ?? []), ...(data.scoutCandidates ?? [])].map((m) => m.id));
        const scoutCandidates = !Array.isArray(data.scoutCandidates)
          ? INITIAL_SCOUTS
          : version < 3
          ? [...data.scoutCandidates, ...INITIAL_SCOUTS.slice(3).filter((m) => !metIds.has(m.id))]
          : data.scoutCandidates;
        const patchedRoster = Array.isArray(data.roster)
          ? data.roster.map((m) => {
              const completed = m.missionsCompleted ?? m.battles ?? 0;
              return {
                ...m,
                missionsCompleted: completed,
                veteranTier: m.veteranTier ?? computeVeteranTier(completed),
                initialStatSum: m.initialStatSum ?? getStatSum(m.stats),
              };
            })
          : INITIAL_ROSTER;
        const patchedExpeditions = Array.isArray(data.expeditions)
          ? data.expeditions.map((exp) => ({
              ...exp,
              sealKind: exp.sealKind ?? 'contested',
              midEvents: exp.midEvents ?? [],
            }))
          : [];
        return {
          ...data,
          roster: patchedRoster,
          scoutCandidates,
          expeditions: patchedExpeditions,
          guildRooms:
            Array.isArray(data.guildRooms) && data.guildRooms.length > 0
              ? data.guildRooms
              : createInitialGuildRooms(),
          upcomingEvents:
            Array.isArray(data.upcomingEvents) && data.upcomingEvents.length > 0
              ? data.upcomingEvents
              : INITIAL_UPCOMING_EVENTS,
          partyTactic: data.partyTactic ?? 'focus_boss',
        } as GameState;
      },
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
