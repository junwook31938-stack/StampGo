import { create } from 'zustand';
import { BattleSimulator } from '../engine/BattleSimulator';
import { WEAPONS } from '../data/weapons';
import type { BattleResult } from '../types/battle';
import type {
  Contract,
  Expedition,
  FacilitySlot,
  MainTab,
  Mercenary,
  PersonalityTrait,
  Relationship,
  StaffMember,
  StaffRoleId,
  WorldEventForecast,
} from '../types/game';

export const TRAIT_LABELS: Record<PersonalityTrait, { name: string; desc: string }> = {
  hot_blooded: { name: '다혈질', desc: '주점에서 대련이나 시비를 자주 겁니다.' },
  drunkard: { name: '애주가', desc: '라운지에서 술잔을 기울이며 피로를 풉니다.' },
  stoic: { name: '과묵함', desc: '홀로 무기를 손질하며 묵묵히 단련합니다.' },
  greedy: { name: '탐욕가', desc: '주사위 내기나 전리품 정리에 관심이 많습니다.' },
  protective: { name: '헌신적', desc: '부상당한 동료를 돌보며 친밀도를 높입니다.' },
  loner: { name: '고독한 늑대', desc: '혼자만의 시간을 보내며 컨디션을 조절합니다.' },
};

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
    trait: 'protective',
    facility: 'lounge',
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
      { id: 'ch_1', turn: 1, category: 'heirloom', summary: '선대 길드장의 [유품 1G] 여명의 태양검을 계승함.' },
    ],
  },
  {
    id: 'm2',
    name: '실바나',
    epithet: '번개깃 명사수',
    raceId: 'elf',
    classId: 'archer',
    level: 2,
    exp: 40,
    weaponId: 'hunter_bow',
    fatigue: 15,
    injury: 0,
    trait: 'stoic',
    facility: 'lounge',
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
    epithet: '강철 망치',
    raceId: 'dwarf',
    classId: 'warrior',
    level: 2,
    exp: 20,
    weaponId: 'iron_sword',
    fatigue: 18,
    injury: 0,
    trait: 'drunkard',
    facility: 'lounge',
    expeditionId: null,
    kills: 14,
    battles: 3,
    grudges: [],
    chronicle: [
      { id: 'ch_3', turn: 1, category: 'autonomous', summary: '길드 주점 개업 날 흑맥주 세 통을 비움.' },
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
    trait: 'hot_blooded',
    facility: 'training',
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
    trait: 'greedy',
    facility: 'lounge',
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
    trait: 'loner',
    facility: 'lounge',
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
    trait: 'stoic',
    facility: 'training',
    expeditionId: null,
    kills: 9,
    battles: 2,
    grudges: [],
    chronicle: [
      { id: 'ch_7', turn: 1, category: 'facility', summary: '서리결정의 지팡이를 들고 용병단에 합류함.' },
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
    trait: 'hot_blooded',
    facility: 'clinic',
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
    epithet: '붉은 망토 검사',
    raceId: 'human',
    classId: 'warrior',
    level: 2,
    exp: 0,
    weaponId: 'iron_sword',
    fatigue: 0,
    injury: 0,
    trait: 'protective',
    facility: 'lounge',
    expeditionId: null,
    kills: 0,
    battles: 0,
    grudges: [],
    chronicle: [],
  },
  {
    id: 'sc_2',
    name: '니라',
    epithet: '안개숲의 사냥꾼',
    raceId: 'beastkin',
    classId: 'archer',
    level: 2,
    exp: 0,
    weaponId: 'hunter_bow',
    fatigue: 0,
    injury: 0,
    trait: 'loner',
    facility: 'lounge',
    expeditionId: null,
    kills: 0,
    battles: 0,
    grudges: [],
    chronicle: [],
  },
  {
    id: 'sc_3',
    name: '자르가스',
    epithet: '심연의 화염술사',
    raceId: 'tiefling',
    classId: 'mage',
    level: 3,
    exp: 0,
    weaponId: 'oak_staff',
    fatigue: 0,
    injury: 0,
    trait: 'greedy',
    facility: 'lounge',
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

const INITIAL_STAFF: StaffMember[] = [
  { roleId: 'instructor', roleTitle: '훈련 교관', name: '베테랑 한스', bonusText: '훈련장 경험치 +35%', hireCost: 220, hired: true },
  { roleId: 'healer', roleTitle: '수석 의무관', name: '수녀 클라라', bonusText: '의무실 부상·피로 회복 +40%', hireCost: 240, hired: true },
  { roleId: 'quartermaster', roleTitle: '병참관', name: null, bonusText: '원정 피로 소모 -20%', hireCost: 280, hired: false },
  { roleId: 'bartender', roleTitle: '주점 주인', name: null, bonusText: '라운지 친밀도 상승 확률 2배', hireCost: 250, hired: false },
  { roleId: 'scout_master', roleTitle: '정찰대장', name: null, bonusText: '원정 편도 턴 -1 (최소 1턴)', hireCost: 320, hired: false },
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
  expeditions: Expedition[];
  staff: StaffMember[];
  heirloomVault: string[];
  worldForecast: WorldEventForecast;
  eventFeed: FeedEntry[];
  lastSettled: { expeditionTitle: string; result: BattleResult } | null;

  // Actions
  setActiveTab: (tab: MainTab) => void;
  setModal: (modal: GameState['modal']) => void;
  selectContract: (contractId: string) => void;
  selectRosterMerc: (mercId: string) => void;
  togglePartyMember: (mercId: string) => void;
  equipWeapon: (mercId: string, weaponId: string) => void;
  assignFacility: (mercId: string, slot: FacilitySlot) => void;
  dispatchExpedition: () => void;
  endTurn: () => void;
  watchArrivedBattle: (expeditionId: string) => void;
  skipArrivedBattle: (expeditionId: string) => void;
  settleBattle: (expeditionId: string, result: BattleResult) => void;
  mediateConflict: (relId: string) => void;
  hireStaff: (roleId: StaffRoleId) => void;
  hireScout: (candidateId: string) => void;
  inheritHeirloom: (weaponId: string, targetMercId: string) => void;
  dismissLastSettled: () => void;
}

const initialContracts = generateContracts(1);

export const useGameStore = create<GameState>((set, get) => ({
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
  expeditions: [],
  staff: INITIAL_STAFF,
  heirloomVault: ['heirloom_dawnbreaker', 'heirloom_ash_staff', 'heirloom_bloodhowl'],
  worldForecast: {
    id: 'wf_1',
    title: '독안개 늪지 언데드 대이동',
    description: '3턴 후 늪지 지형에 대규모 언데드 호드 의뢰가 출현합니다.',
    terrainId: 'swamp',
    turnsUntil: 3,
  },
  eventFeed: [
    {
      id: 'feed_0',
      turn: 1,
      text: '200턴 원정 캠페인이 시작되었습니다. 의뢰에 부대를 파견하고 END TURN으로 턴을 진행하세요.',
      tone: 'info',
    },
  ],
  lastSettled: null,

  setActiveTab: (activeTab) => set({ activeTab }),
  setModal: (modal) => set({ modal }),
  selectContract: (selectedContractId) => set({ selectedContractId, activeTab: 'contracts' }),
  selectRosterMerc: (selectedRosterMercId) => set({ selectedRosterMercId }),

  togglePartyMember: (mercId) =>
    set((state) => {
      const merc = state.roster.find((m) => m.id === mercId);
      if (!merc || merc.expeditionId) return state; // 원정 중인 용병은 편성 불가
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

  assignFacility: (mercId, slot) =>
    set((state) => ({
      roster: state.roster.map((m) =>
        m.id === mercId && !m.expeditionId ? { ...m, facility: slot } : m
      ),
    })),

  dispatchExpedition: () =>
    set((state) => {
      const contract = state.contracts.find((c) => c.id === state.selectedContractId);
      if (!contract) return state;

      const availablePartyIds = state.partyIds.filter((id) => {
        const m = state.roster.find((r) => r.id === id);
        return m && !m.expeditionId;
      });
      if (availablePartyIds.length === 0) return state;

      const hasScoutMaster = state.staff.some((s) => s.roleId === 'scout_master' && s.hired);
      const actualTravel = Math.max(1, contract.travelTurns - (hasScoutMaster ? 1 : 0));

      const expId = `exp_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
      const newExp: Expedition = {
        id: expId,
        contract,
        partyIds: availablePartyIds,
        phase: 'outbound',
        turnsRemaining: actualTravel,
        totalPhaseTurns: actualTravel,
        dispatchedTurn: state.turn,
      };

      const nextContracts = state.contracts.filter((c) => c.id !== contract.id);
      const replenished = nextContracts.length > 0 ? nextContracts : generateContracts(state.turn);

      return {
        expeditions: [...state.expeditions, newExp],
        roster: state.roster.map((m) =>
          availablePartyIds.includes(m.id)
            ? {
                ...m,
                expeditionId: expId,
                facility: 'idle',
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

      const hasInstructor = state.staff.some((s) => s.roleId === 'instructor' && s.hired);
      const hasHealer = state.staff.some((s) => s.roleId === 'healer' && s.hired);
      const hasBartender = state.staff.some((s) => s.roleId === 'bartender' && s.hired);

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
          // arrived 대기 중 유지
          updatedExpeditions.push(exp);
        }
      }

      // 2) 대기 용병 시설 효과 및 성격 기반 자율 행동 처리
      const loungeMercs: Mercenary[] = [];
      const updatedRoster = state.roster.map((m) => {
        if (returnedMercIds.has(m.id)) {
          return { ...m, expeditionId: null, facility: 'lounge' as FacilitySlot };
        }
        if (m.expeditionId) return m;

        if (m.facility === 'training') {
          const expGain = hasInstructor ? 45 : 32;
          const totalExp = m.exp + expGain;
          const levelUp = totalExp >= 100 ? 1 : 0;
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
            fatigue: Math.min(100, m.fatigue + 10),
            chronicle: nextChronicle,
          };
        }

        if (m.facility === 'clinic') {
          const healFatigue = hasHealer ? 34 : 24;
          const healInjury = hasHealer ? 32 : 20;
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
                      summary: `의무실에서 전문 치료를 받았습니다 (부상 -${healInjury}).`,
                    },
                    ...m.chronicle,
                  ].slice(0, 20)
                : m.chronicle,
          };
        }

        // LOUNGE / IDLE -> 성격별 자율 행동
        loungeMercs.push(m);
        let fDelta = -16;
        let autoText = '';
        if (m.trait === 'drunkard') {
          fDelta = -22;
          autoText = `${m.name}이(가) 주점에서 에일을 마시며 호쾌하게 피로를 풀었습니다.`;
        } else if (m.trait === 'hot_blooded') {
          fDelta = -10;
          autoText = `${m.name}이(가) 라운지에서 모의 대련을 벌이며 투지를 불태웠습니다.`;
        } else if (m.trait === 'stoic') {
          fDelta = -18;
          autoText = `${m.name}이(가) 조용히 무기를 숫돌에 갈며 다음 원정을 준비했습니다.`;
        } else if (m.trait === 'greedy') {
          fDelta = -14;
          autoText = `${m.name}이(가) 주사위 내기에서 소소한 푼돈을 땄습니다.`;
        } else if (m.trait === 'protective') {
          fDelta = -15;
          autoText = `${m.name}이(가) 동료들의 장비를 점검하며 격려했습니다.`;
        } else {
          fDelta = -20;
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

        return {
          ...m,
          fatigue: Math.max(0, m.fatigue + fDelta),
          injury: Math.max(0, m.injury - 6),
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

      // 라운지 자율 상호작용 (친밀/갈등 소폭 변동)
      let updatedRelationships = state.relationships;
      if (loungeMercs.length >= 2 && Math.random() < (hasBartender ? 0.65 : 0.35)) {
        const a = loungeMercs[0];
        const b = loungeMercs[1];
        const delta = a.trait === 'hot_blooded' || b.trait === 'hot_blooded' ? -4 : 6;
        updatedRelationships = applyAffinityDelta(updatedRelationships, a, b, delta);
        newFeed.push({
          id: `feed_rel_${nextTurn}`,
          turn: nextTurn,
          text:
            delta > 0
              ? `💬 주점에서 ${a.name}와(과) ${b.name}이(가) 술잔을 나누며 가까워졌습니다 (+${delta}).`
              : `💢 주점에서 ${a.name}와(과) ${b.name} 사이에 사소한 말다툼이 벌어졌습니다 (${delta}).`,
          tone: 'autonomous',
        });
      }

      // 3) 대륙 사건 예고 카운트다운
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

      return {
        turn: nextTurn,
        expeditions: updatedExpeditions,
        roster: updatedRoster,
        relationships: updatedRelationships,
        contracts: nextContracts,
        worldForecast: nextForecast,
        eventFeed: [...newFeed, ...state.eventFeed].slice(0, 24),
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
    });

    const result = sim.runInstantSimulation();
    get().settleBattle(expeditionId, result);
  },

  settleBattle: (expeditionId, result) =>
    set((state) => {
      const exp = state.expeditions.find((e) => e.id === expeditionId);
      if (!exp) return { watchingExpeditionId: null };

      const hasQuartermaster = state.staff.some((s) => s.roleId === 'quartermaster' && s.hired);
      const rewardGold = result.victory
        ? exp.contract.rewardGold
        : Math.round(exp.contract.rewardGold * 0.2);
      const rewardRenown = result.victory ? exp.contract.rewardRenown : 2;
      const fatigueAdd = Math.round(exp.contract.fatigueCost * (hasQuartermaster ? 0.8 : 1.0));

      // 관계도 변동 반영
      let updatedRelationships = [...state.relationships];
      for (const rd of result.relationDeltas) {
        const mA = state.roster.find((m) => m.id === rd.sourceMercId);
        const mB = state.roster.find((m) => m.id === rd.targetMercId);
        if (mA && mB) {
          updatedRelationships = applyAffinityDelta(updatedRelationships, mA, mB, rd.delta);
        }
      }

      // 용병 로스터: 처치/경험치/피로/부상/적대 원한/연대기 기록
      const updatedRoster = state.roster.map((m) => {
        if (!exp.partyIds.includes(m.id)) return m;
        const gainedKills = result.allyKillMap[m.id] ?? 0;
        const injuryAdd = result.allyInjuryMap[m.id] ?? 0;
        const expGain = result.victory ? 45 + Math.min(35, gainedKills * 2) : 18;
        const totalExp = m.exp + expGain;
        const levelUp = totalExp >= 100 ? 1 : 0;

        // 적대 원한 업데이트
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
          }${result.comboCount > 0 ? `, COMBO ${result.comboCount}회` : ''}`,
        };

        return {
          ...m,
          level: m.level + levelUp,
          exp: totalExp % 100,
          kills: m.kills + gainedKills,
          battles: m.battles + 1,
          fatigue: Math.min(100, m.fatigue + fatigueAdd),
          injury: Math.min(100, m.injury + injuryAdd),
          grudges: nextGrudges,
          chronicle: [battleChronicleEntry, ...m.chronicle].slice(0, 20),
        };
      });

      // 원정 상태를 returning(복귀 행군)으로 전환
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

      const nextAff = Math.min(100, targetRel.affinity + 35);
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
        eventFeed: [
          {
            id: `feed_med_${Date.now()}`,
            turn: state.turn,
            text: `🕊️ 상담 중재 완료 (-50G): 갈등 관계의 적대감이 크게 완화되었습니다.`,
            tone: 'info' as const,
          },
          ...state.eventFeed,
        ].slice(0, 24),
      };
    }),

  hireStaff: (roleId) =>
    set((state) => {
      const target = state.staff.find((s) => s.roleId === roleId);
      if (!target || target.hired || state.gold < target.hireCost) return state;

      const names: Record<StaffRoleId, string> = {
        instructor: '베테랑 한스',
        healer: '수녀 클라라',
        quartermaster: '보급관 브람',
        bartender: '주모 마르타',
        scout_master: '척후대장 핀',
      };

      return {
        gold: state.gold - target.hireCost,
        staff: state.staff.map((s) =>
          s.roleId === roleId ? { ...s, hired: true, name: names[roleId] } : s
        ),
        eventFeed: [
          {
            id: `feed_staff_${Date.now()}`,
            turn: state.turn,
            text: `📜 길드 스태프 고용: ${target.roleTitle} [${names[roleId]}] 합류 (-${target.hireCost}G)`,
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
}));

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

  // 기존 관계가 없을 때 누적/충돌로 새 관계 탄생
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
