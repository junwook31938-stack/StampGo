import { CLASSES } from '../data/classes';
import { RACES } from '../data/races';
import { getMercenaryTags, lookupReaction } from '../data/reactions';
import { TERRAINS } from '../data/terrains';
import { WEAPONS } from '../data/weapons';
import type {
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
} from '../types/battle';
import type { ActiveSynergy, CombatBreakdownEntry, Mercenary, Relationship, StatusTag } from '../types/game';
import { getVeteranBonus } from '../utils/veteranSystem';
import { SpatialHashGrid } from './SpatialHashGrid';
import { computeMercenaryStats, findActiveSynergies } from './readinessSeal';

const RELATION_ACCENT: Record<'lover' | 'best_friend' | 'rival', string> = {
  lover: '#fb7185',
  best_friend: '#38bdf8',
  rival: '#f59e0b',
};

/**
 * PixiJS와 완전히 분리된 순수 TypeScript 전투 시뮬레이터 (v3).
 * - 실시간 관전(`step`) 및 고속 스킵(`runInstantSimulation`) 공용
 * - 8대 스탯 + 전투 기질 AI + 무기군별 6종 고유 액티브 스킬 & 코드 모션
 * - 상태 태그 기반 COMBO / CLASH 반응 + 스킬 발동 쓰로틀링 팝업
 */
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
  private alliesTotal = 0;
  private enemiesTotal = 0;
  private enemiesKilled = 0;

  constructor(party: Mercenary[], relationships: Relationship[], config: BattleConfig) {
    this.party = party;
    this.relationships = relationships;
    this.config = config;
    this.grid = new SpatialHashGrid<BattleUnit>(76);
    this.synergies = findActiveSynergies(party, relationships);
    this.positiveSynergies = this.synergies.filter((s) => s.relation.type !== 'nemesis');

    this.targetZoom = this.computeDesiredZoom(config.enemyCount, config.scaleOverride);
    this.currentZoom = this.targetZoom;

    this.spawnProps();
    this.spawnAllies(party);
    this.spawnEnemies();
  }

  private nextId(prefix: string): string {
    return `${prefix}_${this.idSeq++}`;
  }

  private computeDesiredZoom(enemyCount: number, override?: 'skirmish' | 'horde' | 'boss'): number {
    if (override === 'skirmish' || override === 'boss') return 1.25;
    if (override === 'horde') return 0.65;
    if (enemyCount <= 20) return 1.4;
    if (enemyCount <= 60) return 1.0;
    return 0.65;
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
      const band = i % 2 === 0 ? 0.14 + Math.random() * 0.22 : 0.64 + Math.random() * 0.24;
      const x = arenaWidth * band;
      const y = 90 + Math.random() * (arenaHeight - 180);
      this.props.push({
        id: this.nextId('prop'),
        kind: terrain.propKind,
        x,
        y,
        radius: 22 + Math.random() * 10,
        scale: 0.85 + Math.random() * 0.45,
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
    const isHorde = this.config.enemyCount >= 60;
    const hordeHeroBoost = isHorde ? 2.25 : 1.0;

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

      const frontOffset = cls.isRanged ? -150 : -55;
      const startX = arenaWidth * 0.3 + frontOffset + (Math.random() - 0.5) * 26;
      const startY = centerY + (idx - (party.length - 1) / 2) * spacing;

      const agiSpeedMult = Math.max(0.7, 1 - (merc.stats.agi - 25) * 0.004);
      const skillInterval = Math.max(
        2.2,
        weapon.weaponSkill.cooldown * stats.skillCooldownMult * (isHorde ? 0.82 : 1.0)
      );

      this.units.push({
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
        hp: Math.round(stats.hp * chemiStatMult * vetMult * (isHorde ? 2.5 : 1.0)),
        maxHp: Math.round(stats.hp * chemiStatMult * vetMult * (isHorde ? 2.5 : 1.0)),
        atk: Math.round(stats.atk * chemiStatMult * vetMult * hordeHeroBoost),
        def: Math.round(stats.def * vetMult * (isHorde ? 1.5 : 1.0)),
        spd: stats.spd,
        range: stats.range,
        critRate: Math.min(0.85, stats.critRate + vet.accuracyBonus * 0.005),
        cleaveRadius: cls.cleaveRadius + weapon.cleaveBonus + (isHorde ? 46 : 0),
        knockbackPower:
          cls.knockbackPower + weapon.knockbackBonus + Math.round(merc.stats.str * 0.9) + (isHorde ? 80 : 0),
        attackCooldown: Math.random() * 0.25,
        attackInterval: cls.attackInterval * agiSpeedMult * (isHorde ? 0.78 : 1.0),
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
        kills: 0,
        targetId: null,
      });
    });

    this.alliesTotal = party.length;
  }

  private spawnEnemies(): void {
    const { arenaWidth, arenaHeight, enemyCount, enemyPowerPerUnit, enemyArchetype, terrainId } = this.config;
    const isHorde = enemyCount >= 60;
    const ambientTag = TERRAINS[terrainId].ambientTag ?? null;

    const archetypeStyle: Record<
      BattleConfig['enemyArchetype'],
      { body: number; accent: number; weapon: BattleUnit['weaponStyle']; hpMult: number; atkMult: number; spd: number; flyingChance: number }
    > = {
      goblin: { body: 0x65a30d, accent: 0x365314, weapon: 'dagger', hpMult: 0.75, atkMult: 0.8, spd: 118, flyingChance: 0.12 },
      bandit: { body: 0x78716c, accent: 0x991b1b, weapon: 'sword', hpMult: 1.0, atkMult: 1.0, spd: 108, flyingChance: 0.1 },
      orc_raider: { body: 0x4d7c0f, accent: 0x7f1d1d, weapon: 'greataxe', hpMult: 1.45, atkMult: 1.2, spd: 96, flyingChance: 0.08 },
      undead_horde: { body: 0x94a3b8, accent: 0x4c1d95, weapon: 'sword', hpMult: 0.62, atkMult: 0.7, spd: 92, flyingChance: 0.16 },
      demon_swarm: { body: 0x991b1b, accent: 0xf97316, weapon: 'greataxe', hpMult: 0.82, atkMult: 0.88, spd: 115, flyingChance: 0.22 },
    };

    const style = archetypeStyle[enemyArchetype];
    const baseHp = Math.max(24, Math.round(enemyPowerPerUnit * (isHorde ? 1.0 : 2.3) * style.hpMult));
    const baseAtk = Math.max(5, Math.round(enemyPowerPerUnit * (isHorde ? 0.13 : 0.34) * style.atkMult));

    for (let i = 0; i < enemyCount; i++) {
      const isBossMode = this.config.scaleOverride === 'boss';
      const isBoss = (Boolean(this.config.namedBoss) || isBossMode) && i === enemyCount - 1;
      const isFlying = !isBoss && Math.random() < style.flyingChance;
      // 약 20%의 적은 후열 원거리(궁수/마법사) 역할 부여 -> 단검 그림자 급습 우선 타겟!
      const isBacklineRanged = !isBoss && !isFlying && i % 5 === 4;

      const flyingPool = ['enemy_gargoyle', 'enemy_griffin', 'enemy_wyvern'];
      const groundPool: Record<BattleConfig['enemyArchetype'], string[]> = {
        goblin: ['enemy_goblin_infantry', 'enemy_goblin_shaman', 'enemy_wild_wolf'],
        bandit: ['enemy_bandit_raider', 'enemy_mountain_crossbow', 'enemy_shadow_assassin'],
        orc_raider: ['enemy_orc_warrior', 'enemy_orc_berserker'],
        undead_horde: ['enemy_undead_skeleton', 'enemy_swamp_leech'],
        demon_swarm: ['enemy_shadow_assassin', 'enemy_dark_knight_captain'],
      };
      const bossMap: Record<BattleConfig['enemyArchetype'], string> = {
        goblin: 'enemy_goblin_shaman',
        bandit: 'enemy_dark_knight_captain',
        orc_raider: 'enemy_orc_warchief',
        undead_horde: 'enemy_dark_knight_captain',
        demon_swarm: 'enemy_rock_golem',
      };
      const enemySpriteId = isBoss
        ? isBossMode
          ? 'enemy_rock_golem'
          : bossMap[enemyArchetype]
        : isFlying
        ? flyingPool[i % flyingPool.length]
        : isBacklineRanged
        ? enemyArchetype === 'goblin'
          ? 'enemy_goblin_shaman'
          : 'enemy_mountain_crossbow'
        : groundPool[enemyArchetype][i % groundPool[enemyArchetype].length];

      let x: number;
      let y: number;
      if (isHorde) {
        const angle = (Math.random() - 0.5) * Math.PI * 1.45;
        const dist = (isBacklineRanged ? 420 : 260) + Math.random() * 440;
        x = Math.min(arenaWidth - 40, Math.max(arenaWidth * 0.45, arenaWidth * 0.5 + Math.cos(angle) * dist));
        y = Math.min(arenaHeight - 45, Math.max(45, arenaHeight * 0.5 + Math.sin(angle) * dist * 0.84));
      } else {
        x = arenaWidth * ((isBacklineRanged ? 0.76 : 0.6) + Math.random() * 0.18);
        y = arenaHeight * (0.2 + Math.random() * 0.6);
      }

      const unitScale = isBoss
        ? isBossMode
          ? 2.0
          : 1.5
        : isHorde
        ? 0.7 + Math.random() * 0.18
        : 0.96 + Math.random() * 0.2;
      const unitHp = isBoss ? Math.round(baseHp * (isBossMode ? 14 : 6)) : baseHp;
      const unitAtk = isBoss ? Math.round(baseAtk * (isBossMode ? 2.6 : 1.9)) : baseAtk;
      const unitDef = isBoss ? (isBossMode ? 14 : 9) : isHorde ? 2 : 5;

      this.units.push({
        id: this.nextId('enemy'),
        name: isBoss ? (this.config.namedBoss ?? '대형 바위 골렘') : '적군',
        isAlly: false,
        classId: isBacklineRanged
          ? i % 2 === 0
            ? 'archer'
            : 'mage'
          : style.weapon === 'greataxe'
          ? 'barbarian'
          : style.weapon === 'dagger'
          ? 'rogue'
          : 'warrior',
        weaponStyle: isBacklineRanged ? (i % 2 === 0 ? 'bow' : 'fire_staff') : style.weapon,
        weaponColor: 0x57534e,
        isHeirloomWeapon: false,
        weaponSkillCooldown: 999,
        weaponSkillInterval: 999,
        skillPowerMult: 1,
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
        attackTags: enemyArchetype === 'demon_swarm' ? ['curse'] : [],
        statusTag: ambientTag,
        statusTimer: ambientTag ? 999 : 0,
        statusSourceId: null,
        x,
        y,
        vx: 0,
        vy: 0,
        z: isFlying ? 24 : 0,
        vz: 0,
        hp: unitHp,
        maxHp: unitHp,
        atk: unitAtk,
        def: unitDef,
        spd: isBoss ? style.spd * 0.78 : style.spd * (0.9 + Math.random() * 0.22),
        range: isBoss ? 58 : isBacklineRanged ? 190 : 36,
        critRate: 0.05,
        cleaveRadius: 34,
        knockbackPower: 55,
        attackCooldown: 0.3 + Math.random() * 0.5,
        attackInterval: 1.05 + Math.random() * 0.25,
        radius: 13 * unitScale,
        facing: -1,
        aimAngle: Math.PI,
        state: 'idle',
        stateTimer: 0,
        hitFlashTimer: 0,
        knockbackTimer: 0,
        squashX: 1,
        squashY: 1,
        weaponSwingAngle: 0,
        weaponThrust: 0,
        bodyColor: style.body,
        accentColor: style.accent,
        scale: unitScale,
        isRanged: isBacklineRanged,
        canLeap: false,
        isFlying,
        isBoss,
        enemySpriteId,
        kills: 0,
        targetId: null,
      });
    }

    this.enemiesTotal = enemyCount;
  }

  public step(rawDt: number): void {
    if (this.finished) return;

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

    const dt = clampedDt * simScale;
    this.elapsedSeconds += dt;
    if (this.bumpCooldown > 0) this.bumpCooldown = Math.max(0, this.bumpCooldown - dt);

    // 1) Spatial Hash Grid 갱신
    this.grid.clear();
    let alliesAlive = 0;
    let enemiesAlive = 0;

    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[i];
      if (u.state === 'dead') continue;
      if (u.isAlly) alliesAlive++;
      else enemiesAlive++;
      this.grid.insert(u);
    }

    if (alliesAlive === 0 || enemiesAlive === 0 || this.elapsedSeconds >= 75) {
      this.finalizeBattle(alliesAlive > 0 && enemiesAlive === 0);
      return;
    }

    if (this.chemiGauge >= 100 && this.positiveSynergies.length > 0 && !this.activeCutin) {
      this.triggerChemiScreenWipe();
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

  private updateUnit(u: BattleUnit, dt: number): void {
    if (u.hitFlashTimer > 0) u.hitFlashTimer = Math.max(0, u.hitFlashTimer - dt);
    if (u.knockbackTimer > 0) u.knockbackTimer = Math.max(0, u.knockbackTimer - dt);
    if (u.attackCooldown > 0) u.attackCooldown = Math.max(0, u.attackCooldown - dt);
    if (u.isAlly && u.weaponSkill && u.weaponSkillCooldown > 0) {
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

    if (u.isFlying) {
      u.z = 22 + Math.sin(this.elapsedSeconds * 5 + u.x * 0.05) * 6;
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

    if (u.state === 'windup') {
      u.stateTimer -= dt;
      u.weaponSwingAngle = -1.35 * u.facing;
      u.squashX = 0.88;
      u.squashY = 1.14;
      if (u.stateTimer <= 0) {
        this.performStrike(u);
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

    const searchRadius = u.isAlly ? 1050 : 1250;
    let target: BattleUnit | null = null;

    if (u.isAlly) {
      // 1) 기존 고정 타겟이 살아있으면 끝까지 추격/점사
      if (u.targetId) {
        const existing = this.units.find(
          (cand) => cand.id === u.targetId && cand.state !== 'dead' && !cand.isAlly
        );
        if (existing) target = existing;
      }
      // 2) 파티 전술 타겟팅 3종 우선 선정
      if (!target) {
        const tactic = this.config.partyTactic ?? 'focus_boss';
        if (tactic === 'focus_boss') {
          target =
            this.units.find((e) => e.state !== 'dead' && !e.isAlly && e.isBoss) ?? null;
        } else if (tactic === 'focus_backline') {
          target =
            this.units.find((e) => e.state !== 'dead' && !e.isAlly && e.isRanged) ?? null;
        } else if (tactic === 'protect_allies') {
          const hurtAlly = this.units
            .filter((a) => a.state !== 'dead' && a.isAlly)
            .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
          if (hurtAlly) {
            target = this.grid.findNearest(
              hurtAlly.x,
              hurtAlly.y,
              searchRadius,
              (other) => other.state !== 'dead' && !other.isAlly
            );
          }
        }
      }
    }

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

    // 겁쟁이 기질: 체력 30% 미만이면 잠시 후퇴 기동
    if (
      u.isAlly &&
      u.combatTemperament === 'cowardly' &&
      u.hp < u.maxHp * 0.3 &&
      dist < 130
    ) {
      u.state = 'move';
      u.x -= (dx / dist) * u.spd * 0.9 * dt;
      u.y -= (dy / dist) * u.spd * 0.9 * dt;
      this.clampToArena(u);
      return;
    }

    // 무기 고유 액티브 스킬 발동 체크 (사거리 여유 포함)
    if (u.isAlly && u.weaponSkill && u.weaponSkillCooldown <= 0) {
      const skillCastRange =
        u.weaponSkill.motion === 'shadow_ambush'
          ? 420
          : u.weaponSkill.motion === 'holy_ring'
          ? 999
          : u.weaponSkill.motion === 'earthshatter_leap'
          ? 240
          : Math.max(u.range + 45, u.weaponSkill.radius * 0.95);

      if (dist <= skillCastRange) {
        this.startWeaponSkill(u);
        return;
      }
    }

    const effectiveRange = u.range + target.radius;
    if (dist <= effectiveRange) {
      if (u.attackCooldown <= 0) {
        const berserkRate =
          u.combatTemperament === 'berserker' && u.hp < u.maxHp * 0.5 ? 0.72 : 1.0;
        u.state = 'windup';
        u.stateTimer = u.isAlly ? 0.12 : 0.16;
        u.attackCooldown = u.attackInterval * berserkRate;
      } else {
        u.state = 'idle';
        u.weaponSwingAngle = Math.sin(this.elapsedSeconds * 4) * 0.08;
      }
    } else {
      u.state = 'move';
      if (u.canLeap && u.z === 0 && dist > 85 && dist < 175 && Math.random() < dt * 2.2) {
        u.vz = 230;
      }

      const moveSpeed = u.statusTag === 'frost' ? u.spd * 0.65 : u.spd;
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

  private startWeaponSkill(u: BattleUnit): void {
    const skill = u.weaponSkill;
    if (!skill) return;

    u.state = 'skill';
    u.activeSkillMotion = skill.motion;
    u.activeSkillTriggered = false;
    u.weaponSkillCooldown = u.weaponSkillInterval;
    this.weaponSkillCount += 1;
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
          u.y = backlineTarget.y + (Math.random() - 0.5) * 14;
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
          rotation: Math.random() * Math.PI * 2,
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
        for (let i = 0; i < this.units.length; i++) {
          const ally = this.units[i];
          if (!ally.isAlly || ally.state === 'dead') continue;
          const d = Math.hypot(ally.x - u.x, ally.y - u.y);
          if (d <= skill.radius * 1.45) {
            const heal = Math.round(ally.maxHp * 0.18 * u.skillPowerMult);
            ally.hp = Math.min(ally.maxHp, ally.hp + heal);
            ally.shieldHp = Math.min(120, ally.shieldHp + Math.round(40 * u.skillPowerMult));
            this.pushThrottledCallout(`heal_${ally.id}`, 0.4, {
              kind: 'damage',
              x: ally.x,
              y: ally.y - 26,
              vy: -30,
              text: `+${heal}`,
              color: '#86efac',
              isCrit: false,
              life: 0.7,
              maxLife: 0.7,
            });
          }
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
      const rolePriority = e.classId === 'mage' || e.classId === 'archer' ? 300 : 0;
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
    if (hitCount > 0 && attacker.isAlly && this.positiveSynergies.length > 0 && !this.activeCutin) {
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
    if (victim.isAlly && Math.random() < victim.evasion) {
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

    const isCrit = Math.random() < attacker.critRate;
    const variance = 0.9 + Math.random() * 0.2;
    const berserkDmgMult =
      attacker.combatTemperament === 'berserker' && attacker.hp < attacker.maxHp * 0.5 ? 1.25 : 1.0;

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
              ? 1 + (rule.damageMult - 1) * attacker.comboEfficiency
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

    const rawDmg = attacker.atk * dmgMult * berserkDmgMult * (isCrit ? 1.75 : 1.0) * variance * reactionMult;
    let finalDmg = Math.max(2, Math.round(rawDmg - victim.def * 0.45));

    // 보호막 우선 흡수
    if (victim.shieldHp > 0) {
      const absorbed = Math.min(victim.shieldHp, finalDmg);
      victim.shieldHp -= absorbed;
      finalDmg -= absorbed;
    }

    victim.hp -= finalDmg;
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

    // 의지(WIL) 기반 빈사 생존 (1회)
    if (victim.isAlly && victim.hp <= 0 && !victim.lastStandUsed && Math.random() < victim.lastStandChance) {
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
    const kbScale = (victim.isAlly ? 0.35 : 1.0) * kbMult;
    victim.vx = Math.cos(kAngle) * attacker.knockbackPower * kbScale;
    victim.vy = Math.sin(kAngle) * attacker.knockbackPower * kbScale;
    victim.knockbackTimer = victim.isAlly ? 0.08 : Math.min(0.32, 0.19 * kbMult);

    if (finalDmg > 0) {
      this.pushThrottledCallout(
        victim.isAlly ? `dmg_ally_${victim.id}` : `dmg_zone_${Math.floor(victim.x / 60)}_${Math.floor(victim.y / 60)}`,
        this.config.enemyCount >= 60 ? 0.14 : 0.02,
        {
          kind: 'damage',
          x: victim.x + (Math.random() - 0.5) * 16,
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

    if (!isNemesis && (this.elapsedSeconds > 12 || Math.random() > 0.25)) return;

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
          rotation: Math.random() * Math.PI * 2,
          color: 0x111111,
          alpha: 0.3,
        });
      }
    } else if (attacker.weaponStyle === 'bow' || attacker.weaponStyle === 'crossbow' || attacker.classId === 'archer') {
      this.vfx.push({
        id: this.nextId('vfx'),
        kind: 'projectile',
        x: attacker.x,
        y: attacker.y - 10,
        targetX: hitCenterX,
        targetY: hitCenterY,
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
        y: attacker.y,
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

    let hitCount = 0;
    let hadCrit = false;

    for (let i = 0; i < hitCandidates.length; i++) {
      const victim = hitCandidates[i];
      if (victim.state === 'dead' || victim.isAlly === attacker.isAlly) continue;

      const isCrit = this.applyHitToVictim(attacker, victim, 1.0, 1.0);
      hitCount++;
      if (isCrit) hadCrit = true;
      if (attacker.classId === 'archer' && hitCount >= 2) break;
    }

    if (hitCount > 0 && attacker.isAlly) {
      if (hadCrit || hitCount >= 3 || attacker.classId === 'barbarian' || attacker.classId === 'mage') {
        this.hitstopTimer = 0.04;
        this.shakeIntensity = Math.min(11, this.shakeIntensity + (hitCount >= 4 ? 6.5 : 3.5));
      }
      if (this.positiveSynergies.length > 0 && !this.activeCutin) {
        const gainBonus = 1 + (this.config.chemiGainBonusPct ?? 0) / 100;
        this.chemiGauge = Math.min(100, this.chemiGauge + (3.2 + Math.min(6, hitCount * 1.1)) * gainBonus);
      }
    }
  }

  private handleUnitDeath(victim: BattleUnit, killer: BattleUnit): void {
    victim.state = 'dead';
    victim.hp = 0;
    killer.kills += 1;

    if (!victim.isAlly) {
      this.enemiesKilled += 1;
      this.newDecals.push({
        id: this.nextId('corpse'),
        kind: 'corpse',
        x: victim.x,
        y: victim.y,
        radius: victim.radius * 0.9,
        rotation: Math.random() * Math.PI * 2,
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
    const livingAllies = this.units.filter((u) => u.isAlly && u.state !== 'dead');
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

      const dmg = Math.round(78 + Math.random() * 48);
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
    const pad = 28;
    if (u.x < pad) u.x = pad;
    else if (u.x > this.config.arenaWidth - pad) u.x = this.config.arenaWidth - pad;
    if (u.y < pad) u.y = pad;
    else if (u.y > this.config.arenaHeight - pad) u.y = this.config.arenaHeight - pad;
  }

  private finalizeBattle(victory: boolean): void {
    this.finished = true;
    this.activeCutin = null;
    this.slowMoTimer = 0;

    const allies = this.units.filter((u) => u.isAlly);
    const livingAllies = allies.filter((u) => u.state !== 'dead');
    let mvp = allies[0];
    const allyKillMap: Record<string, number> = {};
    const allyInjuryMap: Record<string, number> = {};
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
        const injuryAdd = a.state === 'dead' ? 42 : lostRatio > 0.55 ? Math.round(lostRatio * 28) : 0;
        allyInjuryMap[a.mercenaryId] = injuryAdd;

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
      if (!mvp || a.kills > mvp.kills) mvp = a;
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
      elapsedSeconds: Number(this.elapsedSeconds.toFixed(1)),
      alliesAlive: livingAllies.length,
      alliesTotal: this.alliesTotal,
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
      relationDeltas: Array.from(this.relationDeltaMap.values()),
      grudgeEvents,
      battleHighlights: this.battleHighlights.slice(0, 5),
      breakdown: Array.from(this.breakdownMap.values()),
    };
  }

  public getHudSnapshot(): BattleHudSnapshot {
    let alliesAlive = 0;
    let enemiesAlive = 0;
    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[i];
      if (u.state === 'dead') continue;
      if (u.isAlly) alliesAlive++;
      else enemiesAlive++;
    }

    return {
      elapsedSeconds: this.elapsedSeconds,
      alliesAlive,
      alliesTotal: this.alliesTotal,
      enemiesAlive,
      enemiesTotal: this.enemiesTotal,
      enemiesKilled: this.enemiesKilled,
      chemiGauge: Math.round(this.chemiGauge),
      comboCount: this.comboCount,
      clashCount: this.clashCount,
      weaponSkillCount: this.weaponSkillCount,
      isSlowMo: this.slowMoTimer > 0,
      activeCutin: this.activeCutin,
      cameraZoom: Number(this.currentZoom.toFixed(2)),
      finished: this.finished,
      result: this.result,
    };
  }

  public runInstantSimulation(): BattleResult {
    const fixedDt = 1 / 30;
    let guard = 0;
    while (!this.finished && guard < 3600) {
      this.hitstopTimer = 0;
      this.slowMoTimer = 0;
      this.activeCutin = null;
      this.step(fixedDt);
      guard++;
    }
    if (!this.result) {
      this.finalizeBattle(false);
    }
    return this.result!;
  }
}
