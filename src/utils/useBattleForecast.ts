import { useEffect, useState } from 'react';
import { forecastBattle, type BattleForecast } from '../engine/battleSetup';
import type {
  Contract,
  Mercenary,
  Relationship,
  StaffBuffSummary,
} from '../types/game';

const TOTAL_RUNS = 24;
const RUNS_PER_CHUNK = 2;

/**
 * 편성 중인 파티로 실제 전투를 미리 돌려 승률과 예상 사망자를 구한다.
 * 화면이 멈추지 않도록 조금씩 나눠 계산하고, 편성이 바뀌면 처음부터 다시 센다.
 */
export function useBattleForecast(
  party: Mercenary[],
  contract: Contract,
  relationships: Relationship[],
  buffs: StaffBuffSummary
): BattleForecast | null {
  const [forecast, setForecast] = useState<BattleForecast | null>(null);

  useEffect(() => {
    setForecast(null);
    if (party.length === 0) return;
    let runs = 0;
    let wins = 0;
    let deaths = 0;
    let timer = window.setTimeout(function chunk() {
      const part = forecastBattle(party, contract, relationships, buffs, RUNS_PER_CHUNK);
      runs += part.runs;
      wins += (part.winRate / 100) * part.runs;
      deaths += part.avgDeaths * part.runs;
      if (runs < TOTAL_RUNS) {
        timer = window.setTimeout(chunk, 0);
        return;
      }
      setForecast({ runs, winRate: Math.round((wins / runs) * 100), avgDeaths: deaths / runs });
    }, 180);
    return () => window.clearTimeout(timer);
  }, [party, contract, relationships, buffs]);

  return forecast;
}
