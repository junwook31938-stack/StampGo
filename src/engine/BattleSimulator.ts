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
import type { ActiveSynergy, Mercenary, Relationship } from '../types/game';
import { SpatialHashGrid } from './SpatialHashGrid';
import { computeMercenaryStats, findActiveSynergies } from './readinessSeal';

const RELATION_ACCENT: Record<'lover' | 'best_friend' | 'rival', string> = {
  lover: '#fb7185',
  best_friend: '#38bdf8',
  rival: '#f59e0b',
};

/**
 * PixiJS와 완전히 분리된 순수 TypeScript 전투 시뮬레이터 (v2).
 * - 실시간 관전(`step`) 및 고속 스킵(`runInstantSimulation`) 공용
 * - 상태 태그 기반 COMBO / CLASH 반응 및 대규모 난전 쓰로틀링
 * - 초기 호흡 불일치(자충우돌) 충돌 이벤트
 * - 전투 결과로 관계 변화·적대 세력/네임드 원한·연대기 이벤트 산출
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

  private readonly grid: SpatialHashGrid<BattleUnit>;
  private readonly queryBuffer: BattleUnit[] = [];
  private readonly party: Mercenary[];
  private readonly relationships: Relationship[];
  private readonly synergies: ActiveSynergy[];
  private readonly positiveSynergies: ActiveSynergy[];
  private readonly relationDeltaMap: Map<string, BattleRelationDelta> = new Map();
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

  private computeDesiredZoom(enemyCount: number, override?: 'skirmish' | 'horde'): number {
    if (override === 'skirmish') return 1.4;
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
    if (this.callouts.length >= 56 && callout.kind === 'damage') return;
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
      const stats = computeMercenaryStats(merc, terrainId);

      const frontOffset = cls.isRanged ? -150 : -55;
      const startX = arenaWidth * 0.3 + frontOffset + (Math.random() - 0.5) * 26;
      const startY = centerY + (idx - (party.length - 1) / 2) * spacing;

      this.units.push({
        id: this.nextId('ally'),
        mercenaryId: merc.id,
        name: merc.name,
        isAlly: true,
        raceId: merc.raceId,
        classId: merc.classId,
        weaponStyle: weapon.style,
        weaponColor: weapon.bladeColor,
        weaponGlowColor: weapon.glowColor,
        isHeirloomWeapon: weapon.isHeirloom,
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
        hp: Math.round(stats.hp * chemiStatMult * (isHorde ? 2.5 : 1.0)),
        maxHp: Math.round(stats.hp * chemiStatMult * (isHorde ? 2.5 : 1.0)),
        atk: Math.round(stats.atk * chemiStatMult * hordeHeroBoost),
        def: Math.round(stats.def * (isHorde ? 1.5 : 1.0)),
        spd: stats.spd,
        range: stats.range,
        critRate: stats.critRate,
        cleaveRadius: cls.cleaveRadius + weapon.cleaveBonus + (isHorde ? 46 : 0),
        knockbackPower: cls.knockbackPower + weapon.knockbackBonus + (isHorde ? 80 : 0),
        attackCooldown: Math.random() * 0.25,
        attackInterval: cls.attackInterval * (isHorde ? 0.78 : 1.0),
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
        isRanged: cls.isRanged,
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
      goblin: { body: 0x65a30d, accent: 0x365314, weapon: 'dagger', hpMult: 0.75, atkMult: 0.8, spd: 118, flyingChance: 0 },
      bandit: { body: 0x78716c, accent: 0x991b1b, weapon: 'sword', hpMult: 1.0, atkMult: 1.0, spd: 108, flyingChance: 0 },
      orc_raider: { body: 0x4d7c0f, accent: 0x7f1d1d, weapon: 'greataxe', hpMult: 1.45, atkMult: 1.2, spd: 96, flyingChance: 0 },
      undead_horde: { body: 0x94a3b8, accent: 0x4c1d95, weapon: 'sword', hpMult: 0.62, atkMult: 0.7, spd: 92, flyingChance: 0.14 },
      demon_swarm: { body: 0x991b1b, accent: 0xf97316, weapon: 'greataxe', hpMult: 0.82, atkMult: 0.88, spd: 115, flyingChance: 0.2 },
    };

    const style = archetypeStyle[enemyArchetype];
    const baseHp = Math.max(24, Math.round(enemyPowerPerUnit * (isHorde ? 1.0 : 2.3) * style.hpMult));
    const baseAtk = Math.max(5, Math.round(enemyPowerPerUnit * (isHorde ? 0.13 : 0.34) * style.atkMult));

    for (let i = 0; i < enemyCount; i++) {
      const isFlying = Math.random() < style.flyingChance;
      let x: number;
      let y: number;
      if (isHorde) {
        const angle = (Math.random() - 0.5) * Math.PI * 1.45;
        const dist = 260 + Math.random() * 540;
        x = Math.min(arenaWidth - 40, Math.max(arenaWidth * 0.45, arenaWidth * 0.5 + Math.cos(angle) * dist));
        y = Math.min(arenaHeight - 45, Math.max(45, arenaHeight * 0.5 + Math.sin(angle) * dist * 0.84));
      } else {
        x = arenaWidth * (0.62 + Math.random() * 0.24);
        y = arenaHeight * (0.2 + Math.random() * 0.6);
      }

      const unitScale = isHorde ? 0.7 + Math.random() * 0.18 : 0.96 + Math.random() * 0.2;

      this.units.push({
        id: this.nextId('enemy'),
        name: '적군',
        isAlly: false,
        classId: style.weapon === 'greataxe' ? 'barbarian' : style.weapon === 'dagger' ? 'rogue' : 'warrior',
        weaponStyle: style.weapon,
        weaponColor: 0x57534e,
        isHeirloomWeapon: false,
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
        hp: baseHp,
        maxHp: baseHp,
        atk: baseAtk,
        def: isHorde ? 2 : 5,
        spd: style.spd * (0.9 + Math.random() * 0.22),
        range: 36,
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
        isRanged: false,
        canLeap: false,
        isFlying,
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

    if (u.isFlying) {
      u.z = 22 + Math.sin(this.elapsedSeconds * 5 + u.x * 0.05) * 6;
    } else if (u.z > 0 || u.vz !== 0) {
      u.vz -= 780 * dt;
      u.z += u.vz * dt;
      if (u.z <= 0) {
        u.z = 0;
        u.vz = 0;
        u.squashX = 1.2;
        u.squashY = 0.82;
      }
    }

    if (u.knockbackTimer > 0) {
      u.x += u.vx * dt;
      u.y += u.vy * dt;
      u.vx *= Math.pow(0.06, dt);
      u.vy *= Math.pow(0.06, dt);
      this.clampToArena(u);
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

    const searchRadius = u.isAlly ? 950 : 1250;
    const target = this.grid.findNearest(
      u.x,
      u.y,
      searchRadius,
      (other) => other.state !== 'dead' && other.isAlly !== u.isAlly
    );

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

    const effectiveRange = u.range + target.radius;
    if (dist <= effectiveRange) {
      if (u.attackCooldown <= 0) {
        u.state = 'windup';
        u.stateTimer = u.isAlly ? 0.12 : 0.16;
        u.attackCooldown = u.attackInterval;
      } else {
        u.state = 'idle';
        u.weaponSwingAngle = Math.sin(this.elapsedSeconds * 4) * 0.08;
      }
    } else {
      u.state = 'move';
      if (u.canLeap && u.z === 0 && dist > 85 && dist < 175 && Math.random() < dt * 2.2) {
        u.vz = 230;
      }

      const moveVx = (dx / dist) * u.spd;
      const moveVy = (dy / dist) * u.spd;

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

          // 초기 호흡 불일치(자충우돌) 충돌 이벤트 (아군 근접끼리 부딪힐 때)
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

  private handleAllyBump(a: BattleUnit, b: BattleUnit): void {
    if (!a.mercenaryId || !b.mercenaryId) return;
    // 이미 절친/연인이면 호흡이 맞아 자충우돌하지 않음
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

    // 원수거나 첫 합류 초기(전투 초반 10초)에 확률적으로 부딪힘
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

    if (attacker.classId === 'mage') {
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
      this.newDecals.push({
        id: this.nextId('decal'),
        kind: 'scorch',
        x: hitCenterX,
        y: hitCenterY,
        radius: attacker.cleaveRadius * 0.6,
        rotation: Math.random() * Math.PI * 2,
        color: 0x111111,
        alpha: 0.34,
      });
    } else if (attacker.classId === 'archer') {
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

      const isCrit = Math.random() < attacker.critRate;
      const variance = 0.9 + Math.random() * 0.2;
      let reactionMult = 1.0;

      // 상태 태그 기반 COMBO / CLASH 판정
      if (attacker.isAlly && attacker.attackTags.length > 0) {
        const appliedTag = attacker.attackTags[0];
        if (victim.statusTag) {
          const canHarmonize = this.canHarmonizeThermal(victim.statusSourceId ?? undefined, attacker.mercenaryId);
          const rule = lookupReaction(victim.statusTag, appliedTag, canHarmonize);
          if (rule) {
            reactionMult = rule.damageMult;
            if (rule.kind === 'combo') this.comboCount += 1;
            else this.clashCount += 1;

            // 대규모 난전 쓰로틀링: 용병/반응 키 단위로 0.65초에 1회만 팝업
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
          // 선행 상태 태그 부여
          victim.statusTag = appliedTag;
          victim.statusTimer = 4.5;
          victim.statusSourceId = attacker.mercenaryId ?? null;
        }
      }

      const rawDmg = attacker.atk * (isCrit ? 1.75 : 1.0) * variance * reactionMult;
      const finalDmg = Math.max(2, Math.round(rawDmg - victim.def * 0.45));

      victim.hp -= finalDmg;
      victim.hitFlashTimer = 0.11;
      victim.squashX = 0.78;
      victim.squashY = 1.24;

      const kAngle = Math.atan2(victim.y - attacker.y, victim.x - attacker.x);
      const kbScale = victim.isAlly ? 0.35 : 1.0;
      victim.vx = Math.cos(kAngle) * attacker.knockbackPower * kbScale;
      victim.vy = Math.sin(kAngle) * attacker.knockbackPower * kbScale;
      victim.knockbackTimer = victim.isAlly ? 0.08 : 0.19;

      // 데미지 플로팅 텍스트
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

      if (victim.hp <= 0) {
        this.handleUnitDeath(victim, attacker);
      }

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
        this.chemiGauge = Math.min(100, this.chemiGauge + 3.4 + Math.min(6, hitCount * 1.1));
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
        const lostRatio = 1 - Math.max(0, a.hp) / a.maxHp;
        const injuryAdd = a.state === 'dead' ? 42 : lostRatio > 0.55 ? Math.round(lostRatio * 28) : 0;
        allyInjuryMap[a.mercenaryId] = injuryAdd;

        // 큰 부상을 입었거나 패배 시 적대 세력/네임드 원한 생성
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

    // 승리 시 함께 싸운 동료 간 기본 전우애 소폭 상승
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
      remainingHpPct: maxHpSum > 0 ? Math.round((hpSum / maxHpSum) * 100) : 0,
      allyKillMap,
      allyInjuryMap,
      relationDeltas: Array.from(this.relationDeltaMap.values()),
      grudgeEvents,
      battleHighlights: this.battleHighlights.slice(0, 5),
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
