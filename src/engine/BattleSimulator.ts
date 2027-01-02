import { stanceFor } from '../rules/battleStance';
import { getFatigueTier } from '../rules/fatigue';
import { PERKS, PERK_TUNING, frenzyMaxAt, perkLevelMapOf, perkScaledValue, perksOf } from '../rules/perks';
import { AIR, ENEMY_KINDS, FORCE_TUNING as FT, GUEST_PERSONALITY, SPECIALS, groupName, headcount, specOf } from '../rules/forces';
import { CLASSES } from '../data/classes';
import { RACES } from '../data/races';
import { getMercenaryTags, lookupReaction } from '../data/reactions';
import { TERRAINS } from '../data/terrains';
import { WEAPONS } from '../data/weapons';
import type {
  BattleAnnouncement,
  BattleConfig,
  BattleGrudgeEvent,
  BattleHudSnapshot,
  BattleProp,
  BattleRelationDelta,
  BattleResult,
  BattleUnit,
  ChemiCutinEvent,
  FloatingCallout,
  FloorDecal,
  SlashVfx,
  BattleEndReason,
} from '../types/battle';
import type {
  ActiveSynergy,
  ClassId,
  CombatBreakdownEntry,
  ContractObjective,
  ForceGroup,
  Mercenary,
  PerkId,
  Relationship,
  StatusTag,
  WeaponSkillMotion,
} from '../types/game';
import type { HuntRule } from '../rules/forces';
import { getVeteranBonus } from '../utils/veteranSystem';
import { createRng } from '../utils/rng';
import { SpatialHashGrid } from './SpatialHashGrid';
import { computeMercenaryStats, findActiveSynergies } from './readinessSeal';
import {
  GRUDGE_KILL_BARK,
  GRUDGE_OPENING_BARK,
  OBJECTIVE_META,
  OBJECTIVE_TUNING,
  QUIRK_BARKS,
  TEMPERAMENT_BARKS,
  computeGrudgeBonusPct,
} from '../rules/objectives';

const RELATION_ACCENT: Record<'lover' | 'best_friend' | 'rival', string> = {
  lover: '#fb7185',
  best_friend: '#38bdf8',
  rival: '#f59e0b',
};

/** 전투가 진행되는 고정 간격(초) */
const TICK = 1 / 60;

/**
 * PixiJS와 완전히 분리된 순수 TypeScript 전투 시뮬레이터 (v3).
 * - 실시간 관전(`step`) 및 고속 스킵(`runInstantSimulation`) 공용
 * - 8대 스탯 + 전투 기질 AI + 무기군별 6종 고유 액티브 스킬 & 코드 모션
 * - 상태 태그 기반 COMBO / CLASH 반응 + 스킬 발동 쓰로틀링 팝업
 */
const NO_AURA = {
  auraAtk: 1,
  auraSpeed: 1,
  auraTaken: 1,
  cryTimer: 0,
  retargetTimer: 0,
  groundedTimer: 0,
  airStrikes: 0,
  specialCooldown: 0,
  specialX: 0,
  specialY: 0,
};
const WAR_CRY_ATK = 1.35;
/** 적이 아니라 아군을 위해 쓰는 스킬 */
const SUPPORT_MOTIONS = new Set<WeaponSkillMotion>(['holy_ring', 'war_cry']);

/** 다른 길드의 용병은 직업에 맞는 상대를 노린다 */
const guestHunt = (classId: ClassId): HuntRule =>
  classId === 'rogue' ? 'backline' : classId === 'barbarian' ? 'strong' : classId === 'archer' ? 'weak' : 'near';

export class BattleSimulator {
  public readonly config: BattleConfig;
  public readonly units: BattleUnit[] = [];
  public readonly props: BattleProp[] = [];
  public readonly vfx: SlashVfx[] = [];
  public readonly callouts: FloatingCallout[] = [];
  public readonly newDecals: FloorDecal[] = [];

  public elapsedSeconds = 0;
  public hitstopTimer = 0;
  public shakeIntensity = 0;
  public chemiGauge = 25;
  public slowMoTimer = 0;
  public activeCutin: ChemiCutinEvent | null = null;
  public targetZoom = 1.4;
  public currentZoom = 1.4;
  public finished = false;
  public result: BattleResult | null = null;

  public comboCount = 0;
  public clashCount = 0;
  public bumpCount = 0;
  public weaponSkillCount = 0;

  private readonly grid: SpatialHashGrid<BattleUnit>;
  private readonly queryBuffer: BattleUnit[] = [];
  private readonly party: Mercenary[];
  private readonly relationships: Relationship[];
  private readonly synergies: ActiveSynergy[];
  private readonly positiveSynergies: ActiveSynergy[];
  private readonly relationDeltaMap: Map<string, BattleRelationDelta> = new Map();
  private readonly breakdownMap: Map<string, CombatBreakdownEntry> = new Map();
  private readonly battleHighlights: string[] = [];
  private readonly calloutThrottle: Map<string, number> = new Map();

  private bumpCooldown = 0.8;
  private chemiTriggerIndex = 0;
  private chemiCount = 0;
  private idSeq = 1;
  /** 같은 시드면 관전과 스킵이 똑같은 전투가 된다 */
  private readonly rng: () => number;
  private tickDebt = 0;
  private cutinUntil = 0;
  private alliesTotal = 0;
  private enemiesTotal = 0;
  private enemiesKilled = 0;
  private soldiersTotal = 0;
  /** 아직 나타나지 않은 숨은 적 */
  private ambush: ForceGroup[] = [];
  private ambushAt = 0;
  public announcement: BattleAnnouncement | null = null;
  private announceUntil = 0;
  /** 호위 마차 / 성문 바리케이드. 섬멸전이면 없다 */
  private objectiveUnit: BattleUnit | null = null;
  private readonly objectiveKind: ContractObjective;
  private readonly objectiveDurationSec: number;
  /** 전투 초반에 한 번씩 던지는 대사 */
  private openingBarks: { unit: BattleUnit; at: number; text: string }[] = [];
  /** 겁쟁이 기질의 회피 시간 */
  private readonly flinch: Map<string, { until: number; next: number }> = new Map();

  constructor(party: Mercenary[], relationships: Relationship[], config: BattleConfig) {
    this.party = party;
    this.relationships = relationships;
    this.config = config;
    this.rng = createRng(config.seed ?? Math.floor(Math.random() * 2 ** 32));
    this.grid = new SpatialHashGrid<BattleUnit>(76);
    this.synergies = findActiveSynergies(party, relationships);
    this.positiveSynergies = this.synergies.filter((s) => s.relation.type !== 'nemesis');
    this.objectiveKind = config.objective ?? 'annihilate';
    this.objectiveDurationSec =
      config.objectiveDurationSec || OBJECTIVE_META[this.objectiveKind].defaultDurationSec;

    this.targetZoom = headcount(config.enemies) + headcount(config.allies) <= 60 ? 1.4 : 1.0;
    this.currentZoom = this.targetZoom;

    this.spawnProps();
    this.spawnAllies(party);
    for (const g of config.allies) this.spawnGroup(g, true);
    for (const g of config.enemies) {
      if (g.hidden) this.ambush.push(g);
      else this.spawnGroup(g, false);
    }
    this.spawnObjective();
    this.soldiersTotal = this.units.filter((u) => u.isAlly && !u.mercenaryId && !u.guestId && !u.isObjective).length;
    this.alliesTotal = this.units.filter((u) => u.isAlly && !u.isObjective).length;
    this.enemiesTotal = headcount(config.enemies);
    this.ambushAt = 7 + this.rng() * 4;
  }

  private cutinRunning(): boolean {
    return this.elapsedSeconds < this.cutinUntil;
  }

  private nextId(prefix: string): string {
    return `${prefix}_${this.idSeq++}`;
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
      this.relationDeltaMap.set(key, {
        sourceMercId: k1,
        targetMercId: k2,
        delta,
        reason,
      });
    }
  }

  private canHarmonizeThermal(aMercId?: string, bMercId?: string): boolean {
    if (!aMercId || !bMercId) return false;
    const mA = this.party.find((m) => m.id === aMercId);
    const mB = this.party.find((m) => m.id === bMercId);
    if (mA && WEAPONS[mA.weaponId]?.resolvesFireFrostClash) return true;
    if (mB && WEAPONS[mB.weaponId]?.resolvesFireFrostClash) return true;
    return this.relationships.some(
      (r) =>
        (r.type === 'lover' || r.type === 'best_friend') &&
        ((r.sourceId === aMercId && r.targetId === bMercId) ||
          (r.sourceId === bMercId && r.targetId === aMercId))
    );
  }

  private pushThrottledCallout(
    throttleKey: string,
    minInterval: number,
    callout: Omit<FloatingCallout, 'id'>
  ): void {
    const last = this.calloutThrottle.get(throttleKey) ?? -999;
    if (this.elapsedSeconds - last < minInterval) return;
    this.calloutThrottle.set(throttleKey, this.elapsedSeconds);
    if (this.callouts.length >= 62 && callout.kind === 'damage') return;
    this.callouts.push({ id: this.nextId('call'), ...callout });
  }

  private spawnProps(): void {
    const terrain = TERRAINS[this.config.terrainId];
    const { arenaWidth, arenaHeight } = this.config;
    const count = 14;
    for (let i = 0; i < count; i++) {
      const band = i % 2 === 0 ? 0.14 + this.rng() * 0.22 : 0.64 + this.rng() * 0.24;
      const x = arenaWidth * band;
      const y = 90 + this.rng() * (arenaHeight - 180);
      this.props.push({
        id: this.nextId('prop'),
        kind: terrain.propKind,
        x,
        y,
        radius: 22 + this.rng() * 10,
        scale: 0.85 + this.rng() * 0.45,
        tint: terrain.ambientTint,
      });
    }
  }

  private spawnAllies(party: Mercenary[]): void {
    const { arenaWidth, arenaHeight, terrainId } = this.config;
    const centerY = arenaHeight * 0.5;
    const spacing = Math.min(72, (arenaHeight - 220) / Math.max(1, party.length));

    let chemiPct = 0;
    for (const s of this.synergies) chemiPct += s.powerModifierPct;
    const chemiStatMult = Math.max(0.75, 1 + chemiPct / 160);

    party.forEach((merc, idx) => {
      const race = RACES[merc.raceId];
      const cls = CLASSES[merc.classId];
      const weapon = WEAPONS[merc.weaponId] ?? WEAPONS[cls.defaultWeaponId];
      const stats = computeMercenaryStats(merc, terrainId, this.config.weaponAtkBonusPct ?? 0);
      const vet = getVeteranBonus(merc);
      const vetMult = 1 + vet.statBoostPct / 100;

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

      const frontOffset = cls.isRanged ? -170 : -40;
      const startX = arenaWidth * 0.3 + frontOffset + (this.rng() - 0.5) * 26;
      const startY = centerY + (idx - (party.length - 1) / 2) * spacing;

      const agiSpeedMult = Math.max(0.7, 1 - (merc.stats.agi - 25) * 0.004);
      const perks = perksOf(merc);
      const perkLevels = perkLevelMapOf(merc);
      const skillInterval =
        Math.max(2.2, weapon.weaponSkill.cooldown * stats.skillCooldownMult) *
        (perks.includes('quick_cast') ? perkScaledValue('quick_cast', perkLevels.quick_cast ?? 1) : 1);

      const unit: BattleUnit = {
        id: this.nextId('ally'),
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
        weaponSkillCooldown: 1.0 + idx * 0.45,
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
        weaponOrbitRadius: 0,
        weaponOffsetX: 0,
        weaponOffsetY: 0,
        weaponGlowActive: false,
        attackTags: getMercenaryTags(merc),
        statusTag: null,
        statusTimer: 0,
        statusSourceId: null,
        x: startX,
        y: startY,
        vx: 0,
        vy: 0,
        z: 0,
        vz: 0,
        hp: Math.round(stats.hp * FT.mercHp * chemiStatMult * vetMult),
        maxHp: Math.round(stats.hp * FT.mercHp * chemiStatMult * vetMult),
        atk: Math.round(stats.atk * chemiStatMult * vetMult),
        def: Math.round(stats.def * vetMult),
        spd: stats.spd,
        range: stats.range,
        critRate: Math.min(0.85, stats.critRate + vet.accuracyBonus * 0.005),
        cleaveRadius: cls.cleaveRadius + weapon.cleaveBonus,
        knockbackPower:
          cls.knockbackPower + weapon.knockbackBonus + Math.round(merc.stats.str * 0.9),
        attackCooldown: this.rng() * 0.25,
        attackInterval: cls.attackInterval * agiSpeedMult,
        radius: 17 * race.scale,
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
        scale: race.scale * 1.15,
        isRanged: cls.isRanged || weapon.style === 'bow' || weapon.style === 'crossbow' || weapon.style.includes('staff'),
        canLeap: cls.canLeap,
        isFlying: false,
        isHealer: merc.classId === 'cleric',
        ...NO_AURA,
        kills: 0,
        targetId: null,
      };
      this.applyGrudge(unit, merc);
      this.queueOpeningBark(unit, idx);
      this.units.push(unit);
    });

    // 수호의 맹세: 시작할 때 동료 모두에게 보호막
    const shield = this.units
      .filter((u) => u.perks.includes('guardian'))
      .reduce((sum, u) => sum + Math.round(u.maxHp * perkScaledValue('guardian', this.perkLv(u, 'guardian'))), 0);
    if (shield > 0) for (const u of this.units) u.shieldHp += shield;
  }

  /** 이번 상대에게 원한이 있는 용병은 더 세게, 더 날카롭게 싸운다 */
  private applyGrudge(u: BattleUnit, merc: Mercenary): void {
    const faction = this.config.factionName;
    if (!faction) return;
    const intensity = Math.max(0, ...merc.grudges.filter((g) => g.factionName === faction).map((g) => g.intensity));
    const pct = computeGrudgeBonusPct(intensity);
    if (pct <= 0) return;
    u.atk *= 1 + pct / 100;
    u.critRate = Math.min(0.85, u.critRate + pct * 0.003);
    u.grudgeBonusPct = pct;
    u.grudgeFaction = faction;
    this.battleHighlights.push(`${merc.name}이(가) ${faction}에 대한 원한을 불태웠습니다. (공격 +${pct}%)`);
  }

  /** 한 사람당 하나만: 원한이 가장 앞서고, 그다음 지형과 무기에 맞는 기벽 */
  private queueOpeningBark(u: BattleUnit, idx: number): void {
    const quirks = u.personality?.quirks ?? [];
    const { terrainId } = this.config;
    const text = u.grudgeFaction
      ? GRUDGE_OPENING_BARK(u.grudgeFaction)
      : terrainId === 'night' && quirks.includes('nocturnal')
      ? QUIRK_BARKS.nocturnal
      : terrainId === 'swamp' && quirks.includes('swamp_immune')
      ? QUIRK_BARKS.swamp_immune
      : u.isHeirloomWeapon && quirks.includes('heirloom_refusal')
      ? QUIRK_BARKS.heirloom_refusal
      : undefined;
    if (text) this.openingBarks.push({ unit: u, at: Math.min(1.2, 0.45 + idx * 0.15), text });
  }

  /** 용병 머리 위의 만화 대사 */
  private bark(u: BattleUnit, key: string, minInterval: number, text: string | undefined): void {
    if (!u.mercenaryId || !text) return;
    this.pushThrottledCallout(`bark_${key}_${u.id}`, minInterval, {
      kind: 'bark',
      x: u.x,
      y: u.y - u.z - u.radius * 3.8,
      vy: -14,
      text,
      color: '#fef3c7',
      isCrit: false,
      life: 1.3,
      maxLife: 1.3,
    });
  }

  private isBerserking(u: BattleUnit): boolean {
    return u.combatTemperament === 'berserker' && u.hp <= u.maxHp * 0.5;
  }

  /** 호위전의 마차나 방어전의 성문을 세운다. 싸우지 않고, 병력 집계에도 들어가지 않는다 */
  private spawnObjective(): void {
    if (this.objectiveKind === 'annihilate') return;
    const wagon = this.objectiveKind === 'escort';
    const { arenaHeight, power } = this.config;
    const hp = Math.round(power * (wagon ? OBJECTIVE_TUNING.wagonHpMult : OBJECTIVE_TUNING.gateHpMult));
    const unit: BattleUnit = {
      id: this.nextId('objective'),
      name: wagon ? '상단 마차' : '성문 바리케이드',
      isAlly: true,
      isObjective: wagon ? 'wagon' : 'gate',
      classId: 'warrior',
      weaponStyle: 'hammer',
      weaponColor: 0x57534e,
      isHeirloomWeapon: false,
      perks: [],
      perkLevels: {},
      frenzy: 0,
      unyieldingUsed: false,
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
      x: wagon ? OBJECTIVE_TUNING.wagonStartX : OBJECTIVE_TUNING.gateX,
      y: arenaHeight * 0.5,
      vx: 0,
      vy: 0,
      z: 0,
      vz: 0,
      hp,
      maxHp: hp,
      atk: 0,
      def: wagon ? 8 : 12,
      spd: 0,
      range: 0,
      critRate: 0,
      cleaveRadius: 0,
      knockbackPower: 0,
      attackCooldown: 0,
      attackInterval: 1,
      radius: wagon ? 30 : 34,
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
      bodyColor: 0x92400e,
      accentColor: 0xfbbf24,
      scale: wagon ? 1.45 : 1.55,
      isRanged: false,
      canLeap: false,
      isFlying: false,
      enemySpriteId: wagon ? 'map_token_wagon' : 'prop_barricade',
      ...NO_AURA,
      kills: 0,
      targetId: null,
    };
    this.objectiveUnit = unit;
    this.units.push(unit);
  }

  private wagonGoalX(): number {
    return this.config.arenaWidth - OBJECTIVE_TUNING.wagonGoalMargin;
  }

  private wagonBaseSpeed(): number {
    return (this.wagonGoalX() - OBJECTIVE_TUNING.wagonStartX) / this.objectiveDurationSec;
  }

  /** 마차는 적에게 둘러싸이면 멈추고, 가까이 있으면 느려진다 */
  private advanceWagon(wagon: BattleUnit, dt: number): void {
    let close = 0;
    let near = 0;
    for (const e of this.units) {
      if (e.isAlly || e.state === 'dead') continue;
      const d = Math.hypot(e.x - wagon.x, e.y - wagon.y);
      if (d <= 75) close++;
      if (d <= 105) near++;
    }
    const pace = close >= 3 ? 0 : near >= 1 ? 0.35 : 1;
    wagon.state = pace > 0 ? 'move' : 'idle';
    wagon.x = Math.min(this.wagonGoalX(), wagon.x + this.wagonBaseSpeed() * pace * dt);
  }

  /** 적, 아군 병사, 다른 길드의 용병을 한 무리 세운다 */
  private spawnGroup(group: ForceGroup, isAlly: boolean, ambush = false): void {
    const { arenaWidth, arenaHeight, terrainId, power } = this.config;
    const ambientTag = TERRAINS[terrainId].ambientTag ?? null;
    const guest = group.guest;
    const spec = specOf(group, isAlly ? 'ally' : 'enemy');
    if (!guest && !spec) return;
    const cls = guest ? CLASSES[guest.classId] : undefined;
    const weapon = guest ? WEAPONS[guest.weaponId] : undefined;
    const race = guest ? RACES[guest.raceId] : undefined;
    const isRanged = cls ? cls.isRanged : spec!.range > 100;

    const sidePower = isAlly ? power : power * (this.config.enemyPowerMult ?? 1);
    const hp = Math.round(
      sidePower *
        (guest ? (isAlly ? FT.guestHp : FT.rivalHp) : isAlly ? FT.soldierHp * spec!.hp : FT.enemyHp * spec!.hp)
    );
    const atk = Math.max(
      2,
      Math.round(
        sidePower *
          (guest ? (isAlly ? FT.guestAtk : FT.rivalAtk) : isAlly ? FT.soldierAtk * spec!.atk : FT.enemyAtk * spec!.atk)
      )
    );
    const scale = race ? race.scale * 1.1 : spec!.size;
    const spd = cls ? cls.baseStats.spd : spec!.spd;

    for (let i = 0; i < group.count; i++) {
      const depth = isAlly ? (isRanged ? 0.19 : 0.33) : isRanged ? 0.78 : 0.64;
      let x = arenaWidth * (depth + this.rng() * 0.08);
      let y = arenaHeight * (group.count === 1 ? 0.4 + this.rng() * 0.2 : 0.16 + ((i + this.rng() * 0.7) / group.count) * 0.68);
      if (ambush) {
        // 숨은 적은 오른쪽 위나 아래 모퉁이에서 들이닥친다
        x = arenaWidth * (0.72 + this.rng() * 0.2);
        y = arenaHeight * (i % 2 === 0 ? 0.1 + this.rng() * 0.08 : 0.82 + this.rng() * 0.08);
      }
      const unitHp = Math.round(hp * (group.count > 1 ? 0.94 + this.rng() * 0.12 : 1));

      this.units.push({
        id: this.nextId(isAlly ? 'ally' : 'enemy'),
        name: groupName(group, isAlly ? 'ally' : 'enemy'),
        isAlly,
        guestId: guest?.id,
        raceId: guest?.raceId,
        personality: guest && GUEST_PERSONALITY,
        classId: guest?.classId ?? spec!.classId,
        weaponStyle: weapon?.style ?? spec!.weapon,
        weaponSpriteKey: weapon?.spriteKey,
        weaponColor: weapon?.bladeColor ?? 0x57534e,
        weaponGlowColor: weapon?.glowColor,
        isHeirloomWeapon: false,
        perks: [],
        perkLevels: {},
        frenzy: 0,
        unyieldingUsed: false,
        weaponSkill: weapon?.weaponSkill,
        weaponSkillCooldown: weapon ? 2 + this.rng() * 2 : 999,
        weaponSkillInterval: weapon ? weapon.weaponSkill.cooldown * 1.15 : 999,
        skillPowerMult: guest ? 1.3 : 1,
        comboEfficiency: 1,
        evasion: 0.02,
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
        statusTag: isAlly ? null : ambientTag,
        statusTimer: !isAlly && ambientTag ? 999 : 0,
        statusSourceId: null,
        x,
        y,
        vx: 0,
        vy: 0,
        z: spec?.flying ? AIR.cruise : 0,
        vz: 0,
        hp: unitHp,
        maxHp: unitHp,
        atk,
        def: 0,
        spd: spd * (0.94 + this.rng() * 0.12),
        range: cls?.baseStats.range ?? spec!.range,
        critRate: 0.05,
        cleaveRadius: cls ? cls.cleaveRadius * 0.8 : spec!.cleave ?? 32,
        knockbackPower: spec?.boss ? 150 : cls ? 120 : 50,
        attackCooldown: 0.3 + this.rng() * 0.5,
        attackInterval: cls?.attackInterval ?? spec!.interval ?? 1.05 + this.rng() * 0.25,
        radius: (guest ? 17 : 13) * scale,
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
        bodyColor: race?.bodyColor ?? 0x78716c,
        accentColor: guest ? (isAlly ? 0xf8fafc : 0xe11d48) : 0x44403c,
        scale,
        isRanged,
        canLeap: cls?.canLeap ?? false,
        isFlying: Boolean(spec?.flying),
        isBoss: Boolean(spec?.boss) && !isAlly,
        hunt: guest ? guestHunt(guest.classId) : spec!.hunt,
        isArmored: spec?.armored,
        isHealer: spec?.healer ?? guest?.classId === 'cleric',
        isStrong: spec?.strong ?? Boolean(guest),
        bounty: group.bounty,
        ...NO_AURA,
        retargetTimer: this.rng() * 0.25,
        special: spec?.special,
        specialCooldown: spec?.special ? 1.5 + this.rng() * 3 : 0,
        enemySpriteId: spec?.sprite,
        kills: 0,
        targetId: null,
      });
    }
  }

  /** 화면에서 그림을 미리 불러올 수 있도록 숨은 적까지 알려 준다 */
  public get upcomingGroups(): ForceGroup[] {
    return this.ambush;
  }

  /** 숨은 적이 모습을 드러낸다 */
  private revealAmbush(): void {
    const group = this.ambush.shift();
    if (!group) return;
    this.spawnGroup(group, false, true);
    this.ambushAt = this.elapsedSeconds + 5;
    const name = groupName(group, 'enemy');
    this.announcement = {
      id: this.nextId('ann'),
      title: group.guest
        ? `적에게 고용된 용병, ${group.guest.epithet} ${name}!`
        : `숨어 있던 ${name}${group.count > 1 ? ` ${group.count}마리` : ''}!`,
      line: group.guest ? group.line ?? '돈을 먼저 낸 쪽이 그쪽이 아니라서 말이야.' : ENEMY_KINDS[group.kind as keyof typeof ENEMY_KINDS].desc,
    };
    this.announceUntil = this.elapsedSeconds + 3.2;
    this.shakeIntensity = 9;
  }

  /**
   * 관전용. 타격 정지와 슬로 모션은 전투 시간이 흐르는 속도만 바꾸고,
   * 전투 자체는 항상 같은 간격(TICK)으로 진행해 스킵과 결과가 같다.
   */
  public step(rawDt: number): void {
    if (this.finished) {
      // 전투가 끝난 뒤에는 남은 이펙트만 사라지게 해 마지막 장면이 또렷이 보이게 한다
      this.updateVfxAndCallouts(Math.min(rawDt, 0.05));
      return;
    }

    const clampedDt = Math.min(rawDt, 0.05);
    this.currentZoom += (this.targetZoom - this.currentZoom) * Math.min(1, clampedDt * 4.5);

    if (this.shakeIntensity > 0) {
      this.shakeIntensity = Math.max(0, this.shakeIntensity - clampedDt * 38);
    }

    let simScale = 1.0;
    if (this.slowMoTimer > 0) {
      this.slowMoTimer = Math.max(0, this.slowMoTimer - clampedDt);
      simScale = 0.2;
      if (this.slowMoTimer <= 0) {
        this.activeCutin = null;
      }
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - clampedDt);
      this.updateVfxAndCallouts(clampedDt * 0.35);
      return;
    }

    this.tickDebt += clampedDt * simScale;
    while (this.tickDebt >= TICK && !this.finished && this.hitstopTimer <= 0) {
      this.tickDebt -= TICK;
      this.tick(TICK);
    }
  }

  private tick(dt: number): void {
    this.elapsedSeconds += dt;
    if (this.bumpCooldown > 0) this.bumpCooldown = Math.max(0, this.bumpCooldown - dt);

    // 1) Spatial Hash Grid 갱신
    this.grid.clear();
    let alliesAlive = 0;
    let mercsAlive = 0;
    let enemiesAlive = 0;

    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[i];
      if (u.state === 'dead') continue;
      if (!u.isAlly) enemiesAlive++;
      else if (!u.isObjective) alliesAlive++;
      if (u.mercenaryId) mercsAlive++;
      this.grid.insert(u);
    }

    // 보이는 적이 다 쓰러졌으면 숨은 적이 바로 나온다
    if (this.ambush.length > 0 && (this.elapsedSeconds >= this.ambushAt || enemiesAlive === 0)) {
      this.revealAmbush();
      return;
    }
    if (this.announcement && this.elapsedSeconds >= this.announceUntil) this.announcement = null;

    const objective = this.objectiveUnit;
    if (objective && (objective.state === 'dead' || objective.hp <= 0)) {
      return this.finalizeBattle(false, 'objective_failed');
    }
    if (mercsAlive === 0) return this.finalizeBattle(false, 'wiped');
    if (enemiesAlive === 0 && this.ambush.length === 0) return this.finalizeBattle(true, 'cleared');
    if (objective?.isObjective === 'gate' && this.elapsedSeconds >= this.objectiveDurationSec) {
      return this.finalizeBattle(true, 'objective_complete');
    }
    if (this.elapsedSeconds >= 90) return this.finalizeBattle(false, 'timeout');
    // 부대가 무너지면 남은 인원이 철수한다 (패배하더라도 전멸은 피할 수 있음)
    // 지킬 것이 남아 있는 호위·방어전에서는 철수하지 않는다
    if (!objective && this.alliesTotal >= 4 && alliesAlive <= this.alliesTotal * FT.retreatRatio) {
      return this.finalizeBattle(false, 'retreated');
    }

    if (this.chemiGauge >= 100 && this.positiveSynergies.length > 0 && !this.cutinRunning()) {
      this.triggerChemiScreenWipe();
    }

    this.applyAuras(dt);

    while (this.openingBarks.length > 0 && this.openingBarks[0].at <= this.elapsedSeconds) {
      const { unit, text } = this.openingBarks.shift()!;
      if (unit.state !== 'dead') this.bark(unit, 'open', 99, text);
    }

    if (objective?.isObjective === 'wagon') {
      this.advanceWagon(objective, dt);
      if (objective.x >= this.wagonGoalX()) return this.finalizeBattle(true, 'objective_complete');
    }

    // 2) 유닛 갱신
    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[i];
      if (u.state === 'dead') continue;
      this.updateUnit(u, dt);
    }

    // 3) VFX & 콜아웃 갱신
    this.updateVfxAndCallouts(dt);
  }

  /** 기수와 전사가 둘레 아군에게 주는 효과 */
  private applyAuras(dt: number): void {
    const living = this.units.filter((u) => u.state !== 'dead');
    for (const u of living) {
      u.auraAtk = 1;
      u.auraSpeed = 1;
      u.auraTaken = 1;
      if (u.cryTimer > 0) u.cryTimer -= dt;
    }
    for (const src of living) {
      if (!src.raceId) continue;
      if (src.classId === 'bannerman') {
        for (const u of living) {
          if (u.isAlly !== src.isAlly || u === src || Math.hypot(u.x - src.x, u.y - src.y) > FT.bannerRadius) continue;
          u.auraAtk = FT.bannerAtk;
          u.auraSpeed = FT.bannerSpeed;
        }
      } else if (src.classId === 'warrior') {
        for (const u of living) {
          if (u.isAlly !== src.isAlly || u === src || Math.hypot(u.x - src.x, u.y - src.y) > FT.guardRadius) continue;
          u.auraTaken = FT.guardTaken;
        }
      }
    }
  }

  /** 치유하는 사람은 다친 아군을 찾아가 살린다. 할 일이 없으면 false */
  private updateHealer(u: BattleUnit, dt: number): boolean {
    let patient: BattleUnit | null = null;
    let worst = 0.9;
    for (const a of this.units) {
      if (a.isAlly !== u.isAlly || a.state === 'dead' || a === u) continue;
      const ratio = a.hp / a.maxHp;
      if (a.isObjective && ratio >= 0.85) continue;
      if (ratio < worst) {
        worst = ratio;
        patient = a;
      }
    }
    if (!patient) return false;
    const dx = patient.x - u.x;
    const dy = patient.y - u.y;
    const dist = Math.hypot(dx, dy) || 0.001;
    u.facing = dx >= 0 ? 1 : -1;
    if (dist > u.range) {
      u.state = 'move';
      u.x += (dx / dist) * u.spd * u.auraSpeed * dt;
      u.y += (dy / dist) * u.spd * u.auraSpeed * dt;
      this.clampToArena(u);
      return true;
    }
    u.state = 'idle';
    if (u.attackCooldown > 0) return true;
    u.attackCooldown = u.attackInterval;
    u.weaponThrust = 8;
    u.squashY = 1.15;
    const rate = u.raceId ? FT.clericHeal * (0.75 + u.skillPowerMult * 0.25) : u.isAlly ? FT.acolyteHeal : FT.shamanHeal;
    this.healUnit(u, patient, rate);
    return true;
  }

  private healUnit(healer: BattleUnit, patient: BattleUnit, rate: number): void {
    const amount = Math.min(
      patient.maxHp - patient.hp,
      Math.round(
        patient.maxHp *
          rate *
          (patient.isBoss ? FT.bossHealRate : 1) *
          (patient.isObjective ? OBJECTIVE_TUNING.objectiveHealRatio : 1)
      )
    );
    if (amount <= 0) return;
    patient.hp += amount;
    const bd = healer.mercenaryId ? this.breakdownMap.get(healer.mercenaryId) : undefined;
    if (bd) bd.healingDone += amount;
    this.vfx.push({
      id: this.nextId('heal'),
      kind: 'heal',
      x: patient.x,
      y: patient.y - patient.radius,
      angle: 0,
      radius: 26,
      color: patient.isAlly ? 0x4ade80 : 0xc084fc,
      life: 0.45,
      maxLife: 0.45,
    });
    this.pushThrottledCallout(`heal_${patient.id}`, 0.5, {
      kind: 'damage',
      x: patient.x,
      y: patient.y - 30 - patient.z,
      vy: -30,
      text: `+${amount}`,
      color: patient.isAlly ? '#86efac' : '#d8b4fe',
      isCrit: false,
      life: 0.7,
      maxLife: 0.7,
    });
  }

  private perkLv(u: BattleUnit, id: PerkId): number {
    return u.perkLevels[id] ?? 1;
  }

  /** 능력과 적 특징에 따른 피해 배율 */
  private situationalMult(attacker: BattleUnit, victim: BattleUnit, isSkill: boolean): number {
    const has = (id: PerkId) => attacker.perks.includes(id);
    const scaled = (id: PerkId) => perkScaledValue(id, this.perkLv(attacker, id));
    const hpRatio = victim.hp / victim.maxHp;
    let mult = (1 + attacker.frenzy) * attacker.auraAtk * (attacker.cryTimer > 0 ? WAR_CRY_ATK : 1);
    // 이름 있는 용병은 직업마다 잘 잡는 상대가 있다
    if (attacker.raceId) {
      if (attacker.classId === 'rogue' && victim.isRanged) mult *= FT.rogueVsBackline;
      if (attacker.classId === 'archer' && victim.isFlying) mult *= FT.archerVsFlying;
      if (attacker.classId === 'barbarian' && victim.isStrong) mult *= FT.barbarianVsStrong;
    }
    if (has('giant_hunter') && victim.isStrong) mult *= scaled('giant_hunter');
    if (has('backstab') && victim.isRanged) mult *= scaled('backstab');
    if (has('first_strike') && hpRatio > PERK_TUNING.firstStrikeHp) mult *= scaled('first_strike');
    if (has('finisher') && hpRatio < PERK_TUNING.finisherHp) mult *= scaled('finisher');
    if (has('armor_break')) mult *= scaled('armor_break');
    else if (victim.isArmored && !isSkill) mult *= FT.armoredMult;
    if (victim.isFlying && has('sky_piercer')) mult *= scaled('sky_piercer');
    if (attacker.special === 'swarm') {
      const { radius, mult: each } = SPECIALS.swarm;
      const pack = this.units.filter(
        (o) => o.special === 'swarm' && o.state !== 'dead' && Math.hypot(o.x - attacker.x, o.y - attacker.y) < radius
      ).length;
      mult *= 1 + Math.min(5, pack - 1) * each;
    }
    if (this.isBerserking(attacker)) mult *= 1.18;
    if (attacker.mercenaryId && attacker.personality?.quirks.includes('giant_slayer') && (victim.isStrong || victim.isBoss)) {
      mult *= 1.15;
      this.bark(attacker, 'giant', 9, QUIRK_BARKS.giant_slayer);
    }
    return mult;
  }

  /** 능력이 발동한 순간 머리 위에 이름을 띄운다 */
  private callPerk(u: BattleUnit, id: PerkId, interval = 1.6): void {
    this.pushThrottledCallout(`perk_${u.id}_${id}`, interval, {
      kind: 'skill',
      x: u.x,
      y: u.y - u.z - u.radius * 3.2,
      vy: -22,
      text: `${PERKS[id].icon} ${PERKS[id].name}!`,
      color: '#fde047',
      isCrit: true,
      life: 0.9,
      maxLife: 0.9,
    });
  }

  private updateUnit(u: BattleUnit, dt: number): void {
    if (u.hitFlashTimer > 0) u.hitFlashTimer = Math.max(0, u.hitFlashTimer - dt);
    if (u.knockbackTimer > 0) u.knockbackTimer = Math.max(0, u.knockbackTimer - dt);
    // 목표 오브젝트는 맞은 흔적만 되돌리고, 스스로 움직이거나 공격하지 않는다 (마차 전진은 advanceWagon)
    if (u.isObjective) {
      u.squashX += (1 - u.squashX) * Math.min(1, dt * 14);
      u.squashY += (1 - u.squashY) * Math.min(1, dt * 14);
      return;
    }
    const berserking = this.isBerserking(u);
    if (berserking) this.bark(u, 'berserk', 10, TEMPERAMENT_BARKS.berserker);
    if (u.attackCooldown > 0) u.attackCooldown = Math.max(0, u.attackCooldown - dt * (berserking ? 1.2 : 1));
    if (u.weaponSkill && u.weaponSkillCooldown > 0) {
      u.weaponSkillCooldown = Math.max(0, u.weaponSkillCooldown - dt);
    }

    // 상태 태그 지속시간 감쇠 (늪지 상시 wet 제외)
    if (u.statusTag && u.statusTimer < 500) {
      u.statusTimer -= dt;
      if (u.statusTimer <= 0) {
        u.statusTag = TERRAINS[this.config.terrainId].ambientTag ?? null;
        u.statusTimer = u.statusTag ? 999 : 0;
        u.statusSourceId = null;
      }
    }

    u.squashX += (1 - u.squashX) * Math.min(1, dt * 14);
    u.squashY += (1 - u.squashY) * Math.min(1, dt * 14);
    u.weaponThrust += (0 - u.weaponThrust) * Math.min(1, dt * 16);

    if (u.state !== 'skill') {
      u.weaponOffsetX += (0 - u.weaponOffsetX) * Math.min(1, dt * 14);
      u.weaponOffsetY += (0 - u.weaponOffsetY) * Math.min(1, dt * 14);
      u.weaponOrbitRadius = 0;
      u.weaponGlowActive = false;
    }

    if (u.specialCooldown > 0) u.specialCooldown -= dt;
    if (u.isFlying) {
      u.groundedTimer = Math.max(0, u.groundedTimer - dt);
      // 하늘에서 쏘는 적은 높이 머물고, 달려드는 적은 때리는 순간에만 내려온다
      const striking = u.state === 'windup' || u.state === 'strike' || u.state === 'recover';
      const height =
        u.groundedTimer > 0
          ? 0
          : striking && !u.isRanged
          ? AIR.swoop
          : AIR.cruise + Math.sin(this.elapsedSeconds * 5 + u.x * 0.05) * 6;
      u.z += (height - u.z) * Math.min(1, dt * (height < u.z ? 11 : 3.5));
    } else if (u.z > 0 || u.vz !== 0) {
      u.vz -= 820 * dt;
      u.z += u.vz * dt;
      if (u.z <= 0) {
        u.z = 0;
        u.vz = 0;
        u.squashX = 1.24;
        u.squashY = 0.78;
      }
    }

    if (u.knockbackTimer > 0 && u.state !== 'skill') {
      u.x += u.vx * dt;
      u.y += u.vy * dt;
      u.vx *= Math.pow(0.06, dt);
      u.vy *= Math.pow(0.06, dt);
      this.clampToArena(u);
      return;
    }

    // 무기 고유 액티브 스킬 진행 중
    if (u.state === 'skill' && u.activeSkillMotion && u.weaponSkill) {
      this.updateActiveSkill(u, dt);
      return;
    }

    if (u.state === 'cast') {
      u.stateTimer -= dt;
      u.squashX = 0.86;
      u.squashY = 1.18;
      if (u.stateTimer <= 0) this.releaseSpecial(u);
      return;
    }

    if (u.state === 'dash') {
      u.stateTimer -= dt;
      u.x += u.vx * dt;
      u.y += u.vy * dt;
      this.clampToArena(u);
      if (u.stateTimer <= 0) {
        const { radius, mult } = SPECIALS[u.special!];
        u.vx = 0;
        u.vy = 0;
        this.hitArea(u, u.x, u.y, radius, mult);
        u.state = 'recover';
        u.stateTimer = 0.2;
      }
      return;
    }

    if (u.state === 'windup') {
      u.stateTimer -= dt;
      u.weaponSwingAngle = -1.35 * u.facing;
      u.squashX = 0.88;
      u.squashY = 1.14;
      if (u.stateTimer <= 0) {
        this.performStrike(u);
        // 가시 갑옷에 되맞아 쓰러졌을 수 있다
        if (u.hp <= 0) return;
        u.state = 'strike';
        u.stateTimer = 0.09;
      }
      return;
    }

    if (u.state === 'strike') {
      u.stateTimer -= dt;
      u.weaponSwingAngle = 1.65 * u.facing;
      if (u.stateTimer <= 0) {
        u.state = 'recover';
        u.stateTimer = 0.12;
      }
      return;
    }

    if (u.state === 'recover') {
      u.stateTimer -= dt;
      u.weaponSwingAngle *= Math.pow(0.02, dt);
      if (u.stateTimer <= 0) {
        u.state = 'idle';
        u.weaponSwingAngle = 0;
      }
      return;
    }

    const wantsHeal = u.isHealer && !u.healSilenced;
    // 신성 고리처럼 부대 전체를 돕는 스킬은 표적과 상관없이 쓴다
    if (u.weaponSkill && u.weaponSkillCooldown <= 0 && SUPPORT_MOTIONS.has(u.weaponSkill.motion)) {
      const near = this.units.filter(
        (a) =>
          a.isAlly === u.isAlly &&
          a.state !== 'dead' &&
          !(a.isObjective && u.weaponSkill!.motion === 'war_cry') &&
          Math.hypot(a.x - u.x, a.y - u.y) < u.weaponSkill!.radius
      );
      const useful =
        u.weaponSkill.motion === 'war_cry'
          ? near.length >= 2 && near.some((a) => a.state === 'windup' || a.state === 'strike' || a.state === 'recover')
          : near.some((a) => a.hp < a.maxHp * 0.8);
      if (useful) {
        this.startWeaponSkill(u);
        return;
      }
    }
    if (wantsHeal && this.updateHealer(u, dt)) return;

    const searchRadius = 1250;
    let target: BattleUnit | null = null;

    if (u.mercenaryId) {
      // 1) 기존 고정 타겟이 살아있으면 끝까지 추격/점사
      if (u.targetId) {
        const existing = this.units.find(
          (cand) => cand.id === u.targetId && cand.state !== 'dead' && !cand.isAlly
        );
        // 손이 닿지 않는 하늘의 적을 쫓아다니지 않는다
        if (existing && (u.canLeap || this.canReach(u, existing))) target = existing;
      }
      // 2) 직업과 성향이 정한 표적
      if (!target) target = this.pickStanceTarget(u, searchRadius);
    }

    if (!u.mercenaryId) target = this.pickForceTarget(u, dt);

    if (!target) {
      target = this.grid.findNearest(
        u.x,
        u.y,
        searchRadius,
        (other) => other.state !== 'dead' && other.isAlly !== u.isAlly
      );
    }

    if (!target) {
      u.state = 'idle';
      return;
    }

    u.targetId = target.id;
    const dx = target.x - u.x;
    const dy = target.y - u.y;
    const dist = Math.hypot(dx, dy) || 0.001;
    u.aimAngle = Math.atan2(dy, dx);
    u.facing = dx >= 0 ? 1 : -1;

    // 겁쟁이 기질: 체력 30% 미만에서 적이 코앞이면 잠깐 물러났다가 다시 싸운다
    if (u.combatTemperament === 'cowardly' && u.hp < u.maxHp * 0.3 && this.flinchAway(u, dt)) return;

    // 무기 고유 액티브 스킬 발동 체크 (사거리 여유 포함)
    if (u.weaponSkill && u.weaponSkillCooldown <= 0 && !SUPPORT_MOTIONS.has(u.weaponSkill.motion)) {
      const skillCastRange =
        u.weaponSkill.motion === 'shadow_ambush'
          ? 420
          : u.weaponSkill.motion === 'earthshatter_leap'
          ? 240
          : Math.max(u.range + 45, u.weaponSkill.radius * 0.95);

      if (dist <= skillCastRange) {
        this.startWeaponSkill(u);
        return;
      }
    }

    if (u.special && u.specialCooldown <= 0 && this.startSpecial(u, target, dist)) return;

    const effectiveRange = u.range + target.radius;
    if (dist <= effectiveRange) {
      // 하늘에 떠 있는 적: 도적과 야만전사는 뛰어올라 베고, 나머지는 내려올 때를 기다린다
      if (!this.canReach(u, target)) {
        if (u.canLeap && u.z === 0 && u.attackCooldown <= 0) {
          u.vz = AIR.leapVz;
          u.state = 'windup';
          u.stateTimer = AIR.leapStrike;
          u.attackCooldown = u.attackInterval / u.auraSpeed;
        } else if (u.z === 0) {
          u.state = 'idle';
          u.weaponSwingAngle = 0;
        }
        return;
      }
      if (u.attackCooldown <= 0) {
        u.state = 'windup';
        u.stateTimer = u.isAlly ? 0.12 : 0.16;
        u.attackCooldown = u.attackInterval / u.auraSpeed;
      } else {
        u.state = 'idle';
        u.weaponSwingAngle = Math.sin(this.elapsedSeconds * 4) * 0.08;
      }
    } else {
      u.state = 'move';
      if (u.canLeap && u.z === 0 && dist > 85 && dist < 175 && this.rng() < dt * 2.2) {
        u.vz = 230;
      }

      const moveSpeed = (u.statusTag === 'frost' ? u.spd * 0.65 : u.spd) * u.auraSpeed;
      const moveVx = (dx / dist) * moveSpeed;
      const moveVy = (dy / dist) * moveSpeed;

      const neighbors = this.grid.queryRadius(u.x, u.y, u.radius * 2.1, this.queryBuffer);
      let sepX = 0;
      let sepY = 0;
      for (let i = 0; i < neighbors.length; i++) {
        const n = neighbors[i];
        if (n === u) continue;
        const ndx = u.x - n.x;
        const ndy = u.y - n.y;
        const ndSq = ndx * ndx + ndy * ndy;
        if (ndSq > 0.01 && ndSq < (u.radius + n.radius) * (u.radius + n.radius)) {
          const nd = Math.sqrt(ndSq);
          const push = (u.radius + n.radius - nd) / (u.radius + n.radius);
          sepX += (ndx / nd) * push * 135;
          sepY += (ndy / nd) * push * 135;

          if (u.isAlly && n.isAlly && this.bumpCooldown <= 0 && nd < (u.radius + n.radius) * 0.72) {
            this.handleAllyBump(u, n);
          }
        }
      }

      u.x += (moveVx + sepX) * dt;
      u.y += (moveVy + sepY) * dt;
      this.clampToArena(u);
    }
  }

  /** 겁먹고 물러나는 중이면 true. 0.6초 물러난 뒤에는 한동안 버틴다 */
  private flinchAway(u: BattleUnit, dt: number): boolean {
    const threat = this.grid.findNearest(u.x, u.y, 105, (o) => o.state !== 'dead' && o.isAlly !== u.isAlly);
    let f = this.flinch.get(u.id);
    if (threat && (!f || this.elapsedSeconds >= f.next)) {
      f = { until: this.elapsedSeconds + 0.6, next: this.elapsedSeconds + 2.6 };
      this.flinch.set(u.id, f);
      this.bark(u, 'coward', 9, TEMPERAMENT_BARKS.cowardly);
    }
    if (!threat || !f || this.elapsedSeconds >= f.until) return false;
    const dx = threat.x - u.x;
    const dy = threat.y - u.y;
    const dist = Math.hypot(dx, dy) || 0.001;
    u.state = 'move';
    u.x -= (dx / dist) * u.spd * 0.9 * dt;
    u.y -= (dy / dist) * u.spd * 0.9 * dt;
    this.clampToArena(u);
    return true;
  }

  /** 땅에서 휘두른 무기는 높이 떠 있는 상대에게 닿지 않는다. 뛰어오르면 닿는다 */
  private canReach(attacker: BattleUnit, victim: BattleUnit): boolean {
    return (
      attacker.isRanged ||
      attacker.isFlying ||
      attacker.perks.includes('sky_piercer') ||
      victim.z - attacker.z < AIR.reach
    );
  }

  private callSpecial(u: BattleUnit, text: string, color = '#fca5a5'): void {
    this.pushThrottledCallout(`special_${u.name}_${text}`, 1.2, {
      kind: 'skill',
      x: u.x,
      y: u.y - u.z - u.radius * 3.4,
      vy: -20,
      text,
      color,
      isCrit: true,
      life: 0.9,
      maxLife: 0.9,
    });
  }

  /** 종류마다 다른 공격을 시작한다. 시작했으면 true */
  private startSpecial(u: BattleUnit, target: BattleUnit, dist: number): boolean {
    const id = u.special!;
    const spec = SPECIALS[id];
    const dash = (speed: number, maxTime: number) => {
      u.stateTimer = Math.min(maxTime, Math.max(0.12, (dist - target.radius) / speed));
      u.vx = Math.cos(u.aimAngle) * speed;
      u.vy = Math.sin(u.aimAngle) * speed;
    };
    const warn = (kind: 'warning' | 'aim_line', x: number, y: number) =>
      this.vfx.push({
        id: this.nextId('warn'),
        kind,
        x,
        y,
        targetX: target.x,
        targetY: target.y,
        angle: 0,
        radius: spec.radius,
        color: 0xe11d48,
        life: spec.cast,
        maxLife: spec.cast,
      });

    switch (id) {
      case 'slam':
        if (dist > spec.radius * 0.9) return false;
        u.specialX = u.x;
        u.specialY = u.y;
        warn('warning', u.x, u.y);
        break;
      case 'fireball': {
        // 사람이 가장 많이 몰린 곳
        const foes = this.units.filter((c) => c.isAlly !== u.isAlly && c.state !== 'dead');
        if (foes.length === 0) return false;
        const crowd = (c: BattleUnit) => foes.filter((o) => Math.hypot(o.x - c.x, o.y - c.y) < spec.radius).length;
        const spot = foes.reduce((a, b) => (crowd(b) > crowd(a) ? b : a));
        u.specialX = spot.x;
        u.specialY = spot.y;
        warn('warning', spot.x, spot.y);
        break;
      }
      case 'aim':
        if (dist > u.range + 90) return false;
        warn('aim_line', u.x, u.y - 14);
        break;
      case 'charge':
        if (dist < 90 || dist > 270) return false;
        u.specialX = target.x;
        u.specialY = target.y;
        warn('aim_line', u.x, u.y);
        break;
      case 'pounce':
        if (dist < 80 || dist > 210) return false;
        dash(430, 0.5);
        u.vz = 210;
        u.state = 'dash';
        u.specialCooldown = spec.every;
        this.callSpecial(u, spec.call);
        return true;
      case 'vanish': {
        if (dist < 150 || !target.isRanged) return false;
        for (const [x, y] of [[u.x, u.y], [target.x - target.facing * 30, target.y]]) {
          this.vfx.push({
            id: this.nextId('vanish'),
            kind: 'reaction_burst',
            x,
            y,
            angle: 0,
            radius: 30,
            color: 0x7c3aed,
            life: 0.3,
            maxLife: 0.3,
          });
        }
        u.x = target.x - target.facing * 30;
        u.y = target.y;
        this.clampToArena(u);
        u.attackCooldown = 0.45;
        u.specialCooldown = spec.every;
        this.callSpecial(u, spec.call);
        return true;
      }
      default:
        return false;
    }

    u.state = 'cast';
    u.stateTimer = spec.cast;
    u.specialCooldown = spec.every;
    this.callSpecial(u, spec.call);
    return true;
  }

  /** 준비가 끝난 공격을 터뜨린다 */
  private releaseSpecial(u: BattleUnit): void {
    const spec = SPECIALS[u.special!];
    u.state = 'recover';
    u.stateTimer = 0.3;
    if (u.special === 'charge') {
      const dist = Math.hypot(u.specialX - u.x, u.specialY - u.y) || 1;
      u.vx = ((u.specialX - u.x) / dist) * 620;
      u.vy = ((u.specialY - u.y) / dist) * 620;
      u.state = 'dash';
      u.stateTimer = Math.max(0.1, (dist - 20) / 620);
      return;
    }
    if (u.special === 'aim') {
      const target = this.units.find((c) => c.id === u.targetId && c.state !== 'dead');
      if (!target) return;
      this.vfx.push({
        id: this.nextId('vfx'),
        kind: 'projectile',
        x: u.x,
        y: u.y - 14,
        targetX: target.x,
        targetY: target.y - target.z - 10,
        angle: u.aimAngle,
        radius: 20,
        color: 0xfb7185,
        life: 0.16,
        maxLife: 0.16,
      });
      this.applyHitToVictim(u, target, spec.mult, 1.4);
      return;
    }

    // 몸이 가벼운 용병은 땅이 울리기 직전에 뛰어올라 피한다
    for (const c of this.units) {
      if (!c.canLeap || c.isAlly === u.isAlly || c.state === 'dead' || c.z > 0) continue;
      if (Math.hypot(c.x - u.specialX, c.y - u.specialY) > spec.radius || this.rng() > 0.65) continue;
      c.vz = 260;
      c.z = 1;
      this.callSpecial(c, '점프 회피!', '#bae6fd');
    }
    this.vfx.push({
      id: this.nextId('vfx'),
      kind: u.special === 'slam' ? 'earthshatter' : 'flame_storm',
      x: u.specialX,
      y: u.specialY,
      angle: 0,
      radius: spec.radius,
      color: u.special === 'slam' ? 0xfbbf24 : 0xfb923c,
      life: 0.4,
      maxLife: 0.4,
    });
    this.newDecals.push({
      id: this.nextId('decal'),
      kind: 'scorch',
      x: u.specialX,
      y: u.specialY,
      radius: spec.radius * 0.6,
      rotation: this.rng() * Math.PI * 2,
      color: 0x111111,
      alpha: 0.3,
    });
    this.hitArea(u, u.specialX, u.specialY, spec.radius, spec.mult);
    this.shakeIntensity = Math.min(12, this.shakeIntensity + 6);
  }

  /** 땅을 덮는 공격. 떠 있는 사람에게는 닿지 않는다 */
  private hitArea(u: BattleUnit, x: number, y: number, radius: number, mult: number): void {
    for (const c of this.units) {
      if (c.isAlly === u.isAlly || c.state === 'dead' || c.z > 0.5) continue;
      if (Math.hypot(c.x - x, c.y - y) <= radius + c.radius * 0.5) this.applyHitToVictim(u, c, mult, 1.6);
    }
  }

  /** 나는 적을 땅으로 떨어뜨린다 */
  private knockDown(victim: BattleUnit): void {
    if (victim.groundedTimer > 0) return;
    victim.groundedTimer = AIR.downed;
    this.callSpecial(victim, '추락!', '#fde047');
  }

  /** 병사와 적이 종류마다 다른 상대를 노린다. 계산을 아끼려고 조금씩 쉬어 가며 다시 고른다 */
  private pickForceTarget(u: BattleUnit, dt: number): BattleUnit | null {
    u.retargetTimer -= dt;
    const current = u.targetId ? this.units.find((c) => c.id === u.targetId && c.state !== 'dead') ?? null : null;
    if (current && u.retargetTimer > 0) return current;
    u.retargetTimer = 0.3;

    const foes = this.units.filter((c) => c.isAlly !== u.isAlly && c.state !== 'dead');
    const dist = (c: BattleUnit) => Math.hypot(c.x - u.x, c.y - u.y);
    const best = (score: (c: BattleUnit) => number) =>
      foes.reduce<BattleUnit | null>((top, c) => (!top || score(c) > score(top) ? c : top), null);

    // 적은 마차나 성문을 우선 노린다. 전사에게 붙잡히면 그 전사부터 상대한다
    const objective = this.objectiveUnit;
    if (!u.isAlly && objective && objective.state !== 'dead') {
      const blocker = u.isFlying ? null : foes.find((c) => c.raceId && c.classId === 'warrior' && dist(c) < FT.tauntRadius);
      if (blocker) return blocker;
      const reach = dist(objective);
      if (reach <= 360 || foes.every((c) => c === objective || reach * 0.65 <= dist(c))) return objective;
    }

    if (u.hunt !== 'near') {
      // 전사는 뒤로 새는 적을 붙잡는다. 나는 적은 붙잡지 못한다
      const blocker = u.isFlying ? null : foes.find((c) => c.raceId && c.classId === 'warrior' && dist(c) < FT.tauntRadius);
      if (blocker) return blocker;
      if (current) return current;
    }
    switch (u.hunt) {
      case 'backline':
        return best((c) => (c.isRanged ? 1000 : 0) - dist(c));
      case 'strong':
        return best((c) => (c.raceId ? 600 : 0) + (c.isStrong ? 600 : 0) - dist(c));
      case 'weak':
        return best((c) => (1 - c.hp / c.maxHp) * 500 - dist(c));
      default:
        // 땅에서 싸우는 병사는 나는 적을 웬만하면 피한다
        return best((c) => -dist(c) - (this.canReach(u, c) ? 0 : 400));
    }
  }

  private pickStanceTarget(u: BattleUnit, searchRadius: number): BattleUnit | null {
    const living = this.units.filter((e) => !e.isAlly && e.state !== 'dead');
    const inReach = u.canLeap ? living : living.filter((e) => this.canReach(u, e));
    const enemies = inReach.length > 0 ? inReach : living;
    const best = (score: (e: BattleUnit) => number): BattleUnit | null => {
      let top: BattleUnit | null = null;
      let topScore = -Infinity;
      for (const e of enemies) {
        // 점수가 같으면 가까운 적
        const s = score(e) - Math.hypot(e.x - u.x, e.y - u.y) / 10000;
        if (s > topScore) {
          topScore = s;
          top = e;
        }
      }
      return top;
    };
    const isLivingEnemy = (e: BattleUnit) => !e.isAlly && e.state !== 'dead';

    switch (stanceFor(u.classId, u.personality)) {
      case 'assassinate':
        return best((e) => (e.isHealer && !e.healSilenced ? 2 : e.isRanged ? 1 : 0));
      case 'hunt_strong':
        return best((e) => (e.isStrong ? 1e6 : 0) + Math.round(e.maxHp));
      case 'finisher':
        return best((e) => (e.isFlying ? 20 : 0) - Math.round((e.hp / e.maxHp) * 10));
      case 'bombard':
        return best((e) => enemies.filter((o) => Math.hypot(o.x - e.x, o.y - e.y) < 110).length);
      case 'heal':
      case 'rally':
      case 'guard': {
        const hurt = this.units
          .filter((a) => a.isAlly && a.state !== 'dead')
          .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
        return hurt ? this.grid.findNearest(hurt.x, hurt.y, searchRadius, isLivingEnemy) : null;
      }
    }
  }

  private startWeaponSkill(u: BattleUnit): void {
    const skill = u.weaponSkill;
    if (!skill) return;

    u.state = 'skill';
    u.activeSkillMotion = skill.motion;
    u.activeSkillTriggered = false;
    u.weaponSkillCooldown = u.weaponSkillInterval;
    this.weaponSkillCount += 1;
    if (u.combatTemperament === 'stoic_mind') this.bark(u, 'stoic', 11, TEMPERAMENT_BARKS.stoic_mind);
    if (u.mercenaryId) {
      const bd = this.breakdownMap.get(u.mercenaryId);
      if (bd) {
        bd.skillCasts += 1;
        if (u.isHeirloomWeapon) bd.heirloomProcs += 1;
      }
    }

    const durations: Record<typeof skill.motion, number> = {
      whirlwind_slash: 0.48,
      earthshatter_leap: 0.56,
      shadow_ambush: 0.34,
      fan_volley: 0.36,
      flame_storm: 0.46,
      frost_wave: 0.38,
      holy_ring: 0.46,
      war_cry: 0.5,
    };

    u.activeSkillDuration = durations[skill.motion];
    u.activeSkillTimer = u.activeSkillDuration;

    // 도약 스킬 시작 시 포물선 도약 발사
    if (skill.motion === 'earthshatter_leap') {
      u.vz = 330;
      u.vx = Math.cos(u.aimAngle) * 210;
      u.vy = Math.sin(u.aimAngle) * 210;
    }

    // 영웅 머리 위 이름표 옆 0.8초 짧은 스킬 팝업 (쓰로틀링)
    this.pushThrottledCallout(`wskill_${u.id}`, 1.2, {
      kind: 'skill',
      x: u.x + 26,
      y: u.y - u.z - u.radius * 2.75,
      vy: -16,
      text: `✦ ${skill.name}!`,
      color: skill.calloutColor,
      isCrit: true,
      life: 0.82,
      maxLife: 0.82,
    });
  }

  private updateActiveSkill(u: BattleUnit, dt: number): void {
    const skill = u.weaponSkill;
    const motion = u.activeSkillMotion;
    if (!skill || !motion) {
      u.state = 'idle';
      return;
    }

    u.activeSkillTimer -= dt;
    const progress = 1 - Math.max(0, u.activeSkillTimer / u.activeSkillDuration);

    if (motion === 'whirlwind_slash') {
      // 1) 검/대검: 캐릭터 중심 반경으로 360°~720° 고속 회전
      u.weaponOrbitRadius = u.radius * 2.15;
      u.weaponOrbitAngle = progress * Math.PI * 4;
      u.weaponSwingAngle = u.weaponOrbitAngle;
      u.weaponGlowActive = true;
      u.squashX = 1.12;
      u.squashY = 0.9;

      if (!u.activeSkillTriggered && progress >= 0.35) {
        u.activeSkillTriggered = true;
        this.vfx.push({
          id: this.nextId('whirl'),
          kind: 'whirlwind',
          x: u.x,
          y: u.y - 8,
          angle: 0,
          radius: skill.radius,
          color: skill.vfxColor,
          life: 0.32,
          maxLife: 0.32,
        });
        this.applySkillAreaDamage(u, u.x, u.y, skill.radius, skill.damageMult, skill.knockbackMult, skill.statusTag);
        this.hitstopTimer = 0.04;
        this.shakeIntensity = Math.min(12, this.shakeIntensity + 5.5);
      }
    } else if (motion === 'earthshatter_leap') {
      // 2) 망치/도끼: 포물선 도약 + 착지 시 120° 내려찍기 + 충격파
      u.weaponGlowActive = true;
      if (progress < 0.72) {
        u.x += u.vx * dt;
        u.y += u.vy * dt;
        this.clampToArena(u);
        u.weaponSwingAngle = -1.9 * u.facing;
        u.weaponOffsetY = -12;
      } else {
        u.weaponSwingAngle = 2.1 * u.facing; // 120° 강타 내려찍기
        u.weaponOffsetY = 4;
      }

      if (!u.activeSkillTriggered && progress >= 0.72) {
        u.activeSkillTriggered = true;
        u.z = 0;
        u.vz = 0;
        u.squashX = 1.38;
        u.squashY = 0.7;

        const slamX = u.x + Math.cos(u.aimAngle) * 28;
        const slamY = u.y + Math.sin(u.aimAngle) * 28;
        this.vfx.push({
          id: this.nextId('slam'),
          kind: 'earthshatter',
          x: slamX,
          y: slamY,
          angle: 0,
          radius: skill.radius,
          color: skill.vfxColor,
          life: 0.36,
          maxLife: 0.36,
        });
        this.newDecals.push({
          id: this.nextId('slam_decal'),
          kind: 'scorch',
          x: slamX,
          y: slamY,
          radius: skill.radius * 0.45,
          rotation: 0,
          color: 0x1c1917,
          alpha: 0.35,
        });
        this.applySkillAreaDamage(u, slamX, slamY, skill.radius, skill.damageMult, skill.knockbackMult, skill.statusTag);
        this.hitstopTimer = 0.045;
        this.shakeIntensity = Math.min(14, this.shakeIntensity + 8);
      }
    } else if (motion === 'shadow_ambush') {
      // 3) 단검/낫: 최후열 적 뒤로 잔상 순간이동 + X자 교차 찌르기
      u.weaponGlowActive = true;
      if (!u.activeSkillTriggered && progress >= 0.25) {
        u.activeSkillTriggered = true;
        const backlineTarget = this.findBacklineEnemy(u, 460);
        if (backlineTarget) {
          // 출발 위치 잔상 VFX
          this.vfx.push({
            id: this.nextId('after'),
            kind: 'afterimage',
            x: u.x,
            y: u.y,
            targetX: backlineTarget.x,
            targetY: backlineTarget.y,
            angle: Math.atan2(backlineTarget.y - u.y, backlineTarget.x - u.x),
            radius: u.radius,
            color: skill.vfxColor,
            life: 0.32,
            maxLife: 0.32,
          });

          // 대상 등 뒤로 순간이동
          u.x = backlineTarget.x + (backlineTarget.x > u.x ? 26 : -26);
          u.y = backlineTarget.y + (this.rng() - 0.5) * 14;
          this.clampToArena(u);
          u.facing = backlineTarget.x >= u.x ? 1 : -1;
          u.aimAngle = Math.atan2(backlineTarget.y - u.y, backlineTarget.x - u.x);

          // 빠른 X자 교차 찌르기 VFX
          this.vfx.push({
            id: this.nextId('xslash'),
            kind: 'cross_slash',
            x: backlineTarget.x,
            y: backlineTarget.y - 8,
            angle: u.aimAngle,
            radius: skill.radius,
            color: skill.vfxColor,
            life: 0.28,
            maxLife: 0.28,
          });

          this.applySkillAreaDamage(
            u,
            backlineTarget.x,
            backlineTarget.y,
            skill.radius,
            skill.damageMult,
            skill.knockbackMult,
            skill.statusTag
          );
          this.hitstopTimer = 0.04;
          this.shakeIntensity = Math.min(11, this.shakeIntensity + 4.5);
        }
      }
      u.weaponSwingAngle = progress < 0.5 ? -1.4 * u.facing : 1.8 * u.facing;
      u.weaponThrust = progress >= 0.3 ? 16 : 0;
    } else if (motion === 'fan_volley') {
      // 4) 활/석궁: 무기 뒤로 당김(선딜) -> 부채꼴 5발 관통 화살 + 비행 적 추가 피해
      u.weaponGlowActive = true;
      if (progress < 0.42) {
        u.weaponOffsetX = -11 * (progress / 0.42);
        u.squashX = 0.9;
        u.squashY = 1.1;
      } else {
        u.weaponOffsetX = 6;
      }

      if (!u.activeSkillTriggered && progress >= 0.42) {
        u.activeSkillTriggered = true;
        const arrows = 5;
        const spread = 0.62;
        const arrowLen = skill.radius;

        for (let a = 0; a < arrows; a++) {
          const offsetAngle = (a / (arrows - 1) - 0.5) * spread;
          const angle = u.aimAngle + offsetAngle;
          const tx = u.x + Math.cos(angle) * arrowLen;
          const ty = u.y + Math.sin(angle) * arrowLen;
          this.vfx.push({
            id: this.nextId('farrow'),
            kind: 'fan_arrow',
            x: u.x,
            y: u.y - 10,
            targetX: tx,
            targetY: ty,
            angle,
            radius: 16,
            color: skill.vfxColor,
            life: 0.24,
            maxLife: 0.24,
          });
        }

        // 부채꼴 전방 관통 판정 (비행 적 1.6배 추가 피해)
        const candidates = this.grid.queryRadius(u.x, u.y, arrowLen, this.queryBuffer);
        let hits = 0;
        for (let i = 0; i < candidates.length; i++) {
          const v = candidates[i];
          if (v.state === 'dead' || v.isAlly === u.isAlly) continue;
          const ang = Math.atan2(v.y - u.y, v.x - u.x);
          const diff = Math.abs(Math.atan2(Math.sin(ang - u.aimAngle), Math.cos(ang - u.aimAngle)));
          if (diff <= spread * 0.62) {
            const antiAirMult = v.isFlying ? 1.6 : 1.0;
            this.applyHitToVictim(
              u,
              v,
              skill.damageMult * antiAirMult * u.skillPowerMult,
              skill.knockbackMult,
              skill.statusTag
            );
            hits++;
          }
        }
        if (hits > 0) {
          this.shakeIntensity = Math.min(10, this.shakeIntensity + 3.5);
        }
      }
    } else if (motion === 'flame_storm') {
      // 5) 화염 지팡이: 수직 들어 올림 발광 -> 목표 지점 원형 화염 폭풍 + 바닥 그을음 데칼
      u.weaponGlowActive = true;
      u.weaponOffsetY = -18 * Math.sin(progress * Math.PI);
      u.weaponSwingAngle = 0;

      if (!u.activeSkillTriggered && progress >= 0.48) {
        u.activeSkillTriggered = true;
        const dist = Math.min(u.range, 240);
        const fx = Math.max(40, Math.min(this.config.arenaWidth - 40, u.x + Math.cos(u.aimAngle) * dist));
        const fy = Math.max(40, Math.min(this.config.arenaHeight - 40, u.y + Math.sin(u.aimAngle) * dist));

        this.vfx.push({
          id: this.nextId('fstorm'),
          kind: 'flame_storm',
          x: fx,
          y: fy,
          angle: 0,
          radius: skill.radius,
          color: skill.vfxColor,
          life: 0.48,
          maxLife: 0.48,
        });
        this.newDecals.push({
          id: this.nextId('fstorm_scorch'),
          kind: 'scorch',
          x: fx,
          y: fy,
          radius: skill.radius * 0.68,
          rotation: this.rng() * Math.PI * 2,
          color: 0x09090b,
          alpha: 0.4,
        });
        this.applySkillAreaDamage(u, fx, fy, skill.radius, skill.damageMult, skill.knockbackMult, skill.statusTag);
        this.hitstopTimer = 0.04;
        this.shakeIntensity = Math.min(13, this.shakeIntensity + 7);
      }
    } else if (motion === 'frost_wave') {
      // 6-A) 냉기 지팡이: 전방 부채꼴 서리 파동 + 빙결
      u.weaponGlowActive = true;
      u.weaponOffsetY = -10 * (1 - progress);
      u.weaponThrust = progress >= 0.35 ? 14 : 0;

      if (!u.activeSkillTriggered && progress >= 0.35) {
        u.activeSkillTriggered = true;
        this.vfx.push({
          id: this.nextId('fwave'),
          kind: 'frost_wave',
          x: u.x,
          y: u.y - 6,
          angle: u.aimAngle,
          radius: skill.radius,
          color: skill.vfxColor,
          life: 0.38,
          maxLife: 0.38,
        });
        const centerX = u.x + Math.cos(u.aimAngle) * (skill.radius * 0.55);
        const centerY = u.y + Math.sin(u.aimAngle) * (skill.radius * 0.55);
        this.applySkillAreaDamage(
          u,
          centerX,
          centerY,
          skill.radius * 0.72,
          skill.damageMult,
          skill.knockbackMult,
          skill.statusTag
        );
        this.shakeIntensity = Math.min(10, this.shakeIntensity + 4);
      }
    } else if (motion === 'holy_ring') {
      // 6-B) 신성 홀: 아군 범위 치유·보호막 + 주변 적 정화
      u.weaponGlowActive = true;
      u.weaponOffsetY = -16 * Math.sin(progress * Math.PI);

      if (!u.activeSkillTriggered && progress >= 0.4) {
        u.activeSkillTriggered = true;
        this.vfx.push({
          id: this.nextId('hring'),
          kind: 'holy_ring',
          x: u.x,
          y: u.y,
          angle: 0,
          radius: skill.radius,
          color: skill.vfxColor,
          life: 0.48,
          maxLife: 0.48,
        });

        // 반경 내 아군 치유 + 보호막 부여
        for (const ally of this.units) {
          if (ally.isAlly !== u.isAlly || ally.state === 'dead') continue;
          if (Math.hypot(ally.x - u.x, ally.y - u.y) > skill.radius * 1.3) continue;
          this.healUnit(u, ally, 0.09 * u.skillPowerMult);
          const shieldRatio = ally.isObjective ? OBJECTIVE_TUNING.objectiveHealRatio : 1;
          ally.shieldHp = Math.max(ally.shieldHp, Math.round(ally.maxHp * 0.07 * u.skillPowerMult * shieldRatio));
        }

        // 주변 적 정화 피해 + holy 태그
        this.applySkillAreaDamage(
          u,
          u.x,
          u.y,
          skill.radius * 0.85,
          skill.damageMult,
          skill.knockbackMult,
          skill.statusTag
        );
      }
    }

    if (motion === 'war_cry') {
      u.weaponGlowActive = true;
      u.weaponOffsetY = -14 * Math.sin(progress * Math.PI);
      if (!u.activeSkillTriggered && progress >= 0.4) {
        u.activeSkillTriggered = true;
        for (const ally of this.units) {
          if (ally.isAlly !== u.isAlly || ally.state === 'dead') continue;
          if (Math.hypot(ally.x - u.x, ally.y - u.y) <= skill.radius) ally.cryTimer = 5;
        }
        this.vfx.push({
          id: this.nextId('cry'),
          kind: 'holy_ring',
          x: u.x,
          y: u.y,
          angle: 0,
          radius: skill.radius,
          color: skill.vfxColor,
          life: 0.5,
          maxLife: 0.5,
        });
      }
    }

    if (u.activeSkillTimer <= 0) {
      u.state = 'idle';
      u.activeSkillMotion = null;
      u.weaponOrbitRadius = 0;
      u.weaponOffsetX = 0;
      u.weaponOffsetY = 0;
      u.weaponSwingAngle = 0;
      u.weaponGlowActive = false;
    }
  }

  private findBacklineEnemy(attacker: BattleUnit, maxRadius: number): BattleUnit | null {
    const candidates = this.grid.queryRadius(attacker.x, attacker.y, maxRadius, this.queryBuffer);
    let best: BattleUnit | null = null;
    let bestScore = -Infinity;

    for (let i = 0; i < candidates.length; i++) {
      const e = candidates[i];
      if (e.state === 'dead' || e.isAlly === attacker.isAlly) continue;
      const dist = Math.hypot(e.x - attacker.x, e.y - attacker.y);
      const rolePriority = e.isRanged ? 300 : 0;
      const score = rolePriority + dist;
      if (score > bestScore) {
        bestScore = score;
        best = e;
      }
    }
    return best;
  }

  private applySkillAreaDamage(
    attacker: BattleUnit,
    cx: number,
    cy: number,
    radius: number,
    damageMult: number,
    knockbackMult: number,
    skillTag: StatusTag
  ): number {
    const candidates = this.grid.queryRadius(cx, cy, radius, this.queryBuffer);
    let hitCount = 0;
    for (let i = 0; i < candidates.length; i++) {
      const victim = candidates[i];
      if (victim.state === 'dead' || victim.isAlly === attacker.isAlly) continue;
      this.applyHitToVictim(
        attacker,
        victim,
        damageMult * attacker.skillPowerMult,
        knockbackMult,
        skillTag
      );
      hitCount++;
    }
    if (hitCount > 0 && attacker.isAlly && this.positiveSynergies.length > 0 && !this.cutinRunning()) {
      const gainBonus = 1 + (this.config.chemiGainBonusPct ?? 0) / 100;
      this.chemiGauge = Math.min(100, this.chemiGauge + (4.5 + Math.min(7, hitCount * 1.1)) * gainBonus);
    }
    return hitCount;
  }

  private applyHitToVictim(
    attacker: BattleUnit,
    victim: BattleUnit,
    dmgMult: number,
    kbMult: number,
    explicitTag?: StatusTag
  ): boolean {
    // 민첩(AGI) 회피 체크
    if (victim.isAlly && this.rng() < victim.evasion) {
      if (victim.combatTemperament === 'cautious') this.bark(victim, 'cautious', 10, TEMPERAMENT_BARKS.cautious);
      this.pushThrottledCallout(`evade_${victim.id}`, 0.45, {
        kind: 'damage',
        x: victim.x,
        y: victim.y - 24,
        vy: -34,
        text: '회피!',
        color: '#bae6fd',
        isCrit: false,
        life: 0.5,
        maxLife: 0.5,
      });
      return false;
    }

    const isCrit = this.rng() < attacker.critRate;
    const variance = 0.9 + this.rng() * 0.2;
    let reactionMult = 1.0;
    const appliedTag = explicitTag ?? attacker.attackTags[0];

    // 상태 태그 기반 COMBO / CLASH 판정
    if (attacker.isAlly && appliedTag) {
      if (victim.statusTag) {
        const canHarmonize = this.canHarmonizeThermal(victim.statusSourceId ?? undefined, attacker.mercenaryId);
        const rule = lookupReaction(victim.statusTag, appliedTag, canHarmonize);
        if (rule) {
          reactionMult =
            rule.kind === 'combo'
              ? (1 + (rule.damageMult - 1) * attacker.comboEfficiency) *
                (attacker.perks.includes('combo_master')
                  ? perkScaledValue('combo_master', this.perkLv(attacker, 'combo_master'))
                  : 1)
              : rule.damageMult;
          if (rule.kind === 'combo') {
            this.comboCount += 1;
            if (attacker.mercenaryId) {
              const bd = this.breakdownMap.get(attacker.mercenaryId);
              if (bd) bd.comboTriggers += 1;
            }
          } else {
            this.clashCount += 1;
            if (attacker.mercenaryId) {
              const bd = this.breakdownMap.get(attacker.mercenaryId);
              if (bd) bd.clashTriggers += 1;
            }
          }

          this.pushThrottledCallout(`rx_${attacker.id}_${rule.id}`, 0.65, {
            kind: rule.kind,
            x: victim.x,
            y: victim.y - 36 - victim.z,
            vy: -32,
            text: rule.kind === 'combo' ? `★ ${rule.name}!` : `⚠ ${rule.name}`,
            color: rule.calloutHex,
            isCrit: rule.kind === 'combo',
            life: 0.9,
            maxLife: 0.9,
          });

          this.vfx.push({
            id: this.nextId('rxvfx'),
            kind: 'reaction_burst',
            x: victim.x,
            y: victim.y,
            angle: 0,
            radius: rule.kind === 'combo' ? 54 : 36,
            color: rule.vfxColor,
            life: 0.24,
            maxLife: 0.24,
          });

          if (victim.statusSourceId && attacker.mercenaryId && victim.statusSourceId !== attacker.mercenaryId) {
            this.recordRelationDelta(
              victim.statusSourceId,
              attacker.mercenaryId,
              rule.relationDelta,
              rule.kind === 'combo' ? `[${rule.name}] 연계 성공` : `[${rule.name}] 속성 상쇄`
            );
          }

          if (rule.clearsStatus) {
            victim.statusTag = TERRAINS[this.config.terrainId].ambientTag ?? null;
            victim.statusTimer = victim.statusTag ? 999 : 0;
            victim.statusSourceId = null;
          }
        }
      } else {
        victim.statusTag = appliedTag;
        victim.statusTimer = 4.5;
        victim.statusSourceId = attacker.mercenaryId ?? null;
      }
    }

    const rawDmg =
      attacker.atk *
      this.situationalMult(attacker, victim, explicitTag !== undefined) *
      dmgMult * (isCrit ? 1.75 : 1.0) * variance * reactionMult;
    let finalDmg = Math.max(2, Math.round(rawDmg * victim.auraTaken - victim.def * 0.45));

    // 보호막 우선 흡수
    if (victim.shieldHp > 0) {
      const absorbed = Math.min(victim.shieldHp, finalDmg);
      victim.shieldHp -= absorbed;
      finalDmg -= absorbed;
    }

    victim.hp -= finalDmg;
    if (victim.isRanged && (attacker.classId === 'rogue' || attacker.perks.includes('backstab'))) victim.healSilenced = true;
    if (attacker.perks.includes('vampire') && attacker.state !== 'dead') {
      attacker.hp = Math.min(attacker.maxHp, attacker.hp + finalDmg * perkScaledValue('vampire', this.perkLv(attacker, 'vampire')));
    }
    if (attacker.special === 'drain') attacker.hp = Math.min(attacker.maxHp, attacker.hp + finalDmg * SPECIALS.drain.mult);
    victim.hitFlashTimer = 0.11;
    if (attacker.isAlly && attacker.mercenaryId) {
      const bd = this.breakdownMap.get(attacker.mercenaryId);
      if (bd) bd.damageDealt += finalDmg;
    }
    if (victim.isAlly && victim.mercenaryId) {
      const bd = this.breakdownMap.get(victim.mercenaryId);
      if (bd) bd.damageTaken += finalDmg;
    }
    victim.squashX = 0.78;
    victim.squashY = 1.24;

    // 꺼지지 않는 불: 전투마다 한 번 다시 일어선다
    if (victim.hp <= 0 && !victim.unyieldingUsed && victim.perks.includes('unyielding')) {
      victim.unyieldingUsed = true;
      victim.hp = Math.round(victim.maxHp * perkScaledValue('unyielding', this.perkLv(victim, 'unyielding')));
      this.callPerk(victim, 'unyielding');
    }

    // 의지(WIL) 기반 빈사 생존 (1회)
    if (victim.isAlly && victim.hp <= 0 && !victim.lastStandUsed && this.rng() < victim.lastStandChance) {
      victim.lastStandUsed = true;
      victim.hp = Math.max(1, Math.round(victim.maxHp * 0.12));
      this.pushThrottledCallout(`ls_${victim.id}`, 2.0, {
        kind: 'skill',
        x: victim.x,
        y: victim.y - 34,
        vy: -24,
        text: '🔥 불굴의 의지!',
        color: '#fde047',
        isCrit: true,
        life: 0.9,
        maxLife: 0.9,
      });
    }

    const kAngle = Math.atan2(victim.y - attacker.y, victim.x - attacker.x);
    const kbScale = (victim.isAlly ? 0.35 : victim.isBoss ? 0.25 : 1.0) * kbMult;
    victim.vx = Math.cos(kAngle) * attacker.knockbackPower * kbScale;
    victim.vy = Math.sin(kAngle) * attacker.knockbackPower * kbScale;
    victim.knockbackTimer = victim.isAlly ? 0.08 : Math.min(0.32, 0.19 * kbMult);

    // 해골병은 스킬로 끝내지 않으면 한 번 다시 일어난다
    if (victim.hp <= 0 && victim.special === 'rise' && !victim.hasRisen && explicitTag === undefined) {
      victim.hasRisen = true;
      victim.hp = Math.round(victim.maxHp * SPECIALS.rise.mult);
      victim.knockbackTimer = 1;
      this.callSpecial(victim, SPECIALS.rise.call, '#e7e5e4');
    }

    if (finalDmg > 0) {
      this.pushThrottledCallout(
        victim.isAlly ? `dmg_ally_${victim.id}` : `dmg_zone_${Math.floor(victim.x / 60)}_${Math.floor(victim.y / 60)}`,
        victim.isAlly && !victim.raceId ? 0.6 : 0.05,
        {
          kind: 'damage',
          x: victim.x + (this.rng() - 0.5) * 16,
          y: victim.y - 22 - victim.z,
          vy: -44,
          text: isCrit ? `${finalDmg}!` : `${finalDmg}`,
          color: victim.isAlly ? '#f87171' : isCrit ? '#fde047' : '#ffffff',
          isCrit,
          life: 0.58,
          maxLife: 0.58,
        }
      );
    }

    if (victim.hp <= 0) {
      this.handleUnitDeath(victim, attacker);
    }

    // 가시 갑옷: 때린 적에게 되돌려준다
    if (victim.perks.includes('thorns') && attacker.state !== 'dead') {
      const back = Math.round(victim.atk * perkScaledValue('thorns', this.perkLv(victim, 'thorns')));
      attacker.hp -= back;
      attacker.hitFlashTimer = 0.11;
      const bd = victim.mercenaryId ? this.breakdownMap.get(victim.mercenaryId) : undefined;
      if (bd) bd.damageDealt += back;
      this.callPerk(victim, 'thorns', 2.4);
      if (attacker.hp <= 0) this.handleUnitDeath(attacker, victim);
    }

    return isCrit;
  }

  private handleAllyBump(a: BattleUnit, b: BattleUnit): void {
    if (!a.mercenaryId || !b.mercenaryId) return;
    const bonded = this.relationships.some(
      (r) =>
        (r.type === 'lover' || r.type === 'best_friend') &&
        ((r.sourceId === a.mercenaryId && r.targetId === b.mercenaryId) ||
          (r.sourceId === b.mercenaryId && r.targetId === a.mercenaryId))
    );
    if (bonded) return;

    const isNemesis = this.relationships.some(
      (r) =>
        r.type === 'nemesis' &&
        ((r.sourceId === a.mercenaryId && r.targetId === b.mercenaryId) ||
          (r.sourceId === b.mercenaryId && r.targetId === a.mercenaryId))
    );

    if (!isNemesis && (this.elapsedSeconds > 12 || this.rng() > 0.25)) return;

    this.bumpCooldown = 4.2;
    this.bumpCount += 1;

    const midX = (a.x + b.x) * 0.5;
    const midY = (a.y + b.y) * 0.5;
    a.squashX = 0.82;
    b.squashX = 0.82;

    this.pushThrottledCallout(`bump_${a.id}_${b.id}`, 3.0, {
      kind: 'bump',
      x: midX,
      y: midY - 34,
      vy: -24,
      text: isNemesis ? '💢 방해하지 마!' : '💥 엇, 미안!',
      color: isNemesis ? '#fb7185' : '#fcd34d',
      isCrit: false,
      life: 1.0,
      maxLife: 1.0,
    });

    this.recordRelationDelta(
      a.mercenaryId,
      b.mercenaryId,
      isNemesis ? -6 : -3,
      `${a.name}·${b.name} 전장 동선 충돌(자충우돌)`
    );
    if (this.battleHighlights.length < 6) {
      this.battleHighlights.push(`전투 중 ${a.name}와(과) ${b.name}의 동선이 엉켜 충돌했습니다.`);
    }
  }

  private performStrike(attacker: BattleUnit): void {
    const lunge = attacker.isRanged ? 4 : 14;
    attacker.x += Math.cos(attacker.aimAngle) * lunge;
    attacker.y += Math.sin(attacker.aimAngle) * lunge;
    this.clampToArena(attacker);

    attacker.squashX = 1.28;
    attacker.squashY = 0.78;
    attacker.weaponThrust = 12;

    const hitCenterX = attacker.isRanged
      ? attacker.x + Math.cos(attacker.aimAngle) * Math.min(attacker.range, 210)
      : attacker.x + Math.cos(attacker.aimAngle) * (attacker.range * 0.65);
    const hitCenterY = attacker.isRanged
      ? attacker.y + Math.sin(attacker.aimAngle) * Math.min(attacker.range, 210)
      : attacker.y + Math.sin(attacker.aimAngle) * (attacker.range * 0.65);

    if (attacker.weaponStyle.includes('staff') || attacker.classId === 'mage') {
      this.vfx.push({
        id: this.nextId('vfx'),
        kind: 'shockwave',
        x: hitCenterX,
        y: hitCenterY,
        angle: attacker.aimAngle,
        radius: attacker.cleaveRadius,
        color: attacker.weaponColor,
        life: 0.28,
        maxLife: 0.28,
      });
      if (attacker.weaponStyle === 'fire_staff') {
        this.newDecals.push({
          id: this.nextId('decal'),
          kind: 'scorch',
          x: hitCenterX,
          y: hitCenterY,
          radius: attacker.cleaveRadius * 0.52,
          rotation: this.rng() * Math.PI * 2,
          color: 0x111111,
          alpha: 0.3,
        });
      }
    } else if (attacker.weaponStyle === 'bow' || attacker.weaponStyle === 'crossbow' || attacker.classId === 'archer') {
      this.vfx.push({
        id: this.nextId('vfx'),
        kind: 'projectile',
        x: attacker.x,
        y: attacker.y - attacker.z - 10,
        targetX: hitCenterX,
        targetY: hitCenterY - (this.units.find((c) => c.id === attacker.targetId)?.z ?? 0),
        angle: attacker.aimAngle,
        radius: 16,
        color: 0xfef08a,
        life: 0.14,
        maxLife: 0.14,
      });
    } else {
      this.vfx.push({
        id: this.nextId('vfx'),
        kind: 'crescent',
        x: attacker.x,
        y: attacker.y - attacker.z,
        angle: attacker.aimAngle,
        radius: attacker.cleaveRadius,
        color: attacker.isAlly
          ? attacker.isHeirloomWeapon
            ? attacker.weaponColor
            : 0xfef3c7
          : 0xfca5a5,
        life: 0.18,
        maxLife: 0.18,
      });
    }

    const hitCandidates = this.grid.queryRadius(
      hitCenterX,
      hitCenterY,
      attacker.cleaveRadius,
      this.queryBuffer
    );

    // 하늘에서 쏘는 적은 몇 번 쏘면 지쳐 내려앉는다
    if (attacker.isFlying && attacker.isRanged && ++attacker.airStrikes >= AIR.strikesBeforeRest) {
      attacker.airStrikes = 0;
      attacker.groundedTimer = AIR.rest;
      this.callSpecial(attacker, '지쳐 내려앉음', '#fef3c7');
    }

    let hitCount = 0;
    let hadCrit = false;

    for (let i = 0; i < hitCandidates.length; i++) {
      const victim = hitCandidates[i];
      if (victim.state === 'dead' || victim.isAlly === attacker.isAlly || !this.canReach(attacker, victim)) continue;

      // 뛰어올라 벤 적과 화살에 맞은 적은 땅으로 떨어진다
      if (victim.isFlying && victim.z > AIR.reach) {
        const arrow = attacker.classId === 'archer' && attacker.raceId && this.rng() < AIR.arrowDown;
        if (arrow || (attacker.z > 0 && !attacker.isFlying)) this.knockDown(victim);
      }
      const isCrit = this.applyHitToVictim(attacker, victim, 1.0, 1.0);
      hitCount++;
      if (isCrit) hadCrit = true;
      if (attacker.classId === 'archer' && hitCount >= 3) break;
    }

    if (hitCount > 0 && attacker.mercenaryId) {
      if (hadCrit || hitCount >= 3 || attacker.classId === 'barbarian' || attacker.classId === 'mage') {
        this.hitstopTimer = 0.04;
        this.shakeIntensity = Math.min(11, this.shakeIntensity + (hitCount >= 4 ? 6.5 : 3.5));
      }
      if (this.positiveSynergies.length > 0 && !this.cutinRunning()) {
        const gainBonus = 1 + (this.config.chemiGainBonusPct ?? 0) / 100;
        this.chemiGauge = Math.min(100, this.chemiGauge + (3.2 + Math.min(6, hitCount * 1.1)) * gainBonus);
      }
    }
  }

  private handleUnitDeath(victim: BattleUnit, killer: BattleUnit): void {
    victim.state = 'dead';
    victim.hp = 0;
    killer.kills += 1;
    if (killer.perks.includes('chain_strike')) {
      killer.attackCooldown = 0;
      const cut = perkScaledValue('chain_strike', this.perkLv(killer, 'chain_strike'));
      killer.weaponSkillCooldown = Math.max(0, killer.weaponSkillCooldown - cut);
      this.callPerk(killer, 'chain_strike', 0.5);
    }
    const frenzyMax = frenzyMaxAt(this.perkLv(killer, 'frenzy'));
    if (killer.perks.includes('frenzy') && killer.frenzy < frenzyMax) {
      killer.frenzy = Math.min(frenzyMax, killer.frenzy + perkScaledValue('frenzy', this.perkLv(killer, 'frenzy')));
      this.callPerk(killer, 'frenzy', 0.8);
    }

    if (!victim.isAlly) {
      this.enemiesKilled += 1;
      if (killer.grudgeFaction) this.bark(killer, 'kill', 8, GRUDGE_KILL_BARK);
      else if (killer.personality?.quirks.includes('greedy')) this.bark(killer, 'kill', 10, QUIRK_BARKS.greedy);
      else if (killer.combatTemperament === 'aggressive') this.bark(killer, 'kill', 11, TEMPERAMENT_BARKS.aggressive);
      this.newDecals.push({
        id: this.nextId('corpse'),
        kind: 'corpse',
        x: victim.x,
        y: victim.y,
        radius: victim.radius * 0.9,
        rotation: this.rng() * Math.PI * 2,
        color: victim.bodyColor,
        alpha: 0.44,
      });
    }
  }

  private triggerChemiScreenWipe(): void {
    const syn = this.positiveSynergies[this.chemiTriggerIndex % this.positiveSynergies.length];
    this.chemiTriggerIndex += 1;
    this.chemiCount += 1;
    this.chemiGauge = 0;

    const relType = syn.relation.type as 'lover' | 'best_friend' | 'rival';
    const accentHex = RELATION_ACCENT[relType];
    const accentNum = parseInt(accentHex.replace('#', ''), 16);
    const raceA = RACES[syn.memberA.raceId];
    const raceB = RACES[syn.memberB.raceId];

    this.slowMoTimer = 1.2;
    this.cutinUntil = this.elapsedSeconds + 0.24;
    this.activeCutin = {
      id: this.nextId('cutin'),
      relationType: relType,
      pairNames: [syn.memberA.name, syn.memberB.name],
      pairColors: [raceA.accentHex, raceB.accentHex],
      pairMeta: [
        { id: syn.memberA.id, raceId: syn.memberA.raceId, classId: syn.memberA.classId, name: syn.memberA.name },
        { id: syn.memberB.id, raceId: syn.memberB.raceId, classId: syn.memberB.classId, name: syn.memberB.name },
      ],
      skillName: syn.relation.chemiSkillName,
      quote: syn.relation.quote,
      accentHex,
      duration: 1.2,
    };

    this.recordRelationDelta(
      syn.memberA.id,
      syn.memberB.id,
      10,
      `합동 케미 [${syn.relation.chemiSkillName}] 발동`
    );
    this.battleHighlights.push(
      `${syn.memberA.name}·${syn.memberB.name}의 [${syn.relation.chemiSkillName}]로 전장을 쓸어버렸습니다!`
    );

    let cx = this.config.arenaWidth * 0.45;
    let cy = this.config.arenaHeight * 0.5;
    const livingAllies = this.units.filter((u) => u.isAlly && !u.isObjective && u.state !== 'dead');
    if (livingAllies.length > 0) {
      cx = livingAllies.reduce((sum, a) => sum + a.x, 0) / livingAllies.length;
      cy = livingAllies.reduce((sum, a) => sum + a.y, 0) / livingAllies.length;
    }

    this.vfx.push({
      id: this.nextId('wipe'),
      kind: 'chemi_wipe',
      x: cx,
      y: cy,
      angle: 0,
      radius: 560,
      color: accentNum,
      life: 0.65,
      maxLife: 0.65,
    });

    this.newDecals.push({
      id: this.nextId('decal_wipe'),
      kind: 'scorch',
      x: cx,
      y: cy,
      radius: 170,
      rotation: 0,
      color: 0x09090b,
      alpha: 0.36,
    });

    this.shakeIntensity = 14;

    const leadAlly = livingAllies[0];
    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[i];
      if (u.state === 'dead' || u.isAlly) continue;
      const angle = Math.atan2(u.y - cy, u.x - cx);
      const dist = Math.hypot(u.x - cx, u.y - cy);
      if (dist > 680) continue;

      const dmg = Math.round(this.config.power * (4 + this.rng() * 2));
      u.hp -= dmg;
      u.hitFlashTimer = 0.22;
      u.vx = Math.cos(angle) * 460;
      u.vy = Math.sin(angle) * 460;
      u.knockbackTimer = 0.36;

      if (u.hp <= 0 && leadAlly) {
        this.handleUnitDeath(u, leadAlly);
      }
    }
  }

  private updateVfxAndCallouts(dt: number): void {
    for (let i = this.vfx.length - 1; i >= 0; i--) {
      this.vfx[i].life -= dt;
      if (this.vfx[i].life <= 0) this.vfx.splice(i, 1);
    }
    for (let i = this.callouts.length - 1; i >= 0; i--) {
      const c = this.callouts[i];
      c.life -= dt;
      c.y += c.vy * dt;
      c.vy *= Math.pow(0.25, dt);
      if (c.life <= 0) this.callouts.splice(i, 1);
    }
  }

  private clampToArena(u: BattleUnit): void {
    // 구석에 몰려 화면 밖으로 밀려나지 않도록 가장자리를 비워 둔다
    const pad = u.radius + 70;
    if (u.x < pad) u.x = pad;
    else if (u.x > this.config.arenaWidth - pad) u.x = this.config.arenaWidth - pad;
    if (u.y < pad) u.y = pad;
    else if (u.y > this.config.arenaHeight - pad) u.y = this.config.arenaHeight - pad;
  }

  private finalizeBattle(victory: boolean, endReason: BattleEndReason): void {
    this.finished = true;
    this.activeCutin = null;
    this.slowMoTimer = 0;

    const allies = this.units.filter((u) => u.isAlly && !u.isObjective);
    const mercs = allies.filter((u) => u.mercenaryId);
    const soldiers = allies.filter((u) => !u.mercenaryId && !u.guestId);
    const guests = allies.filter((u) => u.guestId);
    let mvp = allies[0];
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
          if (bd.damageDealt === 0 && a.kills > 0) bd.damageDealt = a.kills * Math.round(a.atk * 2.2);
          bd.damageTaken = Math.max(bd.damageTaken, Math.round(Math.max(0, a.maxHp - a.hp)));
        }
        const lostRatio = 1 - Math.max(0, a.hp) / a.maxHp;
        const baseInjury = lostRatio > 0.55 ? Math.round(lostRatio * 28) : 0;
        // 지친 채 나간 용병은 살아 돌아와도 더 크게 다친다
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
      }
      if (a.raceId && (!mvp || a.kills > mvp.kills)) mvp = a;
      hpSum += Math.max(0, a.hp);
      maxHpSum += a.maxHp;
    }

    if (victory && allies.length >= 2) {
      const a0 = allies[0].mercenaryId;
      const a1 = allies[1].mercenaryId;
      if (a0 && a1) {
        this.recordRelationDelta(a0, a1, 4, '생사를 함께한 승리');
      }
    }

    this.result = {
      victory,
      endReason,
      elapsedSeconds: Number(this.elapsedSeconds.toFixed(1)),
      alliesAlive: mercs.filter((u) => u.state !== 'dead').length,
      alliesTotal: mercs.length,
      soldiersAlive: soldiers.filter((u) => u.state !== 'dead').length,
      soldiersTotal: soldiers.length,
      guestsSurvived: guests.filter((u) => u.state !== 'dead').map((u) => u.guestId!),
      guestsFallen: guests.filter((u) => u.state === 'dead').map((u) => u.guestId!),
      rivals: this.units.filter((u) => !u.isAlly && u.guestId).map((u) => ({ id: u.guestId!, defeated: u.state === 'dead' })),
      bountyGold: this.units.reduce((sum, u) => sum + (!u.isAlly && u.state === 'dead' ? u.bounty ?? 0 : 0), 0),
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

  public getHudSnapshot(): BattleHudSnapshot {
    let alliesAlive = 0;
    let soldiersAlive = 0;
    let enemiesAlive = 0;
    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[i];
      if (u.state === 'dead' || u.isObjective) continue;
      if (u.mercenaryId) alliesAlive++;
      else if (!u.isAlly) enemiesAlive++;
      else if (!u.guestId) soldiersAlive++;
    }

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
      finished: this.finished,
      result: this.result,
    };
  }

  private objectiveSnapshot(): BattleHudSnapshot['objectiveProgress'] {
    const unit = this.objectiveUnit;
    if (!unit) return null;
    let progress: number;
    let remainingSec: number;
    if (unit.isObjective === 'wagon') {
      const start = OBJECTIVE_TUNING.wagonStartX;
      progress = (unit.x - start) / (this.wagonGoalX() - start);
      remainingSec = Math.max(0, Math.ceil((this.wagonGoalX() - unit.x) / this.wagonBaseSpeed()));
    } else {
      progress = this.elapsedSeconds / this.objectiveDurationSec;
      remainingSec = Math.max(0, Math.ceil(this.objectiveDurationSec - this.elapsedSeconds));
    }
    return {
      kind: this.objectiveKind,
      label: OBJECTIVE_META[this.objectiveKind].label,
      hp: Math.max(0, Math.round(unit.hp)),
      maxHp: unit.maxHp,
      progressPct: Math.round(Math.max(0, Math.min(1, progress)) * 100),
      remainingSec,
      completed: this.result?.endReason === 'objective_complete',
    };
  }

  public runInstantSimulation(): BattleResult {
    // 제한 시간(90초)이 있어 반드시 끝난다
    while (!this.finished) this.tick(TICK);
    this.hitstopTimer = 0;
    return this.result!;
  }
}
