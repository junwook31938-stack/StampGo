import type { GuildRoomState, GuildRoomType } from '../types/game';

export interface GuildRoomMeta {
  type: GuildRoomType;
  name: string;
  shortLabel: string;
  zone: 'base' | 'surface_ext' | 'basement_ext' | 'slot';
  buildCost: number;
  upgradeCosts: [number, number]; // Lv1->2, Lv2->3
  description: string;
  staffNpcKey?: string;
}

export const ROOM_CAPACITY_BY_LEVEL: Record<1 | 2 | 3, number> = {
  1: 2,
  2: 4,
  3: 6,
};

export const GUILD_ROOM_META: Record<GuildRoomType, GuildRoomMeta> = {
  lounge: {
    type: 'lounge',
    name: '주점 라운지',
    shortLabel: 'LOUNGE',
    zone: 'base',
    buildCost: 0,
    upgradeCosts: [280, 560],
    description: '용병들이 쉬며 자율 행동·케미 이벤트·피로 회복을 진행합니다.',
  },
  training: {
    type: 'training',
    name: '훈련장',
    shortLabel: 'TRAINING',
    zone: 'base',
    buildCost: 0,
    upgradeCosts: [300, 600],
    description: '허수아비 대련으로 경험치를 획득합니다. 레벨이 높을수록 효율 상승.',
    staffNpcKey: 'npc_staff_instructor',
  },
  clinic: {
    type: 'clinic',
    name: '의무실',
    shortLabel: 'CLINIC',
    zone: 'base',
    buildCost: 0,
    upgradeCosts: [300, 600],
    description: '부상과 피로를 치료합니다. 침대 수와 회복 효율이 증가합니다.',
    staffNpcKey: 'npc_staff_healer',
  },
  forge: {
    type: 'forge',
    name: '유품 대장간',
    shortLabel: 'FORGE',
    zone: 'base',
    buildCost: 0,
    upgradeCosts: [340, 680],
    description: '유품 보관 및 계승 대장간. 클릭하여 유품 계승 모달을 엽니다.',
    staffNpcKey: 'npc_staff_blacksmith',
  },
  dormitory: {
    type: 'dormitory',
    name: '합숙소',
    shortLabel: 'DORM',
    zone: 'surface_ext',
    buildCost: 320,
    upgradeCosts: [360, 720],
    description: '최대 로스터 정원을 확장합니다 (8 → 16 → 30명).',
  },
  counseling: {
    type: 'counseling',
    name: '상담실',
    shortLabel: 'COUNSEL',
    zone: 'surface_ext',
    buildCost: 280,
    upgradeCosts: [320, 640],
    description: '갈등 중재 및 선물 효율 보너스를 크게 높입니다.',
    staffNpcKey: 'npc_staff_counselor',
  },
  intel: {
    type: 'intel',
    name: '첩보실',
    shortLabel: 'INTEL',
    zone: 'surface_ext',
    buildCost: 300,
    upgradeCosts: [340, 680],
    description: "'?' 블라인드 의뢰 해독률과 적대 세력 첩보력을 높입니다.",
    staffNpcKey: 'npc_event_courier',
  },
  depot: {
    type: 'depot',
    name: '보급 창고',
    shortLabel: 'DEPOT',
    zone: 'surface_ext',
    buildCost: 280,
    upgradeCosts: [340, 680],
    description: '출격 보급 파우치 슬롯(1→2칸) 확장 및 상점 리롤 할인.',
  },
  sanatorium: {
    type: 'sanatorium',
    name: '고급 요양 온천실',
    shortLabel: 'SPA',
    zone: 'basement_ext',
    buildCost: 420,
    upgradeCosts: [450, 900],
    description: '지하 온천 요양소. 의무실 치료 회복량이 대폭 상승합니다.',
    staffNpcKey: 'npc_staff_healer',
  },
  blackmarket: {
    type: 'blackmarket',
    name: '암시장 장물 창고',
    shortLabel: 'MARKET',
    zone: 'basement_ext',
    buildCost: 420,
    upgradeCosts: [450, 900],
    description: '지하 암시장 거래처 해금 및 희귀 품목 입찰 보너스.',
    staffNpcKey: 'npc_event_peddler',
  },
  excavation: {
    type: 'excavation',
    name: '증축 공사판',
    shortLabel: '+ 증축',
    zone: 'slot',
    buildCost: 0,
    upgradeCosts: [0, 0],
    description: '클릭해 금화를 지불하고 신규 길드 시설을 증축합니다.',
  },
};

export const SURFACE_BUILD_OPTIONS: GuildRoomType[] = [
  'dormitory',
  'counseling',
  'intel',
  'depot',
];

export const BASEMENT_BUILD_OPTIONS: GuildRoomType[] = [
  'sanatorium',
  'blackmarket',
];

export function createInitialGuildRooms(): GuildRoomState[] {
  return [
    // 지상 3층 (증축 슬롯)
    { id: 'room_3_l', type: 'excavation', floor: 3, side: 'left', level: 1, capacity: 0, assignedMercIds: [], staffId: null },
    { id: 'room_3_r', type: 'excavation', floor: 3, side: 'right', level: 1, capacity: 0, assignedMercIds: [], staffId: null },
    // 지상 2층 (기본 시설)
    { id: 'room_2_l', type: 'lounge', floor: 2, side: 'left', level: 1, capacity: 2, assignedMercIds: [], staffId: null },
    { id: 'room_2_r', type: 'training', floor: 2, side: 'right', level: 1, capacity: 2, assignedMercIds: [], staffId: null },
    // 지상 1층 (기본 시설)
    { id: 'room_1_l', type: 'clinic', floor: 1, side: 'left', level: 1, capacity: 2, assignedMercIds: [], staffId: null },
    { id: 'room_1_r', type: 'forge', floor: 1, side: 'right', level: 1, capacity: 2, assignedMercIds: [], staffId: null },
    // 지하 -1층 (지하 빌드 트리 증축 슬롯)
    { id: 'room_b1_l', type: 'excavation', floor: -1, side: 'left', level: 1, capacity: 0, assignedMercIds: [], staffId: null },
    { id: 'room_b1_r', type: 'excavation', floor: -1, side: 'right', level: 1, capacity: 0, assignedMercIds: [], staffId: null },
  ];
}

export interface GuildRoomBuffs {
  maxRosterCap: number;
  counselingBonusPct: number;
  intelDecodeBonus: number;
  supplySlots: number;
  sanatoriumHealBonusPct: number;
  blackmarketUnlocked: boolean;
}

export function computeGuildRoomBuffs(rooms: GuildRoomState[]): GuildRoomBuffs {
  let maxRosterCap = 8;
  let counselingBonusPct = 0;
  let intelDecodeBonus = 0;
  let supplySlots = 1;
  let sanatoriumHealBonusPct = 0;
  let blackmarketUnlocked = false;

  for (const r of rooms) {
    if (r.type === 'dormitory') {
      maxRosterCap = Math.max(maxRosterCap, r.level === 1 ? 16 : r.level === 2 ? 22 : 30);
    } else if (r.type === 'counseling') {
      counselingBonusPct += r.level * 15;
    } else if (r.type === 'intel') {
      intelDecodeBonus += r.level;
    } else if (r.type === 'depot') {
      supplySlots = Math.max(supplySlots, r.level >= 2 ? 2 : 1);
    } else if (r.type === 'sanatorium') {
      sanatoriumHealBonusPct += r.level * 25;
    } else if (r.type === 'blackmarket') {
      blackmarketUnlocked = true;
    }
  }

  return {
    maxRosterCap,
    counselingBonusPct,
    intelDecodeBonus,
    supplySlots,
    sanatoriumHealBonusPct,
    blackmarketUnlocked,
  };
}
