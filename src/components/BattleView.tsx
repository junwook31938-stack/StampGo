import { useEffect, useMemo, useRef, useState } from 'react';
import {
  FastForward,
  Flame,
  Gauge,
  RotateCcw,
  Shield,
  Sparkles,
  Swords,
} from 'lucide-react';
import { TERRAINS } from '../data/terrains';
import { BattleSimulator } from '../engine/BattleSimulator';
import { buildBattleConfig, forecastBattleDetailed } from '../engine/battleSetup';
import { PixiArenaRenderer } from '../engine/PixiArenaRenderer';
import { computeStaffBuffs } from '../engine/readinessSeal';
import { groupName } from '../rules/forces';
import { survivorGold } from '../rules/stage';
import { useDevModeStore } from '../store/useDevModeStore';
import { useGameStore } from '../store/useGameStore';
import type { BattleHudSnapshot } from '../types/battle';
import type { Expedition, Mercenary } from '../types/game';
import { getStampUrl } from '../utils/assetUrls';
import { BattleResultPanel } from './BattleResultPanel';
import { ChemiCutin } from './ChemiCutin';

/** 주소 뒤에 ?test 를 붙였을 때만 보이는 개발용 도구 */
const TEST_TOOLS = new URLSearchParams(window.location.search).has('test');

/** 도장을 찍으면 바로 이어지는 전투 화면 */
export function BattleView({ expedition }: { expedition: Expedition }) {
  const {
    roster,
    relationships,
    staffSlots,
    guildRooms,
    settleBattle,
  } = useGameStore();

  const party = useMemo(() => {
    return expedition.partyIds
      .map((id) => roster.find((m) => m.id === id))
      .filter((m): m is Mercenary => Boolean(m));
  }, [expedition.partyIds, roster]);

  const staffBuffs = useMemo(
    () => computeStaffBuffs(staffSlots, roster, guildRooms),
    [staffSlots, roster, guildRooms]
  );

  const devEnabled = useDevModeStore((s) => s.enabled);
  const canShowDevTools = TEST_TOOLS || devEnabled;

  const [showTestBar, setShowTestBar] = useState(devEnabled);
  const [speedMult, setSpeedMult] = useState<1 | 2>(1);
  const [runSeed, setRunSeed] = useState(0);
  const [fps, setFps] = useState(60);
  const [hud, setHud] = useState<BattleHudSnapshot | null>(null);
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifyText, setVerifyText] = useState<string | null>(null);
  const verifyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (devEnabled) setShowTestBar(true);
  }, [devEnabled]);

  useEffect(() => {
    return () => {
      if (verifyTimerRef.current !== null) {
        window.clearTimeout(verifyTimerRef.current);
      }
    };
  }, []);

  const hostRef = useRef<HTMLDivElement | null>(null);
  const simRef = useRef<BattleSimulator | null>(null);
  const speedRef = useRef<1 | 2>(1);
  speedRef.current = speedMult;

  const contract = expedition.contract;
  // 다시 보기를 눌러도 시드가 같아 똑같은 전투가 재생된다
  const battleSeed = expedition.battleSeed;
  useEffect(() => {
    const hostEl = hostRef.current;
    if (!hostEl) return;

    const simulator = new BattleSimulator(party, relationships, buildBattleConfig(contract, staffBuffs, battleSeed));
    simRef.current = simulator;

    const renderer = new PixiArenaRenderer();
    let rafId = 0;
    let lastTime = performance.now();
    let hudAccumulator = 0;
    let fpsFrames = 0;
    let fpsTimer = 0;
    let active = true;
    /** 끝난 뒤 이펙트가 걷힐 때까지 더 그리는 시간(초) */
    let afterglow = 1.5;

    renderer.init(hostEl, simulator).then(() => {
      if (!active) return;

      const loop = (now: number) => {
        if (!active) return;
        const rawDt = Math.min((now - lastTime) / 1000, 0.05);
        lastTime = now;

        const steps = simulator.finished ? 1 : speedRef.current;
        for (let s = 0; s < steps; s++) simulator.step(rawDt);
        if (simulator.finished) afterglow -= rawDt;
        // 스킵으로 끝나도 마지막 장면은 반드시 그린다
        renderer.sync(simulator);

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

        if (afterglow > 0) {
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
  }, [party, relationships, contract, runSeed, staffBuffs, battleSeed]);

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

  const handleRunVerify = () => {
    if (verifyBusy) return;
    const total = 100;
    const chunk = 10;
    let done = 0;
    let vWins = 0;
    let aWins = 0;
    setVerifyBusy(true);
    setVerifyText(`검증 중... 0/${total}`);

    const step = () => {
      const batch = Math.min(chunk, total - done);
      vWins += forecastBattleDetailed(party, contract, relationships, staffBuffs, batch, false).wins;
      aWins += forecastBattleDetailed(party, contract, relationships, staffBuffs, batch, true).wins;
      done += batch;
      if (done < total) {
        setVerifyText(`검증 중... ${done}/${total}`);
        verifyTimerRef.current = window.setTimeout(step, 0);
        return;
      }
      setVerifyText(`보이는 적 ${Math.round((vWins / total) * 100)}% / 실제(?포함) ${Math.round((aWins / total) * 100)}%`);
      setVerifyBusy(false);
      verifyTimerRef.current = null;
    };

    verifyTimerRef.current = window.setTimeout(step, 0);
  };

  const hiddenGroups = useMemo(() => contract.enemies.filter((g) => g.hidden), [contract.enemies]);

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
            {showTestBar && (
              <span className="rounded bg-[#140e0b] px-2 py-0.5 font-mono text-xs text-stone-400">
                배율 {hud?.cameraZoom.toFixed(2) ?? '1.40'} · {fps} FPS
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {canShowDevTools && (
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
            )}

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
              <FastForward className="h-3.5 w-3.5" /> 건너뛰기
            </button>
          </div>
        </div>

        {showTestBar && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-amber-900/40 pt-1.5 text-[11px] font-bold text-amber-100">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-[#140e0b] px-2 py-0.5 font-mono text-amber-200">
                시드: {battleSeed}
              </span>
              <span className="rounded bg-[#140e0b] px-2 py-0.5 font-mono text-emerald-300">
                무기 버프: +{staffBuffs.weaponAtkBonusPct}%
              </span>
              {hiddenGroups.length > 0 && (
                <span className="rounded bg-[#140e0b] px-2 py-0.5 text-purple-300">
                  숨은 적: {hiddenGroups.map((g) => `${groupName(g, 'enemy')}×${g.count}`).join(', ')}
                </span>
              )}
              {verifyText && (
                <span className="rounded bg-amber-950 px-2 py-0.5 font-mono text-amber-200">
                  {verifyText}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={verifyBusy}
                onClick={handleRunVerify}
                className="flex min-h-[34px] items-center gap-1 rounded-xl border-2 border-amber-600 bg-amber-950/80 px-2.5 text-xs font-bold text-amber-200 disabled:opacity-50"
              >
                100회 실측 검증
              </button>
              <button
                type="button"
                onClick={handleForceChemiTest}
                className="flex min-h-[34px] items-center gap-1 rounded-xl border-2 border-rose-700 bg-rose-950/80 px-2.5 text-xs font-bold text-rose-200"
              >
                <Sparkles className="h-3.5 w-3.5" /> 케미
              </button>
            </div>
          </div>
        )}
      </header>

      <div className="relative flex-1 overflow-hidden">
        <div ref={hostRef} className="h-full w-full" />

        <div className="brief-note pointer-events-none absolute inset-x-0 top-4 z-10 flex justify-center px-3">
          <div className="parchment-board flex max-w-2xl items-center gap-3 rounded-2xl border-[3px] border-[#8c6b3d] px-4 py-3 text-[#22140a]">
            <img src={getStampUrl('approve')} alt="출격 승인" className="h-14 w-14 shrink-0 object-contain" />
            <div>
              <div className="text-xs font-black text-[#6b4d2a]">{contract.client}의 의뢰</div>
              <p className="text-sm font-bold leading-snug">{contract.requestNote ?? contract.description}</p>
            </div>
          </div>
        </div>

        {hud?.objectiveProgress && !hud.finished && (
          <div className="pointer-events-none absolute inset-x-0 top-3 z-20 flex justify-center px-3">
            <div className="parchment-board flex w-full max-w-md flex-col gap-1.5 rounded-2xl border-[2.5px] border-[#8c6b3d] px-4 py-2 text-[#22140a] shadow-lg">
              {hud.objectiveProgress.kind === 'escort' ? (
                <>
                  <div className="flex items-center justify-between gap-2 text-xs font-black">
                    <span>🐎 상단 마차 호위 · 도착 진행 {Math.round(hud.objectiveProgress.progressPct)}%</span>
                    <span className="font-mono text-emerald-900">
                      마차 HP {Math.max(0, Math.ceil(hud.objectiveProgress.hp))}/{Math.ceil(hud.objectiveProgress.maxHp)}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="h-2.5 overflow-hidden rounded-full border border-[#6b4d2a] bg-stone-900/20">
                      <div
                        className="h-full bg-amber-500 transition-all duration-150"
                        style={{ width: `${Math.min(100, Math.max(0, hud.objectiveProgress.progressPct))}%` }}
                      />
                    </div>
                    <div className="h-2.5 overflow-hidden rounded-full border border-[#6b4d2a] bg-stone-900/20">
                      <div
                        className="h-full bg-emerald-600 transition-all duration-150"
                        style={{
                          width: `${Math.min(100, Math.max(0, (hud.objectiveProgress.hp / Math.max(1, hud.objectiveProgress.maxHp)) * 100))}%`,
                        }}
                      />
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-2 text-xs font-black">
                    <span>🏰 성문 방어전 · 남은 시간 {Math.max(0, Math.ceil(hud.objectiveProgress.remainingSec))}초</span>
                    <span className="font-mono text-emerald-900">
                      성문 내구 {Math.max(0, Math.ceil(hud.objectiveProgress.hp))}/{Math.ceil(hud.objectiveProgress.maxHp)}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="h-2.5 overflow-hidden rounded-full border border-[#6b4d2a] bg-stone-900/20">
                      <div
                        className="h-full bg-sky-500 transition-all duration-150"
                        style={{ width: `${Math.min(100, Math.max(0, hud.objectiveProgress.progressPct))}%` }}
                      />
                    </div>
                    <div className="h-2.5 overflow-hidden rounded-full border border-[#6b4d2a] bg-stone-900/20">
                      <div
                        className="h-full bg-emerald-600 transition-all duration-150"
                        style={{
                          width: `${Math.min(100, Math.max(0, (hud.objectiveProgress.hp / Math.max(1, hud.objectiveProgress.maxHp)) * 100))}%`,
                        }}
                      />
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {hud?.announcement && !hud.finished && (
          <div
            key={hud.announcement.id}
            role="status"
            className="brief-note pointer-events-none absolute inset-x-0 top-4 z-20 flex justify-center px-3"
          >
            <div className="rounded-2xl border-[3px] border-rose-900 bg-rose-50 px-6 py-3 text-center text-[#22140a] shadow-xl">
              <div className="text-2xl font-black text-rose-900">{hud.announcement.title}</div>
              <p className="text-sm font-bold">“{hud.announcement.line}”</p>
            </div>
          </div>
        )}

        {!hud?.finished && (
        <div className="pointer-events-none absolute inset-x-0 bottom-3 z-10 flex justify-center px-3">
          <div className="wood-frame flex flex-wrap items-center gap-4 rounded-2xl px-5 py-2.5">
            <div className="flex items-center gap-1.5">
              <Shield className="h-4 w-4 text-emerald-400" />
              <span className="text-xs font-bold text-amber-100">용병</span>
              <span className="font-mono text-sm font-black text-emerald-300">
                {hud?.alliesAlive ?? party.length}/{hud?.alliesTotal ?? party.length}
              </span>
            </div>

            {(hud?.soldiersTotal ?? 0) > 0 && (
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-bold text-amber-100">병사</span>
                <span className="font-mono text-sm font-black text-sky-300">
                  {hud!.soldiersAlive}/{hud!.soldiersTotal}
                </span>
              </div>
            )}

            <div className="flex items-center gap-1.5">
              <Swords className="h-4 w-4 text-rose-400" />
              <span className="text-xs font-bold text-amber-100">남은 적</span>
              <span className="font-mono text-sm font-black text-rose-300">
                {hud?.enemiesAlive ?? contract.enemyCount}
                {(hud ? hud.hiddenLeft : contract.enemies.some((g) => g.hidden)) && ' + ?'}
              </span>
              <span className="text-[11px] text-stone-400">(처치 {hud?.enemiesKilled ?? 0})</span>
            </div>

            <div className="flex items-center gap-2">
              <Flame className="h-4 w-4 text-amber-400" />
              <span className="text-xs font-bold text-amber-100">합동 기술</span>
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
        )}

        {hud?.finished && hud.result && (
          <BattleResultPanel
            result={hud.result}
            party={party}
            bountyAndSoldiers={{
              soldierGold: survivorGold(contract, hud.result.soldiersAlive, hud.result.soldiersTotal),
              bountyGold: hud.result.bountyGold,
            }}
            onReplay={() => setRunSeed((s) => s + 1)}
            onReport={() => settleBattle(expedition.id, hud.result!)}
          />
        )}
      </div>
    </div>
  );
}
