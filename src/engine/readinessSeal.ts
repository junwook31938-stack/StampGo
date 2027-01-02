import { CLASSES } from '../data/classes';
import { computeGuildRoomBuffs } from '../data/guildRooms';
import { getFatigueTier } from '../rules/fatigue';
import { RACES } from '../data/races';
import { evaluatePartyReactions } from '../data/reactions';
import { TERRAINS } from '../data/terrains';
import { WEAPONS } from '../data/weapons';
import type {
  ActiveSynergy,
  BaseStats,
  Contract,
  GuildRoomState,
  Mercenary,
  ReadinessSealKind,
  ReadinessSealResult,
  Relationship,
  StaffBuffSummary,
  StaffSlotState,
  TerrainId,
} from '../types/game';

/**
 * 스태프 5직책 버프 계산식 (8대 스탯 연동):
 * - 수석 교관: TEC, STR
 * - 치유사: INT
 * - 대장장이: STR, VIT
 * - 스카우트: AGI, PER
 * - 상담가: CHA, WIL
 */
export function computeStaffBuffs(
  staffSlots: StaffSlotState[],
  roster: Mercenary[],
  guildRooms?: GuildRoomState[]
): StaffBuffSummary {
  const getMerc = (roleId: StaffSlotState['roleId']) => {
    const slot = staffSlots.find((s) => s.roleId === roleId);
    if (!slot?.assignedMercId) return null;
    return roster.find((m) => m.id === slot.assignedMercId) ?? null;
  };

  const instructor = getMerc('instructor');
  const healer = getMerc('healer');
  const blacksmith = getMerc('blacksmith');
  const scout = getMerc('scout');
  const counselor = getMerc('counselor');

  const trainingExpBonusPct = instructor
    ? Math.round(18 + instructor.stats.tec * 0.55 + instructor.stats.str * 0.35)
    : 0;

  const clinicHealBonusPct = healer
    ? Math.round(20 + healer.stats.int * 0.85)
    : 0;

  const weaponAtkBonusPct = blacksmith
    ? Math.round(6 + blacksmith.stats.str * 0.22 + blacksmith.stats.vit * 0.18)
    : 0;

  const sortieFatigueReductionPct = scout
    ? Math.min(30, Math.round(5 + (scout.stats.agi + scout.stats.per) * 0.15))
    : 0;
  const blindDecodeLevel = scout ? Math.min(100, Math.round(scout.stats.per * 1.45 + scout.stats.agi * 0.35)) : 0;

  const chemiGainBonusPct = counselor
    ? Math.round(15 + counselor.stats.cha * 0.65 + counselor.stats.wil * 0.35)
    : 0;

  const mediationBonusAffinity = counselor
    ? Math.round(10 + counselor.stats.cha * 0.4 + counselor.stats.wil * 0.3)
    : 0;

  const room = guildRooms ? computeGuildRoomBuffs(guildRooms) : null;
  const counseling = room?.counselingBonusPct ?? 0;

  return {
    trainingExpBonusPct: trainingExpBonusPct + (room?.trainingRoomBonusPct ?? 0),
    clinicHealBonusPct:
      clinicHealBonusPct + (room ? room.clinicRoomBonusPct + room.sanatoriumHealBonusPct : 0),
    weaponAtkBonusPct: weaponAtkBonusPct + (room?.forgeAtkBonusPct ?? 0),
    sortieFatigueReductionPct,
    blindDecodeLevel,
    chemiGainBonusPct: chemiGainBonusPct + counseling,
    mediationBonusAffinity: mediationBonusAffinity + Math.round(counseling / 3),
  };
}

export function getConditionMultiplier(fatigue: number, injury: number, vit = 30): number {
  // VIT(체력)가 높으면 피로 페널티를 조금 덜 받는다 (최대 15%)
  const vitResist = Math.min(1, Math.max(0.85, 1 - (vit - 20) * 0.003));
  let pen = (1 - getFatigueTier(fatigue).statMult) * vitResist;

  if (injury > 60) pen += 0.25;
  else if (injury > 25) pen += 0.12;

  return Math.max(0.45, 1 - pen);
}

export function getTerrainAffinityMultiplier(merc: Mercenary, terrainId: TerrainId): number {
  const race = RACES[merc.raceId];
  const cls = CLASSES[merc.classId];
  const terrain = TERRAINS[terrainId];
  const quirks = merc.personality.quirks;

  let mult = 1.0;
  if (race.favoredTerrains.includes(terrainId)) mult += 0.12;
  if (race.weakTerrains.includes(terrainId)) mult -= 0.1;
  if (terrain.favoredClasses.includes(cls.id)) mult += 0.14;
  if (terrain.weakClasses.includes(cls.id)) mult -= 0.1;

  // 특수 적성(quirks) 지형 연동
  if (terrainId === 'mountain' && quirks.includes('altitude_sickness')) mult -= 0.14;
  if (terrainId === 'swamp' && quirks.includes('swamp_immune')) mult += 0.14;
  if (terrainId === 'night' && quirks.includes('nocturnal')) mult += 0.16;

  return mult;
}

/**
 * 8대 스탯 + 성격 3~4슬롯 + 무기 + 대장장이 버프를 모두 반영한 최종 전투 스탯 산출
 */
export function computeMercenaryStats(
  merc: Mercenary,
  terrainId: TerrainId,
  weaponAtkBonusPct = 0
): BaseStats {
  const race = RACES[merc.raceId];
  const cls = CLASSES[merc.classId];
  const weapon = WEAPONS[merc.weaponId] ?? WEAPONS[cls.defaultWeaponId];
  const s = merc.stats;
  const levelScale = 1 + (merc.level - 1) * 0.12;
  const condMult = getConditionMultiplier(merc.fatigue, merc.injury, s.vit);
  const terrainMult = getTerrainAffinityMultiplier(merc, terrainId);

  const temperament = merc.personality.combatTemperament;
  const quirks = merc.personality.quirks;

  // 유품 거부 특성 체크
  let weaponMult = 1 + weaponAtkBonusPct / 100;
  if (quirks.includes('heirloom_refusal')) {
    weaponMult *= weapon.isHeirloom ? 0.78 : 1.12;
  }

  const isMagic = cls.id === 'mage' || weapon.style.includes('staff');
  const primaryStatBonus = isMagic ? s.int * 0.65 + s.tec * 0.25 : s.str * 0.62 + s.tec * 0.22;

  let atkMult = terrainMult;
  if (temperament === 'aggressive') atkMult *= 1.1;
  if (temperament === 'berserker') atkMult *= 1.08;

  let defMult = 1.0;
  if (temperament === 'cautious') defMult *= 1.12;

  const swampSpdMult = terrainId === 'swamp' && !quirks.includes('swamp_immune') ? 0.88 : 1.0;
  const cowardSpdMult = temperament === 'cowardly' ? 1.12 : 1.0;

  const hp = Math.round(
    (cls.baseStats.hp + (race.statMod.hp ?? 0) + s.vit * 4.2) * levelScale * (0.7 + 0.3 * condMult)
  );
  const atk = Math.round(
    (cls.baseStats.atk + (race.statMod.atk ?? 0) + primaryStatBonus + weapon.atkBonus * weaponMult) *
      levelScale *
      condMult *
      atkMult
  );
  const def = Math.max(
    1,
    Math.round((cls.baseStats.def + (race.statMod.def ?? 0) + s.vit * 0.28) * levelScale * condMult * defMult)
  );
  const spd = Math.max(
    68,
    Math.round((cls.baseStats.spd + (race.statMod.spd ?? 0) + (s.agi - 25) * 0.85) * swampSpdMult * cowardSpdMult)
  );
  const range = cls.baseStats.range + (race.statMod.range ?? 0);

  let critBonus = (s.per - 20) * 0.0045 + weapon.critBonus;
  if (temperament === 'berserker') critBonus += 0.1;
  if (terrainId === 'night' && quirks.includes('nocturnal')) critBonus += 0.06;
  // 지치면 치명타와 회피가 먼저 무뎌진다
  const { critEvadeMult } = getFatigueTier(merc.fatigue);
  const critRate =
    Math.max(0.05, Math.min(0.8, cls.baseStats.critRate + (race.statMod.critRate ?? 0) + critBonus)) *
    critEvadeMult;

  const evasion =
    Math.min(0.42, Math.max(0.02, (s.agi - 15) * 0.0045 + (temperament === 'cautious' ? 0.06 : 0))) *
    critEvadeMult;

  // INT + TEC가 무기 스킬 위력 및 쿨타임 보정
  const skillPowerMult = 1 + (s.int * 0.0085 + s.tec * 0.0095);
  const skillCooldownMult = Math.max(
    0.58,
    1 - s.int * 0.0035 - s.tec * 0.0045 - (temperament === 'stoic_mind' ? 0.1 : 0)
  );
  const comboEfficiency = 1 + s.tec * 0.006;
  const lastStandChance = Math.min(0.7, Math.max(0.05, (s.wil - 15) * 0.01));

  return {
    hp,
    atk,
    def,
    spd,
    range,
    critRate,
    evasion,
    skillPowerMult,
    skillCooldownMult,
    comboEfficiency,
    lastStandChance,
  };
}

export function computeMercenaryPower(
  merc: Mercenary,
  terrainId: TerrainId,
  weaponAtkBonusPct = 0
): number {
  const stats = computeMercenaryStats(merc, terrainId, weaponAtkBonusPct);
  const cls = CLASSES[merc.classId];
  const weapon = WEAPONS[merc.weaponId] ?? WEAPONS[cls.defaultWeaponId];
  const cleaveFactor = 1 + (cls.cleaveRadius + weapon.cleaveBonus) / 260;
  const skillFactor = 1 + (stats.skillPowerMult - 1) * 0.55;
  const dps = (stats.atk * (1 + stats.critRate * 0.75)) / cls.attackInterval;
  const survivability = stats.hp * (1 + stats.def * 0.035 + stats.evasion * 0.6);
  return Math.round((dps * 4.2 + survivability * 0.36) * cleaveFactor * skillFactor);
}

export function findActiveSynergies(
  party: Mercenary[],
  relationships: Relationship[]
): ActiveSynergy[] {
  const byId = new Map(party.map((m) => [m.id, m]));
  const result: ActiveSynergy[] = [];

  for (const rel of relationships) {
    const memberA = byId.get(rel.sourceId);
    const memberB = byId.get(rel.targetId);
    if (!memberA || !memberB) continue;

    let powerModifierPct = 0;
    if (rel.type === 'lover') powerModifierPct = 16;
    else if (rel.type === 'best_friend') powerModifierPct = 13;
    else if (rel.type === 'rival') powerModifierPct = 11;
    else if (rel.type === 'nemesis') powerModifierPct = -18;

    result.push({ relation: rel, memberA, memberB, powerModifierPct });
  }
  return result;
}

export function evaluateReadinessSeal(
  party: Mercenary[],
  contract: Contract,
  relationships: Relationship[],
  staffBuffs?: StaffBuffSummary
): ReadinessSealResult {
  const activeSynergies = findActiveSynergies(party, relationships);
  const reactionMatches = evaluatePartyReactions(party, relationships, contract.terrainId);
  const warnings: string[] = [];
  const highlights: string[] = [];
  const weaponAtkBonusPct = staffBuffs?.weaponAtkBonusPct ?? 0;

  if (party.length === 0) {
    return {
      seal: contract.isBlind ? 'blind' : 'perilous',
      sealTitle: contract.isBlind ? '미확인 봉인' : '파견 불가',
      sealSubtitle: contract.isBlind ? '정보 부족 (?)' : '용병을 편성하세요',
      balanceTilt: contract.isBlind ? 0 : -1,
      winRateEstimate: contract.isBlind ? null : 0,
      partyPower: 0,
      enemyPower: contract.isBlind ? null : Math.round(contract.enemyCount * contract.enemyPowerPerUnit),
      terrainModifierPct: 0,
      chemiModifierPct: 0,
      fatiguePenaltyPct: 0,
      miniSeals: { terrain: 'neutral', cohesion: 'neutral', condition: 'neutral' },
      activeSynergies: [],
      reactionMatches: [],
      warnings: ['원정에 파견할 용병을 최소 1명 이상 선택하십시오.'],
      highlights: [],
    };
  }

  let rawPower = 0;
  let terrainSum = 0;
  let condPenaltySum = 0;
  let exhaustedCount = 0;
  let injuredCount = 0;
  let avgPer = 0;

  for (const merc of party) {
    const giantBonus =
      merc.personality.quirks.includes('giant_slayer') && (contract.difficulty >= 4 || contract.enemyCount >= 60)
        ? 1.15
        : 1.0;
    rawPower += Math.round(computeMercenaryPower(merc, contract.terrainId, weaponAtkBonusPct) * giantBonus);
    terrainSum += (getTerrainAffinityMultiplier(merc, contract.terrainId) - 1) * 100;
    const condPenalty = (1 - getConditionMultiplier(merc.fatigue, merc.injury, merc.stats.vit)) * 100;
    condPenaltySum += condPenalty;
    avgPer += merc.stats.per;
    if (merc.fatigue >= 65) exhaustedCount++;
    if (merc.injury >= 30) injuredCount++;
    const tier = getFatigueTier(merc.fatigue);
    if (tier.needsForcedMarch) {
      warnings.push(`${merc.name}: 피로 ${merc.fatigue} [${tier.label}] 강행 출격 승인 필요 (번아웃 은퇴 위험)`);
    } else if (tier.flatOverworkInjury > 0) {
      warnings.push(`${merc.name}: 피로 ${merc.fatigue} [${tier.label}] 과로 부상 +${tier.flatOverworkInjury} 위험`);
    }
    if (
      merc.personality.quirks.includes('heirloom_refusal') &&
      WEAPONS[merc.weaponId]?.isHeirloom
    ) {
      warnings.push(`${merc.name}: [유품 거부] 특성으로 유품 효율 저하`);
    }
  }

  avgPer = Math.round(avgPer / party.length);
  const terrainModifierPct = Math.round(terrainSum / party.length);
  const fatiguePenaltyPct = Math.round(condPenaltySum / party.length);

  let chemiModifierPct = 0;
  let hasNemesis = false;
  for (const syn of activeSynergies) {
    chemiModifierPct += syn.powerModifierPct;
    if (syn.relation.type === 'nemesis') {
      hasNemesis = true;
      warnings.push(`${syn.memberA.name} ↔ ${syn.memberB.name} 원수 관계 (-18%)`);
    } else {
      highlights.push(`${syn.memberA.name}·${syn.memberB.name} [${syn.relation.label}] (+${syn.powerModifierPct}%)`);
    }
  }

  let reactionPct = 0;
  for (const rx of reactionMatches) {
    if (rx.kind === 'combo') {
      reactionPct += 6;
      highlights.push(`COMBO [${rx.name}] (${rx.sourceMercName} → ${rx.targetMercName})`);
    } else {
      reactionPct -= 8;
      warnings.push(`CLASH [${rx.name}] (${rx.sourceMercName} ↔ ${rx.targetMercName})`);
    }
  }

  if (exhaustedCount > 0) warnings.push(`피로 누적 용병 ${exhaustedCount}명 포함`);
  if (injuredCount > 0) warnings.push(`부상 중인 용병 ${injuredCount}명 포함 (의무실 권장)`);

  const chemiMult = Math.max(0.55, 1 + (chemiModifierPct + reactionPct) / 100);
  const partyScaleBonus = party.length >= 4 ? 1 + (party.length - 3) * 0.06 : 0.92;
  const partyPower = Math.round(rawPower * chemiMult * partyScaleBonus);

  const effectiveEnemyCount =
    contract.enemyCount > 30 ? 30 + (contract.enemyCount - 30) * 0.24 : contract.enemyCount;
  const enemyPower = Math.round(effectiveEnemyCount * contract.enemyPowerPerUnit);

  const miniSeals: ReadinessSealResult['miniSeals'] = {
    terrain: terrainModifierPct >= 8 ? 'good' : terrainModifierPct <= -6 ? 'bad' : 'neutral',
    cohesion:
      hasNemesis || reactionPct < -6
        ? 'bad'
        : chemiModifierPct + reactionPct >= 10
        ? 'good'
        : 'neutral',
    condition:
      fatiguePenaltyPct >= 22 || injuredCount > 0
        ? 'bad'
        : fatiguePenaltyPct <= 8
        ? 'good'
        : 'neutral',
  };

  if (contract.isBlind) {
    const decodeScore = (staffBuffs?.blindDecodeLevel ?? 0) + Math.round(avgPer * 0.6);
    const blindHint =
      decodeScore >= 70
        ? `통찰/스카우트 해독 성공: 추정 적 규모 약 ${contract.enemyCount}마리 (${
            partyPower >= enemyPower ? '승산 있음' : '위험 높음'
          })`
        : '스카우트(PER) 배치 시 ? 의뢰의 일부 정보를 해독할 수 있습니다.';
    warnings.unshift('미확인 특수 의뢰(?): 정찰 정보가 차단되어 천칭 판정이 봉인되었습니다.');
    return {
      seal: 'blind',
      sealTitle: '미확인 봉인',
      sealSubtitle: '적 전력 불명 (?)',
      balanceTilt: 0,
      winRateEstimate: null,
      partyPower,
      enemyPower: null,
      blindHint,
      terrainModifierPct,
      chemiModifierPct,
      fatiguePenaltyPct,
      miniSeals,
      activeSynergies,
      reactionMatches,
      warnings,
      highlights,
    };
  }

  const ratio = enemyPower > 0 ? partyPower / enemyPower : 2.0;
  const winRateEstimate = Math.max(5, Math.min(98, Math.round(50 + (ratio - 1) * 95)));
  const balanceTilt = Math.max(-1, Math.min(1, (ratio - 1) * 2.2));

  let seal: ReadinessSealKind;
  let sealTitle: string;
  let sealSubtitle: string;

  if (ratio >= 1.12) {
    seal = 'favored';
    sealTitle = '우세 인장';
    sealSubtitle = '월계관과 검 · 승산 높음';
  } else if (ratio >= 0.85) {
    seal = 'contested';
    sealTitle = '주의 인장';
    sealSubtitle = '기운 천칭 · 치열한 접전';
  } else {
    seal = 'perilous';
    sealTitle = '위험 인장';
    sealSubtitle = '균열 방패 · 큰 피해 우려';
  }

  return {
    seal,
    sealTitle,
    sealSubtitle,
    balanceTilt,
    winRateEstimate,
    partyPower,
    enemyPower,
    terrainModifierPct,
    chemiModifierPct,
    fatiguePenaltyPct,
    miniSeals,
    activeSynergies,
    reactionMatches,
    warnings,
    highlights,
  };
}
