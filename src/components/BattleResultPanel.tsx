import { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, RotateCcw, Skull, Trophy } from 'lucide-react';
import type { BattleEndReason, BattleResult } from '../types/battle';
import type { Mercenary } from '../types/game';
import { getStampUrl } from '../utils/assetUrls';
import { playPaperFlip, playStampThud } from '../utils/soundFx';

const END_TEXT: Record<BattleEndReason, string> = {
  cleared: '적을 모두 쓰러뜨렸습니다.',
  objective_complete: '특수 목표 달성!',
  objective_failed: '호위/방어 목표 실패',
  retreated: '부대가 무너져 남은 인원이 철수했습니다.',
  wiped: '출격한 용병이 모두 쓰러졌습니다.',
  timeout: '제한 시간 90초 안에 적을 모두 쓰러뜨리지 못했습니다.',
};

interface BattleResultPanelProps {
  result: BattleResult;
  party: Mercenary[];
  /** 이겼을 때 보수에 더해지는 몫 */
  bountyAndSoldiers: { soldierGold: number; bountyGold: number };
  onReplay: () => void;
  onReport: () => void;
}

/** 전투 결과. 마지막 장면을 가리지 않도록 화면 아래쪽에 낮게 깐다 */
export function BattleResultPanel({ result, party, bountyAndSoldiers, onReplay, onReport }: BattleResultPanelProps) {
  const [showDetail, setShowDetail] = useState(false);
  const fallen = result.fallenMercIds.map((id) => party.find((m) => m.id === id)?.name ?? id);
  const maxDmg = Math.max(1, ...result.breakdown.map((b) => b.damageDealt));

  useEffect(() => {
    playStampThud();
  }, []);

  return (
    <div className="absolute inset-x-0 bottom-3 z-30 flex justify-center px-3">
      <div className="parchment-board relative w-full max-w-5xl overflow-hidden rounded-2xl border-[3px] border-[#8c6b3d] px-4 py-3 text-[#22140a] shadow-2xl">
        {showDetail && (
          <div className="mb-3 grid gap-x-5 gap-y-1.5 border-b-2 border-[#bfa170] pb-3 text-xs sm:grid-cols-2">
            {result.breakdown.map((e) => (
              <div key={e.mercId}>
                <div className="flex justify-between gap-2 font-black">
                  <span>{e.name}</span>
                  <span className="font-bold text-stone-700">
                    피해 {e.damageDealt}{e.healingDone > 0 ? ` · 치유 ${e.healingDone}` : ''} · 받은 피해 {e.damageTaken} · 처치 {e.kills} · 스킬 {e.skillCasts}
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-stone-300">
                  <div className="h-full bg-amber-600" style={{ width: `${(e.damageDealt / maxDmg) * 100}%` }} />
                </div>
              </div>
            ))}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {result.victory ? (
            <Trophy className="h-9 w-9 shrink-0 text-amber-700" />
          ) : (
            <Skull className="h-9 w-9 shrink-0 text-rose-800" />
          )}
          <div className="min-w-[240px] flex-1">
            <div className="text-lg font-black">
              {result.victory ? '승리' : '패배'}
              <span className="ml-2 text-sm font-bold text-stone-800">{END_TEXT[result.endReason]}</span>
            </div>
            <div className="text-xs font-bold text-stone-700">
              적 {result.enemiesKilled}/{result.enemiesTotal} 처치
              {result.soldiersTotal > 0 && (
                <>
                  {' '}· 병사 {result.soldiersAlive}/{result.soldiersTotal} 생존
                  {result.victory && ` (+${bountyAndSoldiers.soldierGold}G)`}
                </>
              )}
              {result.victory && bountyAndSoldiers.bountyGold > 0 && ` · 현상금 +${bountyAndSoldiers.bountyGold}G`} ·{' '}
              {result.elapsedSeconds}초 · 최고 활약 {result.mvpName}
            </div>
            <div className={`text-sm font-black ${fallen.length > 0 ? 'text-rose-800' : 'text-emerald-800'}`}>
              {fallen.length > 0 ? `사망: ${fallen.join(', ')}` : '내 용병 전원 생존'}
            </div>
          </div>
          <img
            src={getStampUrl(result.victory ? 'victory' : 'defeat')}
            alt={result.victory ? 'VICTORY' : 'DEFEAT'}
            draggable={false}
            style={{ ['--stamp-rot' as string]: result.victory ? '-8deg' : '-7deg' }}
            className="animate-stamp-slam-big pointer-events-none h-20 w-24 shrink-0 select-none object-contain mix-blend-multiply drop-shadow-[0_2px_4px_rgba(0,0,0,0.22)]"
          />
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                playPaperFlip();
                setShowDetail((v) => !v);
              }}
              aria-expanded={showDetail}
              className="steel-btn flex min-h-[46px] items-center gap-1 rounded-xl px-3 text-xs font-black"
            >
              {showDetail ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />} 분석표
            </button>
            <button
              type="button"
              onClick={() => {
                playPaperFlip();
                onReplay();
              }}
              title="같은 전투를 그대로 다시 재생합니다. 결과는 바뀌지 않습니다."
              className="steel-btn flex min-h-[46px] items-center gap-1 rounded-xl px-3 text-xs font-black"
            >
              <RotateCcw className="h-4 w-4" /> 다시 보기
            </button>
            <button
              type="button"
              onClick={() => {
                playPaperFlip();
                onReport();
              }}
              className="brass-btn min-h-[46px] rounded-xl px-5 text-sm font-black"
            >
              길드로 돌아가기
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
