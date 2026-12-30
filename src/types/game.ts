export type RaceId = 'human' | 'elf' | 'dwarf' | 'orc' | 'beastkin' | 'tiefling';
export type ClassId = 'warrior' | 'rogue' | 'archer' | 'mage' | 'barbarian';
export type TerrainId = 'forest' | 'mountain' | 'swamp' | 'night' | 'rampart';
export type RelationType = 'lover' | 'best_friend' | 'rival' | 'nemesis';
export type WeaponStyle = 'sword' | 'dagger' | 'bow' | 'staff' | 'greataxe';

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

export type PersonalityTrait =
  | 'hot_blooded'
  | 'drunkard'
  | 'stoic'
  | 'greedy'
  | 'protective'
  | 'loner';

export type FacilitySlot = 'idle' | 'training' | 'clinic' | 'lounge';

export type MainTab = 'map' | 'contracts' | 'guild' | 'roster';

export type StaffRoleId = 'instructor' | 'healer' | 'quartermaster' | 'bartender' | 'scout_master';

export type ReadinessSealKind = 'favored' | 'contested' | 'perilous' | 'blind';

export interface BaseStats {
  hp: number;
  atk: number;
  def: number;
  spd: number;
  range: number;
  critRate: number;
}

export interface RaceData {
  id: RaceId;
  name: string;
  title: string;
  description: string;
  statMod: Partial<BaseStats>;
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
  baseStats: BaseStats;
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
  mapX: number; // % (0~100)
  mapY: number; // % (0~100)
  badgeColor: string;
}

export interface WeaponData {
  id: string;
  name: string;
  style: WeaponStyle;
  isHeirloom: boolean;
  generation: 0 | 1 | 2 | 3; // 0: 일반, 1: 1G, 2: 2G, 3: 3G+
  lineageNote?: string;
  atkBonus: number;
  critBonus: number;
  cleaveBonus: number;
  knockbackBonus: number;
  statusTag?: StatusTag;
  resolvesFireFrostClash?: boolean;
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
  trait: PersonalityTrait;
  facility: FacilitySlot;
  expeditionId: string | null;
  kills: number;
  battles: number;
  grudges: EnemyGrudge[];
  chronicle: ChronicleEntry[];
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

export interface Expedition {
  id: string;
  contract: Contract;
  partyIds: string[];
  phase: 'outbound' | 'arrived' | 'returning';
  turnsRemaining: number;
  totalPhaseTurns: number;
  dispatchedTurn: number;
}

export interface StaffMember {
  roleId: StaffRoleId;
  roleTitle: string;
  name: string | null;
  bonusText: string;
  hireCost: number;
  hired: boolean;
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
