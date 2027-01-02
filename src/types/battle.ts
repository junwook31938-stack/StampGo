import type {
  ClassId,
  CombatBreakdownEntry,
  CombatTemperament,
  ContractObjective,
  ForceGroup,
  GridCoord,
  MercenaryPersonality,
  PartyFormationMap,
  PerkId,
  RaceId,
  RelationType,
  StatusTag,
  TerrainId,
  WeaponSkillDef,
  WeaponSkillMotion,
  WeaponStyle,
} from './game';
import type { HuntRule, SpecialId } from '../rules/forces';

export type TacticalTileKind = 'plain' | 'rock' | 'bush' | 'highground' | 'mud' | 'shrine';

export type SkillTargetPattern =
  | 'front_single'
  | 'back_snipe'
  | 'row_pierce'
  | 'col_sweep'
  | 'cross_aoe'
  | 'all_enemies'
  | 'ally_heal'
  | 'ally_row_buff';

export interface ActiveSkillBanner {
  id: string;
  actorName: string;
  skillName: string;
  pattern: SkillTargetPattern;
  patternTag: string;
  isAlly: boolean;
  isReaction?: boolean;
}

export interface TacticalTile {
  col: number;
  row: number;
  kind: TacticalTileKind;
  propSprite?: string;
  elevation: number;
}

export interface TurnQueueItem {
  unitId: string;
  mercId?: string;
  name: string;
  isAlly: boolean;
  classId: ClassId;
  raceId?: RaceId;
  enemySpriteId?: string;
  isBoss?: boolean;
  isObjective?: 'wagon' | 'gate';
  stackCount: number;
  hpPct: number;
  isCurrent: boolean;
}

export type UnitAnimState = 'idle' | 'move' | 'windup' | 'strike' | 'recover' | 'skill' | 'cast' | 'dash' | 'dead';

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
  /** 무기와 특성에서 온 능력 */
  perks: PerkId[];
  /** 특성별 실효 레벨 (개인 학습 레벨 + 무기 보너스, 최대 10) */
  perkLevels: Partial<Record<PerkId, number>>;
  /** 이번 전투에서 쌓인 추가 공격 배율 (달아오르는 피) */
  frenzy: number;
  unyieldingUsed: boolean;
  /** 도적에게 맞아 더는 동료를 치유하지 못하는 적 */
  healSilenced?: boolean;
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
  /** 나는 유닛이 떨어지거나 쉬느라 땅에 있는 남은 시간 */
  groundedTimer: number;
  /** 내려앉지 않고 이어서 공격한 횟수 (하늘에서 쏘는 적) */
  airStrikes: number;
  /** 종류마다 다른 공격 방식 */
  special?: SpecialId;
  specialCooldown: number;
  specialX: number;
  specialY: number;
  /** 한 번 쓰러졌다가 다시 일어난 적 */
  hasRisen?: boolean;
  isBoss?: boolean;
  /** 다른 길드의 용병 */
  guestId?: string;
  hunt?: HuntRule;
  isArmored?: boolean;
  isHealer?: boolean;
  isStrong?: boolean;
  bounty?: number;
  /** 지금 받고 있는 아군 효과 (기수, 전사) */
  auraAtk: number;
  auraSpeed: number;
  auraTaken: number;
  /** 함성의 남은 시간 */
  cryTimer: number;
  retargetTimer: number;
  enemySpriteId?: string;
  /** 특수 목표 오브젝트(상단 마차 / 성문 바리케이드) */
  isObjective?: 'wagon' | 'gate';
  /** 적대 세력 원한 발동 시 공격 보너스(%) */
  grudgeBonusPct?: number;
  /** 발동된 원한 세력명 */
  grudgeFaction?: string;
  /** 타일 클릭 상세 정보 표시용 부대 설명 및 기본 공격 패턴 */
  unitDesc?: string;
  basicPattern?: SkillTargetPattern;
  kills: number;
  targetId: string | null;
  /** 9×5 전술 격자 좌표 */
  gridCol: number;
  gridRow: number;
  /** 턴당 이동력(칸) 및 사거리(칸) */
  moveRange: number;
  attackRangeTiles: number;
  /** HOMM식 분대 스택 수량 (영웅/보스=1, 병사/적군 부대=N) */
  stackCount: number;
  maxStackCount: number;
  /** 스택 1기당 체력 */
  unitHp: number;
  /** CTB 행동 순서 게이지 (0~100+) */
  actionGauge: number;
  /** 이번 라운드 유니콘 오버로드식 패시브 반응(엄호·협공·응급치유) 사용 여부 */
  reactionUsedThisRound: boolean;
  /** 현재 칸 고저차 (0=평지, 1=고지대) */
  elevation: number;
  /** 0.5x/0.75x 저배속에서도 60fps+ 끊김 없이 보간하기 위한 직전 고정 틱 좌표 */
  prevX?: number;
  prevY?: number;
  prevZ?: number;
  prevSwingAngle?: number;
  prevThrust?: number;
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
    | 'holy_ring'
    | 'heal'
    /** 곧 떨어질 공격의 자리와 조준선 */
    | 'warning'
    | 'aim_line';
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
  kind: 'damage' | 'combo' | 'clash' | 'bump' | 'skill' | 'bark';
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
  /** 기준 전력 */
  power: number;
  /** 적 부대에만 적용되는 배율 (총력 출격 양익 승리 약화 등, 아군 병사는 유지) */
  enemyPowerMult?: number;
  enemies: ForceGroup[];
  allies: ForceGroup[];
  factionName?: string;
  namedBoss?: string;
  weaponAtkBonusPct?: number;
  chemiGainBonusPct?: number;
  /** 같은 시드면 전투가 똑같이 흘러간다. 없으면 매번 새로 뽑는다 */
  seed?: number;
  /** 출격 전 9×5 미리보기와 동일한 지형/장애물을 재현하기 위한 보드 시드 */
  boardSeed?: number;
  /** 출격 전 3×5 아군 진영 배치 */
  partyFormation?: PartyFormationMap;
  /** 특수 전투 목표 (미지정 시 annihilate) */
  objective?: ContractObjective;
  /** 호위/방어 유지 시간(초) */
  objectiveDurationSec?: number;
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

/** cleared 적 전멸, objective_complete 호위·방어 달성, objective_failed 호위·방어 실패, retreated 철수, wiped 전멸, timeout 초과 */
export type BattleEndReason =
  | 'cleared'
  | 'objective_complete'
  | 'objective_failed'
  | 'retreated'
  | 'wiped'
  | 'timeout';

export interface BattleResult {
  victory: boolean;
  endReason: BattleEndReason;
  elapsedSeconds: number;
  alliesAlive: number;
  alliesTotal: number;
  /** 먼저 와 있던 병사 */
  soldiersAlive: number;
  soldiersTotal: number;
  /** 함께 싸우고 살아남은 다른 용병 */
  guestsSurvived: string[];
  guestsFallen: string[];
  /** 적으로 만난 다른 용병과 쓰러뜨렸는지 */
  rivals: { id: string; defeated: boolean }[];
  /** 쓰러뜨린 적의 현상금 합 */
  bountyGold: number;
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
  /** 전투에서 쓰러진 용병. 중상은 사망으로 처리한다 */
  fallenMercIds: string[];
  relationDeltas: BattleRelationDelta[];
  grudgeEvents: BattleGrudgeEvent[];
  battleHighlights: string[];
  breakdown: CombatBreakdownEntry[];
}

/** 숨은 적이 나타났을 때 화면 위에 알리는 소식 */
export interface BattleAnnouncement {
  id: string;
  title: string;
  line: string;
}

export interface BattleHudSnapshot {
  elapsedSeconds: number;
  alliesAlive: number;
  alliesTotal: number;
  soldiersAlive: number;
  soldiersTotal: number;
  enemiesAlive: number;
  /** 아직 나타나지 않은 적이 있다 */
  hiddenLeft: boolean;
  announcement: BattleAnnouncement | null;
  enemiesTotal: number;
  enemiesKilled: number;
  chemiGauge: number;
  comboCount: number;
  clashCount: number;
  weaponSkillCount: number;
  isSlowMo: boolean;
  activeCutin: ChemiCutinEvent | null;
  cameraZoom: number;
  /** 호위/방어 특수 목표 실시간 진행 현황 */
  objectiveProgress?: {
    kind: ContractObjective;
    label: string;
    hp: number;
    maxHp: number;
    progressPct: number;
    remainingSec: number;
    completed: boolean;
  } | null;
  /** 현재 라운드 및 턴제 행동 순서 정보 */
  roundNumber: number;
  activeUnitId: string | null;
  activeUnitName: string | null;
  currentActionText: string | null;
  activeSkillBanner: ActiveSkillBanner | null;
  activeTargetCells: GridCoord[];
  /** 보드 밖에서 빈 칸을 기다리는 적/아군 증원 웨이브 수 */
  reserveEnemies: number;
  reserveAllies: number;
  turnOrder: TurnQueueItem[];
  activeMovePath?: GridCoord[];
  finished: boolean;
  result: BattleResult | null;
}
