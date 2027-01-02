import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  GUILD_ROOM_META,
  computeGuildRoomBuffs,
  createInitialGuildRooms,
  getRoomCapacity,
} from '../data/guildRooms';
import { effectiveStaffSlotsForParty, sealFromWinRate } from '../engine/battleSetup';
import { computeStaffBuffs, evaluateReadinessSeal } from '../engine/readinessSeal';
import {
  EMPTY_STAGE_STATS,
  STAGE_1,
  checkStageFail,
  createInvasionContract,
  refreshContracts,
  resolveCasualties,
  settlePayday,
  severanceOf,
  survivorGold,
  withMidBoss,
} from '../rules/stage';
import {
  CLUE_MILESTONES,
  INTEL_ROOM_CLUE_PER_LEVEL,
  RAID_WING_DEBUFF_PCT,
  SCOUT_STAFF_CLUE_BONUS,
  STAGE_1_RAID_FRONTS,
  clueGainForContract,
  createStage1RaidContract,
  isStageBossUnlocked,
} from '../rules/raid';
import { WEAPONS } from '../data/weapons';
import { LOUNGE_HABITS } from '../data/traits';
import { handOverWeapon } from '../rules/armory';
import {
  MAX_PERK_LEVEL,
  PERKS,
  learnedPerkLevelOf,
  learnedPerksOf,
  perkLevelOf,
  perkScaledValue,
  perkSlotCap,
} from '../rules/perks';
import { JOIN_CHANCE, guestById, hireCostOf, recordGuests, toCandidate } from '../rules/guests';
import { createRng } from '../utils/rng';
import { FEAST_RELIEF, PURSE_GOLD_LOW, RECRUIT_VOUCHER_COST, rollRewards } from '../rules/rewards';
import {
  GUILD_CARE_ACTIONS,
  MERC_UNAVAILABLE_LABELS,
  getFacilityCapacities,
  isMercAvailableForSortie,
  settleRooms,
} from '../rules/guildRooms';
import { FATIGUE_FORCED_MARCH_THRESHOLD, getFatigueTier, hasForcedMarchMembers } from '../rules/fatigue';
import { PETITION_EFFECTS, generateTurnPetitions } from '../rules/petitions';
import { computeVeteranTier, getStatSum } from '../utils/veteranSystem';
import { computeWorldEventModifiers } from '../rules/worldEvents';
import { generateShopOffers, lootSellPrice, mercSalePrice, rollBattleLoot, weaponSellPrice } from '../rules/shop';
import type { BattleResult } from '../types/battle';
import type {
  ActiveRaidState,
  BattleAuditSnapshot,
  Contract,
  Expedition,
  FacilitySlot,
  FacilityTarget,
  FallenMercenary,
  GridCoord,
  GuildCareActionId,
  GuildPetition,
  GuildRoomState,
  GuildRoomType,
  MainTab,
  Mercenary,
  MercenaryStats,
  MercUnavailableReason,
  PartyFormationMap,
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
  RaidFrontId,
  RaidFrontOutcome,
  LootItem,
  ShopOffer,
  ConsumableItem,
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
  modal: 'none' | 'scout' | 'shop' | 'forge';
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
  /** 아직 팔지 않은 전리품·장물 */
  lootBag: LootItem[];
  /** 이번 턴의 상점 진열품 */
  shopOffers: ShopOffer[];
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
    droppedLoot?: LootItem[];
  } | null;
  /** 직전 전투의 실제 조건과 결과 (개발자 검증용, 저장하지 않는다) */
  lastBattleAudit: BattleAuditSnapshot | null;
  stageStatus: StageStatus;
  stageFailReason: StageFailReason | null;
  stageStats: StageStats;
  midBossDone: boolean;
  /** 산적왕 추적도 0~100 */
  bossClues: number;
  /** 총력 출격 편성 화면이 열려 있는지 (저장하지 않는다) */
  raidSetupOpen: boolean;
  /** 진행 중인 총력 출격 */
  activeRaid: ActiveRaidState | null;
  /** 다른 길드의 용병과 쌓인 인연 */
  guests: Record<string, GuestRecord>;
  unpaidStreak: number;
  fallen: FallenMercenary[];
  /** 급여일에 떠난 용병처럼, 확인하기 전까지 화면에 띄워 둘 소식 */
  leaverNotice: FallenMercenary[];
  toast: ToastNotice | null;
  /** 이번 턴에 올라온 결재 서류 */
  petitions: GuildPetition[];
  /** 이번 턴에 유료 관리 결재를 받은 용병 */
  careUsedMercIds: string[];
  /** 무료 면담을 마지막으로 쓴 턴 */
  freeAdviseTurn: number;
  /** 메인 메뉴 표시 여부 (저장하지 않아 새로 열면 항상 메뉴부터) */
  showMainMenu: boolean;
  /** 상점에서 사 두고 아직 쓰지 않은 보급품 */
  consumableBag: ConsumableItem[];
  /** 출격 전 3×5 전술 보드 배치 (mercId -> { col, row }) */
  partyFormation: PartyFormationMap;

  // Actions
  setShowMainMenu: (show: boolean) => void;
  setPartyFormationCell: (mercId: string, coord: GridCoord) => void;
  setPartyFormation: (formation: PartyFormationMap) => void;
  resetPartyFormation: () => void;
  useConsumableItem: (itemId: string, targetMercId?: string) => { ok: boolean; message?: string };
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
  dispatchExpedition: (forecastWinRate?: number, allowForcedMarch?: boolean) => void;
  dismissMercenary: (mercId: string) => { ok: boolean; message?: string };
  applyGuildCare: (mercId: string, actionId: GuildCareActionId) => { ok: boolean; message?: string };
  resolvePetition: (petitionId: string, decision: 'approve' | 'reject') => { ok: boolean; message?: string };
  newGame: () => void;
  endTurn: () => void;
  settleBattle: (expeditionId: string, result: BattleResult) => void;
  openRaidSetup: () => void;
  closeRaidSetup: () => void;
  launchGrandAssault: (
    assignments: Record<RaidFrontId, string[]>,
    allowForcedMarch?: boolean
  ) => { ok: boolean; message?: string };
  /** 중간 브리핑에서 다음 전선을 투입한다 */
  advanceGrandAssault: () => void;
  /** 중간 브리핑에서 남은 전선을 포기한다 */
  abortGrandAssault: () => void;
  mediateConflict: (relId: string) => void;
  hireScout: (candidateId: string) => void;
  takeReward: (index: number, wielderId?: string) => void;
  dismissLastSettled: () => void;
  dismissLeaverNotice: () => void;
  sellLootItem: (lootId: string) => { ok: boolean; message?: string };
  sellAllLoot: () => { ok: boolean; count: number; totalGold: number };
  sellArmoryWeapon: (weaponId: string) => { ok: boolean; message?: string };
  buyShopOffer: (offerId: string, targetMercId?: string) => { ok: boolean; message?: string };
  sellMercenary: (mercId: string, buyerGuildName: string) => { ok: boolean; message?: string };
  /** 개발자 검증용 치트 */
  devGrantGold: (delta: number) => void;
  devAdjustMercCondition: (mercId: string, fatigueDelta: number, injuryDelta: number) => void;
  devAddClues: (delta: number) => void;
  devSpawnInvasion: () => void;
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
    description: '의뢰 보수·명성 +20%, 장물 매각가 +15% 상승합니다.',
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

/** 경험치를 더하고, 100을 넘기면 레벨을 올린다 */
function gainExp(m: Mercenary, amount: number): Mercenary {
  const total = m.exp + amount;
  if (total < 100) return { ...m, exp: total };
  return { ...m, level: m.level + 1, exp: total % 100, stats: growStatsOnLevelUp(m.stats) };
}

function addChronicle(
  m: Mercenary,
  turn: number,
  category: Mercenary['chronicle'][number]['category'],
  summary: string
): Mercenary {
  return {
    ...m,
    chronicle: [{ id: `ch_${category}_${Date.now()}_${m.id}`, turn, category, summary }, ...m.chronicle].slice(0, 20),
  };
}

const relieve = (value: number, amount: number) => Math.max(0, value - amount);

const warnToast = (text: string): ToastNotice => ({ id: Date.now(), text, tone: 'warn' });

/** 해당 용병이 맡던 직책을 비운다 */
const releaseStaff = (slots: StaffSlotState[], mercId: string): StaffSlotState[] =>
  effectiveStaffSlotsForParty(slots, [mercId]);

const errandBlockMessage = (name: string) => `${name}은(는) 외주 호위 중이라 지금은 변경할 수 없습니다.`;

const pushFeed = (feed: FeedEntry[], turn: number, text: string): FeedEntry[] =>
  [
    { id: `feed_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`, turn, text, tone: 'info' as const },
    ...feed,
  ].slice(0, 24);

const clampClues = (value: number) => Math.max(0, Math.min(100, value));

/** 추적도가 이번에 넘어선 고비의 알림 문구 */
function clueMilestoneText(before: number, after: number): string | null {
  if (before < CLUE_MILESTONES.stageBoss && after >= CLUE_MILESTONES.stageBoss) {
    return `👑 산적왕 추적도 ${after}%! ${STAGE_1.boss.name}의 요새를 찾았습니다. 총력 출격이 가능합니다.`;
  }
  if (before < CLUE_MILESTONES.midBoss && after >= CLUE_MILESTONES.midBoss) {
    return `🔎 산적왕 추적도 ${after}%! 중간 보스의 행적이 드러났습니다.`;
  }
  return null;
}

const blackmarketLevelOf = (guildRooms: GuildRoomState[]): number =>
  guildRooms.find((r) => r.type === 'blackmarket')?.level ?? 0;

/** 상점에 이미 가진 무기가 겹쳐 올라오지 않도록 모은다 */
const ownedWeaponIds = (armory: string[], roster: Mercenary[]): string[] => [
  ...armory,
  ...roster.map((m) => m.weaponId),
];

/** 대륙 사건의 적 강화를 출격하는 의뢰에 새긴다. 관전·스킵·감사 기록이 모두 같은 전력을 본다 */
function withEventPower(contract: Contract, events: UpcomingWorldEvent[]): Contract {
  const { enemyPowerMult } = computeWorldEventModifiers(events);
  return enemyPowerMult === 1
    ? contract
    : { ...contract, enemyPowerMult: (contract.enemyPowerMult ?? 1) * enemyPowerMult };
}

/** 아직 전투를 마치지 않은 전선(진행 중 포함)에 편성된 용병 */
function pendingRaidMercIds(raid: ActiveRaidState | null): string[] {
  if (!raid) return [];
  return raid.queue.slice(raid.outcomes.length).flatMap((id) => raid.assignments[id]);
}

/** 대기 중인 전선의 용병도 원정대 ID를 미리 받아 다른 일에 쓰지 못하게 한다 */
const raidExpeditionId = (raidKey: number, frontId: RaidFrontId) => `exp_raid_${raidKey}_${frontId}`;

/** 전선 하나를 전투 대기 원정대로 만든다 */
function deployRaidFront(
  state: Pick<
    GameState,
    'turn' | 'guests' | 'roster' | 'relationships' | 'staffSlots' | 'guildRooms' | 'upcomingEvents'
  >,
  expId: string,
  frontId: RaidFrontId,
  mercIds: string[],
  citadelDebuffPct: number
): { expedition: Expedition; roster: Mercenary[] } {
  const contract = withEventPower(
    createStage1RaidContract(frontId, state.turn, state.guests, citadelDebuffPct),
    state.upcomingEvents
  );
  const party = mercIds.flatMap((id) => state.roster.find((m) => m.id === id) ?? []);
  const partyIds = party.map((m) => m.id);
  const buffs = computeStaffBuffs(state.staffSlots, state.roster, state.guildRooms);
  const expedition: Expedition = {
    id: expId,
    contract,
    partyIds,
    forcedMarchIds: hasForcedMarchMembers(party).map((m) => m.id),
    phase: 'arrived',
    turnsRemaining: 0,
    totalPhaseTurns: 1,
    dispatchedTurn: state.turn,
    battleSeed: Math.floor(Math.random() * 2 ** 32),
    sealKind: evaluateReadinessSeal(party, contract, state.relationships, buffs).seal,
    forecastWinRateShown: null,
    raidFrontId: frontId,
  };
  const roster = state.roster.map((m): Mercenary =>
    partyIds.includes(m.id)
      ? addChronicle(
          { ...m, expeditionId: expId, facility: 'idle', staffRole: null },
          state.turn,
          'battle',
          `[${contract.title}] 총력 출격`
        )
      : m
  );
  return { expedition, roster };
}

type GameData = {
  [K in keyof GameState as GameState[K] extends (...args: never[]) => unknown ? never : K]: GameState[K];
};

/** 새 게임의 시작 상태. 의뢰 게시판은 매번 새로 뽑는다 */
function createInitialState(): GameData {
  const contracts = refreshContracts(1, [], [], false, {});
  const guildRooms = createInitialGuildRooms();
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
    guildRooms,
    lastRoomFx: null,
    expeditions: [],
    staffSlots: INITIAL_STAFF_SLOTS,
    armory: ['frost_staff'],
    pendingRewards: [],
    lootBag: [],
    shopOffers: generateShopOffers(
      1,
      0,
      ownedWeaponIds(['frost_staff'], INITIAL_ROSTER),
      computeWorldEventModifiers(INITIAL_UPCOMING_EVENTS)
    ),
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
    lastBattleAudit: null,
    leaverNotice: [],
    stageStatus: 'playing' as const,
    stageFailReason: null,
    stageStats: { ...EMPTY_STAGE_STATS },
    midBossDone: false,
    bossClues: 0,
    raidSetupOpen: false,
    activeRaid: null,
    guests: {},
    unpaidStreak: 0,
    fallen: [],
    toast: null,
    petitions: generateTurnPetitions({
      turn: 1,
      roster: INITIAL_ROSTER,
      scoutCandidates: INITIAL_SCOUTS,
      gold: STAGE_1.startGold,
      maxRosterCap: computeGuildRoomBuffs(guildRooms).maxRosterCap,
    }),
    careUsedMercIds: [],
    freeAdviseTurn: 0,
    showMainMenu: true,
    consumableBag: [],
    partyFormation: {},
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

  newGame: () => set({ ...createInitialState(), showMainMenu: false, consumableBag: [], partyFormation: {} }),
  setShowMainMenu: (showMainMenu) => set({ showMainMenu }),
  setPartyFormationCell: (mercId, coord) =>
    set((state) => {
      const clamped: GridCoord = {
        col: Math.max(0, Math.min(2, coord.col)),
        row: Math.max(0, Math.min(2, coord.row)),
      };
      const next: PartyFormationMap = { ...state.partyFormation };
      const prevCoord = next[mercId];
      // 같은 칸에 이미 다른 아군이 있으면 서로 자리를 맞바꾼다
      const occupantId = Object.keys(next).find(
        (id) => id !== mercId && state.partyIds.includes(id) && next[id]?.col === clamped.col && next[id]?.row === clamped.row
      );
      if (occupantId && prevCoord) {
        next[occupantId] = { col: prevCoord.col, row: prevCoord.row };
      } else if (occupantId) {
        delete next[occupantId];
      }
      next[mercId] = clamped;
      return { partyFormation: next };
    }),
  setPartyFormation: (partyFormation) => set({ partyFormation }),
  resetPartyFormation: () => set({ partyFormation: {} }),
  setActiveTab: (activeTab) => set({ activeTab }),
  setModal: (modal) => set({ modal }),
  selectContract: (selectedContractId) =>
    set((state) => ({
      selectedContractId,
      activeTab: 'contracts',
      // 의뢰마다 보낼 수 있는 자리가 다르다
      partyIds: state.partyIds.slice(0, state.contracts.find((c) => c.id === selectedContractId)?.slots),
      partyFormation: {},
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
          ? { ...r, type, level: 1, capacity: getRoomCapacity(type, 1) }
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
          ? { ...r, level: nextLevel, capacity: getRoomCapacity(r.type, nextLevel) }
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
          text: `✨ [${meta.name}] Lv.${nextLevel} 증축 완료 (수용 ${getRoomCapacity(room.type, nextLevel)}명)`,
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
      if (merc.unavailableReason) {
        const { label } = MERC_UNAVAILABLE_LABELS[merc.unavailableReason];
        return { toast: warnToast(`${merc.name}은(는) ${label}이라 이번 턴에는 편성할 수 없습니다.`) };
      }
      const exists = state.partyIds.includes(mercId);
      if (exists) {
        return { partyIds: state.partyIds.filter((id) => id !== mercId) };
      }
      const contract = state.contracts.find((c) => c.id === state.selectedContractId) ?? state.contracts[0];
      if (!contract || state.partyIds.length >= contract.slots) return state;
      return { partyIds: [...state.partyIds, mercId] };
    }),

  equipWeapon: (mercId, weaponId) =>
    set((state) => {
      // 받는 쪽이든 지금 들고 있는 쪽이든 외주 중이면 무기를 옮길 수 없다
      const away = state.roster.find(
        (m) => m.unavailableReason === 'errand' && (m.id === mercId || m.weaponId === weaponId)
      );
      if (away) return { toast: warnToast(errandBlockMessage(away.name)) };
      return handOverWeapon(state.roster, state.armory, mercId, weaponId) ?? state;
    }),

  assignMercenaryFacility: (mercId, target) => {
    const state = get();
    const merc = state.roster.find((m) => m.id === mercId);
    if (!merc) return { ok: false, message: '용병을 찾을 수 없습니다.' };

    if (merc.expeditionId) {
      const msg = `${merc.name}은(는) 현재 원정 중이라 재배치할 수 없습니다.`;
      set({ toast: { id: Date.now(), text: msg, tone: 'warn' } });
      return { ok: false, message: msg };
    }

    if (merc.unavailableReason) {
      const msg =
        merc.unavailableReason === 'errand'
          ? errandBlockMessage(merc.name)
          : `${merc.name}은(는) ${MERC_UNAVAILABLE_LABELS[merc.unavailableReason].label} 상태라 이번 턴에는 재배치할 수 없습니다.`;
      set({ toast: warnToast(msg) });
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
      const cap = getFacilityCapacities(state.guildRooms)[nextFacility];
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
      if (merc.unavailableReason === 'errand') return { toast: warnToast(errandBlockMessage(merc.name)) };
      if (state.freeAdviseTurn === state.turn) {
        return { toast: warnToast('무료 면담은 한 턴에 한 번뿐입니다.') };
      }

      return {
        freeAdviseTurn: state.turn,
        roster: state.roster.map((m) =>
          m.id === mercId
            ? addChronicle(
                gainExp({ ...m, fatigue: relieve(m.fatigue, 8) }, 4),
                state.turn,
                'facility',
                '길드장과 개별 면담을 진행해 피로(-8)를 풀고 사기를 다졌습니다.'
              )
            : m
        ),
        toast: { id: Date.now(), text: `💬 ${merc.name}과(와) 면담 완료 (피로 -8, EXP +4)`, tone: 'success' },
      };
    }),

  dismissMercenary: (mercId) => {
    const state = get();
    const fail = (message: string) => {
      set({ toast: warnToast(message) });
      return { ok: false, message };
    };
    const merc = state.roster.find((m) => m.id === mercId);
    if (!merc) return fail('용병을 찾을 수 없습니다.');
    if (merc.expeditionId) return fail(`${merc.name}은(는) 원정 중이라 계약을 해지할 수 없습니다.`);
    if (merc.unavailableReason === 'errand') return fail(errandBlockMessage(merc.name));
    if (state.roster.length <= 1) return fail('마지막 남은 용병은 해고할 수 없습니다.');
    const severance = severanceOf(merc);
    if (state.gold < severance) return fail(`퇴직금 ${severance}G가 모자랍니다.`);

    const bonded = new Set(
      state.relationships
        .filter((r) => (r.type === 'lover' || r.type === 'best_friend') && (r.sourceId === mercId || r.targetId === mercId))
        .map((r) => (r.sourceId === mercId ? r.targetId : r.sourceId))
    );
    const roster = state.roster.map((m) =>
      bonded.has(m.id)
        ? addChronicle(
            { ...m, fatigue: Math.min(100, m.fatigue + 12) },
            state.turn,
            'relation',
            `가까웠던 ${merc.name}이(가) 길드를 떠나 마음이 무겁습니다. (피로 +12)`
          )
        : m
    );
    const message = `${merc.name}과(와)의 계약을 해지했습니다. (퇴직금 -${severance}G)`;

    set({
      ...removeFromGuild({ ...state, roster }, [mercId]),
      gold: state.gold - severance,
      armory: [...state.armory, merc.weaponId],
      fallen: [
        { merc, fate: 'dismissed', turn: state.turn, cause: `길드장 결재로 계약 해지 (퇴직금 ${severance}G)` },
        ...state.fallen,
      ],
      // 떠난 용병 앞으로 올라온 서류는 효력을 잃는다
      petitions: state.petitions.map((p) =>
        p.status === 'pending' && p.mercId === mercId && p.kind !== 'guild_banquet'
          ? { ...p, status: 'rejected' as const }
          : p
      ),
      eventFeed: pushFeed(state.eventFeed, state.turn, `📄 ${message}`),
      toast: { id: Date.now(), text: message, tone: 'info' },
    });
    return { ok: true, message };
  },

  applyGuildCare: (mercId, actionId) => {
    const state = get();
    const fail = (message: string) => {
      set({ toast: warnToast(message) });
      return { ok: false, message };
    };
    const merc = state.roster.find((m) => m.id === mercId);
    const action = GUILD_CARE_ACTIONS[actionId];
    if (!merc) return fail('용병을 찾을 수 없습니다.');
    if (merc.expeditionId) return fail(`${merc.name}은(는) 원정 중입니다.`);
    if (merc.unavailableReason === 'errand') return fail(errandBlockMessage(merc.name));
    if (action.locksSortie && merc.unavailableReason) {
      return fail(`${merc.name}은(는) 이미 ${MERC_UNAVAILABLE_LABELS[merc.unavailableReason].label}입니다.`);
    }
    if (state.careUsedMercIds.includes(mercId)) return fail(`${merc.name}은(는) 이번 턴에 이미 결재를 받았습니다.`);
    const cost = Math.round(action.cost * computeWorldEventModifiers(state.upcomingEvents).careCostMult);
    if (state.gold < cost) return fail(`결재 비용 ${cost}G가 모자랍니다.`);

    const room = computeGuildRoomBuffs(state.guildRooms);
    const clinicPct = room.clinicRoomBonusPct + room.sanatoriumHealBonusPct;
    const boost = (value: number, pct: number) => Math.round(value * (1 + pct / 100));
    const injuryHeal = boost(action.injuryHeal, clinicPct);
    const fatigueHeal =
      actionId === 'banquet_rest'
        ? action.fatigueHeal + room.loungeFatigueBonus
        : boost(action.fatigueHeal, clinicPct);
    const expGain = boost(action.expGain, room.trainingRoomBonusPct);

    const cared = gainExp(
      {
        ...merc,
        injury: relieve(merc.injury, injuryHeal),
        fatigue: Math.min(100, relieve(merc.fatigue, fatigueHeal) + action.fatigueCost),
      },
      expGain
    );
    const effects = [
      cared.injury !== merc.injury ? `부상 ${merc.injury}→${cared.injury}` : '',
      cared.fatigue !== merc.fatigue ? `피로 ${merc.fatigue}→${cared.fatigue}` : '',
      expGain > 0 ? `EXP +${expGain}` : '',
      cared.level > merc.level ? `Lv.${cared.level} 승급` : '',
    ]
      .filter(Boolean)
      .join(', ');
    const message = `${merc.name} [${action.name}] (-${cost}G)${effects ? ` · ${effects}` : ''}`;
    const locked: Mercenary = action.locksSortie
      ? {
          ...cared,
          unavailableReason: action.unavailableReason,
          facility: action.targetFacility ?? cared.facility,
          facilityPinned: true,
          staffRole: null,
        }
      : cared;
    const recorded = addChronicle(locked, state.turn, 'facility', message);

    set({
      gold: state.gold - cost,
      roster: state.roster.map((m) => (m.id === mercId ? recorded : m)),
      ...(action.locksSortie
        ? {
            staffSlots: releaseStaff(state.staffSlots, mercId),
            partyIds: state.partyIds.filter((id) => id !== mercId),
          }
        : {}),
      careUsedMercIds: [...state.careUsedMercIds, mercId],
      eventFeed: pushFeed(state.eventFeed, state.turn, `🖋️ ${message}`),
      toast: { id: Date.now(), text: message, tone: 'success' },
    });
    return { ok: true, message };
  },

  resolvePetition: (petitionId, decision) => {
    const state = get();
    const fail = (message: string) => {
      set({ toast: warnToast(message) });
      return { ok: false, message };
    };
    const petition = state.petitions.find((p) => p.id === petitionId);
    if (!petition || petition.status !== 'pending') return fail('이미 처리했거나 없는 서류입니다.');

    const approve = decision === 'approve';
    const E = PETITION_EFFECTS;
    const needsMerc =
      petition.kind !== 'guild_banquet' && petition.kind !== 'scout_referral' && petition.kind !== 'intel_tip';
    const target = needsMerc ? state.roster.find((m) => m.id === petition.mercId) : undefined;
    // 전투 대기 중(arrived)인 용병의 상태를 바꾸면 정해 둔 전투 결과가 달라진다 (이미 복귀한 returning은 결재 허용)
    const inActiveBattle =
      target &&
      (state.expeditions.some((e) => e.phase === 'arrived' && e.partyIds.includes(target.id)) ||
        pendingRaidMercIds(state.activeRaid).includes(target.id));
    if (inActiveBattle) return fail(`${target.name}은(는) 전투 중이라 지금 처리할 수 없습니다.`);
    if (needsMerc && !target && approve) return fail('서류를 올린 용병이 길드에 없습니다.');
    if (target?.unavailableReason === 'errand') {
      return fail(`${target.name}은(는) 이미 외주 호위 중이라 처리할 수 없습니다.`);
    }
    // 이번 턴 출격 불가가 되는 서류는, 이미 다른 사유로 빠진 용병에게 겹쳐 승인하지 않는다
    const lockReason: MercUnavailableReason | null = !approve
      ? null
      : petition.kind === 'leave_request'
      ? 'leave'
      : petition.kind === 'medical_claim'
      ? 'medical'
      : petition.kind === 'patron_errand'
      ? 'errand'
      : null;
    if (lockReason && target?.unavailableReason) {
      return fail(`${target.name}은(는) 이미 ${MERC_UNAVAILABLE_LABELS[target.unavailableReason].label}입니다.`);
    }
    const cost =
      petition.goldCost > 0
        ? Math.round(petition.goldCost * computeWorldEventModifiers(state.upcomingEvents).careCostMult)
        : petition.goldCost;
    if (approve && state.gold < cost) return fail(`결재 비용 ${cost}G가 모자랍니다.`);

    const buysIntel = approve && petition.kind === 'intel_tip';
    if (buysIntel && state.bossClues >= CLUE_MILESTONES.stageBoss) {
      return fail('이미 산적왕의 본거지를 찾았습니다.');
    }
    const bossClues = buysIntel ? clampClues(state.bossClues + E.intel_tip.clueGain) : state.bossClues;
    const milestone = clueMilestoneText(state.bossClues, bossClues);

    let roster = state.roster;
    let scoutCandidates = state.scoutCandidates;
    const edit = (change: (m: Mercenary) => Mercenary) => {
      roster = roster.map((m) => (m.id === target?.id ? change(m) : m));
    };

    if (petition.kind === 'medical_claim') {
      edit((m) =>
        approve
          ? {
              ...m,
              injury: relieve(m.injury, E.medical_claim.injuryHeal),
              fatigue: relieve(m.fatigue, E.medical_claim.fatigueHeal),
            }
          : { ...m, fatigue: Math.min(100, m.fatigue + E.medical_claim.rejectFatigue) }
      );
    } else if (petition.kind === 'leave_request') {
      edit((m) => ({
        ...m,
        fatigue: approve
          ? relieve(m.fatigue, E.leave_request.fatigueHeal)
          : Math.min(100, m.fatigue + E.leave_request.rejectFatigue),
      }));
    } else if (approve && petition.kind === 'gear_budget') {
      edit((m) => gainExp({ ...m, fatigue: relieve(m.fatigue, E.gear_budget.fatigueHeal) }, E.gear_budget.expGain));
    } else if (approve && petition.kind === 'patron_errand') {
      edit((m) => ({ ...m, fatigue: Math.min(100, m.fatigue + E.patron_errand.fatigueCost) }));
    } else if (approve && petition.kind === 'guild_banquet') {
      roster = roster.map((m) =>
        m.expeditionId || m.unavailableReason === 'errand'
          ? m
          : { ...m, fatigue: relieve(m.fatigue, E.guild_banquet.fatigueHeal) }
      );
    } else if (approve && petition.kind === 'scout_referral') {
      const scout = scoutCandidates.find((c) => c.id === petition.scoutId);
      if (!scout) return fail('추천받은 후보가 이미 떠났습니다.');
      if (roster.length >= computeGuildRoomBuffs(state.guildRooms).maxRosterCap) {
        return fail('길드 정원이 가득 찼습니다. 합숙소를 늘려 주세요.');
      }
      roster = [
        ...roster,
        addChronicle(scout, state.turn, 'facility', `특채 추천서로 용병단에 합류 (${cost}G).`),
      ];
      scoutCandidates = scoutCandidates.filter((c) => c.id !== scout.id);
    }

    let { staffSlots, partyIds } = state;
    if (lockReason && target) {
      edit((m) => ({
        ...m,
        unavailableReason: lockReason,
        facility: lockReason === 'leave' ? 'lounge' : lockReason === 'medical' ? 'clinic' : 'idle',
        facilityPinned: lockReason === 'errand' ? m.facilityPinned : true,
        staffRole: null,
      }));
      staffSlots = releaseStaff(staffSlots, target.id);
      partyIds = partyIds.filter((id) => id !== target.id);
    }

    const message = `[${petition.title}] ${approve ? petition.approveLabel : petition.rejectLabel} · ${
      approve ? petition.approveEffect : petition.rejectEffect
    }${approve && cost !== petition.goldCost ? ` (대륙 정세 반영 -${cost}G)` : ''}`;
    set({
      roster,
      staffSlots,
      partyIds,
      scoutCandidates,
      gold: approve ? state.gold - cost + (petition.goldGain ?? 0) : state.gold,
      petitions: state.petitions.map((p) =>
        p.id === petitionId ? { ...p, status: approve ? ('approved' as const) : ('rejected' as const) } : p
      ),
      bossClues,
      ...(milestone
        ? {
            contracts: withMidBoss(state.turn, state.contracts, state.expeditions, state.midBossDone, bossClues),
          }
        : {}),
      eventFeed: milestone
        ? pushFeed(pushFeed(state.eventFeed, state.turn, `🖋️ ${message}`), state.turn, milestone)
        : pushFeed(state.eventFeed, state.turn, `🖋️ ${message}`),
      toast: { id: Date.now(), text: milestone ?? message, tone: approve ? 'success' : 'info' },
    });
    return { ok: true, message };
  },

  dispatchExpedition: (forecastWinRate, allowForcedMarch) =>
    set((state) => {
      if (state.activeRaid) return { toast: warnToast('총력 출격 중에는 다른 의뢰에 나갈 수 없습니다.') };
      // 선택한 의뢰가 게시판에 없으면 편성 화면이 보여 주는 첫 의뢰로 나간다
      const contract = state.contracts.find((c) => c.id === state.selectedContractId) ?? state.contracts[0];
      if (!contract) return state;

      const availablePartyIds = state.partyIds.filter((id) => {
        const m = state.roster.find((r) => r.id === id);
        return m && !m.expeditionId && !m.unavailableReason;
      }).slice(0, contract.slots);
      if (availablePartyIds.length === 0) return state;

      // 스태프 근무 중이던 용병이 출격에 포함되면 직책이 풀린다. 인장도 풀린 뒤의 버프로 계산한다
      const updatedStaffSlots = effectiveStaffSlotsForParty(state.staffSlots, availablePartyIds);
      const buffs = computeStaffBuffs(updatedStaffSlots, state.roster, state.guildRooms);
      const partyMembers = availablePartyIds
        .map((id) => state.roster.find((r) => r.id === id))
        .filter((m): m is Mercenary => Boolean(m));
      const forced = hasForcedMarchMembers(partyMembers);
      if (forced.length > 0 && !allowForcedMarch) {
        return {
          toast: warnToast(
            `${forced.map((m) => m.name).join(', ')}은(는) 피로가 한계입니다. 강행 출격을 승인해야 나갈 수 있습니다.`
          ),
        };
      }
      const sealRes = evaluateReadinessSeal(partyMembers, contract, state.relationships, buffs);

      const expId = `exp_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
      const formationCopy: PartyFormationMap = {};
      for (const id of availablePartyIds) {
        if (state.partyFormation[id]) {
          formationCopy[id] = { ...state.partyFormation[id] };
        }
      }
      const newExp: Expedition = {
        id: expId,
        contract: withEventPower(contract, state.upcomingEvents),
        partyIds: availablePartyIds,
        partyFormation: Object.keys(formationCopy).length > 0 ? formationCopy : undefined,
        forcedMarchIds: forced.map((m) => m.id),
        phase: 'arrived',
        turnsRemaining: 0,
        totalPhaseTurns: 1,
        dispatchedTurn: state.turn,
        battleSeed: Math.floor(Math.random() * 2 ** 32),
        sealKind: forecastWinRate === undefined ? sealRes.seal : sealFromWinRate(forecastWinRate),
        forecastWinRateShown: forecastWinRate ?? null,
      };

      const nextContracts = state.contracts.filter((c) => c.id !== contract.id);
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
        // 게시판은 턴이 넘어가야 다시 채워진다
        contracts: nextContracts,
        selectedContractId: nextContracts[0]?.id ?? '',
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
      if (state.activeRaid) return state;
      if (state.pendingRewards.length > 0) return state;
      if (state.expeditions.some((e) => e.phase === 'arrived')) return state;
      const nextTurn = state.turn + 1;
      const newFeed: FeedEntry[] = [];
      let goldDelta = 0;

      const buffs = computeStaffBuffs(state.staffSlots, state.roster, state.guildRooms);
      const roomBuffs = computeGuildRoomBuffs(state.guildRooms);

      // 1) 이번 턴에 출격했던 용병은 다음 턴부터 다시 쓸 수 있다
      const returnedMercIds = new Set(state.expeditions.flatMap((e) => e.partyIds));

      // 2) 대기/시설/스태프 용병 처리
      const loungeMercs: Mercenary[] = [];
      const updatedRoster = state.roster.map((m) => {
        // 출격했거나 외주를 다녀온 용병은 라운지로 돌아온다
        if (returnedMercIds.has(m.id) || m.unavailableReason === 'errand') {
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
          fatigue: relieve(m.fatigue, roomBuffs.loungeFatigueBonus - fDelta),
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

      // 첩보실과 스카우트가 턴마다 단서를 모은다
      const scoutId = state.staffSlots.find((slot) => slot.roleId === 'scout')?.assignedMercId;
      const passiveClues =
        roomBuffs.intelDecodeBonus * INTEL_ROOM_CLUE_PER_LEVEL +
        (state.roster.some((m) => m.id === scoutId) ? SCOUT_STAFF_CLUE_BONUS : 0);
      let nextBossClues = clampClues(state.bossClues + passiveClues);
      if (nextBossClues > state.bossClues) {
        newFeed.push({
          id: `feed_clue_${nextTurn}`,
          turn: nextTurn,
          text: `🔎 첩보망이 단서를 모았습니다. 산적왕 추적도 +${nextBossClues - state.bossClues}% (${nextBossClues}%)`,
          tone: 'info',
        });
      }

      // 기한 안에 막지 못한 침공은 길드에 피해를 남긴다
      const expiredInvasions = state.contracts.filter(
        (c) => c.kind === 'invasion' && c.expiresTurn !== undefined && c.expiresTurn < nextTurn
      );
      for (const c of expiredInvasions) {
        nextBossClues = Math.max(0, nextBossClues - (c.invasionPenalty?.clueLoss ?? 0));
      }

      const nextContracts = refreshContracts(
        nextTurn,
        state.contracts,
        [],
        state.midBossDone,
        state.guests,
        nextBossClues
      );
      if (nextContracts.some((c) => c.kind === 'midboss') && !state.contracts.some((c) => c.kind === 'midboss')) {
        newFeed.unshift({
          id: `feed_mid_boss_${nextTurn}`,
          turn: nextTurn,
          text: '⚔️ 고블린 족장 스크릭이 나타났습니다. 위험하지만 보상이 큽니다.',
          tone: 'arrival',
        });
      }
      const milestone = clueMilestoneText(state.bossClues, nextBossClues);
      if (milestone) {
        newFeed.unshift({ id: `feed_mile_${nextTurn}`, turn: nextTurn, text: milestone, tone: 'arrival' });
      }
      // 추적도를 못 채웠어도 정해진 턴이 되면 요새가 드러난다
      if (nextTurn === STAGE_1.boss.from && nextBossClues < CLUE_MILESTONES.stageBoss) {
        newFeed.unshift({
          id: `feed_boss_${nextTurn}`,
          turn: nextTurn,
          text: `👑 [${STAGE_1.boss.name}]의 요새가 발견되었습니다! ${STAGE_1.endTurn}턴 안에 쓰러뜨려야 합니다.`,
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
      let toast: ToastNotice | null = milestone ? { id: Date.now(), text: milestone, tone: 'success' } : state.toast;

      let renown = state.renown;
      let lootBag = state.lootBag;
      for (const c of expiredInvasions) {
        const p = c.invasionPenalty;
        if (!p) continue;
        gold = Math.max(0, gold - (p.goldLoss ?? 0));
        renown = Math.max(0, renown - (p.renownLoss ?? 0));
        lootBag = lootBag.slice(p.loseLootCount ?? 0);
      }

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

      // 미처리 치료비·휴가 결재 서류는 턴 종료 시 자동 반려 처리(방치 우회 방지)
      const ignoredFatigue = new Map<string, number>();
      for (const p of state.petitions) {
        if (p.status !== 'pending' || !p.mercId) continue;
        // 이미 다른 결재로 쉬고 있는 용병은 방치한 것으로 치지 않는다
        if (state.roster.some((m) => m.id === p.mercId && m.unavailableReason)) continue;
        if (p.kind === 'medical_claim') {
          const pen = PETITION_EFFECTS.medical_claim.rejectFatigue;
          ignoredFatigue.set(p.mercId, (ignoredFatigue.get(p.mercId) ?? 0) + pen);
          newFeed.unshift({
            id: `feed_ign_${nextTurn}_${p.id}`,
            turn: nextTurn,
            text: `📄 미결재 [${p.title}] 자동 반려 (${p.requesterName} 피로 +${pen})`,
            tone: 'info',
          });
        } else if (p.kind === 'leave_request') {
          const pen = PETITION_EFFECTS.leave_request.rejectFatigue;
          ignoredFatigue.set(p.mercId, (ignoredFatigue.get(p.mercId) ?? 0) + pen);
          newFeed.unshift({
            id: `feed_ign_${nextTurn}_${p.id}`,
            turn: nextTurn,
            text: `📄 미결재 [${p.title}] 자동 반려 (${p.requesterName} 피로 +${pen})`,
            tone: 'info',
          });
        }
      }

      let nextTurnRoster = guild.roster.map((m) => {
        const extraFatigue = ignoredFatigue.get(m.id) ?? 0;
        if (!m.facilityPinned && extraFatigue === 0 && !m.unavailableReason) return m;
        return {
          ...m,
          unavailableReason: null,
          facilityPinned: false,
          fatigue: Math.min(100, m.fatigue + extraFatigue),
        };
      });

      // 이번 턴에 원정이나 외주를 나갔던 용병은 길드에 없었으므로 피해를 입지 않는다
      const awayIds = new Set([
        ...returnedMercIds,
        ...state.roster.filter((m) => m.unavailableReason === 'errand').map((m) => m.id),
      ]);
      const atHome = (m: Mercenary) => !m.expeditionId && !awayIds.has(m.id);
      const injuryRng = createRng(nextTurn ^ 0x4a7b2c);
      for (const c of expiredInvasions) {
        const p = c.invasionPenalty;
        if (!p) continue;
        const { fatigueAll = 0, injuryRandom = 0 } = p;
        if (fatigueAll > 0) {
          nextTurnRoster = nextTurnRoster.map((m) =>
            atHome(m) ? { ...m, fatigue: Math.min(100, m.fatigue + fatigueAll) } : m
          );
        }
        if (injuryRandom > 0) {
          const candidates = nextTurnRoster.filter(atHome).map((m) => m.id);
          const hurt = new Set<string>();
          while (hurt.size < 2 && candidates.length > 0) {
            hurt.add(candidates.splice(Math.floor(injuryRng() * candidates.length), 1)[0]);
          }
          nextTurnRoster = nextTurnRoster.map((m) =>
            hurt.has(m.id)
              ? addChronicle(
                  { ...m, injury: Math.min(100, m.injury + injuryRandom) },
                  nextTurn,
                  'battle',
                  `[${c.title}]을(를) 막지 못해 다쳤습니다. (부상 +${injuryRandom})`
                )
              : m
          );
        }
      }

      const newInvasion = nextContracts.find(
        (c) => c.kind === 'invasion' && !state.contracts.some((old) => old.id === c.id)
      );
      if (newInvasion) {
        newFeed.unshift({
          id: `feed_invasion_${nextTurn}`,
          turn: nextTurn,
          text: `🚨 적 침공 경보! [${newInvasion.title}] — ${newInvasion.expiresTurn}턴까지 저지하지 않으면 피해 발생!`,
          tone: 'arrival',
        });
      }
      for (const c of expiredInvasions) {
        if (!c.invasionPenalty) continue;
        const text = `🚨 침공 방치 피해! [${c.title}] — ${c.invasionPenalty.summary}`;
        newFeed.unshift({ id: `feed_invpen_${nextTurn}_${c.id}`, turn: nextTurn, text, tone: 'defeat' });
        // 이번 턴의 급여 체불 경고는 가리지 않고 이어 붙인다
        toast = warnToast(toast?.tone === 'warn' && toast !== state.toast ? `${toast.text} / ${text}` : text);
      }

      return {
        ...guild,
        renown,
        lootBag,
        armory,
        shopOffers: generateShopOffers(
          nextTurn,
          blackmarketLevelOf(state.guildRooms),
          ownedWeaponIds(armory, nextTurnRoster),
          computeWorldEventModifiers(nextUpcomingEvents)
        ),
        // 직접 옮긴 자리는 그 턴까지만 지키고, 다음 턴부터 다시 스스로 방을 고른다
        roster: nextTurnRoster,
        turn: failReason === 'timeout' ? state.turn : nextTurn,
        gold,
        fallen,
        leaverNotice,
        unpaidStreak,
        stageStats,
        toast,
        careUsedMercIds: [],
        petitions: generateTurnPetitions({
          turn: nextTurn,
          roster: nextTurnRoster,
          scoutCandidates: state.scoutCandidates,
          gold,
          maxRosterCap: roomBuffs.maxRosterCap,
          bossClues: nextBossClues,
        }),
        bossClues: nextBossClues,
        raidSetupOpen: false,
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

      const buffs = computeStaffBuffs(state.staffSlots, state.roster, state.guildRooms);
      const greedyCount = exp.partyIds.filter((id) =>
        state.roster.find((m) => m.id === id)?.personality.quirks.includes('greedy')
      ).length;

      const mods = computeWorldEventModifiers(state.upcomingEvents);
      const baseGold = result.victory ? exp.contract.rewardGold : 0;
      const contractGold = Math.round(baseGold * (1 + greedyCount * 0.12) * mods.goldRewardMult);
      // 살려 낸 병사와 쓰러뜨린 이름난 적만큼 더 받는다
      const soldierGold = result.victory
        ? Math.round(survivorGold(exp.contract, result.soldiersAlive, result.soldiersTotal) * mods.goldRewardMult)
        : 0;
      const bountyGold = result.victory ? Math.round(result.bountyGold * mods.goldRewardMult) : 0;
      const rewardGold = contractGold + soldierGold + bountyGold;

      // 함께 살아남은 다른 용병이 길드에 관심을 보이기도 한다. 전투 시드로 정해 다시 뽑을 수 없다
      const guests = recordGuests(state.guests, result);
      const joinRng = createRng(exp.battleSeed ^ 0x2545f491);
      const joiners = result.victory
        ? result.guestsSurvived.filter(() => joinRng() < JOIN_CHANCE).flatMap((id) => guestById(id) ?? [])
        : [];
      const topLevel = Math.max(1, ...state.roster.map((m) => m.level));
      for (const g of joiners) guests[g.id] = { ...guests[g.id], fate: 'joined' };
      const rewardRenown = result.victory ? Math.round(exp.contract.rewardRenown * mods.renownMult) : 0;
      const fatigueAdd = Math.round(
        exp.contract.fatigueCost * (1 - buffs.sortieFatigueReductionPct / 100) * mods.fatigueMult
      );
      const droppedLoot = result.victory ? rollBattleLoot(exp.battleSeed, exp.contract) : [];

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
        const tirelessLv = perkLevelOf(m, 'tireless');
        const tirelessRate = tirelessLv > 0 ? perkScaledValue('tireless', tirelessLv) : 1;
        const gainedKills = result.allyKillMap[m.id] ?? 0;
        const injuryAdd = result.allyInjuryMap[m.id] ?? 0;
        const expGain = result.victory ? STAGE_1.winExp + Math.min(20, gainedKills * 2) : STAGE_1.loseExp;
        const totalExp = m.exp + expGain;
        const levelUp = totalExp >= 100 ? 1 : 0;

        // 감사 스냅샷과 이전 상태가 바뀌지 않도록 원한 기록을 복사해서 고친다
        const nextGrudges = m.grudges.map((g) => ({ ...g }));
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
            m.fatigue + Math.round(fatigueAdd * tirelessRate)
          ),
          injury: Math.min(100, m.injury + injuryAdd),
          grudges: nextGrudges,
          chronicle: nextChronicle.slice(0, 20),
        };
      });

      // 쓰러진 용병은 사망, 부상이 한계까지 쌓인 용병은 은퇴
      // 강행 출격한 생존자는 번아웃으로 은퇴할 수 있다. 전투 시드로 정해 다시 뽑을 수 없다
      const burnoutRng = createRng(exp.battleSeed ^ 0x9e3779b9);
      const { burnoutChance } = getFatigueTier(FATIGUE_FORCED_MARCH_THRESHOLD);
      const forcedBurnoutIds = (exp.forcedMarchIds ?? [])
        .filter((id) => !result.fallenMercIds.includes(id))
        .filter(() => burnoutRng() < burnoutChance);
      const casualties = resolveCasualties(
        updatedRoster.filter((m) => exp.partyIds.includes(m.id)),
        result.fallenMercIds,
        exp.contract.title,
        state.turn,
        forcedBurnoutIds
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
      // 총력 출격은 본진을 이겨야 클리어다. 양익 전선의 kind 도 stageboss 다
      const front = exp.raidFrontId;
      const cleared = result.victory && (front ? front === 'citadel' : exp.contract.kind === 'stageboss');
      const failReason = cleared
        ? null
        : checkStageFail({
            turn: state.turn,
            gold,
            roster: guild.roster,
            scoutCount: state.scoutCandidates.length,
          });

      const midBossDone = state.midBossDone || (result.victory && exp.contract.kind === 'midboss');
      const bossClues = clampClues(state.bossClues + (result.victory ? clueGainForContract(exp.contract) : 0));
      const milestone = clueMilestoneText(state.bossClues, bossClues);

      let activeRaid = state.activeRaid;
      let midRaid = false;
      let raidRoster = guild.roster;
      if (front && activeRaid) {
        const outcome: RaidFrontOutcome = {
          frontId: front,
          title: exp.contract.title,
          victory: result.victory,
          partyIds: exp.partyIds,
          survivorIds: survivors,
          casualties,
          enemiesKilled: result.enemiesKilled,
          enemiesTotal: result.enemiesTotal,
          mvpName: result.mvpName,
        };
        midRaid = activeRaid.currentIndex + 1 < activeRaid.queue.length && !failReason;
        if (midRaid) {
          activeRaid = {
            ...activeRaid,
            outcomes: [...activeRaid.outcomes, outcome],
            awaitingNext: true,
            citadelDebuffPct:
              activeRaid.citadelDebuffPct + (result.victory && front !== 'citadel' ? RAID_WING_DEBUFF_PCT : 0),
          };
        } else {
          // 길드가 무너져 작전이 끊기면 대기하던 용병을 풀어 준다
          const { queue, currentIndex, assignments } = activeRaid;
          const waiting = new Set(queue.slice(currentIndex + 1).flatMap((id) => assignments[id]));
          raidRoster = guild.roster.map((m) => (waiting.has(m.id) ? { ...m, expeditionId: null } : m));
          activeRaid = null;
        }
      }

      const lastBattleAudit: BattleAuditSnapshot = {
        expeditionTitle: exp.contract.title,
        contract: exp.contract,
        party: exp.partyIds.flatMap((id) => state.roster.find((m) => m.id === id) ?? []),
        relationships: state.relationships,
        staffBuffs: buffs,
        battleSeed: exp.battleSeed,
        forecastWinRateShown: exp.forecastWinRateShown ?? null,
        victory: result.victory,
        endReason: result.endReason,
        fallenCount: result.fallenMercIds.length,
      };

      // 침공 미션에서 패배하면 침공군이 물러나지 않고 게시판에 다시 남아 기한 내 재도전하거나 페널티를 받는다
      const invasionRepulsedFailed =
        !result.victory &&
        exp.contract.kind === 'invasion' &&
        !state.contracts.some((c) => c.id === exp.contract.id);
      const baseContracts = invasionRepulsedFailed
        ? [{ ...exp.contract, enemyPowerMult: undefined }, ...state.contracts]
        : state.contracts;
      const nextContracts = milestone
        ? withMidBoss(state.turn, baseContracts, updatedExpeditions, midBossDone, bossClues)
        : baseContracts;

      return {
        ...guild,
        roster: raidRoster,
        activeRaid,
        bossClues,
        contracts: nextContracts,
        ...(invasionRepulsedFailed
          ? {
              selectedContractId: exp.contract.id,
              toast: warnToast(`🚨 [${exp.contract.title}] 저지 실패! 기한 내 다시 막지 못하면 피해가 발생합니다.`),
            }
          : milestone
          ? { toast: { id: Date.now(), text: milestone, tone: 'success' as const } }
          : {}),
        lastBattleAudit,
        gold,
        guests,
        scoutCandidates: [...joiners.map((g) => toCandidate(g, state.turn, Math.max(1, topLevel - 1))), ...state.scoutCandidates],
        // 떠난 용병의 무기는 무기고에 남아 다음 사람에게 이어진다
        armory: [...state.armory, ...casualties.map((c) => c.merc.weaponId)],
        pendingRewards:
          result.victory && !cleared && !failReason && !front
            ? rollRewards({
                seed: exp.battleSeed,
                theme: exp.contract.rewardTheme ?? 'trait',
                survivors: guild.roster.filter((m) => survivors.includes(m.id)),
                roster: guild.roster,
                armory: [...state.armory, ...casualties.map((c) => c.merc.weaponId)],
                scouts: state.scoutCandidates,
                difficulty: exp.contract.difficulty,
                contractKind: exp.contract.kind,
                maxRosterCap: computeGuildRoomBuffs(state.guildRooms).maxRosterCap,
              })
            : [],
        renown: state.renown + rewardRenown,
        lootBag: [...state.lootBag, ...droppedLoot],
        expeditions: updatedExpeditions,
        fallen: [...casualties, ...state.fallen],
        petitions:
          goneIds.length > 0
            ? state.petitions.map((p) =>
                p.status === 'pending' && p.mercId && goneIds.includes(p.mercId) && p.kind !== 'guild_banquet'
                  ? { ...p, status: 'rejected' as const }
                  : p
              )
            : state.petitions,
        midBossDone,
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
        // 전선 사이에는 보고서 대신 중간 브리핑(activeRaid)을 띄운다
        lastSettled: midRaid
          ? null
          : {
              expeditionTitle: exp.contract.title,
              contract: exp.contract,
              survivorIds: survivors,
              result,
              casualties,
              rewardGold,
              soldierGold,
              bountyGold,
              joiners: joiners.map((g) => g.id),
              droppedLoot,
            },
        eventFeed: [
          ...(invasionRepulsedFailed
            ? [
                {
                  id: `feed_inv_fail_${Date.now()}`,
                  turn: state.turn,
                  text: `🚨 [${exp.contract.title}] 저지 실패! 침공군이 계속 진격 중입니다.`,
                  tone: 'defeat' as const,
                },
              ]
            : []),
          ...(milestone
            ? [{ id: `feed_mile_${Date.now()}`, turn: state.turn, text: milestone, tone: 'arrival' as const }]
            : []),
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
          ...(droppedLoot.length > 0
            ? [
                {
                  id: `feed_loot_${Date.now()}`,
                  turn: state.turn,
                  text: `📦 전리품 획득: ${droppedLoot.map((l) => l.name).join(', ')}`,
                  tone: 'info' as const,
                },
              ]
            : []),
          ...state.eventFeed,
        ].slice(0, 24),
      };
    }),

  openRaidSetup: () => set({ raidSetupOpen: true }),
  closeRaidSetup: () => set({ raidSetupOpen: false }),

  launchGrandAssault: (assignments, allowForcedMarch) => {
    const state = get();
    const fail = (message: string) => {
      set({ toast: warnToast(message) });
      return { ok: false, message };
    };
    if (state.stageStatus !== 'playing') return fail('이미 끝난 스테이지입니다.');
    if (state.activeRaid) return fail('이미 총력 출격이 진행 중입니다.');
    if (!isStageBossUnlocked(state.turn, state.bossClues)) return fail('아직 산적왕의 요새를 찾지 못했습니다.');
    if (state.pendingRewards.length > 0) return fail('보상을 먼저 골라 주세요.');
    if (state.expeditions.some((e) => e.phase === 'arrived')) return fail('진행 중인 전투를 먼저 마쳐 주세요.');
    if (assignments.citadel.length < 1) return fail('요새 본진에는 최소 1명이 필요합니다.');

    // 양익을 먼저 치고 본진은 마지막이다
    const queue = (['gate', 'flank', 'citadel'] as RaidFrontId[]).filter((id) => assignments[id].length > 0);
    const over = queue.find((id) => assignments[id].length > STAGE_1_RAID_FRONTS[id].maxSlots);
    if (over) return fail(`${STAGE_1_RAID_FRONTS[over].name}의 정원을 넘었습니다.`);
    const allIds = queue.flatMap((id) => assignments[id]);
    if (new Set(allIds).size !== allIds.length) return fail('한 용병을 두 전선에 보낼 수 없습니다.');
    const party = allIds.flatMap((id) => state.roster.find((m) => m.id === id) ?? []);
    if (party.length !== allIds.length || !party.every(isMercAvailableForSortie)) {
      return fail('지금 출격할 수 없는 용병이 편성에 있습니다.');
    }
    const forced = hasForcedMarchMembers(party);
    if (forced.length > 0 && !allowForcedMarch) {
      return fail(`${forced.map((m) => m.name).join(', ')}은(는) 피로가 한계입니다. 강행 출격을 승인해야 나갈 수 있습니다.`);
    }

    const raidKey = Date.now();
    const staffSlots = effectiveStaffSlotsForParty(state.staffSlots, allIds);
    const waiting = new Map<string, string>(
      queue.slice(1).flatMap((front) =>
        assignments[front].map((id): [string, string] => [id, raidExpeditionId(raidKey, front)])
      )
    );
    const locked = state.roster.map((m): Mercenary => {
      const expeditionId = waiting.get(m.id);
      return expeditionId ? { ...m, expeditionId, facility: 'idle', staffRole: null } : m;
    });
    const [first] = queue;
    const { expedition, roster } = deployRaidFront(
      { ...state, roster: locked, staffSlots },
      raidExpeditionId(raidKey, first),
      first,
      assignments[first],
      0
    );

    set({
      roster,
      staffSlots,
      expeditions: [...state.expeditions, expedition],
      activeRaid: {
        stageNumber: STAGE_1.number,
        title: `${STAGE_1.boss.name} 총력 출격`,
        assignments: {
          gate: [...assignments.gate],
          flank: [...assignments.flank],
          citadel: [...assignments.citadel],
        },
        queue,
        currentIndex: 0,
        outcomes: [],
        awaitingNext: false,
        citadelDebuffPct: 0,
      },
      raidSetupOpen: false,
      partyIds: [],
      lastSettled: null,
      stageStats: { ...state.stageStats, sorties: state.stageStats.sorties + 1 },
      eventFeed: pushFeed(state.eventFeed, state.turn, `⚔️ 총력 출격! ${queue.length}개 전선에 ${allIds.length}명이 나섭니다.`),
    });
    return { ok: true };
  },

  advanceGrandAssault: () =>
    set((state) => {
      const raid = state.activeRaid;
      if (!raid?.awaitingNext || state.stageStatus !== 'playing') return state;
      if (state.expeditions.some((e) => e.phase === 'arrived')) return state;
      const currentIndex = raid.currentIndex + 1;
      const front = raid.queue[currentIndex];
      if (!front) return state;
      const mercIds = raid.assignments[front];
      // 대기하며 받아 둔 원정대 ID를 그대로 쓴다
      const expId = state.roster.find((m) => mercIds.includes(m.id))?.expeditionId ?? raidExpeditionId(Date.now(), front);
      const { expedition, roster } = deployRaidFront(state, expId, front, mercIds, raid.citadelDebuffPct);
      return {
        roster,
        expeditions: [...state.expeditions, expedition],
        activeRaid: { ...raid, currentIndex, awaitingNext: false },
        stageStats: { ...state.stageStats, sorties: state.stageStats.sorties + 1 },
      };
    }),

  abortGrandAssault: () =>
    set((state) => {
      const raid = state.activeRaid;
      if (!raid?.awaitingNext) return state;
      const waiting = new Set(pendingRaidMercIds(raid));
      return {
        roster: state.roster.map((m) => (waiting.has(m.id) ? { ...m, expeditionId: null } : m)),
        activeRaid: null,
        eventFeed: pushFeed(state.eventFeed, state.turn, '🏳️ 총력 출격을 중단하고 남은 전선을 물렸습니다.'),
      };
    }),

  mediateConflict: (relId) =>
    set((state) => {
      if (state.gold < 50) return state;
      const targetRel = state.relationships.find((r) => r.id === relId);
      if (!targetRel) return state;

      const buffs = computeStaffBuffs(state.staffSlots, state.roster, state.guildRooms);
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
      const { maxRosterCap } = computeGuildRoomBuffs(state.guildRooms);
      if (state.roster.length >= maxRosterCap) {
        return { toast: warnToast(`길드 정원(${maxRosterCap}명)이 가득 찼습니다. 합숙소를 늘려 주세요.`) };
      }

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
        const wielder = state.roster.find((m) => m.id === wielderId && m.unavailableReason !== 'errand');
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
        const curLv = learnedPerkLevelOf(merc, option.perk);
        const learned = learnedPerksOf(merc);
        // 새 특성은 빈 슬롯이 있어야 배운다. 없으면 보상을 남겨 다른 것을 고르게 한다
        if (curLv === 0 && learned.length >= perkSlotCap(merc)) {
          return { toast: warnToast(`${merc.name}은(는) 특성 슬롯이 가득 찼습니다.`) };
        }
        const nextLv = Math.min(MAX_PERK_LEVEL, curLv + 1);
        const verb = curLv > 0 ? '강화' : '습득';
        const taught = addChronicle(
          {
            ...merc,
            perks: curLv > 0 ? learned : [...learned, option.perk],
            perkLevels: { ...(merc.perkLevels ?? {}), [option.perk]: nextLv },
          },
          state.turn,
          'facility',
          `📜 [${PERKS[option.perk].name}] Lv.${nextLv} ${verb}!`
        );
        return {
          ...done(`${merc.name} [${PERKS[option.perk].name}] Lv.${nextLv} ${verb}!`),
          roster: state.roster.map((m) => (m.id === merc.id ? taught : m)),
        };
      }
      if (option.kind === 'recruit') {
        const scout = state.scoutCandidates.find((c) => c.id === option.scoutId);
        if (!scout) return { pendingRewards: [] };
        // 살 수 없으면 보상을 남겨 두어 다른 것을 고를 수 있게 한다
        const cost = option.cost ?? RECRUIT_VOUCHER_COST;
        const { maxRosterCap } = computeGuildRoomBuffs(state.guildRooms);
        if (state.roster.length >= maxRosterCap) {
          return { toast: warnToast(`길드 정원(${maxRosterCap}명)이 가득 찼습니다.`) };
        }
        if (state.gold < cost) return { toast: warnToast(`영입 계약금 ${cost}G가 모자랍니다.`) };
        const recruitedMerc =
          option.perk && !(scout.perks ?? []).includes(option.perk)
            ? { ...scout, perks: [...(scout.perks ?? []), option.perk] }
            : scout;
        return {
          ...done(
            cost > 0
              ? `${scout.name}이(가) 추천서로 길드에 들어왔습니다. (-${cost}G)`
              : `${scout.name}이(가) 길드에 들어왔습니다.`
          ),
          gold: state.gold - cost,
          roster: [...state.roster, recruitedMerc],
          scoutCandidates: state.scoutCandidates.filter((c) => c.id !== scout.id),
        };
      }
      if (option.kind === 'medkit' || option.kind === 'drill') {
        const survivorIds = state.lastSettled?.survivorIds;
        const survivors = state.roster.filter((m) => !survivorIds || survivorIds.includes(m.id));
        const pool = survivors.length > 0 ? survivors : state.roster;
        const target =
          state.roster.find((m) => m.id === option.mercId) ??
          (option.kind === 'medkit' ? [...pool].sort((a, b) => b.injury - a.injury)[0] : pool[0]);
        if (!target) return { pendingRewards: [] };
        const next =
          option.kind === 'medkit'
            ? { ...target, injury: relieve(target.injury, option.healInjury) }
            : gainExp(target, option.expGain);
        return {
          ...done(
            option.kind === 'medkit'
              ? `${target.name}의 상처를 치료했습니다. (부상 -${option.healInjury})`
              : `${target.name}이(가) 특별 훈련을 받았습니다. (EXP +${option.expGain})`
          ),
          roster: state.roster.map((m) => (m.id === target.id ? next : m)),
        };
      }
      if (option.kind === 'feast') {
        const survivorIds = state.lastSettled?.survivorIds;
        return {
          ...done(`잔치를 열어 ${survivorIds ? '돌아온 용병' : '모두'}의 피로가 ${option.relief} 줄었습니다.`),
          roster: state.roster.map((m) =>
            !survivorIds || survivorIds.includes(m.id) ? { ...m, fatigue: relieve(m.fatigue, option.relief) } : m
          ),
        };
      }
      return { ...done(`사례금 ${option.amount}G를 더 받았습니다.`), gold: state.gold + option.amount };
    }),

  sellLootItem: (lootId) => {
    const state = get();
    const item = state.lootBag.find((l) => l.id === lootId);
    if (!item) {
      const message = '이미 팔았거나 없는 물건입니다.';
      set({ toast: warnToast(message) });
      return { ok: false, message };
    }
    const price = lootSellPrice(
      item,
      blackmarketLevelOf(state.guildRooms),
      computeWorldEventModifiers(state.upcomingEvents)
    );
    const message = `[${item.name}] 매각 (+${price}G)`;
    set({
      gold: state.gold + price,
      lootBag: state.lootBag.filter((l) => l.id !== lootId),
      eventFeed: pushFeed(state.eventFeed, state.turn, `💰 ${message}`),
      toast: { id: Date.now(), text: message, tone: 'success' },
    });
    return { ok: true, message };
  },

  sellAllLoot: () => {
    const state = get();
    const count = state.lootBag.length;
    if (count === 0) {
      set({ toast: warnToast('팔 전리품이 없습니다.') });
      return { ok: false, count: 0, totalGold: 0 };
    }
    const level = blackmarketLevelOf(state.guildRooms);
    const mods = computeWorldEventModifiers(state.upcomingEvents);
    const totalGold = state.lootBag.reduce((sum, item) => sum + lootSellPrice(item, level, mods), 0);
    const message = `전리품 ${count}점 일괄 매각 (+${totalGold}G)`;
    set({
      gold: state.gold + totalGold,
      lootBag: [],
      eventFeed: pushFeed(state.eventFeed, state.turn, `💰 ${message}`),
      toast: { id: Date.now(), text: message, tone: 'success' },
    });
    return { ok: true, count, totalGold };
  },

  sellArmoryWeapon: (weaponId) => {
    const state = get();
    // 같은 무기가 여러 자루일 수 있어 한 자루만 뺀다
    const index = state.armory.findIndex((id) => id === weaponId);
    const weapon = WEAPONS[weaponId];
    if (index < 0 || !weapon) {
      const message = '무기고에 없는 무기입니다.';
      set({ toast: warnToast(message) });
      return { ok: false, message };
    }
    const price = weaponSellPrice(
      weaponId,
      blackmarketLevelOf(state.guildRooms),
      computeWorldEventModifiers(state.upcomingEvents)
    );
    const message = `[${weapon.name}] 매각 (+${price}G)`;
    set({
      gold: state.gold + price,
      armory: state.armory.filter((_, i) => i !== index),
      eventFeed: pushFeed(state.eventFeed, state.turn, `💰 ${message}`),
      toast: { id: Date.now(), text: message, tone: 'success' },
    });
    return { ok: true, message };
  },

  buyShopOffer: (offerId, _targetMercId) => {
    const state = get();
    const fail = (message: string) => {
      set({ toast: warnToast(message) });
      return { ok: false, message };
    };
    const offer = state.shopOffers.find((o) => o.id === offerId);
    if (!offer || offer.sold) return fail('이미 팔렸거나 없는 품목입니다.');
    if (state.gold < offer.price) return fail(`구매 비용 ${offer.price}G가 모자랍니다.`);

    const soldOffers = state.shopOffers.map((o) => (o.id === offerId ? { ...o, sold: true } : o));

    if (offer.kind === 'weapon') {
      if (!offer.weaponId) return fail('무기 정보가 없습니다.');
      const message = `[${offer.name}] 구매 (-${offer.price}G) · 무기고에 보관`;
      set({
        armory: [...state.armory, offer.weaponId],
        gold: state.gold - offer.price,
        shopOffers: soldOffers,
        eventFeed: pushFeed(state.eventFeed, state.turn, `🛒 ${message}`),
        toast: { id: Date.now(), text: message, tone: 'success' },
      });
      return { ok: true, message };
    }

    // 보급품은 바로 쓰지 않고 길드 본부 가방에 담는다
    const item: ConsumableItem = {
      id: `item_${Date.now()}_${offer.kind}`,
      kind: offer.kind,
      name: offer.name,
      desc: offer.desc,
      iconId: offer.iconId ?? 'item_heal_salve',
      boughtTurn: state.turn,
    };
    const message = `🛒 [${offer.name}] 구매 (-${offer.price}G) · 길드 본부 가방에 보관했습니다`;
    set({
      consumableBag: [...state.consumableBag, item],
      gold: state.gold - offer.price,
      shopOffers: soldOffers,
      eventFeed: pushFeed(state.eventFeed, state.turn, message),
      toast: { id: Date.now(), text: message, tone: 'success' },
    });
    return { ok: true, message };
  },

  useConsumableItem: (itemId, targetMercId) => {
    const state = get();
    const fail = (message: string) => {
      set({ toast: warnToast(message) });
      return { ok: false, message };
    };
    const item = state.consumableBag.find((i) => i.id === itemId);
    if (!item) return fail('가방에 없는 보급품입니다.');

    let changes: Partial<GameState> = {};
    let effect = '';
    let milestone: string | null = null;

    if (item.kind === 'consumable_heal' || item.kind === 'consumable_rest') {
      const merc = state.roster.find((m) => m.id === targetMercId);
      if (!merc) return fail('사용할 용병을 골라 주세요.');
      if (merc.expeditionId) return fail(`${merc.name}은(는) 원정 중입니다.`);
      if (merc.unavailableReason === 'errand') return fail(errandBlockMessage(merc.name));
      const key = item.kind === 'consumable_heal' ? 'injury' : 'fatigue';
      const label = key === 'injury' ? '부상' : '피로';
      if (merc[key] <= 0) return fail(`${merc.name}은(는) 덜어낼 ${label}가(이) 없습니다.`);
      const next = relieve(merc[key], key === 'injury' ? 20 : 26);
      effect = `${merc.name} ${label} ${merc[key]}→${next}`;
      changes = {
        roster: state.roster.map((m) =>
          m.id === merc.id ? addChronicle({ ...m, [key]: next }, state.turn, 'facility', `[${item.name}] ${effect}`) : m
        ),
      };
    } else if (item.kind === 'consumable_clue') {
      if (state.bossClues >= 100) return fail('더 모을 단서가 없습니다.');
      const bossClues = clampClues(state.bossClues + 12);
      milestone = clueMilestoneText(state.bossClues, bossClues);
      effect = `산적왕 추적도 ${state.bossClues}%→${bossClues}%`;
      changes = {
        bossClues,
        ...(milestone
          ? {
              contracts: withMidBoss(state.turn, state.contracts, state.expeditions, state.midBossDone, bossClues),
            }
          : {}),
      };
    } else {
      // 전투를 앞둔 용병의 관계를 바꾸면 정해 둔 전투 결과가 달라진다
      const fighting = new Set([
        ...state.expeditions.filter((e) => e.phase === 'arrived').flatMap((e) => e.partyIds),
        ...pendingRaidMercIds(state.activeRaid),
      ]);
      const open = state.relationships
        .filter((r) => r.affinity < 100 && !fighting.has(r.sourceId) && !fighting.has(r.targetId))
        .sort((a, b) => a.affinity - b.affinity);
      // 고른 용병의 관계를 먼저 풀고, 없으면 전체에서 가장 나쁜 관계를 고른다
      const worst = open.find((r) => r.sourceId === targetMercId || r.targetId === targetMercId) ?? open[0];
      if (!worst) return fail('화해의 차를 나눌 관계가 없습니다.');
      const affinity = Math.min(100, worst.affinity + 25);
      const reconciled = worst.type === 'nemesis' && affinity >= 30;
      const names = [worst.sourceId, worst.targetId].map((id) => state.roster.find((m) => m.id === id)?.name ?? '?');
      effect = `${names.join('·')} 친밀도 ${worst.affinity}→${affinity}`;
      changes = {
        relationships: state.relationships.map((r) =>
          r.id === worst.id
            ? { ...r, affinity, ...(reconciled ? { type: 'rival' as const, label: '라이벌' } : {}) }
            : r
        ),
      };
    }

    const message = `[${item.name}] 사용 · ${effect}`;
    const feed = pushFeed(state.eventFeed, state.turn, `🎒 ${message}`);
    set({
      ...changes,
      consumableBag: state.consumableBag.filter((i) => i.id !== itemId),
      eventFeed: milestone ? pushFeed(feed, state.turn, milestone) : feed,
      toast: { id: Date.now(), text: milestone ?? message, tone: 'success' },
    });
    return { ok: true, message };
  },

  sellMercenary: (mercId, buyerGuildName) => {
    const state = get();
    const fail = (message: string) => {
      set({ toast: warnToast(message) });
      return { ok: false, message };
    };
    const merc = state.roster.find((m) => m.id === mercId);
    if (!merc) return fail('용병을 찾을 수 없습니다.');
    if (merc.expeditionId) return fail(`${merc.name}은(는) 원정 중이라 이적시킬 수 없습니다.`);
    if (merc.unavailableReason === 'errand') return fail(errandBlockMessage(merc.name));
    if (state.roster.length <= 1) return fail('마지막 남은 용병은 이적시킬 수 없습니다.');

    const price = mercSalePrice(
      merc,
      blackmarketLevelOf(state.guildRooms),
      computeWorldEventModifiers(state.upcomingEvents)
    );
    const bonded = new Set(
      state.relationships
        .filter((r) => (r.type === 'lover' || r.type === 'best_friend') && (r.sourceId === mercId || r.targetId === mercId))
        .map((r) => (r.sourceId === mercId ? r.targetId : r.sourceId))
    );
    const roster = state.roster.map((m) =>
      bonded.has(m.id)
        ? addChronicle(
            { ...m, fatigue: Math.min(100, m.fatigue + 16) },
            state.turn,
            'relation',
            `가까웠던 ${merc.name}이(가) [${buyerGuildName}]에 팔려 가 마음이 상했습니다. (피로 +16)`
          )
        : m
    );
    const message = `${merc.name}을(를) [${buyerGuildName}]에 이적시켰습니다. (+${price}G, 명성 -5)`;

    set({
      ...removeFromGuild({ ...state, roster }, [mercId]),
      gold: state.gold + price,
      renown: Math.max(0, state.renown - 5),
      armory: [...state.armory, merc.weaponId],
      fallen: [
        { merc, fate: 'sold', turn: state.turn, cause: `[${buyerGuildName}]에 이적 매각 (+${price}G)` },
        ...state.fallen,
      ],
      petitions: state.petitions.map((p) =>
        p.status === 'pending' && p.mercId === mercId && p.kind !== 'guild_banquet'
          ? { ...p, status: 'rejected' as const }
          : p
      ),
      eventFeed: pushFeed(state.eventFeed, state.turn, `🤝 ${message}`),
      toast: { id: Date.now(), text: message, tone: 'info' },
    });
    return { ok: true, message };
  },

  dismissLastSettled: () => set({ lastSettled: null }),
  dismissLeaverNotice: () => set({ leaverNotice: [] }),
  devGrantGold: (delta) => set((state) => ({ gold: Math.max(0, state.gold + delta) })),
  devAddClues: (delta) =>
    set((state) => {
      const bossClues = clampClues(state.bossClues + delta);
      return {
        bossClues,
        contracts: withMidBoss(state.turn, state.contracts, state.expeditions, state.midBossDone, bossClues),
      };
    }),
  devSpawnInvasion: () =>
    set((state) => {
      const existing = state.contracts.find((c) => c.kind === 'invasion');
      const invasion = existing ?? createInvasionContract(state.turn, state.contracts, state.guests);
      return {
        ...(existing ? {} : { contracts: [invasion, ...state.contracts] }),
        selectedContractId: invasion.id,
        partyIds: state.partyIds.slice(0, invasion.slots),
        toast: {
          id: Date.now(),
          text: existing ? `이미 침공 의뢰가 있습니다: ${invasion.title}` : `🚨 침공 소환: ${invasion.title}`,
          tone: existing ? 'info' : 'warn',
        },
      };
    }),
  devAdjustMercCondition: (mercId, fatigueDelta, injuryDelta) =>
    set((state) => {
      const clamp = (value: number) => Math.max(0, Math.min(100, value));
      return {
        roster: state.roster.map((m) =>
          m.id === mercId
            ? { ...m, fatigue: clamp(m.fatigue + fatigueDelta), injury: clamp(m.injury + injuryDelta) }
            : m
        ),
      };
    }),
    }),
    {
      // 경제와 전투 규칙이 바뀌어 새 이름으로 저장한다. 예전 저장(stampgo-save-v1)은 지우지 않고 남겨 둔다
      name: 'stampgo-stage-save',
      version: 9,
      migrate: (persisted, version) => {
        // v8 이하: 특성 레벨이 없던 저장은 배운 특성을 모두 Lv.1 로 채운다
        const withPerkLevels = (data: GameData): GameData => ({
          ...data,
          roster: data.roster.map((m) =>
            m.perkLevels ? m : { ...m, perkLevels: Object.fromEntries((m.perks ?? []).map((id) => [id, 1])) }
          ),
        });
        let old = persisted as GameData;
        // v6 이하: 전리품과 상점이 없고, 선택한 의뢰를 저장하지 않던 저장
        const withShop = (data: GameData): GameData => ({
          ...data,
          selectedContractId: data.contracts.some((c) => c.id === data.selectedContractId)
            ? data.selectedContractId
            : data.contracts[0]?.id ?? '',
          lootBag: data.lootBag ?? [],
          consumableBag: data.consumableBag ?? [],
          shopOffers:
            data.shopOffers ??
            generateShopOffers(
              data.turn,
              blackmarketLevelOf(data.guildRooms ?? []),
              ownedWeaponIds(data.armory ?? [], data.roster),
              computeWorldEventModifiers(data.upcomingEvents ?? INITIAL_UPCOMING_EVENTS)
            ),
        });
        if (version >= 8) return withPerkLevels(old);
        // v7: 보급품 가방이 없던 저장
        if (version >= 7) return withPerkLevels({ ...old, consumableBag: old.consumableBag ?? [] });
        if (version >= 6) return withPerkLevels(withShop(old));
        // v5 이하: 추적도와 총력 출격이 없고, 최종 보스가 게시판 의뢰였던 저장
        const withRaid = (data: GameData): GameData => {
          const contracts = data.contracts.filter((c) => c.kind !== 'stageboss');
          return {
            ...data,
            bossClues: data.bossClues ?? 0,
            activeRaid: data.activeRaid ?? null,
            contracts,
            selectedContractId: contracts.some((c) => c.id === data.selectedContractId)
              ? data.selectedContractId
              : contracts[0]?.id ?? '',
          };
        };
        if (version >= 5) return withPerkLevels(withShop(withRaid(old)));
        // v4 이하: 출격 불가 사유가 없던 저장
        const withAvailability = (data: GameData): GameData => ({
          ...data,
          roster: data.roster.map((m) => ({ ...m, unavailableReason: m.unavailableReason ?? null })),
        });
        if (version >= 4) return withPerkLevels(withShop(withRaid(withAvailability(old))));
        if (version < 3) {
          // v2 이전: 아군 부대와 적 구성이 없던 의뢰를 새로 뽑고, 전투 전이던 원정대는 길드로 돌려보낸다
          const waiting = old.expeditions.filter((e) => e.phase !== 'returning').map((e) => e.id);
          const contracts = refreshContracts(old.turn, [], [], old.midBossDone, {});
          old = {
            ...old,
            guests: {},
            contracts,
            selectedContractId: contracts[0].id,
            partyIds: [],
            expeditions: old.expeditions.filter((e) => !waiting.includes(e.id)),
            roster: old.roster.map((m) =>
              m.expeditionId && waiting.includes(m.expeditionId) ? { ...m, expeditionId: null } : m
            ),
          };
        }
        // v3 이전: 결재 서류와 관리 기록을 채우고, 방 정원과 남아 있던 보상을 새 규칙에 맞춘다
        const guildRooms = (old.guildRooms ?? createInitialGuildRooms()).map((r) =>
          r.type === 'excavation' ? r : { ...r, capacity: getRoomCapacity(r.type, r.level) }
        );
        const pendingRewards = (old.pendingRewards ?? []).map((o): RewardOption => {
          if (o.kind === 'recruit') {
            return {
              kind: 'recruit',
              scoutId: o.scoutId,
              cost: o.cost ?? 0,
              ...(o.perk ? { perk: o.perk } : {}),
            };
          }
          if (o.kind === 'feast') return { kind: 'feast', relief: o.relief ?? FEAST_RELIEF };
          if (o.kind === 'purse') return { kind: 'purse', amount: o.amount ?? PURSE_GOLD_LOW };
          return o;
        });
        return withPerkLevels(withShop(withRaid(withAvailability({
          ...old,
          guildRooms,
          pendingRewards,
          petitions:
            old.petitions ??
            generateTurnPetitions({
              turn: old.turn,
              roster: old.roster,
              scoutCandidates: old.scoutCandidates,
              gold: old.gold,
              maxRosterCap: computeGuildRoomBuffs(guildRooms).maxRosterCap,
            }),
          careUsedMercIds: old.careUsedMercIds ?? [],
          freeAdviseTurn: old.freeAdviseTurn ?? 0,
        }))));
      },
      partialize: (state) => ({
        turn: state.turn,
        gold: state.gold,
        renown: state.renown,
        roster: state.roster,
        scoutCandidates: state.scoutCandidates,
        relationships: state.relationships,
        contracts: state.contracts,
        selectedContractId: state.selectedContractId,
        partyIds: state.partyIds,
        guildRooms: state.guildRooms,
        expeditions: state.expeditions,
        staffSlots: state.staffSlots,
        armory: state.armory,
        pendingRewards: state.pendingRewards,
        lootBag: state.lootBag,
        consumableBag: state.consumableBag,
        shopOffers: state.shopOffers,
        worldForecast: state.worldForecast,
        upcomingEvents: state.upcomingEvents,
        eventFeed: state.eventFeed,
        stageStatus: state.stageStatus,
        stageFailReason: state.stageFailReason,
        stageStats: state.stageStats,
        midBossDone: state.midBossDone,
        bossClues: state.bossClues,
        activeRaid: state.activeRaid,
        guests: state.guests,
        unpaidStreak: state.unpaidStreak,
        fallen: state.fallen,
        leaverNotice: state.leaverNotice,
        petitions: state.petitions,
        careUsedMercIds: state.careUsedMercIds,
        freeAdviseTurn: state.freeAdviseTurn,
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
function applyRooms({ roster, guildRooms }: { roster: Mercenary[]; guildRooms: GuildRoomState[] }) {
  const settled = settleRooms(roster, guildRooms);
  if (settled !== roster) useGameStore.setState({ roster: settled });
}
useGameStore.subscribe(applyRooms);
applyRooms(useGameStore.getState());
