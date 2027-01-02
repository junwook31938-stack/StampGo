import { boardPreviewSeed } from '../rules/tacticalGrid';
import type { BattleConfig, BattleEndReason, BattleResult } from '../types/battle';
import type {
  Contract,
  ForceGroup,
  Mercenary,
  PartyFormationMap,
  ReadinessSealKind,
  Relationship,
  StaffBuffSummary,
  StaffSlotState,
} from '../types/game';
import { BattleSimulator } from './BattleSimulator';

/** 관전·스킵·출격 전 예측이 모두 같은 조건으로 싸우도록 전투 설정을 한곳에서 만든다 */
export function buildBattleConfig(
  contract: Contract,
  buffs: StaffBuffSummary,
  seed?: number,
  /** 대륙 사건처럼 의뢰 밖에서 적 전력에 곱하는 배율. 출격한 원정대의 의뢰에는 이미 들어 있다 */
  extraEnemyMult = 1,
  partyFormation?: PartyFormationMap
): BattleConfig {
  return {
    arenaWidth: 1400,
    arenaHeight: 820,
    terrainId: contract.terrainId,
    power: contract.enemyPowerPerUnit,
    enemyPowerMult: (contract.enemyPowerMult ?? 1) * extraEnemyMult,
    enemies: contract.enemies,
    allies: contract.allies,
    factionName: contract.factionName,
    namedBoss: contract.namedBoss,
    weaponAtkBonusPct: buffs.weaponAtkBonusPct,
    chemiGainBonusPct: buffs.chemiGainBonusPct,
    seed,
    boardSeed: boardPreviewSeed(contract),
    partyFormation,
    objective: contract.objective ?? 'annihilate',
    objectiveDurationSec: contract.objectiveDurationSec,
  };
}

export function simulateBattle(
  party: Mercenary[],
  contract: Contract,
  relationships: Relationship[],
  buffs: StaffBuffSummary,
  seed?: number,
  extraEnemyMult = 1,
  partyFormation?: PartyFormationMap
): BattleResult {
  return new BattleSimulator(
    party,
    relationships,
    buildBattleConfig(contract, buffs, seed, extraEnemyMult, partyFormation)
  ).runInstantSimulation();
}

export interface BattleForecast {
  runs: number;
  winRate: number; // 0 ~ 100
  avgDeaths: number;
}

export function sealFromWinRate(winRate: number): ReadinessSealKind {
  if (winRate >= 80) return 'favored';
  if (winRate >= 50) return 'contested';
  return 'perilous';
}

/** 파티에 든 스태프는 출격하면서 직책이 풀리므로, 예측에서도 그 직책을 비우고 버프를 계산한다 */
export function effectiveStaffSlotsForParty(
  staffSlots: StaffSlotState[],
  partyIds: string[]
): StaffSlotState[] {
  return staffSlots.map((s) =>
    s.assignedMercId && partyIds.includes(s.assignedMercId) ? { ...s, assignedMercId: null } : s
  );
}

export interface DetailedBattleForecast {
  runs: number;
  wins: number;
  winRate: number; // 0 ~ 100
  avgDeaths: number;
  endReasons: Record<BattleEndReason, number>;
  /** 의뢰서에 ? 로 적힌 적. includeHidden 과 관계없이 채운다 */
  hiddenGroups: ForceGroup[];
}

/**
 * 실제 전투를 여러 번 미리 돌려 승률, 예상 사망자, 전투 종료 사유 분포를 구한다.
 * includeHidden 이면 ? 로 적힌 적까지 넣어 실제 난이도를 검증한다.
 * buffs 는 effectiveStaffSlotsForParty 를 거친 직책으로 계산한 값을 넘겨야 한다.
 */
export function forecastBattleDetailed(
  party: Mercenary[],
  contract: Contract,
  relationships: Relationship[],
  buffs: StaffBuffSummary,
  runs: number,
  includeHidden = false,
  extraEnemyMult = 1,
  partyFormation?: PartyFormationMap
): DetailedBattleForecast {
  const target = includeHidden
    ? contract
    : { ...contract, enemies: contract.enemies.filter((g) => !g.hidden) };
  const endReasons: DetailedBattleForecast['endReasons'] = {
    cleared: 0,
    objective_complete: 0,
    objective_failed: 0,
    wiped: 0,
    retreated: 0,
    timeout: 0,
  };
  let wins = 0;
  let deaths = 0;
  for (let i = 0; i < runs; i++) {
    const r = simulateBattle(party, target, relationships, buffs, undefined, extraEnemyMult, partyFormation);
    if (r.victory) wins++;
    deaths += r.fallenMercIds.length;
    endReasons[r.endReason]++;
  }
  return {
    runs,
    wins,
    winRate: runs > 0 ? Math.round((wins / runs) * 100) : 0,
    avgDeaths: runs > 0 ? deaths / runs : 0,
    endReasons,
    hiddenGroups: contract.enemies.filter((g) => g.hidden),
  };
}

/** 출격 전 화면에 보이는 예측. 의뢰서에 ? 로 적힌 적은 아직 모르므로 빼고 계산한다 */
export function forecastBattle(
  party: Mercenary[],
  contract: Contract,
  relationships: Relationship[],
  buffs: StaffBuffSummary,
  runs: number,
  extraEnemyMult = 1,
  partyFormation?: PartyFormationMap
): BattleForecast {
  const detail = forecastBattleDetailed(party, contract, relationships, buffs, runs, false, extraEnemyMult, partyFormation);
  return { runs: detail.runs, winRate: detail.winRate, avgDeaths: detail.avgDeaths };
}
