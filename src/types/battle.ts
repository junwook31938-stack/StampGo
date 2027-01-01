import type {
  ClassId,
  CombatBreakdownEntry,
  CombatTemperament,
  MercenaryPersonality,
  PartyTactic,
  RaceId,
  RelationType,
  StatusTag,
  TerrainId,
  WeaponSkillDef,
  WeaponSkillMotion,
  WeaponStyle,
} from './game';

export type UnitAnimState = 'idle' | 'move' | 'windup' | 'strike' | 'recover' | 'skill' | 'dead';

export interface BattleUnit {
  id: string;
  mercenaryId?: string;
  name: string;
  isAlly: boolean;
  raceId?: RaceId;
  classId: ClassId;
  combatTemperament?: CombatTemperament;
  /** 아군 외형 레시피용 전체 성격 */
  personality?: MercenaryPersonality;
  weaponStyle: WeaponStyle;
  weaponSpriteKey?: string;
  weaponColor: number;
  weaponGlowColor?: number;
  isHeirloomWeapon: boolean;
  weaponSkill?: WeaponSkillDef;
  weaponSkillCooldown: number;
  weaponSkillInterval: number;
  skillPowerMult: number;
  comboEfficiency: number;
  evasion: number;
  lastStandChance: number;
  lastStandUsed: boolean;
  shieldHp: number;
  activeSkillMotion: WeaponSkillMotion | null;
  activeSkillTimer: number;
  activeSkillDuration: number;
  activeSkillTriggered: boolean;
  weaponOrbitAngle: number;
  weaponOrbitRadius: number;
  weaponOffsetX: number;
  weaponOffsetY: number;
  weaponGlowActive: boolean;
  attackTags: StatusTag[];
  statusTag: StatusTag | null;
  statusTimer: number;
  statusSourceId: string | null;
  x: number;
  y: number;
  vx: number;
  vy: number;
  z: number;
  vz: number;
  hp: number;
  maxHp: number;
  atk: number;
  def: number;
  spd: number;
  range: number;
  critRate: number;
  cleaveRadius: number;
  knockbackPower: number;
  attackCooldown: number;
  attackInterval: number;
  radius: number;
  facing: number;
  aimAngle: number;
  state: UnitAnimState;
  stateTimer: number;
  hitFlashTimer: number;
  knockbackTimer: number;
  squashX: number;
  squashY: number;
  weaponSwingAngle: number;
  weaponThrust: number;
  bodyColor: number;
  accentColor: number;
  scale: number;
  isRanged: boolean;
  canLeap: boolean;
  isFlying: boolean;
  isBoss?: boolean;
  enemySpriteId?: string;
  kills: number;
  targetId: string | null;
}

export interface BattleProp {
  id: string;
  kind: 'tree' | 'rock' | 'barricade' | 'torch' | 'pillar';
  x: number;
  y: number;
  radius: number;
  scale: number;
  tint: number;
}

export interface FloorDecal {
  id: string;
  kind: 'corpse' | 'scorch';
  x: number;
  y: number;
  radius: number;
  rotation: number;
  color: number;
  alpha: number;
}

export interface SlashVfx {
  id: string;
  kind:
    | 'crescent'
    | 'shockwave'
    | 'projectile'
    | 'chemi_wipe'
    | 'reaction_burst'
    | 'whirlwind'
    | 'earthshatter'
    | 'cross_slash'
    | 'afterimage'
    | 'fan_arrow'
    | 'flame_storm'
    | 'frost_wave'
    | 'holy_ring';
  x: number;
  y: number;
  targetX?: number;
  targetY?: number;
  angle: number;
  radius: number;
  color: number;
  life: number;
  maxLife: number;
}

export interface FloatingCallout {
  id: string;
  kind: 'damage' | 'combo' | 'clash' | 'bump' | 'skill';
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  isCrit: boolean;
  life: number;
  maxLife: number;
}

export interface ChemiCutinEvent {
  id: string;
  relationType: Exclude<RelationType, 'nemesis'>;
  pairNames: [string, string];
  pairColors: [string, string];
  pairMeta?: Array<{ id?: string; raceId: RaceId; classId: ClassId; name: string }>;
  skillName: string;
  quote: string;
  accentHex: string;
  duration: number;
}

export interface BattleConfig {
  arenaWidth: number;
  arenaHeight: number;
  terrainId: TerrainId;
  enemyCount: number;
  enemyPowerPerUnit: number;
  enemyArchetype: 'goblin' | 'bandit' | 'orc_raider' | 'undead_horde' | 'demon_swarm';
  factionName?: string;
  namedBoss?: string;
  weaponAtkBonusPct?: number;
  chemiGainBonusPct?: number;
  scaleOverride?: 'skirmish' | 'horde' | 'boss';
  partyTactic?: PartyTactic;
}

export interface BattleRelationDelta {
  sourceMercId: string;
  targetMercId: string;
  delta: number;
  reason: string;
}

export interface BattleGrudgeEvent {
  mercId: string;
  factionName: string;
  nemesisName: string;
  intensityDelta: number;
  reason: string;
}

export interface BattleResult {
  victory: boolean;
  elapsedSeconds: number;
  alliesAlive: number;
  alliesTotal: number;
  enemiesKilled: number;
  enemiesTotal: number;
  mvpName: string;
  mvpKills: number;
  chemiCount: number;
  comboCount: number;
  clashCount: number;
  bumpCount: number;
  weaponSkillCount: number;
  remainingHpPct: number;
  allyKillMap: Record<string, number>;
  allyInjuryMap: Record<string, number>;
  relationDeltas: BattleRelationDelta[];
  grudgeEvents: BattleGrudgeEvent[];
  battleHighlights: string[];
  breakdown: CombatBreakdownEntry[];
}

export interface BattleHudSnapshot {
  elapsedSeconds: number;
  alliesAlive: number;
  alliesTotal: number;
  enemiesAlive: number;
  enemiesTotal: number;
  enemiesKilled: number;
  chemiGauge: number;
  comboCount: number;
  clashCount: number;
  weaponSkillCount: number;
  isSlowMo: boolean;
  activeCutin: ChemiCutinEvent | null;
  cameraZoom: number;
  finished: boolean;
  result: BattleResult | null;
}
