export type RaceId = 'human' | 'elf' | 'dwarf' | 'orc' | 'beastkin' | 'tiefling';
export type ClassId = 'warrior' | 'rogue' | 'archer' | 'mage' | 'barbarian';
export type TerrainId = 'forest' | 'mountain' | 'swamp' | 'night' | 'rampart';
export type RelationType = 'lover' | 'best_friend' | 'rival' | 'nemesis';
export type WeaponStyle =
  | 'sword'
  | 'hammer'
  | 'greataxe'
  | 'dagger'
  | 'scythe'
  | 'bow'
  | 'crossbow'
  | 'fire_staff'
  | 'frost_staff'
  | 'holy_staff';

export type WeaponSkillMotion =
  | 'whirlwind_slash'
  | 'earthshatter_leap'
  | 'shadow_ambush'
  | 'fan_volley'
  | 'flame_storm'
  | 'frost_wave'
  | 'holy_ring';

export type StatusTag =
  | 'wet'
  | 'lightning'
  | 'frost'
  | 'fire'
  | 'heavy_knockback'
  | 'stun'
  | 'vital_strike'
  | 'poison_oil'
  | 'arrow_rain'
  | 'meteor_zone'
  | 'holy'
  | 'curse';

export type CombatTemperament =
  | 'aggressive'
  | 'cautious'
  | 'berserker'
  | 'cowardly'
  | 'stoic_mind';

export type LoungeHabit =
  | 'drunkard'
  | 'train_maniac'
  | 'chatterbox'
  | 'loner'
  | 'gambler';

export type QuirkId =
  | 'altitude_sickness'
  | 'swamp_immune'
  | 'nocturnal'
  | 'heirloom_refusal'
  | 'greedy'
  | 'giant_slayer';

export interface MercenaryPersonality {
  combatTemperament: CombatTemperament;
  loungeHabit: LoungeHabit;
  quirks: QuirkId[]; // 1~2개 (총 3~4슬롯)
}

/** 8대 스탯 (전투 4종 + 운영·유틸 4종) */
export interface MercenaryStats {
  // 전투 4종
  str: number; // 힘: 근접 피해 / 넉백
  agi: number; // 민첩: 공속 / 회피 / 이속
  int: number; // 지능: 마법·무기 스킬 위력 / 쿨감
  vit: number; // 체력: 최대 HP / 방어 / 피로 저항
  // 운영·유틸 4종
  per: number; // 통찰: 명중 / 치명타 / 대공 / 스카우트 '?' 해독
  wil: number; // 의지: 상태이상·멘탈 저항 / 빈사 생존
  cha: number; // 사교: 케미 상승률 / 상담가 중재
  tec: number; // 기량: 무기 스킬·콤보 반응 효율 / 수석 교관 성장 보정
}

export type FacilitySlot = 'idle' | 'training' | 'clinic' | 'lounge';

export type StaffRole = 'instructor' | 'healer' | 'blacksmith' | 'scout' | 'counselor';

export type FacilityTarget = 'IDLE' | 'TRAINING' | 'CLINIC' | 'LOUNGE' | StaffRole;

export type MainTab = 'map' | 'contracts' | 'guild' | 'roster';

export type ReadinessSealKind = 'favored' | 'contested' | 'perilous' | 'blind';

export type PartyTactic = 'focus_backline' | 'focus_boss' | 'protect_allies';

export type GuildRoomType =
  | 'lounge'
  | 'training'
  | 'clinic'
  | 'forge'
  | 'dormitory'
  | 'counseling'
  | 'intel'
  | 'depot'
  | 'sanatorium'
  | 'blackmarket'
  | 'excavation';

export interface GuildRoomState {
  id: string;
  type: GuildRoomType;
  floor: number; // 지상 1~3층 (1, 2, 3), 지하 -1층 (-1)
  side: 'left' | 'right';
  level: 1 | 2 | 3;
  capacity: number; // Lv.1: 2, Lv.2: 4, Lv.3: 6
  assignedMercIds: string[];
  staffId: string | null;
}

export interface CombatBreakdownEntry {
  mercId: string;
  name: string;
  raceId: RaceId;
  classId: ClassId;
  damageDealt: number;
  healingDone: number;
  damageTaken: number;
  skillCasts: number;
  comboTriggers: number;
  clashTriggers: number;
  heirloomProcs: number;
  kills: number;
}

export interface BaseStats {
  hp: number;
  atk: number;
  def: number;
  spd: number;
  range: number;
  critRate: number;
  evasion: number;
  skillPowerMult: number;
  skillCooldownMult: number;
  comboEfficiency: number;
  lastStandChance: number;
}

export interface RaceData {
  id: RaceId;
  name: string;
  title: string;
  description: string;
  statMod: Partial<Pick<BaseStats, 'hp' | 'atk' | 'def' | 'spd' | 'range' | 'critRate'>>;
  favoredTerrains: TerrainId[];
  weakTerrains: TerrainId[];
  bodyColor: number;
  bodyHex: string;
  accentColor: number;
  accentHex: string;
  scale: number;
  isAgile?: boolean;
}

export interface ClassData {
  id: ClassId;
  name: string;
  role: string;
  description: string;
  baseStats: Pick<BaseStats, 'hp' | 'atk' | 'def' | 'spd' | 'range' | 'critRate'>;
  attackInterval: number;
  cleaveRadius: number;
  knockbackPower: number;
  defaultWeaponId: string;
  weaponStyle: WeaponStyle;
  isRanged: boolean;
  canLeap: boolean;
  defaultTags: StatusTag[];
}

export interface TerrainData {
  id: TerrainId;
  name: string;
  subtitle: string;
  description: string;
  floorBaseColor: number;
  floorAccentColor: number;
  floorGridColor: number;
  ambientTint: number;
  propKind: 'tree' | 'rock' | 'barricade' | 'torch' | 'pillar';
  favoredClasses: ClassId[];
  weakClasses: ClassId[];
  ambientTag?: StatusTag;
  mapX: number;
  mapY: number;
  badgeColor: string;
}

export interface WeaponSkillDef {
  id: string;
  name: string;
  motion: WeaponSkillMotion;
  cooldown: number; // 초 단위 기본 쿨타임
  damageMult: number;
  radius: number;
  knockbackMult: number;
  statusTag: StatusTag;
  statusTagLabel: string;
  vfxColor: number;
  calloutColor: string;
  description: string;
}

export interface WeaponData {
  id: string;
  name: string;
  style: WeaponStyle;
  groupLabel: string;
  spriteKey?: string;
  isHeirloom: boolean;
  generation: 0 | 1 | 2 | 3; // 0: 일반, 1: 1G, 2: 2G, 3: 3G+
  lineageNote?: string;
  atkBonus: number;
  critBonus: number;
  cleaveBonus: number;
  knockbackBonus: number;
  statusTag?: StatusTag;
  resolvesFireFrostClash?: boolean;
  weaponSkill: WeaponSkillDef;
  description: string;
  bladeColor: number;
  bladeHex: string;
  glowColor?: number;
}

export interface Relationship {
  id: string;
  sourceId: string;
  targetId: string;
  type: RelationType;
  label: string;
  affinity: number; // -100 ~ +100
  chemiSkillName: string;
  quote: string;
}

export interface EnemyGrudge {
  id: string;
  factionName: string;
  nemesisName: string;
  intensity: number; // 1 ~ 100
  reason: string;
  lastTurn: number;
}

export interface ChronicleEntry {
  id: string;
  turn: number;
  category: 'battle' | 'relation' | 'grudge' | 'facility' | 'autonomous' | 'heirloom';
  summary: string;
}

export interface MercAppearance {
  bodyId: 'body_standard' | 'body_stocky' | 'body_slim';
  headId: string;
  defaultFaceId: string;
  outfitId: string;
  armsId?: string;
  bootsId?: string;
  raceHeadId?: string;
  hairId?: string;
  backId?: string;
  faceId: string;
  traitPropId?: string;
  hatId?: string;
  comicFxId?: string;
  skinTint: string;
  hairTint?: string;
}

export interface Mercenary {
  id: string;
  name: string;
  epithet: string;
  raceId: RaceId;
  classId: ClassId;
  level: number;
  exp: number;
  weaponId: string;
  fatigue: number; // 0 ~ 100
  injury: number; // 0 ~ 100 (부상도)
  personality: MercenaryPersonality;
  stats: MercenaryStats;
  facility: FacilitySlot;
  staffRole: StaffRole | null;
  expeditionId: string | null;
  kills: number;
  battles: number;
  grudges: EnemyGrudge[];
  chronicle: ChronicleEntry[];
  appearance?: MercAppearance;
  missionsCompleted?: number;
  veteranTier?: 0 | 1 | 2 | 3;
  initialStatSum?: number;
}

export interface Contract {
  id: string;
  title: string;
  client: string;
  factionName: string;
  namedBoss?: string;
  description: string;
  terrainId: TerrainId;
  difficulty: 1 | 2 | 3 | 4 | 5;
  travelTurns: number; // 편도 1~5턴
  returnTurns: number; // 복귀 1~4턴
  enemyCount: number;
  enemyPowerPerUnit: number;
  enemyArchetype: 'goblin' | 'bandit' | 'orc_raider' | 'undead_horde' | 'demon_swarm';
  rewardGold: number;
  rewardRenown: number;
  fatigueCost: number;
  isBlind: boolean; // '?' 특수 의뢰
}

export interface ExpeditionMidEvent {
  id: string;
  triggerTurn: number; // 발생 지점 (1 ~ totalPhaseTurns - 1)
  type: 'merchant' | 'ambush' | 'choice';
  title: string;
  description?: string;
  resolved: boolean;
}

export interface Expedition {
  id: string;
  contract: Contract;
  partyIds: string[];
  phase: 'outbound' | 'arrived' | 'returning';
  turnsRemaining: number;
  totalPhaseTurns: number;
  dispatchedTurn: number;
  sealKind?: ReadinessSealKind;
  midEvents?: ExpeditionMidEvent[];
}

export interface StaffSlotState {
  roleId: StaffRole;
  roleTitle: string;
  statKeys: (keyof MercenaryStats)[];
  assignedMercId: string | null;
  description: string;
}

export interface StaffBuffSummary {
  trainingExpBonusPct: number; // 수석 교관 (TEC, STR)
  clinicHealBonusPct: number; // 치유사 (INT)
  weaponAtkBonusPct: number; // 대장장이 (STR, VIT)
  travelTurnReduction: number; // 스카우트 (AGI, PER)
  blindDecodeLevel: number; // 스카우트 (PER) '?' 해독력
  chemiGainBonusPct: number; // 상담가 (CHA, WIL)
  mediationBonusAffinity: number; // 상담가 (CHA, WIL)
}

export interface ReactionMatch {
  id: string;
  kind: 'combo' | 'clash';
  name: string;
  tagA: StatusTag;
  tagB: StatusTag;
  sourceMercName: string;
  targetMercName: string;
  damageMult: number;
  description: string;
  harmonized?: boolean;
}

export interface ActiveSynergy {
  relation: Relationship;
  memberA: Mercenary;
  memberB: Mercenary;
  powerModifierPct: number;
}

export interface ReadinessSealResult {
  seal: ReadinessSealKind;
  sealTitle: string;
  sealSubtitle: string;
  balanceTilt: number; // -1 (위험) ~ +1 (우세), blind는 0
  winRateEstimate: number | null;
  partyPower: number;
  enemyPower: number | null;
  blindHint?: string;
  terrainModifierPct: number;
  chemiModifierPct: number;
  fatiguePenaltyPct: number;
  miniSeals: {
    terrain: 'good' | 'neutral' | 'bad';
    cohesion: 'good' | 'neutral' | 'bad';
    condition: 'good' | 'neutral' | 'bad';
  };
  activeSynergies: ActiveSynergy[];
  reactionMatches: ReactionMatch[];
  warnings: string[];
  highlights: string[];
}

export interface WorldEventForecast {
  id: string;
  title: string;
  description: string;
  terrainId: TerrainId;
  turnsUntil: number;
}

export interface UpcomingWorldEvent {
  id: string;
  tag: '기근' | '마물' | '한파' | '축제' | '전쟁';
  title: string;
  description: string;
  status: 'upcoming' | 'active';
  turnsLeft: number; // upcoming이면 N턴 후 발생, active면 N턴 지속
  iconKind: 'plague' | 'war' | 'blizzard' | 'festival' | 'monster';
}
