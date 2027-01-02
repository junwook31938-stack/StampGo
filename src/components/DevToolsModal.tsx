import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Coins,
  FlaskConical,
  Play,
  Square,
  Wrench,
  X,
  XCircle,
} from 'lucide-react';
import {
  effectiveStaffSlotsForParty,
  forecastBattleDetailed,
  simulateBattle,
} from '../engine/battleSetup';
import { computeStaffBuffs } from '../engine/readinessSeal';
import { groupName } from '../rules/forces';
import { isMercAvailableForSortie } from '../rules/guildRooms';
import { computeWorldEventModifiers } from '../rules/worldEvents';
import { useDevModeStore } from '../store/useDevModeStore';
import { useGameStore } from '../store/useGameStore';
import type { BattleEndReason } from '../types/battle';
import type { ForceGroup, Mercenary } from '../types/game';

interface DevToolsModalProps {
  open: boolean;
  onClose: () => void;
}

type VerifyTarget = 'audit' | 'current';

interface AggregatedResult {
  runs: number;
  wins: number;
  winRate: number;
  avgDeaths: number;
  endReasons: Record<BattleEndReason, number>;
}

interface VerifySummary {
  target: VerifyTarget;
  runs: number;
  visible: AggregatedResult;
  actual: AggregatedResult;
  hiddenGroups: ForceGroup[];
  determinism?: {
    passed: boolean;
    expectedVictory: boolean;
    actualVictory: boolean;
    expectedReason: string;
    actualReason: string;
    expectedFallen: number;
    actualFallen: number;
    forecastShown: number | null;
    seed: number;
  };
}

const END_REASON_LABEL: Record<string, string> = {
  cleared: '전원 격파',
  objective_complete: '목표 달성',
  objective_failed: '목표 실패',
  wiped: '전멸',
  retreated: '부대 철수',
  timeout: '시간 초과',
};

const CHUNK_SIZE = 10;

function emptyAgg(runs: number): AggregatedResult {
  return {
    runs,
    wins: 0,
    winRate: 0,
    avgDeaths: 0,
    endReasons: {
      cleared: 0,
      objective_complete: 0,
      objective_failed: 0,
      wiped: 0,
      retreated: 0,
      timeout: 0,
    },
  };
}

function ResultCard({
  title,
  subtitle,
  data,
  tone,
}: {
  title: string;
  subtitle: string;
  data: AggregatedResult;
  tone: 'visible' | 'actual';
}) {
  const borderClass =
    tone === 'visible' ? 'border-emerald-700/70 bg-emerald-50/70' : 'border-rose-700/70 bg-rose-50/70';
  const accentClass = tone === 'visible' ? 'text-emerald-900' : 'text-rose-900';

  return (
    <div className={`rounded-xl border-2 p-3 ${borderClass}`}>
      <div className="flex items-baseline justify-between gap-2">
        <div className={`text-xs font-black ${accentClass}`}>{title}</div>
        <div className="text-[10px] font-bold text-stone-600">{subtitle}</div>
      </div>
      <div className="mt-1.5 flex items-baseline gap-2">
        <span className={`font-mono text-2xl font-black ${accentClass}`}>{data.winRate}%</span>
        <span className="font-mono text-xs font-bold text-stone-700">
          ({data.wins}/{data.runs}승)
        </span>
      </div>
      <div className="mt-1 text-xs font-bold text-stone-800">
        평균 사망자: <span className="font-mono">{data.avgDeaths.toFixed(2)}</span>명
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5 text-[10px] font-black text-stone-700">
        <span className="rounded border border-emerald-500/60 bg-emerald-50 px-1.5 py-0.5 text-emerald-900">
          목표 달성 {data.endReasons.objective_complete}
        </span>
        <span className="rounded border border-rose-500/60 bg-rose-50 px-1.5 py-0.5 text-rose-900">
          목표 실패 {data.endReasons.objective_failed}
        </span>
        <span className="rounded border border-stone-400 bg-white/80 px-1.5 py-0.5">
          전멸 {data.endReasons.wiped}
        </span>
        <span className="rounded border border-stone-400 bg-white/80 px-1.5 py-0.5">
          부대 철수 {data.endReasons.retreated}
        </span>
        <span className="rounded border border-stone-400 bg-white/80 px-1.5 py-0.5">
          시간 초과 {data.endReasons.timeout}
        </span>
      </div>
    </div>
  );
}

export function DevToolsModal({ open, onClose }: DevToolsModalProps) {
  const { enabled, showExactWinRate, setEnabled, setShowExactWinRate } = useDevModeStore();
  const {
    roster,
    relationships,
    contracts,
    selectedContractId,
    partyIds,
    staffSlots,
    guildRooms,
    upcomingEvents,
    gold,
    bossClues,
    lastBattleAudit,
    devGrantGold,
    devAddClues,
    devSpawnInvasion,
    openRaidSetup,
    devAdjustMercCondition,
  } = useGameStore();

  const [target, setTarget] = useState<VerifyTarget>(() => (lastBattleAudit ? 'audit' : 'current'));
  const [selectedMercId, setSelectedMercId] = useState<string>(() => roster[0]?.id ?? '');
  const [running, setRunning] = useState(false);
  const [runningTotal, setRunningTotal] = useState(100);
  const [runningProgress, setRunningProgress] = useState(0);
  const [summary, setSummary] = useState<VerifySummary | null>(null);

  const timerRef = useRef<number | null>(null);

  const stopTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setRunning(false);
  };

  useEffect(() => {
    if (!open) {
      stopTimer();
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      stopTimer();
    };
  }, [open, onClose]);

  useEffect(() => {
    if (roster.length > 0 && !roster.some((m) => m.id === selectedMercId)) {
      setSelectedMercId(roster[0].id);
    }
  }, [roster, selectedMercId]);

  useEffect(() => {
    if (open) {
      setTarget(lastBattleAudit ? 'audit' : 'current');
    }
  }, [open, lastBattleAudit]);

  const currentContract = useMemo(
    () => contracts.find((c) => c.id === selectedContractId) ?? contracts[0] ?? null,
    [contracts, selectedContractId]
  );

  const currentParty = useMemo(
    () =>
      partyIds
        .map((id) => roster.find((m) => m.id === id))
        .filter((m): m is Mercenary => m !== undefined && isMercAvailableForSortie(m)),
    [partyIds, roster]
  );

  const currentStaffBuffs = useMemo(() => {
    const effectiveSlots = effectiveStaffSlotsForParty(staffSlots, partyIds);
    return computeStaffBuffs(effectiveSlots, roster, guildRooms);
  }, [staffSlots, partyIds, roster, guildRooms]);

  const worldMods = useMemo(
    () => computeWorldEventModifiers(upcomingEvents),
    [upcomingEvents]
  );

  if (!open) return null;

  const canRunCurrent = Boolean(currentContract && currentParty.length > 0);
  const canRunAudit = Boolean(lastBattleAudit);
  const canRun = target === 'audit' ? canRunAudit : canRunCurrent;

  const selectedMerc = roster.find((m) => m.id === selectedMercId) ?? roster[0] ?? null;

  const startVerification = (totalRuns: number) => {
    if (running || !canRun) return;

    const audit = target === 'audit' ? lastBattleAudit : null;
    const contract = audit ? audit.contract : currentContract;
    const party = audit ? audit.party : currentParty;
    const rels = audit ? audit.relationships : relationships;
    const buffs = audit ? audit.staffBuffs : currentStaffBuffs;
    const extraEnemyMult = audit ? 1 : worldMods.enemyPowerMult;
    if (!contract || party.length === 0) return;

    stopTimer();
    setRunning(true);
    setRunningTotal(totalRuns);
    setRunningProgress(0);
    setSummary(null);

    const visibleAcc = emptyAgg(totalRuns);
    const actualAcc = emptyAgg(totalRuns);
    let visibleDeathsSum = 0;
    let actualDeathsSum = 0;
    let done = 0;
    const hiddenGroups = contract.enemies.filter((g) => g.hidden);

    const step = () => {
      const batch = Math.min(CHUNK_SIZE, totalRuns - done);
      const vRes = forecastBattleDetailed(party, contract, rels, buffs, batch, false, extraEnemyMult);
      const aRes = forecastBattleDetailed(party, contract, rels, buffs, batch, true, extraEnemyMult);

      visibleAcc.wins += vRes.wins;
      visibleDeathsSum += vRes.avgDeaths * batch;
      for (const k of ['cleared', 'objective_complete', 'objective_failed', 'wiped', 'retreated', 'timeout'] as const) {
        visibleAcc.endReasons[k] += vRes.endReasons[k];
      }

      actualAcc.wins += aRes.wins;
      actualDeathsSum += aRes.avgDeaths * batch;
      for (const k of ['cleared', 'objective_complete', 'objective_failed', 'wiped', 'retreated', 'timeout'] as const) {
        actualAcc.endReasons[k] += aRes.endReasons[k];
      }

      done += batch;
      setRunningProgress(done);

      if (done < totalRuns) {
        timerRef.current = window.setTimeout(step, 0);
        return;
      }

      visibleAcc.winRate = totalRuns > 0 ? Math.round((visibleAcc.wins / totalRuns) * 100) : 0;
      visibleAcc.avgDeaths = totalRuns > 0 ? visibleDeathsSum / totalRuns : 0;
      actualAcc.winRate = totalRuns > 0 ? Math.round((actualAcc.wins / totalRuns) * 100) : 0;
      actualAcc.avgDeaths = totalRuns > 0 ? actualDeathsSum / totalRuns : 0;

      let determinism: VerifySummary['determinism'];
      if (audit) {
        const rerun = simulateBattle(
          audit.party,
          audit.contract,
          audit.relationships,
          audit.staffBuffs,
          audit.battleSeed
        );
        const passed =
          rerun.victory === audit.victory &&
          rerun.endReason === audit.endReason &&
          rerun.fallenMercIds.length === audit.fallenCount;
        determinism = {
          passed,
          expectedVictory: audit.victory,
          actualVictory: rerun.victory,
          expectedReason: audit.endReason,
          actualReason: rerun.endReason,
          expectedFallen: audit.fallenCount,
          actualFallen: rerun.fallenMercIds.length,
          forecastShown: audit.forecastWinRateShown,
          seed: audit.battleSeed,
        };
      }

      setSummary({
        target,
        runs: totalRuns,
        visible: visibleAcc,
        actual: actualAcc,
        hiddenGroups,
        determinism,
      });
      timerRef.current = null;
      setRunning(false);
    };

    timerRef.current = window.setTimeout(step, 0);
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-[#23170e]/60 p-4 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="개발자 검증 도구"
    >
      <div
        className="wood-frame max-h-[90dvh] w-full max-w-2xl overflow-hidden rounded-2xl p-2.5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="parchment-board flex max-h-[calc(90dvh-20px)] flex-col gap-3 overflow-y-auto rounded-xl p-4 text-[#23150b]">
          {/* 헤더 */}
          <div className="flex items-center justify-between border-b-2 border-[#b79867] pb-2">
            <h2 className="flex items-center gap-2 text-base font-black text-[#22140a]">
              <Wrench className="h-5 w-5 text-amber-800" />
              개발자 검증 도구
            </h2>
            <button
              type="button"
              onClick={onClose}
              className="flex h-8 w-8 items-center justify-center rounded-lg border-2 border-[#6b4d2a] bg-[#f7ecd5] text-[#23150b] hover:bg-[#ead4aa]"
              aria-label="닫기"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* 섹션 1 — 개발자 모드 & 승률 표기 토글 */}
          <section className="rounded-xl border-2 border-[#b79867] bg-[#f7ecd5] p-3">
            <h3 className="mb-2 text-xs font-black text-[#4d351d]">1. 개발자 모드 및 승률 표기</h3>
            <div className="flex flex-col gap-2 text-xs font-bold">
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(e) => setEnabled(e.target.checked)}
                  className="h-4 w-4 accent-amber-700"
                />
                <span>전투 중 개발자 디버그 바 표시</span>
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={showExactWinRate}
                  onChange={(e) => setShowExactWinRate(e.target.checked)}
                  className="h-4 w-4 accent-amber-700"
                />
                <span>의뢰 화면에 정밀 승률(%) 숫자 표기</span>
              </label>
            </div>
          </section>

          {/* 섹션 2 — 승률 실측 검증기 */}
          <section className="rounded-xl border-2 border-[#b79867] bg-[#f7ecd5] p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-xs font-black text-[#4d351d]">
                <FlaskConical className="h-4 w-4 text-amber-800" />
                2. 승률 실측 검증기 (청크 실행)
              </h3>
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => setTarget('audit')}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-black transition ${
                    target === 'audit'
                      ? 'border-[#160d07] bg-[#2a1c12] text-amber-200'
                      : 'border-[#a98a5b] bg-[#efe0bf] text-[#4d351d]'
                  }`}
                >
                  직전 전투 검증
                </button>
                <button
                  type="button"
                  onClick={() => setTarget('current')}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-black transition ${
                    target === 'current'
                      ? 'border-[#160d07] bg-[#2a1c12] text-amber-200'
                      : 'border-[#a98a5b] bg-[#efe0bf] text-[#4d351d]'
                  }`}
                >
                  현재 편성 의뢰 검증
                </button>
              </div>
            </div>

            {target === 'audit' ? (
              lastBattleAudit ? (
                <p className="mb-2 text-[11px] font-bold text-stone-700">
                  대상: <span className="font-black">{lastBattleAudit.expeditionTitle}</span> · 시드{' '}
                  <span className="font-mono">{lastBattleAudit.battleSeed}</span> · 파티{' '}
                  {lastBattleAudit.party.length}명
                </p>
              ) : (
                <p className="mb-2 rounded-lg border border-amber-700/50 bg-amber-100/70 px-2.5 py-1.5 text-[11px] font-bold text-amber-900">
                  직전 전투 기록이 없습니다. 전투를 한 번 마치거나 [현재 편성 의뢰 검증] 탭을 이용하세요.
                </p>
              )
            ) : (
              <p className="mb-2 text-[11px] font-bold text-stone-700">
                대상:{' '}
                {currentContract ? (
                  <>
                    <span className="font-black">{currentContract.title}</span> · 편성{' '}
                    {currentParty.length}명 (출격 시 스태프 직책 해제 반영)
                  </>
                ) : (
                  '선택된 의뢰가 없습니다.'
                )}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={running || !canRun}
                onClick={() => startVerification(100)}
                className="brass-btn flex min-h-[36px] items-center gap-1 rounded-lg px-3 text-xs font-black disabled:opacity-40"
              >
                <Play className="h-3.5 w-3.5" /> 100회 검증 실행
              </button>
              <button
                type="button"
                disabled={running || !canRun}
                onClick={() => startVerification(200)}
                className="brass-btn flex min-h-[36px] items-center gap-1 rounded-lg px-3 text-xs font-black disabled:opacity-40"
              >
                <Play className="h-3.5 w-3.5" /> 200회 검증 실행
              </button>
              {running && (
                <button
                  type="button"
                  onClick={stopTimer}
                  className="flex min-h-[36px] items-center gap-1 rounded-lg border-2 border-rose-800 bg-rose-100 px-3 text-xs font-black text-rose-900"
                >
                  <Square className="h-3 w-3" /> 취소
                </button>
              )}
              {running && (
                <span className="font-mono text-xs font-black text-amber-900">
                  진행 중: {runningProgress}/{runningTotal} ({Math.round((runningProgress / runningTotal) * 100)}%)
                </span>
              )}
            </div>

            {running && (
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full border border-[#8c6b3d] bg-[#e2cda3]">
                <div
                  className="h-full bg-amber-600 transition-all duration-100"
                  style={{ width: `${Math.round((runningProgress / runningTotal) * 100)}%` }}
                />
              </div>
            )}

            {summary && (
              <div className="mt-3 flex flex-col gap-2">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <ResultCard
                    title="보이는 적 기준 (? 제외)"
                    subtitle="includeHidden = false"
                    data={summary.visible}
                    tone="visible"
                  />
                  <ResultCard
                    title="? 숨은 적 포함 실제 기준"
                    subtitle="includeHidden = true"
                    data={summary.actual}
                    tone="actual"
                  />
                </div>

                {summary.hiddenGroups.length > 0 && (
                  <div className="rounded-lg border border-purple-700/60 bg-purple-50 px-2.5 py-2 text-[11px] font-bold text-purple-950">
                    <span className="font-black">숨은 적 정체 공개: </span>
                    {summary.hiddenGroups
                      .map((g) => `${groupName(g, 'enemy')} × ${g.count}`)
                      .join(', ')}
                  </div>
                )}

                {summary.determinism && (
                  <div
                    className={`rounded-lg border-2 px-3 py-2 text-[11px] font-bold ${
                      summary.determinism.passed
                        ? 'border-emerald-700 bg-emerald-100/80 text-emerald-950'
                        : 'border-rose-700 bg-rose-100/80 text-rose-950'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-black">
                      {summary.determinism.passed ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                      ) : (
                        <XCircle className="h-4 w-4 text-rose-700" />
                      )}
                      <span>
                        결정론 재현 검사 (시드 {summary.determinism.seed}):{' '}
                        {summary.determinism.passed ? 'PASS (100% 일치)' : 'MISMATCH (불일치)'}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-stone-800">
                      <span>
                        실제: {summary.determinism.expectedVictory ? '승리' : '패배'} (
                        {END_REASON_LABEL[summary.determinism.expectedReason] ??
                          summary.determinism.expectedReason}
                        , 사망 {summary.determinism.expectedFallen})
                      </span>
                      <span>
                        재실행: {summary.determinism.actualVictory ? '승리' : '패배'} (
                        {END_REASON_LABEL[summary.determinism.actualReason] ??
                          summary.determinism.actualReason}
                        , 사망 {summary.determinism.actualFallen})
                      </span>
                    </div>
                    <div className="mt-1 text-stone-800">
                      출격 당시 예측 승률:{' '}
                      <span className="font-mono font-black">
                        {summary.determinism.forecastShown !== null
                          ? `${summary.determinism.forecastShown}%`
                          : '미기록'}
                      </span>{' '}
                      vs {summary.runs}회 실측(보이는 적/실제):{' '}
                      <span className="font-mono font-black">
                        {summary.visible.winRate}% / {summary.actual.winRate}%
                      </span>
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* 섹션 3 — 빠른 매니징 테스트 도구 */}
          <section className="rounded-xl border-2 border-[#b79867] bg-[#f7ecd5] p-3">
            <h3 className="mb-2 flex items-center gap-1.5 text-xs font-black text-[#4d351d]">
              <Coins className="h-4 w-4 text-amber-800" />
              3. 빠른 매니징 테스트 도구
            </h3>

            <div className="mb-2.5 flex flex-wrap items-center gap-2 text-xs font-bold">
              <span>현재 골드: <strong className="font-mono">{gold}G</strong></span>
              <button
                type="button"
                onClick={() => devGrantGold(500)}
                className="rounded-lg border border-emerald-800 bg-emerald-100 px-2.5 py-1 text-[11px] font-black text-emerald-950 hover:bg-emerald-200"
              >
                +500G
              </button>
              <button
                type="button"
                onClick={() => devGrantGold(-200)}
                className="rounded-lg border border-rose-800 bg-rose-100 px-2.5 py-1 text-[11px] font-black text-rose-950 hover:bg-rose-200"
              >
                -200G
              </button>
            </div>

            <div className="mb-2.5 flex flex-wrap items-center gap-2 text-xs font-bold">
              <span>
                산적왕 추적도: <strong className="font-mono">{bossClues}%</strong>
              </span>
              <button
                type="button"
                onClick={() => devAddClues(35)}
                className="rounded-lg border border-amber-800 bg-amber-100 px-2.5 py-1 text-[11px] font-black text-amber-950 hover:bg-amber-200"
              >
                +35% 단서
              </button>
              <button
                type="button"
                onClick={() => devAddClues(100 - bossClues)}
                className="rounded-lg border border-rose-800 bg-rose-100 px-2.5 py-1 text-[11px] font-black text-rose-950 hover:bg-rose-200"
              >
                100% 즉시 해금
              </button>
              <button
                type="button"
                onClick={() => {
                  if (bossClues < 100) devAddClues(100 - bossClues);
                  onClose();
                  openRaidSetup();
                }}
                className="rounded-lg border border-purple-800 bg-purple-100 px-2.5 py-1 text-[11px] font-black text-purple-950 hover:bg-purple-200"
              >
                총력 출격 바로 열기
              </button>
              <button
                type="button"
                onClick={() => {
                  devSpawnInvasion();
                  onClose();
                }}
                className="rounded-lg border border-rose-900 bg-rose-700 px-2.5 py-1 text-[11px] font-black text-amber-100 hover:bg-rose-800"
              >
                🚨 침공 미션 소환
              </button>
            </div>

            {selectedMerc && (
              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                  <select
                    value={selectedMerc.id}
                    onChange={(e) => setSelectedMercId(e.target.value)}
                    className="rounded-lg border-2 border-[#8c6b3d] bg-[#fff8e8] px-2 py-1 text-xs font-bold text-[#23150b]"
                  >
                    {roster.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} (피로 {m.fatigue} · 부상 {m.injury})
                      </option>
                    ))}
                  </select>
                  <span className="text-[11px] text-stone-700">
                    현재 피로 <strong className="font-mono">{selectedMerc.fatigue}</strong> / 부상{' '}
                    <strong className="font-mono">{selectedMerc.injury}</strong>
                  </span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => devAdjustMercCondition(selectedMerc.id, 35, 0)}
                    className="rounded-lg border border-amber-800 bg-amber-100 px-2 py-1 text-[11px] font-black text-amber-950 hover:bg-amber-200"
                  >
                    피로 +35
                  </button>
                  <button
                    type="button"
                    onClick={() => devAdjustMercCondition(selectedMerc.id, -35, 0)}
                    className="rounded-lg border border-sky-800 bg-sky-100 px-2 py-1 text-[11px] font-black text-sky-950 hover:bg-sky-200"
                  >
                    피로 -35
                  </button>
                  <button
                    type="button"
                    onClick={() => devAdjustMercCondition(selectedMerc.id, 95 - selectedMerc.fatigue, 0)}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-800 bg-rose-100 px-2 py-1 text-[11px] font-black text-rose-950 hover:bg-rose-200"
                  >
                    <AlertTriangle className="h-3 w-3" /> 피로 95(강행 테스트)
                  </button>
                  <button
                    type="button"
                    onClick={() => devAdjustMercCondition(selectedMerc.id, 0, 20)}
                    className="rounded-lg border border-orange-800 bg-orange-100 px-2 py-1 text-[11px] font-black text-orange-950 hover:bg-orange-200"
                  >
                    부상 +20
                  </button>
                  <button
                    type="button"
                    onClick={() => devAdjustMercCondition(selectedMerc.id, 0, -selectedMerc.injury)}
                    className="rounded-lg border border-emerald-800 bg-emerald-100 px-2 py-1 text-[11px] font-black text-emerald-950 hover:bg-emerald-200"
                  >
                    부상 0
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
