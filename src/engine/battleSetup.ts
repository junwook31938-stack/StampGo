import type { BattleConfig, BattleResult } from '../types/battle';
import type {
  Contract,
  Mercenary,
  ReadinessSealKind,
  Relationship,
  StaffBuffSummary,
} from '../types/game';
import { BattleSimulator } from './BattleSimulator';

/** 관전·스킵·출격 전 예측이 모두 같은 조건으로 싸우도록 전투 설정을 한곳에서 만든다 */
export function buildBattleConfig(
  contract: Contract,
  buffs: StaffBuffSummary,
  seed?: number
): BattleConfig {
  return {
    arenaWidth: 1400,
    arenaHeight: 820,
    terrainId: contract.terrainId,
    power: contract.enemyPowerPerUnit,
    enemies: contract.enemies,
    allies: contract.allies,
    factionName: contract.factionName,
    namedBoss: contract.namedBoss,
    weaponAtkBonusPct: buffs.weaponAtkBonusPct,
    chemiGainBonusPct: buffs.chemiGainBonusPct,
    seed,
  };
}

export function simulateBattle(
  party: Mercenary[],
  contract: Contract,
  relationships: Relationship[],
  buffs: StaffBuffSummary,
  seed?: number
): BattleResult {
  return new BattleSimulator(
    party,
    relationships,
    buildBattleConfig(contract, buffs, seed)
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

/** 실제 전투를 여러 번 미리 돌려 승률과 예상 사망자를 구한다. 의뢰서에 ? 로 적힌 적은 아직 모르므로 빼고 계산한다 */
export function forecastBattle(
  party: Mercenary[],
  contract: Contract,
  relationships: Relationship[],
  buffs: StaffBuffSummary,
  runs: number
): BattleForecast {
  const known = { ...contract, enemies: contract.enemies.filter((g) => !g.hidden) };
  let wins = 0;
  let deaths = 0;
  for (let i = 0; i < runs; i++) {
    const r = simulateBattle(party, known, relationships, buffs);
    if (r.victory) wins++;
    deaths += r.fallenMercIds.length;
  }
  return { runs, winRate: Math.round((wins / runs) * 100), avgDeaths: deaths / runs };
}
