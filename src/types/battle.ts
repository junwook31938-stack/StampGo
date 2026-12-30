import type { ClassId, RaceId, RelationType, StatusTag, TerrainId, WeaponStyle } from './game';

export type UnitAnimState = 'idle' | 'move' | 'windup' | 'strike' | 'recover' | 'dead';

export interface BattleUnit {
  id: string;
  mercenaryId?: string;
  name: string;
  isAlly: boolean;
  raceId?: RaceId;
  classId: ClassId;
  weaponStyle: WeaponStyle;
  weaponColor: number;
  weaponGlowColor?: number;
  isHeirloomWeapon: boolean;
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
  kind: 'crescent' | 'shockwave' | 'projectile' | 'chemi_wipe' | 'reaction_burst';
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
  kind: 'damage' | 'combo' | 'clash' | 'bump';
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
  scaleOverride?: 'skirmish' | 'horde';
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
  remainingHpPct: number;
  allyKillMap: Record<string, number>;
  allyInjuryMap: Record<string, number>;
  relationDeltas: BattleRelationDelta[];
  grudgeEvents: BattleGrudgeEvent[];
  battleHighlights: string[];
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
  isSlowMo: boolean;
  activeCutin: ChemiCutinEvent | null;
  cameraZoom: number;
  finished: boolean;
  result: BattleResult | null;
}
