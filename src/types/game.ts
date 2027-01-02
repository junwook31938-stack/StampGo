export type RaceId = 'human' | 'elf' | 'dwarf' | 'orc' | 'beastkin' | 'tiefling';
export type ClassId = 'warrior' | 'rogue' | 'archer' | 'mage' | 'barbarian' | 'cleric' | 'bannerman';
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
  | 'holy_staff'
  | 'banner';

export type WeaponSkillMotion =
  | 'whirlwind_slash'
  | 'earthshatter_leap'
  | 'shadow_ambush'
  | 'fan_volley'
  | 'flame_storm'
  | 'frost_wave'
  | 'holy_ring'
  | 'war_cry';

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

/** 무기에 깃들거나 용병이 배우는 능력 (rules/perks.ts) */
export type PerkId =
  | 'chain_strike'
  | 'vampire'
  | 'giant_hunter'
  | 'backstab'
  | 'sky_piercer'
  | 'first_strike'
  | 'finisher'
  | 'frenzy'
  | 'guardian'
  | 'thorns'
  | 'unyielding'
  | 'armor_break'
  | 'quick_cast'
  | 'combo_master'
  | 'tireless';

/** 다른 길드의 용병. 이름과 생김새가 판 내내 유지된다 (rules/forces.ts) */
export interface GuestMerc {
  id: string;
  name: string;
  epithet: string;
  raceId: RaceId;
  classId: ClassId;
  weaponId: string;
}

/** 다른 용병과 쌓인 인연 */
export interface GuestRecord {
  /** 같은 편으로 싸워 살아남은 횟수 */
  together: number;
  /** 적으로 만난 횟수 */
  against: number;
  /** joined: 우리 길드의 영입 후보나 길드원이 되어 더는 전장에서 따로 만나지 않는다 */
  fate: 'free' | 'dead' | 'joined';
}

/** 전장에 나오는 한 무리. 적이나 아군 병사, 또는 이름 있는 용병 한 명 */
export interface ForceGroup {
  /** ENEMY_KINDS / SOLDIER_KINDS 의 id, 용병이면 'merc' */
  kind: string;
  count: number;
  name?: string;
  guest?: GuestMerc;
  /** 의뢰서에는 ? 로만 보이고 전투 중에 나타난다 */
  hidden?: boolean;
  /** 숨은 적에 대한 소문 */
  hint?: string;
  /** 적으로 나타난 용병이 건네는 말 */
  line?: string;
  /** 쓰러뜨리면 더 받는 현상금 */
  bounty?: number;
}

export type RewardTheme = 'weapon' | 'trait' | 'recruit';

/** 이긴 뒤 셋 중 하나를 고르는 보상 */
export type RewardOption =
  | { kind: 'weapon'; weaponId: string }
  | { kind: 'trait'; mercId: string; perk: PerkId }
  | { kind: 'recruit'; scoutId: string; perk: PerkId }
  | { kind: 'feast' }
  | { kind: 'purse' };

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
  /** 보상으로 얻는 무기에 깃든 능력 */
  perk?: PerkId;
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
  /** 보상으로 배운 특성 */
  perks?: PerkId[];
  fatigue: number; // 0 ~ 100
  injury: number; // 0 ~ 100 (부상도)
  personality: MercenaryPersonality;
  stats: MercenaryStats;
  facility: FacilitySlot;
  /** 플레이어가 이번 턴에 직접 옮긴 자리라 스스로 바꾸지 않는다 */
  facilityPinned?: boolean;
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
  /** 의뢰인이 편지에 적은 부탁 */
  requestNote?: string;
  /** 의뢰를 해결했을 때 의뢰인의 인사 */
  thanksNote?: string;
  /** 이동 턴은 없앴다 (출격한 턴에 바로 전투). 보류 중인 대륙 지도 화면에서만 읽는다 */
  travelTurns: number;
  returnTurns: number;
  /** 의뢰서에 보이는 적의 수 */
  enemyCount: number;
  /** 이 의뢰의 기준 전력. 적과 아군 병사의 수치가 모두 여기에 비례한다 */
  enemyPowerPerUnit: number;
  enemies: ForceGroup[];
  /** 먼저 와서 싸우고 있는 부대 */
  allies: ForceGroup[];
  /** 내 용병을 보낼 수 있는 자리 */
  slots: number;
  rewardGold: number;
  rewardRenown: number;
  fatigueCost: number;
  isBlind: boolean; // '?' 특수 의뢰
  rewardTheme?: RewardTheme;
  /** 이 턴이 지나면 게시판에서 사라진다 */
  expiresTurn?: number;
  kind?: 'normal' | 'midboss' | 'stageboss';
}

export interface Expedition {
  id: string;
  contract: Contract;
  partyIds: string[];
  /** arrived: 출격해 전투를 앞둠, returning: 이번 턴 전투를 마치고 쉬는 중 */
  phase: 'arrived' | 'returning';
  victory?: boolean;
  turnsRemaining: number;
  totalPhaseTurns: number;
  dispatchedTurn: number;
  /** 출격할 때 정해지는 전투 시드. 다시 보거나 새로 고쳐도 결과가 바뀌지 않는다 */
  battleSeed: number;
  sealKind?: ReadinessSealKind;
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
  sortieFatigueReductionPct: number; // 스카우트 (AGI, PER)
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

/** 사망하거나 은퇴해 길드를 떠난 용병 기록 */
export interface FallenMercenary {
  merc: Mercenary;
  fate: 'dead' | 'retired';
  turn: number;
  cause: string;
}

export type StageStatus = 'playing' | 'cleared' | 'failed';
export type StageFailReason = 'bankrupt' | 'no_mercs' | 'timeout';

export interface StageStats {
  sorties: number;
  wins: number;
  losses: number;
  goldEarned: number;
  wagesPaid: number;
}
