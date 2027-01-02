import { stanceFor } from '../rules/battleStance';
import { getFatigueTier } from '../rules/fatigue';
import {
  PERK_TUNING,
  frenzyMaxAt,
  perkLevelMapOf,
  perkScaledValue,
  perksOf,
} from '../rules/perks';
import {
  FORCE_TUNING as FT,
  GUEST_PERSONALITY,
  SPECIALS,
  groupName,
  headcount,
  specOf,
} from '../rules/forces';
import {
  ALLY_DEPLOY_MAX_COL,
  BOARD_H,
  BOARD_LEFT,
  BOARD_TOP,
  BOARD_W,
  ENEMY_DEPLOY_MIN_COL,
  FODDER_ENEMY_SPRITES,
  GRID_COLS,
  GRID_ROWS,
  PATTERN_META,
  TACTICAL_TUNING as TT,
  TERRAIN_BOARD_RULES,
  autoPlacePartyOnGrid,
  basicPatternFor,
  cellToWorld,
  clashWorldPos,
  expandPatternCells,
  generateTacticalBoard,
  isBackCol,
  isFrontCol,
  skillPatternFor,
} from '../rules/tacticalGrid';
import {
  GRUDGE_KILL_BARK,
  GRUDGE_OPENING_BARK,
  OBJECTIVE_META,
  OBJECTIVE_TUNING,
  QUIRK_BARKS,
  TEMPERAMENT_BARKS,
  computeGrudgeBonusPct,
} from '../rules/objectives';
import { CLASSES } from '../data/classes';
import { RACES } from '../data/races';
import { getMercenaryTags, lookupReaction } from '../data/reactions';
import { TERRAINS } from '../data/terrains';
import { WEAPONS } from '../data/weapons';
import { createRng } from '../utils/rng';
import { getVeteranBonus } from '../utils/veteranSystem';
import { computeMercenaryStats, findActiveSynergies } from './readinessSeal';
import type {
  ActiveSkillBanner,
  BattleAnnouncement,
  BattleConfig,
  BattleEndReason,
  BattleGrudgeEvent,
  BattleHudSnapshot,
  BattleProp,
  BattleRelationDelta,
  BattleResult,
  BattleUnit,
  ChemiCutinEvent,
  FloatingCallout,
  FloorDecal,
  SkillTargetPattern,
  SlashVfx,
  TacticalTile,
  TurnQueueItem,
} from '../types/battle';
import type {
  ActiveSynergy,
  ClassId,
  CombatBreakdownEntry,
  ContractObjective,
  ForceGroup,
  GridCoord,
  Mercenary,
  PerkId,
  Relationship,
  StatusTag,
  WeaponSkillMotion,
} from '../types/game';
import type { HuntRule } from '../rules/forces';

const RELATION_ACCENT: Record<'lover' | 'best_friend' | 'rival', string> = {
  lover: '#fb7185',
  best_friend: '#38bdf8',
  rival: '#f59e0b',
};

/** 고정 시뮬레이션 틱(초) — 관전·배속·스킵·재시청의 100% 결정론 보장 */
const TICK = 1 / 60;

/** 1개체 스폰 3×3 전투 화력 계수 (잡졸 1방 싹쓸이 + 정예/보스 묵직한 공방) */
const HERO_TURN_ATK_MULT = 2.08;
const UNIT_TURN_ATK_MULT = 1.88;

const BOARD_CENTER_X = BOARD_LEFT + BOARD_W * 0.5;
const BOARD_CENTER_Y = BOARD_TOP + BOARD_H * 0.5;

/** 시드 미지정 예측 실행용 결정론적 시드 카운터 (Math.random 미사용) */
let fallbackSeedSeq = 0x51a7c3d1;
function nextFallbackSeed(): number {
  fallbackSeedSeq = (Math.imul(fallbackSeedSeq, 1664525) + 1013904223) >>> 0;
  return fallbackSeedSeq || 0x9e3779b9;
}

const SUPPORT_MOTIONS = new Set<WeaponSkillMotion>(['holy_ring', 'war_cry']);

const guestHunt = (classId: ClassId): HuntRule =>
  classId === 'rogue'
    ? 'backline'
    : classId === 'barbarian'
    ? 'strong'
    : classId === 'archer'
    ? 'weak'
    : 'near';

type TurnPhase = 'select' | 'telegraph' | 'dash' | 'impact' | 'return';

interface TurnPlan {
  actorId: string;
  targetId: string | null;
  pattern: SkillTargetPattern;
  targetCells: GridCoord[];
  action: 'attack' | 'skill' | 'heal' | 'buff';
  skillName: string;
  actionLabel: string;
  dashTo: { x: number; y: number } | null;
}

/** 한 그룹당 개별 스폰 최대 마릿수 — 초과 인원은 능력치(HP/ATK)로 대체해 웨이브가 지루하게 늘어지지 않게 한다 */
const MAX_INDIVIDUAL_PER_GROUP = 4;

interface PendingReserveSpawn {
  group: ForceGroup;
  isAlly: boolean;
  ambush: boolean;
  statBoostMult: number;
}

interface PendingStaggerHit {
  atElapsed: number;
  attackerId: string;
  targetId: string;
  hitMult: number;
  isSkill: boolean;
  pattern: SkillTargetPattern;
  forcedTag?: StatusTag;
  displacement?: 'push' | 'pull' | 'cluster';
  isLastInBurst: boolean;
}

/**
 * 유니콘 오버로드 × 다키스트 던전 벤치마킹 3×3 싹쓸이 자동 턴제 시뮬레이터 (v6).
 * - 분대 스택(×N) 제거: 모든 유닛은 개별 개체로 스폰, 초과 인원은 웨이브 증원 대기열에서 빈 칸에 즉시 합류
 * - 잡졸(1방 컷) vs 정예/보스(능력치 강화) 대비로 광역 싹쓸이 손맛 극대화
 * - 밀치기(연쇄 충돌/벽 충돌)·당기기(후열 끌어오기)·연쇄 처형 도미노·빈사 마무리 일제 사격
 * - 광역 다중 타격 순차 해소(타-타-타-탕!) + 다키스트 던전식 임팩트 줌인·포커스·비네트·히트스톱
 * - 순수 TypeScript + 시드 RNG 전용 (Math.random 금지, 100% 결정론)
 */
export class BattleSimulator {
  public readonly config: BattleConfig;
  public readonly units: BattleUnit[] = [];
  public readonly props: BattleProp[] = [];
  public readonly tiles: TacticalTile[];
  public readonly gridCols = GRID_COLS;
  public readonly gridRows = GRID_ROWS;
  public readonly vfx: SlashVfx[] = [];
  public readonly callouts: FloatingCallout[] = [];
  public readonly newDecals: FloorDecal[] = [];

  public roundNumber = 1;
  public activeUnitId: string | null = null;
  public activeMovePath: GridCoord[] = [];
  public activeTargetCell: GridCoord | null = null;
  public activeTargetCells: GridCoord[] = [];
  public activeSkillBanner: ActiveSkillBanner | null = null;
  public currentActionText: string | null = null;

  /** 다키스트 던전식 임팩트 카메라 줌인/포커스/비네트/결전 포커스 컷 상태 (렌더러 전용 읽기) */
  public cameraFocusX = BOARD_CENTER_X;
  public cameraFocusY = BOARD_CENTER_Y;
  public targetZoom = 1.0;
  public currentZoom = 1.0;
  public vignetteAlpha = 0;
  public focusActorId: string | null = null;
  public focusTargetIds: string[] = [];
  public focusTimer = 0;

  public elapsedSeconds = 0;
  public hitstopTimer = 0;
  public shakeIntensity = 0;
  public chemiGauge = 25;
  public slowMoTimer = 0;
  public activeCutin: ChemiCutinEvent | null = null;
  public finished = false;
  public result: BattleResult | null = null;

  public comboCount = 0;
  public clashCount = 0;
  public bumpCount = 0;
  public weaponSkillCount = 0;

  private readonly party: Mercenary[];
  private readonly relationships: Relationship[];
  private readonly synergies: ActiveSynergy[];
  private readonly positiveSynergies: ActiveSynergy[];
  private readonly relationDeltaMap = new Map<string, BattleRelationDelta>();
  private readonly breakdownMap = new Map<string, CombatBreakdownEntry>();
  private readonly battleHighlights: string[] = [];
  private readonly calloutThrottle = new Map<string, number>();

  private readonly rng: () => number;
  private idSeq = 1;
  private stepAcc = 0;
  private chemiCount = 0;
  private cutinUntil = 0;
  private announcement: BattleAnnouncement | null = null;
  private announcementUntil = 0;

  private soldiersTotal = 0;
  private enemiesTotal = 0;
  private enemiesKilled = 0;
  private ambush: ForceGroup[] = [];
  private ambushTriggered = false;
  /** 보드 밖에서 빈 칸이 나기를 기다리는 적/아군 개별 증원 대기열 */
  private enemyReserveQueue: PendingReserveSpawn[] = [];
  private allyReserveQueue: PendingReserveSpawn[] = [];

  private objectiveUnit: BattleUnit | null = null;
  private readonly objectiveKind: ContractObjective;
  private escortRoundsDone = 0;

  // 턴제 페이즈 상태 머신
  private turnPhase: TurnPhase = 'select';
  private phaseTimer = 0;
  private phaseDuration = 0.1;
  private currentPlan: TurnPlan | null = null;
  private impactDone = false;
  private impactElapsed = 0;
  private pendingStaggerHits: PendingStaggerHit[] = [];
  private killChainUsedThisTurn = 0;
  private postBurstReactionsDone = false;
  private actionsInRound = 0;
  private turnsUntilSkill = new Map<string, number>();
  private specialTurnCounter = new Map<string, number>();
  private rivalSparkUnits = new Set<string>();
  private steppedOutUnitIds = new Set<string>();
  /** 엄호/협공 돌입 시 순간이동 대신 부드럽게 활주하기 위한 목표 좌표 */
  private stepInTargets = new Map<string, { x: number; y: number }>();
  private openingBarksDone = false;

  /** 0.5x/0.75x 저배속에서도 60fps+ 끊김 없는 보간을 위한 현재 틱 진행률(0..1) */
  public getTickAlpha(): number {
    if (this.finished) return 1;
    return Math.min(1, Math.max(0, this.stepAcc / TICK));
  }

  public get upcomingGroups(): ForceGroup[] {
    return this.ambush;
  }

  public get reserveEnemiesCount(): number {
    return this.enemyReserveQueue.length;
  }

  public get reserveAlliesCount(): number {
    return this.allyReserveQueue.length;
  }

  constructor(party: Mercenary[], relationships: Relationship[], config: BattleConfig) {
    this.party = party;
    this.relationships = relationships;
    this.config = config;
    const combatSeed = config.seed ?? nextFallbackSeed();
    this.rng = createRng(combatSeed);
    this.synergies = findActiveSynergies(party, relationships);
    this.positiveSynergies = this.synergies.filter((s) => s.relation.type !== 'nemesis');
    this.objectiveKind = config.objective ?? 'annihilate';

    const mapSeed = config.boardSeed ?? combatSeed;
    this.tiles = generateTacticalBoard(config.terrainId, this.objectiveKind, mapSeed);

    const occupied = new Set<string>();
    this.spawnObjective(occupied);
    this.spawnAllies(party, occupied);

    // 일반 아군 병사는 폐기 — 이벤트/인연으로 합류한 동맹 게스트 용병(g.guest)만 아군 진영에 배치한다
    for (const g of config.allies) {
      if (g.guest) this.enqueueOrSpawnGroup(g, true, occupied, false);
    }
    // 적군을 개별 개체로 스폰 (초기 최대 7기 보드 배치, 초과분은 웨이브 증원 대기열!)
    for (const g of config.enemies) {
      if (g.hidden) this.ambush.push(g);
      else this.enqueueOrSpawnGroup(g, false, occupied, false);
    }

    this.soldiersTotal =
      this.units.filter((u) => u.isAlly && !u.mercenaryId && !u.guestId && !u.isObjective).length +
      this.allyReserveQueue.filter((r) => !r.group.guest).length;
    this.enemiesTotal =
      this.units.filter((u) => !u.isAlly && u.state !== 'dead').length +
      this.enemyReserveQueue.length +
      this.ambush.reduce((s, g) => s + Math.min(MAX_INDIVIDUAL_PER_GROUP, Math.max(1, g.count)), 0);

    // 초기 속도 기반 행동 게이지 부여
    for (const u of this.units) {
      if (u.isObjective) continue;
      u.actionGauge = Math.min(82, (this.effectiveSpeed(u) / 195) * 44 + this.rng() * 10);
    }
    this.refreshPassiveAuras();
    this.phaseTimer = TT.phaseSelectPauseSec;
  }

  private nextId(prefix: string): string {
    return `${prefix}_${this.idSeq++}`;
  }

  private occupiedSet(): Set<string> {
    const s = new Set<string>();
    for (const u of this.units) {
      if (u.state === 'dead') continue;
      s.add(`${u.gridCol},${u.gridRow}`);
    }
    return s;
  }

  private unitAtCell(col: number, row: number, excludeId?: string): BattleUnit | null {
    for (const u of this.units) {
      if (u.state === 'dead' || u.id === excludeId) continue;
      if (u.gridCol === col && u.gridRow === row) return u;
    }
    return null;
  }

  private findFreeSlot(preferredCols: number[], preferredRows: number[], occupied: Set<string>): GridCoord | null {
    for (const c of preferredCols) {
      for (const r of preferredRows) {
        if (c < 0 || c >= GRID_COLS || r < 0 || r >= GRID_ROWS) continue;
        if (!occupied.has(`${c},${r}`)) return { col: c, row: r };
      }
    }
    return null;
  }

  /** 다키스트 던전식 카메라 줌인 + 결전 포커스 컷 트리거 */
  private punchCameraFocus(
    x: number,
    y: number,
    zoom = 1.24,
    vignette = 0.34,
    actorId?: string,
    targetIds?: string[]
  ): void {
    this.cameraFocusX = BOARD_CENTER_X + (x - BOARD_CENTER_X) * 0.55;
    this.cameraFocusY = BOARD_CENTER_Y + (y - BOARD_CENTER_Y) * 0.45;
    this.targetZoom = Math.max(this.targetZoom, zoom);
    this.vignetteAlpha = Math.max(this.vignetteAlpha, vignette);
    if (actorId) {
      this.focusActorId = actorId;
      if (targetIds && targetIds.length > 0) this.focusTargetIds = [...targetIds];
      this.focusTimer = Math.max(this.focusTimer, 0.3);
    }
  }

  private resetCameraFocus(): void {
    this.cameraFocusX = BOARD_CENTER_X;
    this.cameraFocusY = BOARD_CENTER_Y;
    this.targetZoom = 1.0;
  }

  private spawnObjective(occupied: Set<string>): void {
    if (this.objectiveKind === 'annihilate') return;
    const isWagon = this.objectiveKind === 'escort';
    const col = isWagon ? 0 : 2;
    const row = 1;
    const pos = cellToWorld(col, row);
    const maxHp = Math.max(
      340,
      Math.round(this.config.power * (isWagon ? OBJECTIVE_TUNING.wagonHpMult : OBJECTIVE_TUNING.gateHpMult))
    );
    const unit: BattleUnit = {
      id: this.nextId('obj'),
      name: isWagon ? '상단 보급 마차' : '요새 성문',
      isAlly: true,
      classId: 'warrior',
      weaponStyle: 'sword',
      weaponColor: 0xd97706,
      isHeirloomWeapon: false,
      perks: [],
      perkLevels: {},
      frenzy: 0,
      unyieldingUsed: true,
      weaponSkillCooldown: 999,
      weaponSkillInterval: 999,
      skillPowerMult: 1,
      comboEfficiency: 1,
      evasion: 0,
      lastStandChance: 0,
      lastStandUsed: true,
      shieldHp: 0,
      activeSkillMotion: null,
      activeSkillTimer: 0,
      activeSkillDuration: 0,
      activeSkillTriggered: false,
      weaponOrbitAngle: 0,
      weaponOrbitRadius: 0,
      weaponOffsetX: 0,
      weaponOffsetY: 0,
      weaponGlowActive: false,
      attackTags: [],
      statusTag: null,
      statusTimer: 0,
      statusSourceId: null,
      x: pos.x,
      y: pos.y,
      vx: 0,
      vy: 0,
      z: 0,
      vz: 0,
      hp: maxHp,
      maxHp,
      atk: 0,
      def: isWagon ? 14 : 24,
      spd: 0,
      range: 0,
      critRate: 0,
      cleaveRadius: 0,
      knockbackPower: 0,
      attackCooldown: 999,
      attackInterval: 999,
      radius: 36,
      facing: 1,
      aimAngle: 0,
      state: 'idle',
      stateTimer: 0,
      hitFlashTimer: 0,
      knockbackTimer: 0,
      squashX: 1,
      squashY: 1,
      weaponSwingAngle: 0,
      weaponThrust: 0,
      bodyColor: 0xb45309,
      accentColor: 0xfde68a,
      scale: 1.3,
      isRanged: false,
      canLeap: false,
      isFlying: false,
      groundedTimer: 0,
      airStrikes: 0,
      specialCooldown: 999,
      specialX: 0,
      specialY: 0,
      auraAtk: 1,
      auraSpeed: 1,
      auraTaken: 1,
      cryTimer: 0,
      retargetTimer: 0,
      isObjective: isWagon ? 'wagon' : 'gate',
      unitDesc: isWagon
        ? '5라운드를 버티거나 적을 전멸시킬 때까지 지켜야 하는 상단 보급 마차입니다.'
        : '5라운드 동안 무너지지 않게 사수해야 하는 요새 성문입니다.',
      basicPattern: 'front_single',
      kills: 0,
      targetId: null,
      gridCol: col,
      gridRow: row,
      moveRange: 0,
      attackRangeTiles: 0,
      stackCount: 1,
      maxStackCount: 1,
      unitHp: maxHp,
      actionGauge: 0,
      reactionUsedThisRound: true,
      elevation: 0,
    };
    this.units.push(unit);
    this.objectiveUnit = unit;
    occupied.add(`${col},${row}`);
  }

  private spawnAllies(party: Mercenary[], occupied: Set<string>): void {
    const { terrainId } = this.config;
    const ambientTag = TERRAINS[terrainId].ambientTag ?? null;
    let chemiPct = 0;
    for (const s of this.synergies) chemiPct += s.powerModifierPct;
    const chemiStatMult = Math.max(0.75, 1 + chemiPct / 160);

    const formation = autoPlacePartyOnGrid(party, this.tiles, this.config.partyFormation, occupied);

    for (const merc of party) {
      const race = RACES[merc.raceId];
      const cls = CLASSES[merc.classId];
      const weapon = WEAPONS[merc.weaponId] ?? WEAPONS[cls.defaultWeaponId];
      const stats = computeMercenaryStats(merc, terrainId, this.config.weaponAtkBonusPct ?? 0);
      const vet = getVeteranBonus(merc);
      const vetMult = 1 + vet.statBoostPct / 100;

      const perks = perksOf(merc);
      const perkLevels = perkLevelMapOf(merc);
      const faction = this.config.factionName;
      const grudge = faction ? merc.grudges.find((g) => g.factionName === faction) : undefined;
      const grudgeBonusPct = grudge ? computeGrudgeBonusPct(grudge.intensity) : 0;

      const coord =
        formation[merc.id] ??
        this.findFreeSlot([2, 1, 0], [1, 0, 2], occupied) ?? { col: 1, row: 1 };
      occupied.add(`${coord.col},${coord.row}`);
      const pos = cellToWorld(coord.col, coord.row);

      const maxHp = Math.max(135, Math.round(stats.hp * FT.mercHp * chemiStatMult * vetMult));
      const atk = Math.max(
        15,
        Math.round(stats.atk * chemiStatMult * vetMult * (1 + grudgeBonusPct / 100))
      );
      const spd = Math.round(stats.spd * vetMult);

      const quickCastMult = perks.includes('quick_cast')
        ? perkScaledValue('quick_cast', perkLevels.quick_cast ?? 1)
        : 1;
      const skillInterval = Math.max(2, Math.round(2.5 * quickCastMult * stats.skillCooldownMult));

      this.breakdownMap.set(merc.id, {
        mercId: merc.id,
        name: merc.name,
        raceId: merc.raceId,
        classId: merc.classId,
        damageDealt: 0,
        healingDone: 0,
        damageTaken: 0,
        skillCasts: 0,
        comboTriggers: 0,
        clashTriggers: 0,
        heirloomProcs: 0,
        kills: 0,
      });

      const u: BattleUnit = {
        id: this.nextId('merc'),
        mercenaryId: merc.id,
        name: merc.name,
        isAlly: true,
        raceId: merc.raceId,
        classId: merc.classId,
        combatTemperament: merc.personality.combatTemperament,
        personality: merc.personality,
        weaponStyle: weapon.style,
        weaponSpriteKey: weapon.spriteKey,
        weaponColor: weapon.bladeColor,
        weaponGlowColor: weapon.glowColor,
        isHeirloomWeapon: weapon.isHeirloom,
        perks,
        perkLevels,
        frenzy: 0,
        unyieldingUsed: false,
        weaponSkill: weapon.weaponSkill,
        weaponSkillCooldown: skillInterval,
        weaponSkillInterval: skillInterval,
        skillPowerMult: stats.skillPowerMult,
        comboEfficiency: stats.comboEfficiency,
        evasion: stats.evasion,
        lastStandChance: stats.lastStandChance,
        lastStandUsed: false,
        shieldHp: 0,
        activeSkillMotion: null,
        activeSkillTimer: 0,
        activeSkillDuration: 0,
        activeSkillTriggered: false,
        weaponOrbitAngle: 0,
        weaponOrbitRadius: 24,
        weaponOffsetX: 0,
        weaponOffsetY: 0,
        weaponGlowActive: false,
        attackTags: getMercenaryTags(merc),
        statusTag: ambientTag,
        statusTimer: ambientTag ? 99 : 0,
        statusSourceId: null,
        x: pos.x,
        y: pos.y,
        vx: 0,
        vy: 0,
        z: 0,
        vz: 0,
        hp: maxHp,
        maxHp,
        atk,
        def: stats.def,
        spd,
        range: stats.range,
        critRate: stats.critRate,
        cleaveRadius: cls.cleaveRadius + weapon.cleaveBonus,
        knockbackPower: cls.knockbackPower + weapon.knockbackBonus,
        attackCooldown: 0,
        attackInterval: 1.0,
        radius: 26,
        facing: 1,
        aimAngle: 0,
        state: 'idle',
        stateTimer: 0,
        hitFlashTimer: 0,
        knockbackTimer: 0,
        squashX: 1,
        squashY: 1,
        weaponSwingAngle: 0,
        weaponThrust: 0,
        bodyColor: race.bodyColor,
        accentColor: race.accentColor,
        scale: race.scale * 1.12,
        isRanged: cls.isRanged,
        canLeap: merc.classId === 'rogue' || merc.classId === 'barbarian',
        isFlying: false,
        groundedTimer: 0,
        airStrikes: 0,
        specialCooldown: 0,
        specialX: 0,
        specialY: 0,
        isHealer: merc.classId === 'cleric',
        auraAtk: 1,
        auraSpeed: 1,
        auraTaken: 1,
        cryTimer: 0,
        retargetTimer: 0,
        grudgeBonusPct,
        grudgeFaction: grudge?.factionName,
        unitDesc: `${race.name} ${cls.name} · ${weapon.name} (${weapon.weaponSkill.name})`,
        basicPattern: basicPatternFor(merc.classId, weapon.style, false),
        kills: 0,
        targetId: null,
        gridCol: coord.col,
        gridRow: coord.row,
        moveRange: 0,
        attackRangeTiles: cls.isRanged ? 6 : 1,
        stackCount: 1,
        maxStackCount: 1,
        unitHp: maxHp,
        actionGauge: 0,
        reactionUsedThisRound: false,
        elevation: 0,
      };
      this.units.push(u);
      this.turnsUntilSkill.set(u.id, 1);
    }

    // 수호(guardian) 보호막
    for (const u of this.units) {
      if (!u.isAlly || !u.mercenaryId || !u.perks.includes('guardian')) continue;
      const ratio = perkScaledValue('guardian', u.perkLevels.guardian ?? 1);
      const shield = Math.round(u.maxHp * ratio);
      for (const ally of this.units) {
        if (ally.isAlly && !ally.isObjective) ally.shieldHp += shield;
      }
      this.pushCallout('skill', u.x, u.y - 46, `🛡️ 수호 보호막 +${shield}`, '#93c5fd', false);
    }
  }

  /** 그룹을 개별 개체로 풀어 스폰 (그룹당 최대 5기, 초과 마릿수는 개체 능력치로 대체!) */
  private enqueueOrSpawnGroup(
    group: ForceGroup,
    isAlly: boolean,
    occupied: Set<string>,
    ambush: boolean
  ): void {
    const rawCount = Math.max(1, group.count);
    const spawnCount = Math.min(MAX_INDIVIDUAL_PER_GROUP, rawCount);
    const excess = Math.max(0, rawCount - spawnCount);
    const statBoostMult = 1 + excess * 0.14;

    for (let i = 0; i < spawnCount; i++) {
      const enemyBoardCount = this.units.filter((u) => !u.isAlly && u.state !== 'dead').length;
      const singleGroup: ForceGroup = { ...group, count: 1 };
      const spec = specOf(singleGroup, isAlly ? 'ally' : 'enemy');
      const isBoss = Boolean(spec?.boss);

      // 적은 보드 상한(7기)을 넘으면 웨이브 증원 대기열에 대기 (단, 보스는 우선 등장)
      if (!isAlly && !isBoss && enemyBoardCount >= TT.maxEnemyBoardUnits) {
        this.enemyReserveQueue.push({ group: singleGroup, isAlly: false, ambush, statBoostMult });
        continue;
      }

      const spawned = this.spawnIndividualUnit(singleGroup, isAlly, occupied, ambush, i, statBoostMult);
      if (!spawned) {
        if (isAlly) this.allyReserveQueue.push({ group: singleGroup, isAlly: true, ambush, statBoostMult });
        else this.enemyReserveQueue.push({ group: singleGroup, isAlly: false, ambush, statBoostMult });
      }
    }
  }

  /** 1개체 스탠디 생성 (×N 스택 없음 — 오크 2기면 2칸에 2마리가 각각 등장, 초과 규모는 능력치로 대체!) */
  private spawnIndividualUnit(
    group: ForceGroup,
    isAlly: boolean,
    occupied: Set<string>,
    ambush: boolean,
    ordinal: number,
    statBoostMult = 1
  ): BattleUnit | null {
    const { terrainId, power } = this.config;
    const ambientTag = TERRAINS[terrainId].ambientTag ?? null;
    const guest = group.guest;
    const spec = specOf(group, isAlly ? 'ally' : 'enemy');
    if (!guest && !spec) return null;

    const cls = guest ? CLASSES[guest.classId] : undefined;
    const weapon = guest ? WEAPONS[guest.weaponId] : undefined;
    const race = guest ? RACES[guest.raceId] : undefined;
    const isRanged = cls ? cls.isRanged : spec!.range > 100;
    const isFlying = Boolean(spec?.flying);
    const isBoss = Boolean(spec?.boss);
    const isFodder = !isAlly && !guest && !isBoss && FODDER_ENEMY_SPRITES.has(spec!.sprite);
    const sidePower = isAlly ? power : power * (this.config.enemyPowerMult ?? 1);

    const prefCols = isAlly
      ? isRanged
        ? [0, 1, 2]
        : [2, 1, 0]
      : isBoss
      ? [4, 3, 5]
      : isRanged || spec?.healer
      ? [5, 4, 3]
      : [3, 4, 5];
    const rowOrders = [
      [1, 0, 2],
      [0, 2, 1],
      [2, 1, 0],
    ];
    const prefRows = isBoss ? [1, 0, 2] : rowOrders[ordinal % rowOrders.length];
    const coord = this.findFreeSlot(prefCols, prefRows, occupied);
    if (!coord) return null;

    occupied.add(`${coord.col},${coord.row}`);
    const pos = cellToWorld(coord.col, coord.row);

    // 잡졸(1방 컷 쾌감) vs 정예/보스(능력치 스케일링) 대비!
    const enemyHpFactor = isFodder ? 0.56 : isBoss ? 1.15 : 0.92;
    const enemyAtkFactor = isFodder ? 1.12 : isBoss ? 1.48 : 1.32;

    const maxHp = Math.max(
      26,
      Math.round(
        sidePower *
          statBoostMult *
          (guest
            ? isAlly
              ? FT.guestHp * 2.3
              : FT.rivalHp * 1.05
            : isAlly
            ? FT.soldierHp * 2.5 * spec!.hp
            : FT.enemyHp * enemyHpFactor * spec!.hp)
      )
    );
    const atk = Math.max(
      7,
      Math.round(
        sidePower *
          (1 + (statBoostMult - 1) * 0.7) *
          (guest
            ? isAlly
              ? FT.guestAtk * 1.45
              : FT.rivalAtk * 1.65
            : isAlly
            ? FT.soldierAtk * 1.35 * spec!.atk
            : FT.enemyAtk * enemyAtkFactor * spec!.atk)
      )
    );

    const spd = cls ? cls.baseStats.spd : spec!.spd;
    const classId = guest?.classId ?? spec!.classId;
    const wStyle = weapon?.style ?? spec!.weapon;
    const baseName = groupName(group, isAlly ? 'ally' : 'enemy');

    const u: BattleUnit = {
      id: this.nextId(isAlly ? 'ally' : 'enemy'),
      name: baseName,
      isAlly,
      guestId: guest?.id,
      raceId: guest?.raceId,
      personality: guest ? GUEST_PERSONALITY : undefined,
      classId,
      weaponStyle: wStyle,
      weaponSpriteKey: weapon?.spriteKey,
      weaponColor: weapon?.bladeColor ?? (isAlly ? 0x94a3b8 : 0x78716c),
      weaponGlowColor: weapon?.glowColor,
      isHeirloomWeapon: Boolean(weapon?.isHeirloom),
      perks: [],
      perkLevels: {},
      frenzy: 0,
      unyieldingUsed: false,
      weaponSkill: weapon?.weaponSkill,
      weaponSkillCooldown: 3,
      weaponSkillInterval: 3,
      skillPowerMult: 1,
      comboEfficiency: 1,
      evasion: classId === 'rogue' ? 0.1 : 0.04,
      lastStandChance: 0,
      lastStandUsed: false,
      shieldHp: 0,
      activeSkillMotion: null,
      activeSkillTimer: 0,
      activeSkillDuration: 0,
      activeSkillTriggered: false,
      weaponOrbitAngle: 0,
      weaponOrbitRadius: 22,
      weaponOffsetX: 0,
      weaponOffsetY: 0,
      weaponGlowActive: false,
      attackTags: weapon?.statusTag ? [weapon.statusTag] : [],
      statusTag: ambientTag,
      statusTimer: ambientTag ? 99 : 0,
      statusSourceId: null,
      x: pos.x,
      y: pos.y,
      vx: 0,
      vy: 0,
      z: isFlying ? 34 : 0,
      vz: 0,
      hp: maxHp,
      maxHp,
      atk,
      def: spec?.armored ? 22 : isBoss ? 18 : isFodder ? 4 : 10,
      spd,
      range: cls ? cls.baseStats.range : spec!.range,
      critRate: guest ? 0.13 : isBoss ? 0.15 : 0.07,
      cleaveRadius: spec?.cleave ?? 0,
      knockbackPower: isBoss ? 48 : spec?.special === 'charge' ? 36 : 12,
      attackCooldown: 0,
      attackInterval: spec?.interval ?? 1.0,
      radius: isBoss ? 32 : 24,
      facing: isAlly ? 1 : -1,
      aimAngle: isAlly ? 0 : Math.PI,
      state: 'idle',
      stateTimer: 0,
      hitFlashTimer: 0,
      knockbackTimer: 0,
      squashX: 1,
      squashY: 1,
      weaponSwingAngle: 0,
      weaponThrust: 0,
      bodyColor: race?.bodyColor ?? (isAlly ? 0x3b82f6 : 0xef4444),
      accentColor: race?.accentColor ?? (isAlly ? 0xfbbf24 : 0xfca5a5),
      scale: race ? race.scale * 1.1 : Math.min(1.45, spec!.size * 1.04),
      isRanged,
      canLeap: classId === 'rogue' || classId === 'barbarian',
      isFlying,
      groundedTimer: 0,
      airStrikes: 0,
      special: spec?.special,
      specialCooldown: 2,
      specialX: 0,
      specialY: 0,
      isBoss,
      hunt: guest ? guestHunt(guest.classId) : spec!.hunt,
      isArmored: spec?.armored,
      isHealer: spec?.healer || guest?.classId === 'cleric',
      isStrong: spec?.strong,
      bounty: group.bounty,
      auraAtk: 1,
      auraSpeed: 1,
      auraTaken: 1,
      cryTimer: 0,
      retargetTimer: 0,
      enemySpriteId: guest ? undefined : spec!.sprite,
      unitDesc: guest ? `${guest.epithet} · ${weapon?.name ?? ''}` : spec!.desc,
      basicPattern: basicPatternFor(classId, wStyle, isFlying),
      kills: 0,
      targetId: null,
      gridCol: coord.col,
      gridRow: coord.row,
      moveRange: 0,
      attackRangeTiles: isRanged ? 6 : 1,
      stackCount: 1,
      maxStackCount: 1,
      unitHp: maxHp,
      actionGauge: ambush ? 55 : 20,
      reactionUsedThisRound: false,
      elevation: 0,
    };
    this.units.push(u);
    if (weapon?.weaponSkill) this.turnsUntilSkill.set(u.id, 2);
    if (spec?.special) this.specialTurnCounter.set(u.id, 2);
    return u;
  }

  /** 빈 칸이 생기면 대기열에서 증원 유닛을 3×3 전장에 즉시 투입 (연속 싹쓸이 웨이브!) */
  private deployWaitingReserves(): void {
    const occupied = this.occupiedSet();

    // 적 증원 투입 (보드에 빈 자리가 있고 대기 적이 있을 때 최대 2~3기 합류)
    let enemyBoardAlive = this.units.filter((u) => !u.isAlly && u.state !== 'dead').length;
    let spawnedEnemies = 0;
    while (
      this.enemyReserveQueue.length > 0 &&
      enemyBoardAlive < TT.maxEnemyBoardUnits &&
      spawnedEnemies < 3
    ) {
      const next = this.enemyReserveQueue[0];
      const u = this.spawnIndividualUnit(next.group, false, occupied, true, spawnedEnemies, next.statBoostMult);
      if (!u) break;
      this.enemyReserveQueue.shift();
      enemyBoardAlive++;
      spawnedEnemies++;
      u.squashX = 1.24;
      u.squashY = 0.78;
      this.vfx.push({
        id: this.nextId('vfx'),
        kind: 'shockwave',
        x: u.x,
        y: u.y,
        angle: 0,
        radius: 56,
        color: 0xf43f5e,
        life: 0,
        maxLife: 0.32,
      });
    }
    if (spawnedEnemies > 0) {
      this.pushThrottledCallout(
        'wave_enemy',
        1.1,
        'skill',
        BOARD_LEFT + BOARD_W * 0.74,
        BOARD_TOP + 22,
        `⚠️ 적 증원 ${spawnedEnemies}기 합류!`,
        '#fda4af',
        false
      );
    }

    // 아군 대기 병사 투입
    let spawnedAllies = 0;
    while (this.allyReserveQueue.length > 0 && spawnedAllies < 2) {
      const next = this.allyReserveQueue[0];
      const u = this.spawnIndividualUnit(next.group, true, occupied, false, spawnedAllies, next.statBoostMult);
      if (!u) break;
      this.allyReserveQueue.shift();
      spawnedAllies++;
      u.squashX = 1.22;
      u.squashY = 0.8;
    }
  }

  private pushCallout(
    kind: FloatingCallout['kind'],
    x: number,
    y: number,
    text: string,
    color: string,
    isCrit: boolean
  ): void {
    if (this.callouts.length >= 64 && kind === 'damage') return;
    this.callouts.push({
      id: this.nextId('call'),
      kind,
      x,
      y,
      vy: -32,
      text,
      color,
      isCrit,
      life: 0,
      maxLife: kind === 'bark' ? 1.7 : isCrit || kind === 'skill' ? 1.22 : 0.92,
    });
  }

  private pushThrottledCallout(
    key: string,
    minInterval: number,
    kind: FloatingCallout['kind'],
    x: number,
    y: number,
    text: string,
    color: string,
    isCrit: boolean
  ): void {
    const prev = this.calloutThrottle.get(key) ?? -999;
    if (this.elapsedSeconds - prev < minInterval) return;
    this.calloutThrottle.set(key, this.elapsedSeconds);
    this.pushCallout(kind, x, y, text, color, isCrit);
  }

  private recordRelationDelta(aMercId: string, bMercId: string, delta: number, reason: string): void {
    if (aMercId === bMercId) return;
    const [k1, k2] = aMercId < bMercId ? [aMercId, bMercId] : [bMercId, aMercId];
    const key = `${k1}__${k2}`;
    const existing = this.relationDeltaMap.get(key);
    if (existing) {
      existing.delta += delta;
      existing.reason = reason;
    } else {
      this.relationDeltaMap.set(key, { sourceMercId: k1, targetMercId: k2, delta, reason });
    }
  }

  private findRelationship(aMercId?: string, bMercId?: string): Relationship | undefined {
    if (!aMercId || !bMercId || aMercId === bMercId) return undefined;
    return this.relationships.find(
      (r) =>
        (r.sourceId === aMercId && r.targetId === bMercId) ||
        (r.sourceId === bMercId && r.targetId === aMercId)
    );
  }

  private canHarmonizeThermal(aMercId?: string, bMercId?: string): boolean {
    if (!aMercId || !bMercId) return false;
    const mA = this.party.find((m) => m.id === aMercId);
    const mB = this.party.find((m) => m.id === bMercId);
    if (mA && WEAPONS[mA.weaponId]?.resolvesFireFrostClash) return true;
    if (mB && WEAPONS[mB.weaponId]?.resolvesFireFrostClash) return true;
    const rel = this.findRelationship(aMercId, bMercId);
    return rel?.type === 'lover' || rel?.type === 'best_friend';
  }

  /** 고정 틱 누적 방식으로 0.5x/0.75x/1x/2x/3x 관전과 스킵의 완전 결정론 유지 */
  public step(rawDt = TICK): void {
    if (this.finished) return;
    const dt = Math.min(Math.max(0, rawDt), 0.25);
    this.stepAcc += dt;
    while (this.stepAcc >= TICK && !this.finished) {
      this.stepAcc -= TICK;
      this.tick(TICK);
    }
  }

  public runInstantSimulation(): BattleResult {
    let guard = 0;
    while (!this.finished && guard < 28000) {
      this.tick(TICK);
      guard++;
    }
    if (!this.finished) {
      this.finish(
        this.objectiveKind === 'defend_gate',
        this.objectiveKind === 'defend_gate' ? 'objective_complete' : 'timeout'
      );
    }
    this.hitstopTimer = 0;
    return this.result!;
  }

  private tick(dt: number): void {
    // 고정 틱 시작 전 모든 유닛의 직전 렌더 좌표 스냅샷 (0.5x/0.75x 60fps+ 보간용)
    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[i];
      u.prevX = u.x;
      u.prevY = u.y;
      u.prevZ = u.z;
      u.prevSwingAngle = u.weaponSwingAngle;
      u.prevThrust = u.weaponThrust;
    }

    this.elapsedSeconds += dt;
    this.updateVisualTimers(dt);

    if (!this.openingBarksDone && this.elapsedSeconds >= 0.18) {
      this.openingBarksDone = true;
      this.emitOpeningBarks();
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      return;
    }
    if (this.elapsedSeconds < this.cutinUntil) {
      return;
    } else if (this.activeCutin) {
      this.activeCutin = null;
    }

    if (this.announcement && this.elapsedSeconds > this.announcementUntil) {
      this.announcement = null;
    }

    if (this.turnPhase === 'select') {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) this.selectNextTurn();
    } else if (this.turnPhase === 'telegraph') {
      this.tickTelegraphPhase(dt);
    } else if (this.turnPhase === 'dash') {
      this.tickDashPhase(dt);
    } else if (this.turnPhase === 'impact') {
      this.tickImpactPhase(dt);
    } else if (this.turnPhase === 'return') {
      this.tickReturnPhase(dt);
    }
  }

  private updateVisualTimers(dt: number): void {
    this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 26);
    if (this.slowMoTimer > 0) this.slowMoTimer = Math.max(0, this.slowMoTimer - dt);
    this.currentZoom += (this.targetZoom - this.currentZoom) * Math.min(1, dt * 8.5);
    this.vignetteAlpha = Math.max(0, this.vignetteAlpha - dt * 0.95);
    if (this.focusTimer > 0) {
      this.focusTimer = Math.max(0, this.focusTimer - dt);
      if (this.focusTimer <= 0) {
        this.focusActorId = null;
        this.focusTargetIds = [];
      }
    }

    // 엄호/협공 돌입 유닛을 순간이동 대신 부드럽게 활주 보간
    for (const [id, dest] of this.stepInTargets) {
      const u = this.units.find((x) => x.id === id);
      if (!u || u.state === 'dead') {
        this.stepInTargets.delete(id);
        continue;
      }
      const k = Math.min(1, dt * 22);
      u.x += (dest.x - u.x) * k;
      u.y += (dest.y - u.y) * k;
      if (Math.hypot(dest.x - u.x, dest.y - u.y) < 1.5) {
        u.x = dest.x;
        u.y = dest.y;
        this.stepInTargets.delete(id);
      }
    }

    for (const u of this.units) {
      if (u.hitFlashTimer > 0) u.hitFlashTimer = Math.max(0, u.hitFlashTimer - dt);
      if (u.knockbackTimer > 0) u.knockbackTimer = Math.max(0, u.knockbackTimer - dt);
      if (u.cryTimer > 0) u.cryTimer = Math.max(0, u.cryTimer - dt);
      if (u.groundedTimer > 0) u.groundedTimer = Math.max(0, u.groundedTimer - dt);
      u.squashX += (1 - u.squashX) * Math.min(1, dt * 11);
      u.squashY += (1 - u.squashY) * Math.min(1, dt * 11);
      if (u.state !== 'strike' && u.state !== 'skill') {
        u.weaponSwingAngle *= Math.max(0, 1 - dt * 13);
        u.weaponThrust *= Math.max(0, 1 - dt * 13);
        u.weaponGlowActive = false;
      }
    }

    for (let i = this.vfx.length - 1; i >= 0; i--) {
      this.vfx[i].life += dt;
      if (this.vfx[i].life >= this.vfx[i].maxLife) this.vfx.splice(i, 1);
    }
    for (let i = this.callouts.length - 1; i >= 0; i--) {
      const c = this.callouts[i];
      c.life += dt;
      c.y += c.vy * dt;
      c.vy *= 0.94;
      if (c.life >= c.maxLife) this.callouts.splice(i, 1);
    }
  }

  private emitOpeningBarks(): void {
    let emitted = 0;
    for (const u of this.units) {
      if (u.state === 'dead') continue;
      if (!u.isAlly && u.guestId) {
        this.pushCallout('bark', u.x, u.y - 48, `⚔️ ${u.name}: "지난번 승부, 오늘 끝장내지!"`, '#fda4af', true);
        continue;
      }
      if (!u.isAlly || !u.mercenaryId) continue;
      if (u.grudgeFaction && u.grudgeBonusPct && u.grudgeBonusPct > 0) {
        this.pushCallout('bark', u.x, u.y - 50, GRUDGE_OPENING_BARK(u.grudgeFaction), '#fda4af', false);
        emitted++;
        continue;
      }
      if (emitted < 2 && u.personality) {
        const quirk = u.personality.quirks.find((q) => QUIRK_BARKS[q]);
        const line = quirk ? QUIRK_BARKS[quirk] : TEMPERAMENT_BARKS[u.personality.combatTemperament];
        if (line) {
          this.pushCallout('bark', u.x, u.y - 44, line, '#fef3c7', false);
          emitted++;
        }
      }
    }
  }

  private refreshPassiveAuras(): void {
    for (const u of this.units) {
      u.auraAtk = 1;
      u.auraSpeed = 1;
      u.auraTaken = 1;
    }
    for (const u of this.units) {
      if (u.state === 'dead' || u.isObjective) continue;
      if (u.classId === 'bannerman') {
        for (const a of this.units) {
          if (a.state === 'dead' || a.isAlly !== u.isAlly || a.isObjective) continue;
          const sameRow = a.gridRow === u.gridRow;
          const adj = Math.abs(a.gridCol - u.gridCol) <= 1 && Math.abs(a.gridRow - u.gridRow) <= 1;
          if (sameRow || adj) {
            a.auraAtk = Math.max(a.auraAtk, TT.bannerAuraAtkMult);
            a.auraSpeed = Math.max(a.auraSpeed, TT.bannerAuraSpdMult);
          }
        }
      }
      if (u.classId === 'warrior' && u.isAlly && isFrontCol(u.gridCol, true)) {
        for (const a of this.units) {
          if (a.state === 'dead' || !a.isAlly || a.id === u.id || a.isObjective) continue;
          if (a.gridRow === u.gridRow) a.auraTaken = Math.min(a.auraTaken, 0.88);
        }
      }
    }
  }

  private effectiveSpeed(u: BattleUnit): number {
    const rule = TERRAIN_BOARD_RULES[this.config.terrainId];
    let mult = u.auraSpeed;
    if (u.isFlying && u.groundedTimer <= 0) mult *= rule.flyingSpdMult;
    if (isFrontCol(u.gridCol, u.isAlly) && !u.personality?.quirks.includes('swamp_immune')) {
      mult *= rule.frontlineSpdMult;
    }
    if (this.config.terrainId === 'night' && u.personality?.quirks.includes('nocturnal')) {
      mult *= 1.15;
    }
    return Math.max(30, u.spd * mult);
  }

  private actingUnits(): BattleUnit[] {
    return this.units.filter((u) => u.state !== 'dead' && !u.isObjective);
  }

  private pickTargetForPattern(actor: BattleUnit, pattern: SkillTargetPattern, foes: BattleUnit[]): BattleUnit | null {
    if (foes.length === 0) return null;
    const targetIsAlly = !actor.isAlly;

    if (actor.grudgeBonusPct && actor.grudgeBonusPct > 0) {
      const bossOrRival = foes.find((f) => f.isBoss || Boolean(f.guestId));
      if (bossOrRival && (pattern !== 'front_single' || this.isInFrontMostOccupiedCol(bossOrRival, foes))) {
        return bossOrRival;
      }
    }

    if (pattern === 'front_single' || pattern === 'col_sweep') {
      const frontFoes = this.frontMostColumnUnits(foes, targetIsAlly);
      const pool = frontFoes.length > 0 ? frontFoes : foes;
      return [...pool].sort((a, b) => this.scoreAnchor(actor, b) - this.scoreAnchor(actor, a))[0];
    }

    if (pattern === 'row_pierce') {
      const frontFoes = this.frontMostColumnUnits(foes, targetIsAlly);
      const pool = frontFoes.length > 0 ? frontFoes : foes;
      return [...pool].sort((a, b) => {
        const cntA = foes.filter((f) => f.gridRow === a.gridRow).length;
        const cntB = foes.filter((f) => f.gridRow === b.gridRow).length;
        if (cntB !== cntA) return cntB - cntA;
        return this.scoreAnchor(actor, b) - this.scoreAnchor(actor, a);
      })[0];
    }

    if (pattern === 'back_snipe') {
      return [...foes].sort((a, b) => {
        const depthA = targetIsAlly ? ALLY_DEPLOY_MAX_COL - a.gridCol : a.gridCol - ENEMY_DEPLOY_MIN_COL;
        const depthB = targetIsAlly ? ALLY_DEPLOY_MAX_COL - b.gridCol : b.gridCol - ENEMY_DEPLOY_MIN_COL;
        const sA =
          depthA * 38 +
          (a.isHealer ? 70 : 0) +
          (a.isRanged ? 45 : 0) +
          (a.isFlying && actor.classId === 'archer' ? 65 : 0) +
          (1 - a.hp / a.maxHp) * 30;
        const sB =
          depthB * 38 +
          (b.isHealer ? 70 : 0) +
          (b.isRanged ? 45 : 0) +
          (b.isFlying && actor.classId === 'archer' ? 65 : 0) +
          (1 - b.hp / b.maxHp) * 30;
        return sB - sA;
      })[0];
    }

    if (pattern === 'cross_aoe') {
      return [...foes].sort((a, b) => {
        const hitsA = expandPatternCells('cross_aoe', targetIsAlly, { col: a.gridCol, row: a.gridRow })
          .filter((c) => foes.some((f) => f.gridCol === c.col && f.gridRow === c.row)).length;
        const hitsB = expandPatternCells('cross_aoe', targetIsAlly, { col: b.gridCol, row: b.gridRow })
          .filter((c) => foes.some((f) => f.gridCol === c.col && f.gridRow === c.row)).length;
        if (hitsB !== hitsA) return hitsB - hitsA;
        return this.scoreAnchor(actor, b) - this.scoreAnchor(actor, a);
      })[0];
    }

    return foes[0];
  }

  private frontMostColumnUnits(foes: BattleUnit[], targetIsAlly: boolean): BattleUnit[] {
    if (foes.length === 0) return [];
    const targetCol = targetIsAlly
      ? Math.max(...foes.map((f) => f.gridCol))
      : Math.min(...foes.map((f) => f.gridCol));
    return foes.filter((f) => f.gridCol === targetCol);
  }

  private isInFrontMostOccupiedCol(u: BattleUnit, foes: BattleUnit[]): boolean {
    return this.frontMostColumnUnits(foes, u.isAlly).some((f) => f.id === u.id);
  }

  private scoreAnchor(actor: BattleUnit, target: BattleUnit): number {
    let s = 100;
    if (target.gridRow === actor.gridRow) s += 26;
    const hpPct = target.hp / Math.max(1, target.maxHp);
    if (actor.isAlly) {
      const stance = stanceFor(actor.classId, actor.personality);
      if (stance === 'finisher') s += (1 - hpPct) * 60;
      if (stance === 'hunt_strong') s += target.isBoss ? 85 : target.isStrong ? 50 : 0;
      if (actor.classId === 'archer' && target.isFlying) s += 70;
      if (actor.grudgeBonusPct && (target.isBoss || target.guestId)) s += 65;
    } else {
      if (target.isObjective) s += this.objectiveKind === 'defend_gate' ? 50 : 42;
      if (actor.hunt === 'weak') s += (1 - hpPct) * 55;
      if (actor.hunt === 'strong') s += (target.mercenaryId ? 35 : 0) + target.maxHp * 0.05;
    }
    return s;
  }

  private selectNextTurn(): void {
    this.deployWaitingReserves();
    if (this.checkEndConditions()) return;
    this.refreshPassiveAuras();

    const alive = this.actingUnits();
    if (alive.length === 0) {
      this.checkEndConditions();
      return;
    }

    let minT = Infinity;
    for (const u of alive) {
      const t = Math.max(0, TT.gaugeThreshold - u.actionGauge) / this.effectiveSpeed(u);
      if (t < minT) minT = t;
    }
    if (minT > 0 && Number.isFinite(minT)) {
      for (const u of alive) u.actionGauge += this.effectiveSpeed(u) * minT;
    }

    alive.sort((a, b) => {
      const dg = b.actionGauge - a.actionGauge;
      if (Math.abs(dg) > 0.001) return dg;
      const ds = this.effectiveSpeed(b) - this.effectiveSpeed(a);
      if (Math.abs(ds) > 0.001) return ds;
      if (a.isAlly !== b.isAlly) return a.isAlly ? -1 : 1;
      return a.id.localeCompare(b.id);
    });

    const actor = alive[0];
    actor.actionGauge = Math.max(0, actor.actionGauge - TT.gaugeThreshold);
    this.activeUnitId = actor.id;
    this.steppedOutUnitIds.clear();
    this.stepInTargets.clear();
    this.pendingStaggerHits = [];
    this.killChainUsedThisTurn = 0;
    this.postBurstReactionsDone = false;

    const plan = this.buildTurnPlan(actor);
    this.currentPlan = plan;
    this.activeTargetCells = plan.targetCells;
    this.activeTargetCell = plan.targetCells[0] ?? null;
    this.activeMovePath = [];
    this.currentActionText = plan.actionLabel;
    this.activeSkillBanner = {
      id: this.nextId('ban'),
      actorName: actor.name,
      skillName: plan.skillName,
      pattern: plan.pattern,
      patternTag: PATTERN_META[plan.pattern].shortTag,
      isAlly: actor.isAlly,
    };

    // 스킬 발동 시 예고 단계부터 살짝 줌인 프리뷰
    if (plan.action === 'skill') {
      const tgt = plan.targetId ? this.units.find((u) => u.id === plan.targetId) : actor;
      this.punchCameraFocus(
        (actor.x + (tgt?.x ?? actor.x)) * 0.5,
        (actor.y + (tgt?.y ?? actor.y)) * 0.5,
        1.12,
        0.22
      );
    }

    this.turnPhase = 'telegraph';
    this.phaseDuration = TT.phaseTelegraphSec;
    this.phaseTimer = TT.phaseTelegraphSec;
    this.impactDone = false;
    actor.squashX = 0.92;
    actor.squashY = 1.12;
  }

  private buildTurnPlan(actor: BattleUnit): TurnPlan {
    const foes = this.units.filter((u) => u.state !== 'dead' && u.isAlly !== actor.isAlly);
    const friends = this.units.filter((u) => u.state !== 'dead' && u.isAlly === actor.isAlly);
    const skillTurns = this.turnsUntilSkill.get(actor.id);
    const skillReady = Boolean(actor.weaponSkill && skillTurns !== undefined && skillTurns <= 0);
    const isSupportSkill = Boolean(actor.weaponSkill && SUPPORT_MOTIONS.has(actor.weaponSkill.motion));

    if (skillReady && isSupportSkill && actor.weaponSkill) {
      const pat = skillPatternFor(actor.weaponSkill.motion);
      return {
        actorId: actor.id,
        targetId: actor.id,
        pattern: pat,
        targetCells: friends.map((f) => ({ col: f.gridCol, row: f.gridRow })),
        action: 'buff',
        skillName: actor.weaponSkill.name,
        actionLabel: `🚩 ${actor.name} · [${actor.weaponSkill.name}] (${PATTERN_META[pat].shortTag})`,
        dashTo: null,
      };
    }

    if (actor.isHealer && !actor.healSilenced) {
      const injured = friends
        .filter((f) => f.hp < f.maxHp * 0.9)
        .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp);
      if (injured.length > 0) {
        const patient = injured[0];
        return {
          actorId: actor.id,
          targetId: patient.id,
          pattern: 'ally_heal',
          targetCells: [{ col: patient.gridCol, row: patient.gridRow }],
          action: 'heal',
          skillName: actor.isAlly ? '치유의 기도' : '주술 치유',
          actionLabel: `✨ ${actor.name} → ${patient.name} 치유`,
          dashTo: null,
        };
      }
    }

    if (actor.classId === 'bannerman' && friends.length >= 2 && this.rng() < 0.45) {
      const rowFriends = friends.filter((f) => Math.abs(f.gridRow - actor.gridRow) <= 1);
      return {
        actorId: actor.id,
        targetId: actor.id,
        pattern: 'ally_row_buff',
        targetCells: rowFriends.map((f) => ({ col: f.gridCol, row: f.gridRow })),
        action: 'buff',
        skillName: '선봉 깃발 고무',
        actionLabel: `🚩 ${actor.name} · [선봉 깃발 고무]`,
        dashTo: null,
      };
    }

    let pattern = basicPatternFor(actor.classId, actor.weaponStyle, actor.isFlying);
    let action: TurnPlan['action'] = 'attack';
    let skillName = PATTERN_META[pattern].label;

    if (skillReady && actor.weaponSkill && !isSupportSkill) {
      pattern = skillPatternFor(actor.weaponSkill.motion);
      action = 'skill';
      skillName = actor.weaponSkill.name;
    } else if (!actor.isAlly && actor.special) {
      const rem = (this.specialTurnCounter.get(actor.id) ?? 2) - 1;
      if (rem <= 0 && SPECIALS[actor.special]?.call) {
        action = 'skill';
        skillName = SPECIALS[actor.special].call;
        if (actor.special === 'slam') pattern = 'col_sweep';
        else if (actor.special === 'fireball') pattern = 'cross_aoe';
        else if (actor.special === 'charge') pattern = 'row_pierce';
        else if (actor.special === 'aim' || actor.special === 'pounce' || actor.special === 'vanish') pattern = 'back_snipe';
      }
    }

    const anchor = this.pickTargetForPattern(actor, pattern, foes);
    if (!anchor) {
      return {
        actorId: actor.id,
        targetId: null,
        pattern: 'front_single',
        targetCells: [],
        action: 'attack',
        skillName: '대기',
        actionLabel: `🛡️ ${actor.name} — 경계 태세`,
        dashTo: null,
      };
    }

    const targetCells = expandPatternCells(pattern, !actor.isAlly, {
      col: anchor.gridCol,
      row: anchor.gridRow,
    });
    const isMeleeDash = !actor.isRanged || actor.classId === 'rogue' || actor.isFlying;
    const dashTo = isMeleeDash
      ? clashWorldPos(actor.isAlly, anchor.gridRow, pattern === 'back_snipe')
      : { x: actor.x + (actor.isAlly ? 34 : -34), y: actor.y };

    const meta = PATTERN_META[pattern];
    return {
      actorId: actor.id,
      targetId: anchor.id,
      pattern,
      targetCells,
      action,
      skillName,
      actionLabel: `${action === 'skill' ? '🔥' : meta.icon} ${actor.name} · ${skillName} → ${anchor.name} (${meta.shortTag})`,
      dashTo,
    };
  }

  private tickTelegraphPhase(dt: number): void {
    const plan = this.currentPlan;
    const actor = plan ? this.units.find((u) => u.id === plan.actorId) : null;
    if (!plan || !actor || actor.state === 'dead') {
      this.finishCurrentTurn();
      return;
    }
    this.phaseTimer -= dt;
    const p = 1 - Math.max(0, this.phaseTimer) / Math.max(0.01, this.phaseDuration);
    const baseZ = actor.isFlying && actor.groundedTimer <= 0 ? 34 : 0;
    actor.z = baseZ + Math.sin(p * Math.PI) * 14;

    if (this.phaseTimer <= 0) {
      actor.z = baseZ;
      if (plan.dashTo) {
        this.turnPhase = 'dash';
        this.phaseDuration = TT.phaseDashSec;
        this.phaseTimer = TT.phaseDashSec;
        actor.state = 'move';
        const tgt = plan.targetId ? this.units.find((u) => u.id === plan.targetId) : null;
        if (actor.isRanged && tgt) {
          this.vfx.push({
            id: this.nextId('vfx'),
            kind: 'aim_line',
            x: actor.x,
            y: actor.y - 24,
            targetX: tgt.x,
            targetY: tgt.y - 24,
            angle: Math.atan2(tgt.y - actor.y, tgt.x - actor.x),
            radius: 16,
            color: actor.isAlly ? 0xfbbf24 : 0xf43f5e,
            life: 0,
            maxLife: 0.24,
          });
        }
      } else {
        this.enterImpactPhase(actor, plan);
      }
    }
  }

  private tickDashPhase(dt: number): void {
    const plan = this.currentPlan;
    const actor = plan ? this.units.find((u) => u.id === plan.actorId) : null;
    if (!plan || !actor || actor.state === 'dead' || !plan.dashTo) {
      this.finishCurrentTurn();
      return;
    }

    this.phaseTimer -= dt;
    const home = cellToWorld(actor.gridCol, actor.gridRow);
    const t = Math.min(1, 1 - Math.max(0, this.phaseTimer) / Math.max(0.01, this.phaseDuration));
    const ease = 1 - (1 - t) * (1 - t);
    const dx = plan.dashTo.x - home.x;
    if (Math.abs(dx) > 4) actor.facing = dx >= 0 ? 1 : -1;

    actor.x = home.x + (plan.dashTo.x - home.x) * ease;
    actor.y = home.y + (plan.dashTo.y - home.y) * ease;
    const baseZ = actor.isFlying && actor.groundedTimer <= 0 ? 34 : 0;
    actor.z = baseZ + Math.sin(t * Math.PI) * (plan.pattern === 'back_snipe' ? 54 : 30);

    if (this.phaseTimer <= 0) {
      actor.x = plan.dashTo.x;
      actor.y = plan.dashTo.y;
      actor.z = baseZ;
      this.enterImpactPhase(actor, plan);
    }
  }

  private enterImpactPhase(actor: BattleUnit, plan: TurnPlan): void {
    this.turnPhase = 'impact';
    this.phaseDuration = TT.phaseImpactSec;
    this.phaseTimer = TT.phaseImpactSec;
    this.impactDone = false;
    this.impactElapsed = 0;
    this.pendingStaggerHits = [];
    this.postBurstReactionsDone = false;

    const tgt = plan.targetId ? this.units.find((u) => u.id === plan.targetId) : null;
    if (tgt && tgt.id !== actor.id) {
      const dx = tgt.x - actor.x;
      if (Math.abs(dx) > 4) actor.facing = dx >= 0 ? 1 : -1;
      actor.aimAngle = Math.atan2(tgt.y - actor.y, dx);
    }
    actor.state = plan.action === 'skill' || plan.action === 'buff' ? 'skill' : 'strike';
    actor.weaponGlowActive = plan.action === 'skill' || plan.action === 'buff';
    actor.squashX = 1.24;
    actor.squashY = 0.82;
  }

  private tickImpactPhase(dt: number): void {
    const plan = this.currentPlan;
    const actor = plan ? this.units.find((u) => u.id === plan.actorId) : null;
    if (!plan || !actor || actor.state === 'dead') {
      this.enterReturnPhase();
      return;
    }

    this.impactElapsed += dt;
    const p = Math.min(1, this.impactElapsed / Math.max(0.01, this.phaseDuration));
    actor.weaponSwingAngle = Math.sin(p * Math.PI) * 1.6;
    actor.weaponThrust = Math.sin(p * Math.PI) * 18;

    // 1) 초기 타격 / 순차 다중 타격 큐 예약
    if (!this.impactDone && this.impactElapsed >= TT.phaseImpactHitAtSec) {
      this.impactDone = true;
      this.queueImpactEffects(actor, plan);
    }

    // 2) 순차 다중 타격('타-타-타-탕!') 실행
    while (this.pendingStaggerHits.length > 0 && this.impactElapsed >= this.pendingStaggerHits[0].atElapsed) {
      const item = this.pendingStaggerHits.shift()!;
      const att = this.units.find((u) => u.id === item.attackerId);
      const tgt = this.units.find((u) => u.id === item.targetId);
      if (att && tgt && att.state !== 'dead' && tgt.state !== 'dead') {
        const reacted = this.resolveSingleHit(
          att,
          tgt,
          item.hitMult,
          item.isSkill,
          item.pattern,
          item.forcedTag,
          item.displacement
        );
        if (reacted) {
          this.phaseTimer = Math.max(this.phaseTimer, TT.phaseReactionBeatSec);
          this.phaseDuration = Math.max(this.phaseDuration, this.impactElapsed + TT.phaseReactionBeatSec);
        }
      }
      if (item.isLastInBurst && !this.postBurstReactionsDone) {
        this.postBurstReactionsDone = true;
        const postReacted = this.runPostBurstReactions(actor, plan);
        if (postReacted) {
          this.phaseTimer = Math.max(this.phaseTimer, TT.phaseReactionBeatSec + 0.06);
          this.phaseDuration = Math.max(this.phaseDuration, this.impactElapsed + TT.phaseReactionBeatSec + 0.06);
        }
      }
    }

    this.phaseTimer -= dt;
    if (this.phaseTimer <= 0 && this.pendingStaggerHits.length === 0) {
      actor.state = 'idle';
      actor.weaponSwingAngle = 0;
      actor.weaponThrust = 0;
      actor.weaponGlowActive = false;
      this.enterReturnPhase();
    }
  }

  private enterReturnPhase(): void {
    this.turnPhase = 'return';
    this.phaseDuration = TT.phaseReturnSec;
    this.phaseTimer = TT.phaseReturnSec;
    this.activeTargetCells = [];
    this.activeTargetCell = null;
    this.resetCameraFocus();
  }

  private tickReturnPhase(dt: number): void {
    this.phaseTimer -= dt;
    const t = Math.min(1, 1 - Math.max(0, this.phaseTimer) / Math.max(0.01, this.phaseDuration));

    const movingIds = new Set<string>(this.steppedOutUnitIds);
    if (this.currentPlan) movingIds.add(this.currentPlan.actorId);

    for (const id of movingIds) {
      const u = this.units.find((x) => x.id === id);
      if (!u || u.state === 'dead') continue;
      const home = cellToWorld(u.gridCol, u.gridRow);
      u.x += (home.x - u.x) * Math.min(1, t * 0.65 + 0.25);
      u.y += (home.y - u.y) * Math.min(1, t * 0.65 + 0.25);
      const baseZ = u.isFlying && u.groundedTimer <= 0 ? 34 : 0;
      u.z = baseZ + Math.sin(t * Math.PI) * 16;
      u.facing = u.isAlly ? 1 : -1;
      if (this.phaseTimer <= 0) {
        u.x = home.x;
        u.y = home.y;
        u.z = baseZ;
        u.state = 'idle';
      }
    }

    this.stepInTargets.clear();
    if (this.phaseTimer <= 0) {
      this.steppedOutUnitIds.clear();
      this.finishCurrentTurn();
    }
  }

  /** 공격/스킬의 다중 타겟을 순차 타격 큐(0.065초 간격)에 적재 — 싹쓸이 '타-타-타-탕!' 연출 */
  private queueImpactEffects(actor: BattleUnit, plan: TurnPlan): void {
    // 1) 치유
    if (plan.action === 'heal') {
      const tgt = plan.targetId ? this.units.find((u) => u.id === plan.targetId) : null;
      if (tgt && tgt.state !== 'dead') {
        const rate = actor.mercenaryId ? 0.25 : actor.isAlly ? 0.19 : FT.shamanHeal * 1.45;
        const mult = tgt.isObjective ? OBJECTIVE_TUNING.objectiveHealRatio : 1;
        const amt = Math.max(20, Math.round(tgt.maxHp * rate * mult));
        tgt.hp = Math.min(tgt.maxHp, tgt.hp + amt);
        this.vfx.push({
          id: this.nextId('vfx'),
          kind: 'heal',
          x: tgt.x,
          y: tgt.y,
          angle: 0,
          radius: 56,
          color: 0x4ade80,
          life: 0,
          maxLife: 0.45,
        });
        this.pushCallout('skill', tgt.x, tgt.y - 42, `+${amt} 치유`, '#86efac', false);
        if (actor.mercenaryId) {
          const bd = this.breakdownMap.get(actor.mercenaryId);
          if (bd) bd.healingDone += amt;
        }
        const rel = this.findRelationship(actor.mercenaryId, tgt.mercenaryId);
        if (rel && (rel.type === 'lover' || rel.type === 'best_friend') && actor.mercenaryId && tgt.mercenaryId) {
          this.recordRelationDelta(actor.mercenaryId, tgt.mercenaryId, 2, '전장 치유 지원');
        }
      }
      this.tickCooldowns(actor, false);
      return;
    }

    // 2) 진영 고무 / 지원 스킬
    if (plan.action === 'buff') {
      const sk = actor.weaponSkill;
      const isSkill = Boolean(sk && SUPPORT_MOTIONS.has(sk.motion) && (this.turnsUntilSkill.get(actor.id) ?? 1) <= 0);
      if (isSkill) {
        this.weaponSkillCount++;
        if (actor.mercenaryId) {
          const bd = this.breakdownMap.get(actor.mercenaryId);
          if (bd) bd.skillCasts++;
        }
        this.punchCameraFocus(actor.x, actor.y, 1.2, 0.3);
      }
      this.vfx.push({
        id: this.nextId('vfx'),
        kind: sk?.motion === 'holy_ring' ? 'holy_ring' : 'shockwave',
        x: actor.x,
        y: actor.y,
        angle: 0,
        radius: 180,
        color: sk?.vfxColor ?? 0xfbbf24,
        life: 0,
        maxLife: 0.5,
      });
      this.pushCallout('skill', actor.x, actor.y - 48, plan.skillName, sk?.calloutColor ?? '#fde68a', true);
      for (const a of this.units) {
        if (a.state === 'dead' || a.isAlly !== actor.isAlly) continue;
        if (sk?.motion === 'holy_ring' && isSkill) {
          const heal = Math.round(a.maxHp * (a.isObjective ? 0.1 : 0.22));
          a.hp = Math.min(a.maxHp, a.hp + heal);
          if (actor.mercenaryId) {
            const bd = this.breakdownMap.get(actor.mercenaryId);
            if (bd) bd.healingDone += heal;
          }
        } else {
          a.cryTimer = 4.5;
          a.actionGauge = Math.min(98, a.actionGauge + 20);
        }
      }
      this.tickCooldowns(actor, isSkill);
      return;
    }

    // 3) 공격 / 무기 스킬 / 적 특수기
    const primary = plan.targetId ? this.units.find((u) => u.id === plan.targetId) : null;
    if (!primary || primary.state === 'dead') {
      this.tickCooldowns(actor, false);
      return;
    }

    const useWeaponSkill = plan.action === 'skill' && actor.isAlly && Boolean(actor.weaponSkill);
    const useEnemySpecial = plan.action === 'skill' && !actor.isAlly && Boolean(actor.special);

    let mult = 1.0;
    let vfxKind: SlashVfx['kind'] = actor.isRanged ? 'projectile' : 'crescent';
    let vfxColor = actor.weaponColor;
    let skillTag: StatusTag | undefined;
    let displacement: 'push' | 'pull' | 'cluster' | undefined;

    if (useWeaponSkill && actor.weaponSkill) {
      const sk = actor.weaponSkill;
      mult = sk.damageMult * actor.skillPowerMult;
      vfxColor = sk.vfxColor;
      skillTag = sk.statusTag;
      this.weaponSkillCount++;
      if (actor.mercenaryId) {
        const bd = this.breakdownMap.get(actor.mercenaryId);
        if (bd) bd.skillCasts++;
      }
      this.pushCallout('skill', actor.x, actor.y - 48, sk.name, sk.calloutColor, true);
      this.punchCameraFocus(primary.x, primary.y, 1.26, 0.38, actor.id, [primary.id]);

      // 포지션 파괴(밀치기·당기기·모아치기) 부여!
      if (sk.motion === 'whirlwind_slash' || sk.motion === 'earthshatter_leap') displacement = 'push';
      else if (sk.motion === 'shadow_ambush') displacement = 'pull';
      else if (sk.motion === 'frost_wave' || sk.motion === 'flame_storm') displacement = 'cluster';

      vfxKind =
        sk.motion === 'whirlwind_slash'
          ? 'whirlwind'
          : sk.motion === 'earthshatter_leap'
          ? 'earthshatter'
          : sk.motion === 'shadow_ambush'
          ? 'cross_slash'
          : sk.motion === 'fan_volley'
          ? 'fan_arrow'
          : sk.motion === 'frost_wave'
          ? 'frost_wave'
          : 'flame_storm';
    } else if (useEnemySpecial && actor.special) {
      const sp = SPECIALS[actor.special];
      mult = Math.min(1.78, sp.mult * 0.84);
      this.specialTurnCounter.set(actor.id, 3);
      if (actor.special === 'slam' || actor.special === 'charge') displacement = 'push';
      vfxKind = plan.targetCells.length > 1 ? 'shockwave' : actor.isRanged ? 'projectile' : 'crescent';
      this.pushCallout('skill', actor.x, actor.y - 44, sp.call, '#fca5a5', true);
      this.punchCameraFocus(primary.x, primary.y, 1.22, 0.34, actor.id, [primary.id]);
    } else {
      if (!actor.isAlly && actor.special) {
        const rem = (this.specialTurnCounter.get(actor.id) ?? 2) - 1;
        this.specialTurnCounter.set(actor.id, Math.max(0, rem));
      }
      // 일반 공격에도 망치/도끼 밀치기(35%) 또는 도적 후열 끌어오기(25%) 재미 부여
      if (actor.knockbackPower >= 34 && this.rng() < 0.38) displacement = 'push';
      else if (actor.classId === 'rogue' && isBackCol(primary.gridCol, primary.isAlly) && this.rng() < 0.3) {
        displacement = 'pull';
      }
    }

    // 범위 내 실제 생존 타겟 목록 (주 대상 우선 + 위→아래, 앞→뒤 순 정렬로 연쇄 베기감 극대화)
    const hitCellKeys = new Set(plan.targetCells.map((c) => `${c.col},${c.row}`));
    const targets: BattleUnit[] = [];
    if (hitCellKeys.has(`${primary.gridCol},${primary.gridRow}`)) targets.push(primary);
    const others = this.units
      .filter((u) => u.state !== 'dead' && u.isAlly !== actor.isAlly && u.id !== primary.id && hitCellKeys.has(`${u.gridCol},${u.gridRow}`))
      .sort((a, b) => a.gridRow - b.gridRow || a.gridCol - b.gridCol);
    targets.push(...others);
    if (targets.length === 0) targets.push(primary);

    // VFX 생성
    const isMulti = targets.length > 1 || plan.pattern === 'col_sweep' || plan.pattern === 'cross_aoe' || plan.pattern === 'all_enemies';
    this.vfx.push({
      id: this.nextId('vfx'),
      kind: vfxKind,
      x: vfxKind === 'projectile' ? actor.x : primary.x,
      y: vfxKind === 'projectile' ? actor.y : primary.y,
      targetX: primary.x,
      targetY: primary.y,
      angle: actor.aimAngle,
      radius: isMulti ? 158 : 68,
      color: vfxColor,
      life: 0,
      maxLife: isMulti ? 0.5 : 0.32,
    });

    // 순차 타격 큐 적재 ('타-타-타-탕!' 0.065초 간격)
    const multiDamp = targets.length >= 4 ? 0.72 : targets.length >= 2 ? 0.84 : 1.0;
    for (let i = 0; i < targets.length; i++) {
      const tgt = targets[i];
      const hitMult = i === 0 ? mult * (targets.length >= 3 ? 0.92 : 1) : mult * multiDamp;
      this.pendingStaggerHits.push({
        atElapsed: this.impactElapsed + i * TT.staggerHitStepSec,
        attackerId: actor.id,
        targetId: tgt.id,
        hitMult,
        isSkill: useWeaponSkill || useEnemySpecial,
        pattern: plan.pattern,
        forcedTag: skillTag,
        displacement: i === 0 ? displacement : displacement === 'cluster' ? 'cluster' : undefined,
        isLastInBurst: i === targets.length - 1,
      });
    }

    // 다중 타격이 끝나도록 impact 타이머 자동 연장
    const totalBurst = Math.max(0, targets.length - 1) * TT.staggerHitStepSec + 0.16;
    if (totalBurst > this.phaseTimer) {
      this.phaseTimer = totalBurst;
      this.phaseDuration = this.impactElapsed + totalBurst;
    }

    this.tickCooldowns(actor, useWeaponSkill);
  }

  /** 다중 타격 완료 후 연쇄 반응(케미 협공 · 무리 협공 · 빈사 마무리 일제 사격 · 케미 필살 컷신) */
  private runPostBurstReactions(actor: BattleUnit, plan: TurnPlan): boolean {
    let reacted = false;
    const primary = plan.targetId ? this.units.find((u) => u.id === plan.targetId) : null;

    // 1) 주 대상 생존 시 케미/무리 협공
    if (primary && primary.hp > 0) {
      if (actor.isAlly) {
        if (this.tryAllyAssistFollowup(actor, primary)) reacted = true;
      } else {
        if (this.tryEnemyPackFollowup(actor, primary)) reacted = true;
      }
    }

    // 2) 아군 광역/공격으로 빈사(HP <= 34%) 적이 남았을 때 아군 궁수·도적 마무리 일제 사격!
    if (actor.isAlly) {
      if (this.tryFinisherVolley(actor)) reacted = true;
    }

    // 3) 케미 게이지 100 도달 시 합동 필살 컷신
    if (actor.isAlly && this.chemiGauge >= 100 && this.positiveSynergies.length > 0) {
      this.triggerChemiCutin();
      reacted = true;
    }
    return reacted;
  }

  private tickCooldowns(actor: BattleUnit, usedSkill: boolean): void {
    const cur = this.turnsUntilSkill.get(actor.id);
    if (cur !== undefined) {
      this.turnsUntilSkill.set(actor.id, usedSkill ? actor.weaponSkillInterval : Math.max(0, cur - 1));
    }
  }

  /** 포지션 파괴(밀치기·연쇄 충돌·후열 끌어오기·중앙 모아치기) */
  private applyDisplacement(
    attacker: BattleUnit,
    target: BattleUnit,
    baseDmg: number,
    kind: 'push' | 'pull' | 'cluster'
  ): void {
    if (target.state === 'dead' || target.isObjective || target.isBoss) return;
    const minC = target.isAlly ? 0 : ENEMY_DEPLOY_MIN_COL;
    const maxC = target.isAlly ? ALLY_DEPLOY_MAX_COL : GRID_COLS - 1;

    if (kind === 'push') {
      const dir = target.isAlly ? -1 : 1; // 아군은 좌측(후열)으로, 적은 우측(후열)으로 밀림
      const nc = target.gridCol + dir;
      if (nc < minC || nc > maxC) {
        // 보드 뒷벽 충돌!
        const wallDmg = Math.max(12, Math.round(baseDmg * TT.pushWallBonusRatio));
        target.hp = Math.max(0, target.hp - wallDmg);
        this.bumpCount++;
        this.shakeIntensity = Math.max(this.shakeIntensity, 8);
        this.pushCallout('bump', target.x, target.y - 54, `💥 벽 충돌 -${wallDmg}!`, '#fdba74', true);
        if (attacker.mercenaryId) {
          const bd = this.breakdownMap.get(attacker.mercenaryId);
          if (bd) bd.damageDealt += wallDmg;
        }
        return;
      }
      const behind = this.unitAtCell(nc, target.gridRow, target.id);
      if (behind) {
        // 뒤 칸의 동료와 연쇄 충돌! 양쪽 모두 추가 피해!
        const colDmg = Math.max(14, Math.round(baseDmg * TT.pushCollisionBonusRatio));
        target.hp = Math.max(0, target.hp - colDmg);
        behind.hp = Math.max(0, behind.hp - colDmg);
        behind.hitFlashTimer = 0.24;
        behind.squashX = 0.78;
        behind.squashY = 1.24;
        this.bumpCount++;
        this.shakeIntensity = Math.max(this.shakeIntensity, 9);
        this.pushCallout('bump', behind.x, behind.y - 54, `💥 연쇄 충돌 -${colDmg}!`, '#fde047', true);
        if (attacker.mercenaryId) {
          const bd = this.breakdownMap.get(attacker.mercenaryId);
          if (bd) bd.damageDealt += colDmg * 2;
        }
        if (behind.hp <= 0) this.finalizeDeath(attacker, behind, true);
      } else {
        target.gridCol = nc;
        const p = cellToWorld(nc, target.gridRow);
        target.x = p.x;
        target.y = p.y;
        target.knockbackTimer = 0.22;
        this.bumpCount++;
        this.pushCallout('bump', target.x, target.y - 44, '💨 뒤로 밀림!', '#fed7aa', false);
      }
      return;
    }

    if (kind === 'pull') {
      // 후열/중열 적을 전열로 끌어오기!
      const frontCol = target.isAlly ? ALLY_DEPLOY_MAX_COL : ENEMY_DEPLOY_MIN_COL;
      if (target.gridCol === frontCol) return;
      if (!this.unitAtCell(frontCol, target.gridRow, target.id)) {
        target.gridCol = frontCol;
        const p = cellToWorld(frontCol, target.gridRow);
        target.x = p.x;
        target.y = p.y;
        target.knockbackTimer = 0.22;
        this.bumpCount++;
        this.pushCallout('skill', target.x, target.y - 48, '🪝 전열로 끌어오기!', '#c4b5fd', true);
      }
      return;
    }

    if (kind === 'cluster') {
      // 상/하 행의 적을 중앙 행(row 1)으로 모아 다음 광역에 걸리게 유도!
      if (target.gridRow === 1) return;
      if (!this.unitAtCell(target.gridCol, 1, target.id)) {
        target.gridRow = 1;
        const p = cellToWorld(target.gridCol, 1);
        target.x = p.x;
        target.y = p.y;
        target.knockbackTimer = 0.2;
        this.bumpCount++;
        this.pushCallout('bump', target.x, target.y - 44, '🌀 중앙으로 몰림!', '#7dd3fc', false);
      }
    }
  }

  /** 단일 타격 해소 */
  private resolveSingleHit(
    attacker: BattleUnit,
    rawTarget: BattleUnit,
    skillMult: number,
    isSkill: boolean,
    pattern: SkillTargetPattern,
    forcedTag?: StatusTag,
    displacement?: 'push' | 'pull' | 'cluster'
  ): boolean {
    if (rawTarget.state === 'dead') return false;
    let reactionHappened = false;
    const terrainRule = TERRAIN_BOARD_RULES[this.config.terrainId];

    // 1) 엄호 가드 (아군 전사 · 연인 필사 엄호 · 적 철갑/전열 엄호)
    let target = rawTarget;
    let guardedMult = 1.0;

    if (!attacker.isAlly && rawTarget.isAlly) {
      const guardian = this.units.find(
        (g) =>
          g.state !== 'dead' &&
          g.isAlly &&
          g.id !== rawTarget.id &&
          !g.isObjective &&
          !g.reactionUsedThisRound &&
          (g.classId === 'warrior' || stanceFor(g.classId, g.personality) === 'guard') &&
          (isFrontCol(g.gridCol, true) || Math.abs(g.gridRow - rawTarget.gridRow) <= 1)
      );
      if (guardian) {
        guardian.reactionUsedThisRound = true;
        target = guardian;
        guardedMult = TT.guardCoverDamageMult * (this.config.terrainId === 'rampart' ? 0.88 : 1);
        this.stepInUnit(guardian, rawTarget.x + 38, rawTarget.y);
        this.punchCameraFocus(guardian.x, guardian.y, 1.24, 0.34, guardian.id, [attacker.id, rawTarget.id]);
        this.clashCount++;
        reactionHappened = true;
        this.pushCallout('clash', guardian.x, guardian.y - 52, '🛡️ 엄호 가드!', '#7dd3fc', true);
        this.activeSkillBanner = {
          id: this.nextId('ban'),
          actorName: guardian.name,
          skillName: '엄호 가드!',
          pattern: 'front_single',
          patternTag: '아군 보호',
          isAlly: true,
          isReaction: true,
        };
      } else if (rawTarget.mercenaryId) {
        const lover = this.units.find(
          (g) =>
            g.state !== 'dead' &&
            g.isAlly &&
            g.mercenaryId &&
            g.id !== rawTarget.id &&
            !g.reactionUsedThisRound &&
            this.findRelationship(g.mercenaryId, rawTarget.mercenaryId)?.type === 'lover'
        );
        if (lover && lover.mercenaryId) {
          lover.reactionUsedThisRound = true;
          target = lover;
          guardedMult = TT.loverCoverDamageMult;
          this.stepInUnit(lover, rawTarget.x + 36, rawTarget.y);
          this.punchCameraFocus(lover.x, lover.y, 1.26, 0.38, lover.id, [attacker.id, rawTarget.id]);
          this.clashCount++;
          reactionHappened = true;
          this.pushCallout('combo', lover.x, lover.y - 54, '💖 필사 엄호!', '#fb7185', true);
          this.recordRelationDelta(lover.mercenaryId, rawTarget.mercenaryId, 4, '전장 필사 엄호');
          this.activeSkillBanner = {
            id: this.nextId('ban'),
            actorName: lover.name,
            skillName: '필사 엄호!',
            pattern: 'front_single',
            patternTag: '연인 보호',
            isAlly: true,
            isReaction: true,
          };
        }
      }
    } else if (attacker.isAlly && !rawTarget.isAlly && (rawTarget.isHealer || rawTarget.isRanged)) {
      const enemyGuard = this.units.find(
        (g) =>
          g.state !== 'dead' &&
          !g.isAlly &&
          g.id !== rawTarget.id &&
          !g.reactionUsedThisRound &&
          (g.isArmored || (isFrontCol(g.gridCol, false) && g.classId === 'warrior')) &&
          Math.abs(g.gridRow - rawTarget.gridRow) <= 1
      );
      if (enemyGuard && this.rng() < 0.5) {
        enemyGuard.reactionUsedThisRound = true;
        target = enemyGuard;
        guardedMult = TT.enemyGuardDamageMult;
        this.stepInUnit(enemyGuard, rawTarget.x - 38, rawTarget.y);
        this.clashCount++;
        reactionHappened = true;
        this.pushCallout('clash', enemyGuard.x, enemyGuard.y - 48, '🛡️ 적 전열 엄호!', '#fca5a5', true);
      }
    }

    // 2) 회피 판정
    const backBonus = isBackCol(target.gridCol, target.isAlly) ? terrainRule.backlineEvasionBonus : 0;
    const evadeChance = Math.min(0.4, target.evasion + (target.isObjective ? 0 : backBonus));
    if (!isSkill && !target.isObjective && this.rng() < evadeChance) {
      this.pushCallout('bump', target.x, target.y - 36, backBonus > 0 ? '🌿 후열 회피!' : '💨 회피!', '#bbf7d0', false);
      return reactionHappened;
    }

    // 3) 피해 계산 (1개체 능력치 기반!)
    const baseScale = attacker.mercenaryId ? HERO_TURN_ATK_MULT : UNIT_TURN_ATK_MULT;
    let dmg = attacker.atk * baseScale * skillMult * attacker.auraAtk * (1 + attacker.frenzy);

    if (attacker.isRanged) dmg *= terrainRule.rangedAtkMult;
    if (isFrontCol(target.gridCol, target.isAlly)) dmg *= terrainRule.frontlineDmgTakenMult;
    if (pattern === 'back_snipe') dmg *= terrainRule.backSnipeCritMult;

    let specialCall: string | null = null;
    if (attacker.classId === 'rogue' && (target.isRanged || target.isHealer)) {
      dmg *= 1.42;
      if (target.isHealer) target.healSilenced = true;
    }
    if (attacker.classId === 'archer' && target.isFlying) {
      dmg *= TT.antiAirMult;
      specialCall = '🏹 대공 사격!';
      if (this.rng() < 0.55) {
        target.groundedTimer = 4.5;
        target.z = 0;
      }
    }
    if (attacker.classId === 'barbarian' && (target.isBoss || target.isStrong)) {
      dmg *= 1.38;
    }
    if (target.isArmored && !isSkill && !attacker.perks.includes('armor_break')) {
      dmg *= 0.6;
    }
    if (attacker.grudgeBonusPct && attacker.grudgeBonusPct > 0 && (target.isBoss || target.guestId)) {
      dmg *= 1.2;
      specialCall = '💢 복수의 일격!';
    }
    if (
      (attacker.mercenaryId && !target.isAlly && target.guestId) ||
      (!attacker.isAlly && attacker.guestId && target.mercenaryId)
    ) {
      dmg *= 1.15;
      specialCall = '⚔️ 숙적 결투!';
    }

    // 특성 Lv.1~10
    const lv = (id: PerkId) => attacker.perkLevels[id] ?? 1;
    if (attacker.perks.includes('armor_break')) dmg *= perkScaledValue('armor_break', lv('armor_break'));
    if (attacker.perks.includes('giant_hunter') && (target.isBoss || target.isStrong)) {
      dmg *= perkScaledValue('giant_hunter', lv('giant_hunter'));
    }
    if (attacker.perks.includes('backstab') && (target.isRanged || target.isHealer)) {
      dmg *= perkScaledValue('backstab', lv('backstab'));
    }
    if (attacker.perks.includes('sky_piercer') && target.isFlying) {
      dmg *= perkScaledValue('sky_piercer', lv('sky_piercer'));
    }
    const targetHpRatio = target.hp / Math.max(1, target.maxHp);
    if (attacker.perks.includes('first_strike') && targetHpRatio >= PERK_TUNING.firstStrikeHp) {
      dmg *= perkScaledValue('first_strike', lv('first_strike'));
    }
    if (attacker.perks.includes('finisher') && targetHpRatio <= PERK_TUNING.finisherHp) {
      dmg *= perkScaledValue('finisher', lv('finisher'));
    }
    if (attacker.cryTimer > 0) dmg *= 1.24;

    // 상태 태그 COMBO / CLASH
    const incomingTag = forcedTag ?? attacker.attackTags[0] ?? null;
    if (incomingTag && target.statusTag) {
      const rx = lookupReaction(target.statusTag, incomingTag);
      if (rx) {
        const harmonized =
          rx.id === 'clash_thermal' &&
          this.canHarmonizeThermal(target.statusSourceId ?? undefined, attacker.mercenaryId);
        if (rx.kind === 'combo' || harmonized) {
          const comboPerkMult = attacker.perks.includes('combo_master')
            ? perkScaledValue('combo_master', lv('combo_master'))
            : 1;
          dmg *= rx.damageMult * attacker.comboEfficiency * comboPerkMult;
          this.comboCount++;
          this.chemiGauge = Math.min(100, this.chemiGauge + 14);
          this.pushCallout('combo', target.x, target.y - 56, `⚡ ${rx.name}!`, rx.calloutHex, true);
          if (attacker.mercenaryId) {
            const bd = this.breakdownMap.get(attacker.mercenaryId);
            if (bd) bd.comboTriggers++;
          }
          if (target.statusSourceId && attacker.mercenaryId) {
            this.recordRelationDelta(target.statusSourceId, attacker.mercenaryId, rx.relationDelta, `${rx.name} 연계`);
          }
        } else {
          dmg *= rx.damageMult;
          this.clashCount++;
          this.pushCallout('clash', target.x, target.y - 56, `💥 ${rx.name}`, rx.calloutHex, false);
          if (attacker.mercenaryId) {
            const bd = this.breakdownMap.get(attacker.mercenaryId);
            if (bd) bd.clashTriggers++;
          }
        }
        if (rx.clearsStatus) {
          target.statusTag = null;
          target.statusSourceId = null;
        }
      }
    } else if (incomingTag) {
      target.statusTag = incomingTag;
      target.statusTimer = 8;
      target.statusSourceId = attacker.mercenaryId ?? attacker.id;
    }

    const sparkBonus = this.rivalSparkUnits.delete(attacker.id) ? 0.25 : 0;
    const isCrit = this.rng() < attacker.critRate + sparkBonus;
    if (isCrit) dmg *= 1.54;

    const defRed = 100 / (100 + target.def * 1.35);
    dmg = Math.max(8, Math.round(dmg * defRed * target.auraTaken * guardedMult * (0.93 + this.rng() * 0.14)));

    // 4) 피해 적용
    let rem = dmg;
    if (target.shieldHp > 0) {
      const abs = Math.min(target.shieldHp, rem);
      target.shieldHp -= abs;
      rem -= abs;
    }
    target.hp = Math.max(0, target.hp - rem);
    target.hitFlashTimer = 0.24;
    target.squashX = 0.78;
    target.squashY = 1.26;

    if (isCrit || isSkill) {
      this.hitstopTimer = Math.max(this.hitstopTimer, isCrit ? 0.062 : 0.042);
      this.shakeIntensity = Math.max(this.shakeIntensity, isCrit ? 9 : 6);
      if (isCrit) this.punchCameraFocus(target.x, target.y, 1.24, 0.34, attacker.id, [target.id]);
    }

    this.pushCallout(
      'damage',
      target.x + (this.rng() - 0.5) * 18,
      target.y - 28,
      `${isCrit ? '💥' : ''}-${dmg}`,
      isCrit ? '#fde047' : target.isAlly ? '#fca5a5' : '#fff7ed',
      isCrit
    );
    if (specialCall) {
      this.pushCallout('skill', target.x, target.y - 58, specialCall, '#fde047', true);
    }

    if (attacker.mercenaryId) {
      const bd = this.breakdownMap.get(attacker.mercenaryId);
      if (bd) {
        bd.damageDealt += dmg;
        if (attacker.isHeirloomWeapon && isCrit) bd.heirloomProcs++;
      }
      const gain = (isCrit ? 12 : 7) * (1 + (this.config.chemiGainBonusPct ?? 0) / 100);
      this.chemiGauge = Math.min(100, this.chemiGauge + gain);
    }
    if (target.mercenaryId) {
      const bd = this.breakdownMap.get(target.mercenaryId);
      if (bd) bd.damageTaken += dmg;
    }

    // 흡혈 & 가시 반사
    if (attacker.perks.includes('vampire') || attacker.special === 'drain') {
      const rate = attacker.perks.includes('vampire')
        ? perkScaledValue('vampire', lv('vampire')) * 4.5
        : 0.35;
      attacker.hp = Math.min(attacker.maxHp, attacker.hp + Math.max(4, Math.round(dmg * rate)));
    }
    if (target.perks.includes('thorns') && !attacker.isRanged && attacker.state !== 'dead') {
      const td = Math.max(6, Math.round(target.atk * perkScaledValue('thorns', target.perkLevels.thorns ?? 1)));
      attacker.hp = Math.max(1, attacker.hp - td);
      this.pushThrottledCallout(`thorns_${target.id}`, 0.5, 'damage', attacker.x, attacker.y - 30, `🌵-${td}`, '#c4b5fd', false);
    }

    // 5) 포지션 파괴 (밀치기 연쇄충돌 / 끌어오기 / 중앙 모아치기)
    if (displacement && target.hp > 0) {
      this.applyDisplacement(attacker, target, dmg, displacement);
    }

    // 6) 사망/부활 판정 & 처치 연쇄 싹쓸이 도미노!
    let killed = false;
    if (target.hp <= 0) {
      killed = this.finalizeDeath(attacker, target, isSkill);
    }

    if (killed && attacker.isAlly && attacker.mercenaryId && !target.isAlly) {
      // 처치 연쇄 싹쓸이(1턴 최대 2연쇄): 도적·야만전사·연속처형 특성 또는 치명타 처치 시 즉시 다음 적 베기!
      const canChain =
        this.killChainUsedThisTurn < 2 &&
        (attacker.perks.includes('chain_strike') ||
          attacker.classId === 'rogue' ||
          attacker.classId === 'barbarian' ||
          isCrit);
      if (canChain && (attacker.perks.includes('chain_strike') || this.rng() < 0.45)) {
        const nextFoe = this.units
          .filter((f) => f.state !== 'dead' && !f.isAlly)
          .sort((a, b) => a.hp - b.hp)[0];
        if (nextFoe) {
          this.killChainUsedThisTurn++;
          reactionHappened = true;
          this.pushCallout('skill', attacker.x, attacker.y - 54, `⚡ 연쇄 싹쓸이 ×${this.killChainUsedThisTurn + 1}!`, '#fde047', true);
          this.activeSkillBanner = {
            id: this.nextId('ban'),
            actorName: attacker.name,
            skillName: `연쇄 싹쓸이 ×${this.killChainUsedThisTurn + 1}!`,
            pattern: 'front_single',
            patternTag: '처치 연쇄',
            isAlly: true,
            isReaction: true,
          };
          this.pendingStaggerHits.unshift({
            atElapsed: this.impactElapsed + 0.11,
            attackerId: attacker.id,
            targetId: nextFoe.id,
            hitMult: TT.killChainAtkMult,
            isSkill: false,
            pattern: 'front_single',
            isLastInBurst: false,
          });
        }
      }
    }

    if ((isCrit || killed) && attacker.isAlly && attacker.mercenaryId) {
      this.triggerNemesisRivalrySpark(attacker);
    }

    if (target.state !== 'dead' && target.hp / target.maxHp < TT.emergencyHealThresholdPct) {
      if (this.tryEmergencyHeal(target)) reactionHappened = true;
    }

    return reactionHappened;
  }

  private finalizeDeath(attacker: BattleUnit, target: BattleUnit, isSkill: boolean): boolean {
    if (target.state === 'dead') return false;

    if (target.perks.includes('unyielding') && !target.unyieldingUsed) {
      target.unyieldingUsed = true;
      target.hp = Math.max(20, Math.round(target.maxHp * perkScaledValue('unyielding', target.perkLevels.unyielding ?? 1)));
      this.pushCallout('skill', target.x, target.y - 48, '🔥 불굴의 재기!', '#fde047', true);
      return false;
    }
    if (!target.lastStandUsed && target.lastStandChance > 0 && this.rng() < target.lastStandChance) {
      target.lastStandUsed = true;
      target.hp = Math.max(15, Math.round(target.maxHp * 0.16));
      this.pushCallout('skill', target.x, target.y - 48, '⚡ 버텨냈다!', '#fef08a', true);
      return false;
    }
    if (target.special === 'rise' && !target.hasRisen && !isSkill) {
      target.hasRisen = true;
      target.hp = Math.max(18, Math.round(target.maxHp * 0.36));
      this.pushCallout('skill', target.x, target.y - 44, '💀 해골 재조립!', '#d6d3d1', false);
      return false;
    }

    target.hp = 0;
    target.stackCount = 0;
    target.state = 'dead';
    target.z = 0;
    this.newDecals.push({
      id: this.nextId('decal'),
      kind: 'corpse',
      x: target.x,
      y: target.y,
      radius: 22,
      rotation: this.rng() * Math.PI * 2,
      color: target.isAlly ? 0x94a3b8 : 0x57534e,
      alpha: 0.38,
    });

    if (!target.isAlly) {
      this.enemiesKilled++;
      attacker.kills++;
      if (attacker.mercenaryId) {
        if (attacker.perks.includes('frenzy')) {
          const lv = attacker.perkLevels.frenzy ?? 1;
          attacker.frenzy = Math.min(frenzyMaxAt(lv), attacker.frenzy + perkScaledValue('frenzy', lv));
        }
        if (attacker.perks.includes('chain_strike')) {
          const curCd = this.turnsUntilSkill.get(attacker.id) ?? 1;
          this.turnsUntilSkill.set(attacker.id, Math.max(0, curCd - 1));
        }
        if (attacker.grudgeFaction && this.rng() < 0.5) {
          this.pushThrottledCallout(`grudge_${attacker.id}`, 2.5, 'bark', attacker.x, attacker.y - 56, GRUDGE_KILL_BARK, '#fda4af', false);
        }
      }
    }
    return true;
  }

  private stepInUnit(u: BattleUnit, x: number, y: number): void {
    this.stepInTargets.set(u.id, { x, y });
    u.squashX = 1.22;
    u.squashY = 0.84;
    this.steppedOutUnitIds.add(u.id);
  }

  /** 빈사(HP <= 34%) 적 다수를 아군 궁수·도적이 일괄 마무리 싹쓸이! */
  private tryFinisherVolley(actor: BattleUnit): boolean {
    const lowEnemies = this.units
      .filter((f) => f.state !== 'dead' && !f.isAlly && f.hp / f.maxHp <= TT.finisherVolleyThresholdPct)
      .slice(0, 2);
    if (lowEnemies.length === 0) return false;

    const finisher = this.units.find(
      (u) =>
        u.state !== 'dead' &&
        u.isAlly &&
        !u.isObjective &&
        u.id !== actor.id &&
        !u.reactionUsedThisRound &&
        (u.classId === 'archer' || u.classId === 'rogue')
    );
    if (!finisher) return false;

    finisher.reactionUsedThisRound = true;
    this.stepInUnit(finisher, finisher.x + 36, finisher.y);
    finisher.state = 'strike';
    this.comboCount++;
    this.punchCameraFocus(lowEnemies[0].x, lowEnemies[0].y, 1.22, 0.3);
    this.pushCallout('combo', finisher.x, finisher.y - 52, '🏹 마무리 일제 사격!', '#bef264', true);
    this.activeSkillBanner = {
      id: this.nextId('ban'),
      actorName: finisher.name,
      skillName: '마무리 일제 사격!',
      pattern: 'back_snipe',
      patternTag: '빈사 싹쓸이',
      isAlly: true,
      isReaction: true,
    };

    for (const enemy of lowEnemies) {
      this.vfx.push({
        id: this.nextId('vfx'),
        kind: finisher.isRanged ? 'projectile' : 'cross_slash',
        x: finisher.isRanged ? finisher.x : enemy.x,
        y: finisher.isRanged ? finisher.y : enemy.y,
        targetX: enemy.x,
        targetY: enemy.y,
        angle: Math.atan2(enemy.y - finisher.y, enemy.x - finisher.x),
        radius: 52,
        color: 0xa3e635,
        life: 0,
        maxLife: 0.32,
      });
      this.resolveSingleHit(finisher, enemy, TT.finisherVolleyAtkMult, false, 'back_snipe');
    }
    return true;
  }

  private tryAllyAssistFollowup(attacker: BattleUnit, target: BattleUnit): boolean {
    const bonded = this.units.find((u) => {
      if (u.state === 'dead' || !u.isAlly || !u.mercenaryId || u.id === attacker.id || u.reactionUsedThisRound) return false;
      const rel = this.findRelationship(attacker.mercenaryId, u.mercenaryId);
      return rel?.type === 'lover' || rel?.type === 'best_friend';
    });
    const sameRowFlanker =
      bonded ??
      this.units.find(
        (u) =>
          u.state !== 'dead' &&
          u.isAlly &&
          !u.isObjective &&
          u.id !== attacker.id &&
          !u.reactionUsedThisRound &&
          (u.classId === 'rogue' || u.classId === 'archer') &&
          u.gridRow === attacker.gridRow
      );
    if (!sameRowFlanker) return false;

    const rel = this.findRelationship(attacker.mercenaryId, sameRowFlanker.mercenaryId);
    const isLover = rel?.type === 'lover';
    const isFriend = rel?.type === 'best_friend';
    if (!isLover && !isFriend && this.rng() > 0.42) return false;

    sameRowFlanker.reactionUsedThisRound = true;
    const stepPos = sameRowFlanker.isRanged
      ? { x: sameRowFlanker.x + 36, y: sameRowFlanker.y }
      : clashWorldPos(true, target.gridRow, sameRowFlanker.classId === 'rogue');
    this.stepInUnit(sameRowFlanker, stepPos.x, stepPos.y);
    sameRowFlanker.state = 'strike';
    this.comboCount++;
    this.chemiGauge = Math.min(100, this.chemiGauge + 16);
    this.punchCameraFocus(target.x, target.y, 1.24, 0.36, sameRowFlanker.id, [target.id]);

    const tag = isLover ? '💖 연인 협공!' : isFriend ? '⚡ 절친 협공!' : '⚡ 측면 협공!';
    this.pushCallout('combo', sameRowFlanker.x, sameRowFlanker.y - 50, tag, isLover ? '#fb7185' : '#fde047', true);
    this.activeSkillBanner = {
      id: this.nextId('ban'),
      actorName: sameRowFlanker.name,
      skillName: tag,
      pattern: sameRowFlanker.isRanged ? 'back_snipe' : 'front_single',
      patternTag: '케미 추격',
      isAlly: true,
      isReaction: true,
    };
    this.vfx.push({
      id: this.nextId('vfx'),
      kind: sameRowFlanker.isRanged ? 'projectile' : 'cross_slash',
      x: sameRowFlanker.isRanged ? sameRowFlanker.x : target.x,
      y: sameRowFlanker.isRanged ? sameRowFlanker.y : target.y,
      targetX: target.x,
      targetY: target.y,
      angle: Math.atan2(target.y - sameRowFlanker.y, target.x - sameRowFlanker.x),
      radius: 56,
      color: isLover ? 0xfb7185 : 0xfde047,
      life: 0,
      maxLife: 0.34,
    });
    this.resolveSingleHit(sameRowFlanker, target, TT.assistFollowupAtkMult, false, 'front_single');
    if (attacker.mercenaryId && sameRowFlanker.mercenaryId) {
      this.recordRelationDelta(attacker.mercenaryId, sameRowFlanker.mercenaryId, 3, '3×3 전술 케미 협공');
    }
    return true;
  }

  private tryEnemyPackFollowup(attacker: BattleUnit, target: BattleUnit): boolean {
    if (attacker.special !== 'swarm' && attacker.special !== 'pounce') return false;
    const mate = this.units.find(
      (u) =>
        u.state !== 'dead' &&
        !u.isAlly &&
        u.id !== attacker.id &&
        !u.reactionUsedThisRound &&
        (u.special === 'swarm' || u.special === 'pounce') &&
        u.gridRow === attacker.gridRow
    );
    if (!mate || this.rng() > 0.4) return false;
    mate.reactionUsedThisRound = true;
    this.stepInUnit(mate, clashWorldPos(false, target.gridRow).x, target.y);
    this.pushCallout('clash', mate.x, mate.y - 46, '🐺 무리 협공!', '#fca5a5', false);
    this.resolveSingleHit(mate, target, TT.packFollowupAtkMult, false, 'front_single');
    return true;
  }

  private triggerNemesisRivalrySpark(attacker: BattleUnit): void {
    const rival = this.units.find((u) => {
      if (u.state === 'dead' || !u.isAlly || !u.mercenaryId || u.id === attacker.id) return false;
      const rel = this.findRelationship(attacker.mercenaryId, u.mercenaryId);
      return rel?.type === 'nemesis' || rel?.type === 'rival';
    });
    if (!rival || this.rivalSparkUnits.has(rival.id)) return;
    this.rivalSparkUnits.add(rival.id);
    rival.actionGauge = Math.min(96, rival.actionGauge + 24);
    this.pushThrottledCallout(
      `rival_${rival.id}`,
      2.2,
      'bark',
      rival.x,
      rival.y - 52,
      '😤 흥, 내가 더 세게 때린다!',
      '#fcd34d',
      false
    );
  }

  private tryEmergencyHeal(patient: BattleUnit): boolean {
    const healer = this.units.find(
      (u) =>
        u.state !== 'dead' &&
        u.isAlly === patient.isAlly &&
        u.isHealer &&
        !u.healSilenced &&
        !u.reactionUsedThisRound
    );
    if (!healer) return false;
    healer.reactionUsedThisRound = true;
    const mult = patient.isObjective ? OBJECTIVE_TUNING.objectiveHealRatio : 1;
    const amt = Math.max(18, Math.round(patient.maxHp * TT.emergencyHealRatio * mult));
    patient.hp = Math.min(patient.maxHp, patient.hp + amt);
    this.vfx.push({
      id: this.nextId('vfx'),
      kind: 'heal',
      x: patient.x,
      y: patient.y,
      angle: 0,
      radius: 48,
      color: 0x4ade80,
      life: 0,
      maxLife: 0.44,
    });
    this.pushCallout('skill', patient.x, patient.y - 46, `✨ 응급 치유 +${amt}`, '#86efac', true);
    if (healer.mercenaryId) {
      const bd = this.breakdownMap.get(healer.mercenaryId);
      if (bd) bd.healingDone += amt;
    }
    return true;
  }

  private triggerChemiCutin(): void {
    const syn = this.positiveSynergies[this.chemiCount % this.positiveSynergies.length];
    if (!syn) return;
    const mA = this.party.find((m) => m.id === syn.relation.sourceId);
    const mB = this.party.find((m) => m.id === syn.relation.targetId);
    if (!mA || !mB) return;

    this.chemiGauge = 0;
    this.chemiCount++;
    const relType = syn.relation.type as Exclude<typeof syn.relation.type, 'nemesis'>;
    const accent = RELATION_ACCENT[relType] ?? '#f59e0b';
    this.activeCutin = {
      id: this.nextId('cutin'),
      relationType: relType,
      pairNames: [mA.name, mB.name],
      pairColors: [RACES[mA.raceId].accentHex, RACES[mB.raceId].accentHex],
      pairMeta: [
        { id: mA.id, raceId: mA.raceId, classId: mA.classId, name: mA.name },
        { id: mB.id, raceId: mB.raceId, classId: mB.classId, name: mB.name },
      ],
      skillName: `${mA.name} × ${mB.name} 합동 싹쓸이!`,
      quote: '한 번에 쓸어버린다!',
      accentHex: accent,
      duration: 1.05,
    };
    this.cutinUntil = this.elapsedSeconds + 1.05;
    this.shakeIntensity = 12;
    this.punchCameraFocus(BOARD_LEFT + BOARD_W * 0.72, BOARD_CENTER_Y, 1.28, 0.42);

    const uA = this.units.find((u) => u.mercenaryId === mA.id && u.state !== 'dead');
    const foes = this.units.filter((u) => !u.isAlly && u.state !== 'dead');
    if (uA && foes.length > 0) {
      for (const foe of foes.slice(0, 6)) {
        this.vfx.push({
          id: this.nextId('vfx'),
          kind: 'chemi_wipe',
          x: foe.x,
          y: foe.y,
          angle: 0,
          radius: 100,
          color: 0xfbbf24,
          life: 0,
          maxLife: 0.46,
        });
        this.resolveSingleHit(uA, foe, 1.22, true, 'all_enemies', 'holy');
      }
    }
    this.recordRelationDelta(mA.id, mB.id, 6, '전장 케미 필살기 합작');
    this.battleHighlights.push(`${mA.name}·${mB.name} 합동 싹쓸이 발동!`);
  }

  private finishCurrentTurn(): void {
    this.activeUnitId = null;
    this.activeTargetCells = [];
    this.activeTargetCell = null;
    this.activeSkillBanner = null;
    this.currentPlan = null;
    this.resetCameraFocus();

    this.actionsInRound++;
    const aliveCount = Math.max(1, this.actingUnits().length);
    if (this.actionsInRound >= aliveCount) {
      this.actionsInRound = 0;
      this.onRoundEnd();
    }

    this.checkAmbushSpawn();
    this.deployWaitingReserves();

    if (this.checkEndConditions()) return;
    this.turnPhase = 'select';
    this.phaseTimer = TT.phaseSelectPauseSec;
  }

  private onRoundEnd(): void {
    this.roundNumber++;
    for (const u of this.units) u.reactionUsedThisRound = false;

    if (this.objectiveKind === 'escort' && this.objectiveUnit && this.objectiveUnit.state !== 'dead') {
      this.escortRoundsDone++;
      this.pushCallout(
        'skill',
        this.objectiveUnit.x,
        this.objectiveUnit.y - 44,
        `🐎 호위 구간 돌파 (${this.escortRoundsDone}/${TT.escortTargetRounds})`,
        '#fde68a',
        false
      );
    }
  }

  private checkAmbushSpawn(): void {
    if (this.ambushTriggered || this.ambush.length === 0) return;
    const visibleTotal = Math.max(1, this.enemiesTotal - headcount(this.ambush));
    if (this.roundNumber >= 2 || this.enemiesKilled >= Math.ceil(visibleTotal * 0.45)) {
      this.ambushTriggered = true;
      const occupied = this.occupiedSet();
      const names: string[] = [];
      for (const g of this.ambush) {
        this.enqueueOrSpawnGroup(g, false, occupied, true);
        names.push(`${groupName(g, 'enemy')} ${g.count}기`);
      }
      this.ambush = [];
      this.announcement = {
        id: this.nextId('ann'),
        title: '⚠️ 숨어 있던 적 증원 출현!',
        line: names.join(', '),
      };
      this.announcementUntil = this.elapsedSeconds + 3.2;
      this.shakeIntensity = 9;
    }
  }

  private checkEndConditions(): boolean {
    if (this.finished) return true;

    const mercsAlive = this.units.filter((u) => u.mercenaryId && u.state !== 'dead').length;
    const enemiesAlive =
      this.units.filter((u) => !u.isAlly && u.state !== 'dead').length + this.enemyReserveQueue.length;

    if (this.objectiveUnit) {
      if (this.objectiveUnit.state === 'dead' || this.objectiveUnit.hp <= 0) {
        this.finish(false, 'objective_failed');
        return true;
      }
      if (this.objectiveKind === 'escort' && this.escortRoundsDone >= TT.escortTargetRounds) {
        this.finish(true, 'objective_complete');
        return true;
      }
      if (this.objectiveKind === 'defend_gate' && this.roundNumber > TT.defendGateSurviveRounds) {
        this.finish(true, 'objective_complete');
        return true;
      }
    }

    if (enemiesAlive === 0 && this.ambush.length === 0) {
      this.finish(true, 'cleared');
      return true;
    }
    if (mercsAlive === 0) {
      this.finish(false, 'wiped');
      return true;
    }
    if (this.roundNumber > TT.maxRounds) {
      this.finish(
        this.objectiveKind === 'defend_gate',
        this.objectiveKind === 'defend_gate' ? 'objective_complete' : 'timeout'
      );
      return true;
    }
    return false;
  }

  private finish(victory: boolean, endReason: BattleEndReason): void {
    this.finished = true;
    this.activeUnitId = null;
    this.activeTargetCells = [];
    this.activeTargetCell = null;
    this.activeSkillBanner = null;
    this.activeCutin = null;
    this.slowMoTimer = 0;
    this.resetCameraFocus();
    this.vignetteAlpha = 0;
    this.focusActorId = null;
    this.focusTargetIds = [];
    this.focusTimer = 0;

    const allies = this.units.filter((u) => u.isAlly && !u.isObjective);
    const mercs = allies.filter((u) => u.mercenaryId);
    const soldiers = allies.filter((u) => !u.mercenaryId && !u.guestId);
    const guests = allies.filter((u) => u.guestId);

    let mvp = mercs[0] ?? allies[0];
    const allyKillMap: Record<string, number> = {};
    const allyInjuryMap: Record<string, number> = {};
    const fallenMercIds: string[] = [];
    const grudgeEvents: BattleGrudgeEvent[] = [];

    let hpSum = 0;
    let maxHpSum = 0;
    for (const a of allies) {
      if (a.mercenaryId) {
        allyKillMap[a.mercenaryId] = a.kills;
        const bd = this.breakdownMap.get(a.mercenaryId);
        if (bd) {
          bd.kills = a.kills;
          bd.damageTaken = Math.max(bd.damageTaken, Math.round(Math.max(0, a.maxHp - a.hp)));
        }
        const lostRatio = 1 - Math.max(0, a.hp) / Math.max(1, a.maxHp);
        const baseInjury = lostRatio > 0.5 ? Math.round(lostRatio * 28) : 0;
        const tier = getFatigueTier(this.party.find((m) => m.id === a.mercenaryId)?.fatigue ?? 0);
        const injuryAdd =
          a.state === 'dead' ? 42 : Math.round(baseInjury * tier.injuryMult) + tier.flatOverworkInjury;
        allyInjuryMap[a.mercenaryId] = injuryAdd;
        if (a.state === 'dead') fallenMercIds.push(a.mercenaryId);

        if ((injuryAdd >= 20 || !victory) && this.config.factionName) {
          grudgeEvents.push({
            mercId: a.mercenaryId,
            factionName: this.config.factionName,
            nemesisName: this.config.namedBoss ?? `${this.config.factionName} 지휘관`,
            intensityDelta: a.state === 'dead' ? 35 : 20,
            reason: !victory
              ? `${this.config.factionName}에게 패퇴한 굴욕`
              : `${this.config.factionName}과의 격전에서 중상`,
          });
        }
        const bdCur = this.breakdownMap.get(a.mercenaryId);
        const bdMvp = mvp?.mercenaryId ? this.breakdownMap.get(mvp.mercenaryId) : undefined;
        if (!mvp || (bdCur?.damageDealt ?? 0) > (bdMvp?.damageDealt ?? 0)) mvp = a;
      }
      hpSum += Math.max(0, a.hp);
      maxHpSum += a.maxHp;
    }

    if (victory && mercs.length >= 2) {
      const a0 = mercs[0].mercenaryId;
      const a1 = mercs[1].mercenaryId;
      if (a0 && a1) this.recordRelationDelta(a0, a1, 4, '3×3 진영 합동 승리');
    }

    const soldiersAlive =
      soldiers.filter((u) => u.state !== 'dead').length +
      this.allyReserveQueue.filter((r) => !r.group.guest).length;

    this.result = {
      victory,
      endReason,
      elapsedSeconds: Number(this.elapsedSeconds.toFixed(1)),
      alliesAlive: mercs.filter((u) => u.state !== 'dead').length,
      alliesTotal: mercs.length,
      soldiersAlive,
      soldiersTotal: this.soldiersTotal,
      guestsSurvived: guests.filter((u) => u.state !== 'dead').map((u) => u.guestId!),
      guestsFallen: guests.filter((u) => u.state === 'dead').map((u) => u.guestId!),
      rivals: this.units
        .filter((u) => !u.isAlly && u.guestId)
        .map((u) => ({ id: u.guestId!, defeated: u.state === 'dead' })),
      bountyGold: this.units.reduce(
        (sum, u) => sum + (!u.isAlly && u.state === 'dead' ? u.bounty ?? 0 : 0),
        0
      ),
      enemiesKilled: this.enemiesKilled,
      enemiesTotal: this.enemiesTotal,
      mvpName: mvp ? mvp.name : '-',
      mvpKills: mvp ? mvp.kills : 0,
      chemiCount: this.chemiCount,
      comboCount: this.comboCount,
      clashCount: this.clashCount,
      bumpCount: this.bumpCount,
      weaponSkillCount: this.weaponSkillCount,
      remainingHpPct: maxHpSum > 0 ? Math.round((hpSum / maxHpSum) * 100) : 0,
      allyKillMap,
      allyInjuryMap,
      fallenMercIds,
      relationDeltas: Array.from(this.relationDeltaMap.values()),
      grudgeEvents,
      battleHighlights: this.battleHighlights.slice(0, 5),
      breakdown: Array.from(this.breakdownMap.values()),
    };
  }

  private computeTurnOrderQueue(maxItems = 10): TurnQueueItem[] {
    const alive = this.actingUnits();
    if (alive.length === 0) return [];

    const toItem = (u: BattleUnit, isCurrent: boolean): TurnQueueItem => ({
      unitId: u.id,
      mercId: u.mercenaryId,
      name: u.name,
      isAlly: u.isAlly,
      classId: u.classId,
      raceId: u.raceId,
      enemySpriteId: u.enemySpriteId,
      isBoss: u.isBoss,
      isObjective: u.isObjective,
      stackCount: 1,
      hpPct: Math.round((Math.max(0, u.hp) / Math.max(1, u.maxHp)) * 100),
      isCurrent,
    });

    const out: TurnQueueItem[] = [];
    if (this.activeUnitId) {
      const cur = alive.find((u) => u.id === this.activeUnitId);
      if (cur) out.push(toItem(cur, true));
    }

    const sim = alive.map((u) => ({
      unit: u,
      gauge: u.actionGauge,
      spd: this.effectiveSpeed(u),
    }));

    while (out.length < maxItems) {
      let minT = Infinity;
      for (const s of sim) {
        const t = Math.max(0, TT.gaugeThreshold - s.gauge) / s.spd;
        if (t < minT) minT = t;
      }
      if (!Number.isFinite(minT)) break;
      for (const s of sim) s.gauge += s.spd * minT;
      sim.sort((a, b) => {
        const dg = b.gauge - a.gauge;
        if (Math.abs(dg) > 0.001) return dg;
        const ds = b.spd - a.spd;
        if (Math.abs(ds) > 0.001) return ds;
        if (a.unit.isAlly !== b.unit.isAlly) return a.unit.isAlly ? -1 : 1;
        return a.unit.id.localeCompare(b.unit.id);
      });
      const chosen = sim[0];
      chosen.gauge = Math.max(0, chosen.gauge - TT.gaugeThreshold);
      out.push(toItem(chosen.unit, out.length === 0));
    }
    return out;
  }

  public getHudSnapshot(): BattleHudSnapshot {
    let alliesAlive = 0;
    let soldiersAlive = 0;
    let enemiesAlive = 0;
    for (const u of this.units) {
      if (u.state === 'dead' || u.isObjective) continue;
      if (u.mercenaryId) alliesAlive++;
      else if (!u.isAlly) enemiesAlive++;
      else if (!u.guestId) soldiersAlive++;
    }
    soldiersAlive += this.allyReserveQueue.filter((r) => !r.group.guest).length;
    enemiesAlive += this.enemyReserveQueue.length;

    const active = this.activeUnitId ? this.units.find((u) => u.id === this.activeUnitId) : null;

    return {
      elapsedSeconds: this.elapsedSeconds,
      alliesAlive,
      alliesTotal: this.party.length,
      soldiersAlive,
      soldiersTotal: this.soldiersTotal,
      enemiesAlive,
      hiddenLeft: this.ambush.length > 0,
      announcement: this.announcement,
      enemiesTotal: this.enemiesTotal,
      enemiesKilled: this.enemiesKilled,
      chemiGauge: Math.round(this.chemiGauge),
      comboCount: this.comboCount,
      clashCount: this.clashCount,
      weaponSkillCount: this.weaponSkillCount,
      isSlowMo: this.slowMoTimer > 0,
      activeCutin: this.activeCutin,
      cameraZoom: Number(this.currentZoom.toFixed(2)),
      objectiveProgress: this.objectiveSnapshot(),
      roundNumber: this.roundNumber,
      activeUnitId: this.activeUnitId,
      activeUnitName: active?.name ?? null,
      currentActionText: this.currentActionText,
      activeSkillBanner: this.activeSkillBanner,
      activeTargetCells: this.activeTargetCells,
      reserveEnemies: this.enemyReserveQueue.length,
      reserveAllies: this.allyReserveQueue.length,
      turnOrder: this.computeTurnOrderQueue(10),
      activeMovePath: this.activeMovePath,
      finished: this.finished,
      result: this.result,
    };
  }

  private objectiveSnapshot(): BattleHudSnapshot['objectiveProgress'] {
    const unit = this.objectiveUnit;
    if (!unit) return null;
    if (unit.isObjective === 'wagon') {
      const progress = this.escortRoundsDone / TT.escortTargetRounds;
      const rem = Math.max(0, TT.escortTargetRounds - this.escortRoundsDone);
      return {
        kind: this.objectiveKind,
        label: OBJECTIVE_META[this.objectiveKind].label,
        hp: Math.max(0, Math.round(unit.hp)),
        maxHp: unit.maxHp,
        progressPct: Math.round(Math.max(0, Math.min(1, progress)) * 100),
        remainingSec: rem,
        completed: this.result?.endReason === 'objective_complete',
      };
    }
    const progress = (this.roundNumber - 1) / TT.defendGateSurviveRounds;
    const rem = Math.max(0, TT.defendGateSurviveRounds - (this.roundNumber - 1));
    return {
      kind: this.objectiveKind,
      label: OBJECTIVE_META[this.objectiveKind].label,
      hp: Math.max(0, Math.round(unit.hp)),
      maxHp: unit.maxHp,
      progressPct: Math.round(Math.max(0, Math.min(1, progress)) * 100),
      remainingSec: rem,
      completed: this.result?.endReason === 'objective_complete',
    };
  }
}
