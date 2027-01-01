import { useEffect, useMemo, useRef, useState } from 'react';
import {
  FastForward,
  Flame,
  Gauge,
  RotateCcw,
  Shield,
  Sparkles,
  Swords,
  Trophy,
  Wand2,
  Zap,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { TERRAINS } from '../data/terrains';
import { BattleSimulator } from '../engine/BattleSimulator';
import { PixiArenaRenderer } from '../engine/PixiArenaRenderer';
import { computeStaffBuffs } from '../engine/readinessSeal';
import { useGameStore } from '../store/useGameStore';
import type { BattleHudSnapshot } from '../types/battle';
import type { Mercenary } from '../types/game';
import { ChemiCutin } from './ChemiCutin';

type DebugScaleMode = 'contract' | 'skirmish' | 'boss' | 'horde200' | 'horde400';

export function BattleView() {
  const {
    roster,
    relationships,
    expeditions,
    staffSlots,
    partyTactic,
    watchingExpeditionId,
    settleBattle,
  } = useGameStore();

  const expedition = expeditions.find((e) => e.id === watchingExpeditionId);

  const party = useMemo(() => {
    if (!expedition) return [];
    return expedition.partyIds
      .map((id) => roster.find((m) => m.id === id))
      .filter((m): m is Mercenary => Boolean(m));
  }, [expedition, roster]);

  const staffBuffs = useMemo(() => computeStaffBuffs(staffSlots, roster), [staffSlots, roster]);

  const [debugScale, setDebugScale] = useState<DebugScaleMode>('contract');
  const [showTestBar, setShowTestBar] = useState(false);
  const [speedMult, setSpeedMult] = useState<1 | 2>(1);
  const [runSeed, setRunSeed] = useState(0);
  const [fps, setFps] = useState(60);
  const [hud, setHud] = useState<BattleHudSnapshot | null>(null);

  const hostRef = useRef<HTMLDivElement | null>(null);
  const simRef = useRef<BattleSimulator | null>(null);
  const speedRef = useRef<1 | 2>(1);
  speedRef.current = speedMult;

  const contract = expedition?.contract;
  const activeEnemyCount =
    debugScale === 'skirmish'
      ? 8
      : debugScale === 'boss'
      ? 9
      : debugScale === 'horde200'
      ? 200
      : debugScale === 'horde400'
      ? 400
      : contract?.enemyCount ?? 10;

  useEffect(() => {
    const hostEl = hostRef.current;
    if (!hostEl || !contract) return;

    const isHorde = debugScale === 'horde200' || debugScale === 'horde400';
    const isBoss = debugScale === 'boss';
    const simulator = new BattleSimulator(party, relationships, {
      arenaWidth: 1400,
      arenaHeight: 820,
      terrainId: contract.terrainId,
      enemyCount: activeEnemyCount,
      enemyPowerPerUnit: isHorde
        ? 26
        : isBoss
        ? 86
        : debugScale === 'skirmish'
        ? 64
        : contract.enemyPowerPerUnit,
      enemyArchetype: isHorde ? 'undead_horde' : isBoss ? 'demon_swarm' : contract.enemyArchetype,
      factionName: isBoss ? '바위 거인 군단' : contract.factionName,
      namedBoss: isBoss ? '대형 바위 골렘' : contract.namedBoss,
      weaponAtkBonusPct: staffBuffs.weaponAtkBonusPct,
      chemiGainBonusPct: staffBuffs.chemiGainBonusPct,
      partyTactic,
      scaleOverride:
        debugScale === 'skirmish'
          ? 'skirmish'
          : isBoss
          ? 'boss'
          : isHorde
          ? 'horde'
          : undefined,
    });
    simRef.current = simulator;

    const renderer = new PixiArenaRenderer();
    let rafId = 0;
    let lastTime = performance.now();
    let hudAccumulator = 0;
    let fpsFrames = 0;
    let fpsTimer = 0;
    let active = true;

    renderer.init(hostEl, simulator).then(() => {
      if (!active) return;

      const loop = (now: number) => {
        if (!active) return;
        const rawDt = Math.min((now - lastTime) / 1000, 0.05);
        lastTime = now;

        if (!simulator.finished) {
          const steps = speedRef.current;
          for (let s = 0; s < steps; s++) {
            simulator.step(rawDt);
          }
          renderer.sync(simulator);
        }

        fpsFrames++;
        fpsTimer += rawDt;
        if (fpsTimer >= 0.5) {
          setFps(Math.round(fpsFrames / fpsTimer));
          fpsFrames = 0;
          fpsTimer = 0;
        }

        hudAccumulator += rawDt;
        if (hudAccumulator >= 0.08 || simulator.finished) {
          hudAccumulator = 0;
          setHud(simulator.getHudSnapshot());
        }

        if (!simulator.finished) {
          rafId = requestAnimationFrame(loop);
        }
      };

      setHud(simulator.getHudSnapshot());
      rafId = requestAnimationFrame(loop);
    });

    return () => {
      active = false;
      cancelAnimationFrame(rafId);
      renderer.destroy();
      simRef.current = null;
    };
  }, [party, relationships, contract, activeEnemyCount, debugScale, runSeed, staffBuffs, partyTactic]);

  if (!expedition || !contract) return null;
  const terrain = TERRAINS[contract.terrainId];

  const handleInstantFinish = () => {
    const sim = simRef.current;
    if (!sim || sim.finished) return;
    sim.runInstantSimulation();
    setHud(sim.getHudSnapshot());
  };

  const handleForceChemiTest = () => {
    const sim = simRef.current;
    if (!sim || sim.finished) return;
    sim.chemiGauge = 100;
  };

  return (
    <div className="safe-shell relative flex h-[100dvh] w-full flex-col overflow-hidden bg-[#16110e]">
      <ChemiCutin event={hud?.activeCutin ?? null} />

      <header className="wood-frame z-20 flex flex-col gap-1.5 px-3 py-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className={`rounded border px-2 py-0.5 text-[11px] font-bold ${terrain.badgeColor}`}>
              {terrain.name}
            </span>
            <h1 className="text-sm font-black text-amber-100">{contract.title}</h1>
            <span className="rounded bg-[#140e0b] px-2 py-0.5 font-mono text-xs text-stone-400">
              ZOOM {hud?.cameraZoom.toFixed(2) ?? '1.40'}x · {fps} FPS
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowTestBar((v) => !v)}
              className={`flex min-h-[38px] items-center gap-1 rounded-xl border-2 px-2.5 text-xs font-black transition ${
                showTestBar
                  ? 'border-amber-400 bg-amber-500 text-stone-950'
                  : 'border-[#0b0806] bg-[#241a13] text-stone-300 hover:text-amber-200'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" /> 테스트 모드
            </button>

            <button
              type="button"
              onClick={() => setSpeedMult((m) => (m === 1 ? 2 : 1))}
              className="flex min-h-[38px] items-center gap-1 rounded-xl border-2 border-[#0b0806] bg-[#241a13] px-2.5 text-xs font-black text-amber-200"
            >
              <Gauge className="h-3.5 w-3.5" /> {speedMult}x
            </button>

            <button
              type="button"
              onClick={() => setRunSeed((s) => s + 1)}
              className="flex min-h-[38px] items-center gap-1 rounded-xl border-2 border-[#0b0806] bg-[#241a13] px-2.5 text-xs font-bold text-stone-300"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={handleInstantFinish}
              disabled={hud?.finished}
              className="flex min-h-[38px] items-center gap-1 rounded-xl border-2 border-sky-700 bg-sky-950/80 px-3 text-xs font-black text-sky-200 disabled:opacity-40"
            >
              <FastForward className="h-3.5 w-3.5" /> SKIP
            </button>
          </div>
        </div>

        {showTestBar && (
          <div className="flex flex-wrap items-center justify-end gap-1.5 border-t border-amber-900/40 pt-1.5">
            <div className="flex flex-wrap items-center rounded-xl border-2 border-[#0b0806] bg-[#140e0b] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => {
                  setDebugScale('skirmish');
                  setRunSeed((s) => s + 1);
                }}
                className={`flex min-h-[32px] items-center gap-1 rounded-lg px-2.5 font-bold ${
                  debugScale === 'skirmish' ? 'bg-amber-500 text-stone-950' : 'text-stone-300'
                }`}
              >
                <ZoomIn className="h-3.5 w-3.5" /> 소수전 (8 · 1.4x)
              </button>
              <button
                type="button"
                onClick={() => {
                  setDebugScale('boss');
                  setRunSeed((s) => s + 1);
                }}
                className={`flex min-h-[32px] items-center gap-1 rounded-lg px-2.5 font-bold ${
                  debugScale === 'boss' ? 'bg-red-600 text-white' : 'text-red-300'
                }`}
              >
                보스전 (골렘)
              </button>
              <button
                type="button"
                onClick={() => {
                  setDebugScale('horde200');
                  setRunSeed((s) => s + 1);
                }}
                className={`flex min-h-[32px] items-center gap-1 rounded-lg px-2.5 font-bold ${
                  debugScale === 'horde200' ? 'bg-orange-500 text-stone-950' : 'text-stone-300'
                }`}
              >
                <ZoomOut className="h-3.5 w-3.5" /> 호드 200 (0.65x)
              </button>
              <button
                type="button"
                onClick={() => {
                  setDebugScale('horde400');
                  setRunSeed((s) => s + 1);
                }}
                className={`flex min-h-[32px] items-center gap-1 rounded-lg px-2.5 font-bold ${
                  debugScale === 'horde400' ? 'bg-rose-500 text-white' : 'text-stone-300'
                }`}
              >
                호드 400
              </button>
            </div>

            <button
              type="button"
              onClick={handleForceChemiTest}
              className="flex min-h-[34px] items-center gap-1 rounded-xl border-2 border-rose-700 bg-rose-950/80 px-2.5 text-xs font-bold text-rose-200"
            >
              <Sparkles className="h-3.5 w-3.5" /> 케미
            </button>
          </div>
        )}
      </header>

      <div className="relative flex-1 overflow-hidden">
        <div ref={hostRef} className="h-full w-full" />

        <div className="pointer-events-none absolute inset-x-0 bottom-3 z-10 flex justify-center px-3">
          <div className="wood-frame flex flex-wrap items-center gap-4 rounded-2xl px-5 py-2.5">
            <div className="flex items-center gap-1.5">
              <Shield className="h-4 w-4 text-emerald-400" />
              <span className="font-mono text-sm font-black text-emerald-300">
                {hud?.alliesAlive ?? party.length}/{hud?.alliesTotal ?? party.length}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <Swords className="h-4 w-4 text-rose-400" />
              <span className="font-mono text-sm font-black text-rose-300">
                {hud?.enemiesAlive ?? activeEnemyCount}
              </span>
              <span className="text-[11px] text-stone-400">(처치 {hud?.enemiesKilled ?? 0})</span>
            </div>

            <div className="flex items-center gap-2.5 text-xs font-bold">
              <span className="flex items-center gap-1 text-amber-300">
                <Wand2 className="h-3.5 w-3.5" /> 스킬 {hud?.weaponSkillCount ?? 0}
              </span>
              <span className="flex items-center gap-1 text-cyan-300">
                <Zap className="h-3.5 w-3.5" /> COMBO {hud?.comboCount ?? 0}
              </span>
              <span className="text-orange-300">CLASH {hud?.clashCount ?? 0}</span>
            </div>

            <div className="flex items-center gap-2">
              <Flame className="h-4 w-4 text-amber-400" />
              <div className="h-2.5 w-28 overflow-hidden rounded-full border border-[#0b0806] bg-stone-950">
                <div
                  className="h-full bg-gradient-to-r from-rose-500 via-amber-400 to-sky-400 transition-all duration-150"
                  style={{ width: `${hud?.chemiGauge ?? 0}%` }}
                />
              </div>
              <span className="font-mono text-[11px] font-bold text-amber-200">
                {hud?.chemiGauge ?? 0}%
              </span>
            </div>
          </div>
        </div>

        {hud?.finished && hud.result && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/75 p-4">
            <div className="parchment-board w-full max-w-2xl rounded-2xl p-6">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {/* 좌측: 승패 요약 + 스탯 + 하이라이트 */}
                <div className="flex flex-col gap-3">
                  <div className="flex items-center gap-3">
                    <Trophy
                      className={`h-8 w-8 shrink-0 ${
                        hud.result.victory ? 'text-amber-700' : 'text-rose-700'
                      }`}
                    />
                    <div>
                      <h2 className="text-2xl font-black">
                        {hud.result.victory ? '원정 전투 승리!' : '전선 붕괴 · 철수'}
                      </h2>
                      <p className="text-xs text-stone-700">
                        경과 {hud.result.elapsedSeconds}초 · 정산 후 복귀 행군 ({contract.returnTurns}T) 시작
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 rounded-xl border-2 border-[#120c08] bg-[#231912] p-3.5 text-xs text-amber-100">
                    <div>
                      <div className="text-stone-400">적 처치</div>
                      <div className="font-mono text-base font-black">
                        {hud.result.enemiesKilled} / {hud.result.enemiesTotal}
                      </div>
                    </div>
                    <div>
                      <div className="text-stone-400">MVP</div>
                      <div className="text-sm font-black text-amber-300">
                        {hud.result.mvpName} ({hud.result.mvpKills}처치)
                      </div>
                    </div>
                    <div>
                      <div className="text-stone-400">COMBO / CLASH</div>
                      <div className="font-mono text-sm font-bold">
                        <span className="text-cyan-300">{hud.result.comboCount}</span> /{' '}
                        <span className="text-orange-300">{hud.result.clashCount}</span>
                      </div>
                    </div>
                    <div>
                      <div className="text-stone-400">무기스킬 / 케미</div>
                      <div className="font-mono text-sm font-bold">
                        {hud.result.weaponSkillCount}회 / {hud.result.chemiCount}회
                      </div>
                    </div>
                  </div>

                  {hud.result.battleHighlights.length > 0 && (
                    <div className="space-y-1 text-xs text-stone-800">
                      {hud.result.battleHighlights.slice(0, 3).map((hl, i) => (
                        <div key={i} className="rounded bg-amber-950/10 px-2.5 py-1">
                          • {hl}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 우측: 전투 상세 분석표 */}
                <div className="flex flex-col rounded-xl border-2 border-[#bfa170] bg-[#f7ecd5] p-3 text-[10px]">
                  <div className="mb-2 font-black text-[#4d341b]">
                    전투 상세 분석표 (딜량 · 스킬 · 콤보)
                  </div>
                  {hud.result.breakdown.length > 0 ? (
                    <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
                      {(() => {
                        const maxDmg = Math.max(1, ...hud.result.breakdown.map((b) => b.damageDealt));
                        return hud.result.breakdown.map((entry) => (
                          <div key={entry.mercId} className="space-y-0.5">
                            <div className="flex items-center justify-between gap-2 font-black text-[#23150b]">
                              <span className="truncate">{entry.name} ({entry.kills}처치)</span>
                              <span className="shrink-0 font-mono text-amber-900">
                                딜 {entry.damageDealt} · 피격 {entry.damageTaken} · 스킬 {entry.skillCasts} · 콤보 {entry.comboTriggers}
                              </span>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-stone-300">
                              <div
                                className="h-full bg-amber-600"
                                style={{ width: `${Math.min(100, (entry.damageDealt / maxDmg) * 100)}%` }}
                              />
                            </div>
                          </div>
                        ));
                      })()}
                    </div>
                  ) : (
                    <div className="flex flex-1 items-center justify-center py-6 text-stone-500">
                      상세 전투 기록이 없습니다.
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-5 flex gap-2.5">
                <button
                  type="button"
                  onClick={() => setRunSeed((s) => s + 1)}
                  className="min-h-[46px] flex-1 rounded-xl border-2 border-[#120c08] bg-[#2a1f18] text-xs font-black text-amber-100"
                >
                  다시 관전
                </button>
                <button
                  type="button"
                  onClick={() => settleBattle(expedition.id, hud.result!)}
                  className="brass-btn min-h-[46px] flex-1 rounded-xl text-xs font-black"
                >
                  정산 및 복귀 출발
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
