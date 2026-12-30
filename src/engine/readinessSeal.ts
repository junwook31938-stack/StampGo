import { CLASSES } from '../data/classes';
import { RACES } from '../data/races';
import { evaluatePartyReactions } from '../data/reactions';
import { TERRAINS } from '../data/terrains';
import { WEAPONS } from '../data/weapons';
import type {
  ActiveSynergy,
  BaseStats,
  Contract,
  Mercenary,
  ReadinessSealKind,
  ReadinessSealResult,
  Relationship,
  TerrainId,
} from '../types/game';

export function getConditionMultiplier(fatigue: number, injury: number): number {
  let mult = 1.0;
  if (fatigue > 85) mult -= 0.35;
  else if (fatigue > 60) mult -= 0.22;
  else if (fatigue > 30) mult -= 0.1;

  if (injury > 60) mult -= 0.25;
  else if (injury > 25) mult -= 0.12;

  return Math.max(0.45, mult);
}

export function getTerrainAffinityMultiplier(merc: Mercenary, terrainId: TerrainId): number {
  const race = RACES[merc.raceId];
  const cls = CLASSES[merc.classId];
  const terrain = TERRAINS[terrainId];

  let mult = 1.0;
  if (race.favoredTerrains.includes(terrainId)) mult += 0.12;
  if (race.weakTerrains.includes(terrainId)) mult -= 0.1;
  if (terrain.favoredClasses.includes(cls.id)) mult += 0.14;
  if (terrain.weakClasses.includes(cls.id)) mult -= 0.1;
  return mult;
}

export function computeMercenaryStats(merc: Mercenary, terrainId: TerrainId): BaseStats {
  const race = RACES[merc.raceId];
  const cls = CLASSES[merc.classId];
  const weapon = WEAPONS[merc.weaponId] ?? WEAPONS[cls.defaultWeaponId];
  const levelScale = 1 + (merc.level - 1) * 0.14;
  const condMult = getConditionMultiplier(merc.fatigue, merc.injury);
  const terrainMult = getTerrainAffinityMultiplier(merc, terrainId);

  const hp = Math.round((cls.baseStats.hp + (race.statMod.hp ?? 0)) * levelScale * (0.68 + 0.32 * condMult));
  const atk = Math.round(
    (cls.baseStats.atk + (race.statMod.atk ?? 0) + weapon.atkBonus) * levelScale * condMult * terrainMult
  );
  const def = Math.max(
    1,
    Math.round((cls.baseStats.def + (race.statMod.def ?? 0)) * levelScale * condMult)
  );
  const spd = Math.max(
    65,
    Math.round((cls.baseStats.spd + (race.statMod.spd ?? 0)) * (terrainId === 'swamp' ? 0.88 : 1.0))
  );
  const range = cls.baseStats.range + (race.statMod.range ?? 0);
  const critRate = Math.min(
    0.75,
    cls.baseStats.critRate + (race.statMod.critRate ?? 0) + weapon.critBonus
  );

  return { hp, atk, def, spd, range, critRate };
}

export function computeMercenaryPower(merc: Mercenary, terrainId: TerrainId): number {
  const stats = computeMercenaryStats(merc, terrainId);
  const cls = CLASSES[merc.classId];
  const weapon = WEAPONS[merc.weaponId] ?? WEAPONS[cls.defaultWeaponId];
  const cleaveFactor = 1 + (cls.cleaveRadius + weapon.cleaveBonus) / 260;
  const dps = (stats.atk * (1 + stats.critRate * 0.75)) / cls.attackInterval;
  const survivability = stats.hp * (1 + stats.def * 0.035);
  return Math.round((dps * 4.2 + survivability * 0.36) * cleaveFactor);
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

/**
 * 편성 화면 전용 경량 밀랍 봉인 인장(Wax Seal) 판정기.
 * BattleSimulator를 절대 호출하지 않고 경량 수식 + 정적 reactions.ts 조회만 수행한다.
 */
export function evaluateReadinessSeal(
  party: Mercenary[],
  contract: Contract,
  relationships: Relationship[]
): ReadinessSealResult {
  const activeSynergies = findActiveSynergies(party, relationships);
  const reactionMatches = evaluatePartyReactions(party, relationships, contract.terrainId);
  const warnings: string[] = [];
  const highlights: string[] = [];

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

  for (const merc of party) {
    rawPower += computeMercenaryPower(merc, contract.terrainId);
    terrainSum += (getTerrainAffinityMultiplier(merc, contract.terrainId) - 1) * 100;
    const condPenalty = (1 - getConditionMultiplier(merc.fatigue, merc.injury)) * 100;
    condPenaltySum += condPenalty;
    if (merc.fatigue >= 65) exhaustedCount++;
    if (merc.injury >= 30) injuredCount++;
  }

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

  // COMBO / CLASH 정적 반응 보정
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
    warnings.unshift('미확인 특수 의뢰(?): 정찰 정보가 차단되어 천칭 판정이 봉인되었습니다.');
    return {
      seal: 'blind',
      sealTitle: '미확인 봉인',
      sealSubtitle: '적 전력 불명 (?)',
      balanceTilt: 0,
      winRateEstimate: null,
      partyPower,
      enemyPower: null,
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
