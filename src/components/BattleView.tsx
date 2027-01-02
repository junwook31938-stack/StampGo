import { useEffect, useMemo, useRef, useState } from 'react';
import {
  FastForward,
  Flame,
  Gauge,
  Pause,
  Play,
  RotateCcw,
  Shield,
  Sparkles,
  Swords,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { resolveAllySpriteId } from '../data/allySprites';
import { TERRAINS } from '../data/terrains';
import { BattleSimulator } from '../engine/BattleSimulator';
import { buildBattleConfig, forecastBattleDetailed } from '../engine/battleSetup';
import { PixiArenaRenderer } from '../engine/PixiArenaRenderer';
import { computeStaffBuffs } from '../engine/readinessSeal';
import { groupName } from '../rules/forces';
import { survivorGold } from '../rules/stage';
import { PATTERN_META, skillPatternFor, slotLabel, TERRAIN_BOARD_RULES } from '../rules/tacticalGrid';
import { useDevModeStore } from '../store/useDevModeStore';
import { useGameStore } from '../store/useGameStore';
import type { BattleHudSnapshot, BattleUnit, TurnQueueItem } from '../types/battle';
import type { Expedition, Mercenary } from '../types/game';
import {
  getAllySpriteUrl,
  getClassIconUrl,
  getEnemySpriteUrl,
  getNpcSpriteUrl,
  getStampUrl,
} from '../utils/assetUrls';
import {
  isSfxMuted,
  playDefeatThud,
  playVictoryFanfare,
  subscribeSfxMuted,
  toggleSfxMuted,
} from '../utils/soundFx';
import { BattleResultPanel } from './BattleResultPanel';
import { ChemiCutin } from './ChemiCutin';
import { PatternMiniGrid } from './PatternMiniGrid';

/** 전투 배속 선택지 (0.5x 기본) */
type BattleSpeed = 0.5 | 0.75 | 1 | 2 | 3;
const BATTLE_SPEEDS: BattleSpeed[] = [0.5, 0.75, 1, 2, 3];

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
  const [speedMult, setSpeedMult] = useState<BattleSpeed>(0.5);
  const [paused, setPaused] = useState(false);
  const [inspectedUnitId, setInspectedUnitId] = useState<string | null>(null);
  const [runSeed, setRunSeed] = useState(0);
  const [sfxMuted, setSfxMuted] = useState(() => isSfxMuted());
  const [fps, setFps] = useState(60);
  const [hud, setHud] = useState<BattleHudSnapshot | null>(null);
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifyText, setVerifyText] = useState<string | null>(null);
  const verifyTimerRef = useRef<number | null>(null);
  const prevFinishedRef = useRef(false);

  useEffect(() => {
    return subscribeSfxMuted(setSfxMuted);
  }, []);

  useEffect(() => {
    const finished = Boolean(hud?.finished);
    if (finished && !prevFinishedRef.current && hud?.result) {
      if (hud.result.victory) playVictoryFanfare();
      else playDefeatThud();
    }
    prevFinishedRef.current = finished;
  }, [hud?.finished, hud?.result]);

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
  const rendererRef = useRef<PixiArenaRenderer | null>(null);
  const speedRef = useRef<BattleSpeed>(0.5);
  speedRef.current = speedMult;
  const pausedRef = useRef(false);
  pausedRef.current = paused;

  useEffect(() => {
    rendererRef.current?.setSelectedUnitId(inspectedUnitId);
  }, [inspectedUnitId]);

  const contract = expedition.contract;
  // 다시 보기를 눌러도 시드가 같아 똑같은 전투가 재생된다
  const battleSeed = expedition.battleSeed;
  const partyFormation = expedition.partyFormation;
  useEffect(() => {
    const hostEl = hostRef.current;
    if (!hostEl) return;

    const simulator = new BattleSimulator(
      party,
      relationships,
      buildBattleConfig(contract, staffBuffs, battleSeed, 1, partyFormation)
    );
    simRef.current = simulator;

    const renderer = new PixiArenaRenderer();
    rendererRef.current = renderer;
    renderer.setOnSelectUnit((unitId) => setInspectedUnitId(unitId));
    setInspectedUnitId(null);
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

        if (!pausedRef.current) {
          simulator.step(rawDt * (simulator.finished ? 1 : speedRef.current));
          if (simulator.finished) afterglow -= rawDt;
        }
        // 스킵으로 끝나도 마지막 장면은 반드시 그린다 (일시정지 중에도 선택 하이라이트 유지)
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
      renderer.setOnSelectUnit(null);
      renderer.destroy();
      rendererRef.current = null;
      simRef.current = null;
    };
  }, [party, relationships, contract, runSeed, staffBuffs, battleSeed, partyFormation]);

  const terrain = TERRAINS[contract.terrainId];
  const terrainRule = TERRAIN_BOARD_RULES[contract.terrainId];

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
      vWins += forecastBattleDetailed(party, contract, relationships, staffBuffs, batch, false, 1, partyFormation).wins;
      aWins += forecastBattleDetailed(party, contract, relationships, staffBuffs, batch, true, 1, partyFormation).wins;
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
  const turnOrder = (hud?.turnOrder ?? []).slice(0, 10);

  const getTurnPortraitUrl = (item: TurnQueueItem): string => {
    if (item.isAlly) {
      const merc = item.mercId ? roster.find((m) => m.id === item.mercId) : undefined;
      if (merc) return getAllySpriteUrl(resolveAllySpriteId(merc));
      if (item.enemySpriteId?.startsWith('minion_')) return getNpcSpriteUrl(item.enemySpriteId);
      return getClassIconUrl(item.classId);
    }
    if (item.enemySpriteId) {
      return item.enemySpriteId.startsWith('minion_')
        ? getNpcSpriteUrl(item.enemySpriteId)
        : getEnemySpriteUrl(item.enemySpriteId);
    }
    return getClassIconUrl(item.classId);
  };

  const getUnitPortraitUrl = (u: BattleUnit): string => {
    if (u.isAlly) {
      const merc = u.mercenaryId ? roster.find((m) => m.id === u.mercenaryId) : undefined;
      if (merc) return getAllySpriteUrl(resolveAllySpriteId(merc));
      if (u.enemySpriteId?.startsWith('minion_')) return getNpcSpriteUrl(u.enemySpriteId);
      return getClassIconUrl(u.classId);
    }
    if (u.enemySpriteId) {
      return u.enemySpriteId.startsWith('minion_')
        ? getNpcSpriteUrl(u.enemySpriteId)
        : getEnemySpriteUrl(u.enemySpriteId);
    }
    return getClassIconUrl(u.classId);
  };

  const inspectedUnit =
    inspectedUnitId && !hud?.finished
      ? simRef.current?.units.find((u) => u.id === inspectedUnitId) ?? null
      : null;

  const getUnitRoleBadge = (u: BattleUnit): { label: string; className: string } => {
    if (u.isAlly) {
      return u.mercenaryId
        ? { label: '아군 용병', className: 'border-emerald-700 bg-emerald-100 text-emerald-900' }
        : { label: '아군 병사', className: 'border-sky-700 bg-sky-100 text-sky-900' };
    }
    if (u.isBoss) {
      return { label: '보스', className: 'border-purple-800 bg-purple-100 text-purple-900' };
    }
    if (u.guestId) {
      return { label: '라이벌', className: 'border-amber-700 bg-amber-100 text-amber-900' };
    }
    return { label: '적군', className: 'border-rose-700 bg-rose-100 text-rose-900' };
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
            <span
              className="hidden items-center gap-1 rounded-full border border-[#8c6b3d] bg-[#f4e6c9] px-2.5 py-0.5 text-[11px] font-bold text-[#3b2412] shadow-sm sm:inline-flex"
              title={`${terrainRule.title}: ${terrainRule.summary}`}
            >
              <span>{terrainRule.icon}</span>
              <span className="font-black text-[#5c3a18]">{terrainRule.title}:</span>
              <span className="truncate">{terrainRule.summary}</span>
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
              onClick={() => toggleSfxMuted()}
              title={sfxMuted ? '효과음 켜기' : '효과음 끄기'}
              aria-label={sfxMuted ? '효과음 켜기' : '효과음 끄기'}
              className="flex min-h-[38px] items-center gap-1 rounded-xl border-2 border-[#0b0806] bg-[#241a13] px-2.5 text-xs font-bold text-amber-200 hover:bg-[#33251b]"
            >
              {sfxMuted ? <VolumeX className="h-3.5 w-3.5 text-stone-400" /> : <Volume2 className="h-3.5 w-3.5" />}
            </button>

            <div
              className="flex items-center gap-0.5 rounded-xl border-2 border-[#0b0806] bg-[#241a13] p-0.5"
              role="group"
              aria-label="전투 배속"
            >
              <Gauge className="mx-1 h-3.5 w-3.5 text-amber-300/80" />
              {BATTLE_SPEEDS.map((spd) => {
                const active = speedMult === spd;
                return (
                  <button
                    key={spd}
                    type="button"
                    onClick={() => setSpeedMult(spd)}
                    aria-pressed={active}
                    className={`min-h-[30px] rounded-lg px-2 text-xs font-black transition ${
                      active
                        ? 'bg-amber-400 text-[#2b1a0c] shadow-sm'
                        : 'text-amber-100/80 hover:bg-[#33251b] hover:text-amber-200'
                    }`}
                  >
                    {spd}x
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              disabled={hud?.finished}
              title={paused ? '전투 재개' : '일시정지'}
              aria-label={paused ? '전투 재개' : '일시정지'}
              className={`flex min-h-[38px] items-center gap-1 rounded-xl border-2 px-2.5 text-xs font-black transition disabled:opacity-40 ${
                paused
                  ? 'border-amber-400 bg-amber-500 text-stone-950'
                  : 'border-[#0b0806] bg-[#241a13] text-amber-200 hover:bg-[#33251b]'
              }`}
            >
              {paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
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

        {/* HOMM식 행동 순서 타임라인 바 */}
        <div className="flex items-center gap-2 rounded-xl border-2 border-[#8c6b3d] bg-[#f4e6c9] px-2.5 py-1.5 text-[#2c1a0e] shadow-inner">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span className="shrink-0 rounded-md border border-[#6b4d2a] bg-[#4a321f] px-2 py-0.5 text-[11px] font-black text-amber-100">
              라운드 {hud?.roundNumber ?? 1}
            </span>
            <span className="truncate text-xs font-extrabold text-[#3b2412]">
              {hud?.currentActionText || '전열 정렬 중...'}
            </span>
          </div>

          {turnOrder.length > 0 && (
            <div className="flex shrink-0 items-center gap-1.5 overflow-x-auto pb-0.5 pt-1">
              {turnOrder.map((item) => {
                const portraitUrl = getTurnPortraitUrl(item);
                const borderClass = item.isCurrent
                  ? 'scale-105 border-amber-400 bg-amber-100 ring-2 ring-amber-400/70 shadow-md'
                  : item.isBoss
                    ? 'border-purple-700 bg-purple-50 ring-1 ring-amber-400/70'
                    : item.isAlly
                      ? 'border-emerald-700 bg-[#fbf3df]'
                      : 'border-rose-700 bg-[#f9e7df]';
                const hpColor = item.isAlly ? 'bg-emerald-600' : 'bg-rose-600';

                const isSelected = inspectedUnitId === item.unitId;
                return (
                  <button
                    key={item.unitId}
                    type="button"
                    onClick={() =>
                      setInspectedUnitId((prev) => (prev === item.unitId ? null : item.unitId))
                    }
                    title={`${item.name} (${Math.round(item.hpPct)}%) · 클릭하여 상세 정보`}
                    className={`relative flex h-10 w-10 shrink-0 cursor-pointer flex-col items-center justify-end overflow-hidden rounded-lg border-2 transition-transform hover:scale-105 ${borderClass} ${
                      isSelected ? 'ring-2 ring-sky-400' : ''
                    }`}
                  >
                    {item.isCurrent && (
                      <span className="pointer-events-none absolute -top-0.5 left-1/2 z-10 -translate-x-1/2 rounded bg-amber-500 px-1 text-[8px] font-black leading-tight text-stone-950 shadow">
                        NOW
                      </span>
                    )}
                    {item.isBoss && !item.isCurrent && (
                      <span className="pointer-events-none absolute left-0.5 top-0 z-10 text-[9px] leading-none" aria-label="보스">
                        👑
                      </span>
                    )}
                    <img
                      src={portraitUrl}
                      alt={item.name}
                      className="h-8 w-8 object-contain"
                      draggable={false}
                    />
                    <div className="h-1 w-full bg-[#3b2412]/25">
                      <div
                        className={`h-full transition-all duration-150 ${hpColor}`}
                        style={{ width: `${Math.min(100, Math.max(0, item.hpPct))}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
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
        <div
          ref={hostRef}
          className="animate-page-unfold h-full w-full ring-2 ring-[#b8894c]/45 shadow-inner"
        />

        {hud?.activeSkillBanner && !hud.finished && (() => {
          const banner = hud.activeSkillBanner;
          const patternMeta = PATTERN_META[banner.pattern];
          const frameClass = banner.isReaction
            ? 'border-amber-500 bg-[#fff7dc] ring-2 ring-amber-400/70'
            : banner.isAlly
              ? 'border-emerald-700 bg-[#f6ebd0] ring-1 ring-amber-400/60'
              : 'border-rose-700 bg-[#f9e5db] ring-1 ring-rose-300/70';
          const nameClass = banner.isAlly ? 'text-emerald-900' : 'text-rose-900';

          return (
            <div
              key={banner.id}
              className="pointer-events-none absolute top-3 left-1/2 z-20 -translate-x-1/2 px-3"
            >
              <div
                className={`flex max-w-[92vw] items-center gap-2 rounded-xl border-[2.5px] px-3.5 py-1.5 text-[#2c1a0e] shadow-lg ${frameClass}`}
              >
                {banner.isReaction && (
                  <span className="shrink-0 animate-pulse rounded-md border border-amber-600 bg-amber-400 px-1.5 py-0.5 text-[10px] font-black text-[#2c1a0e] shadow-sm">
                    반응
                  </span>
                )}
                <div className="flex min-w-0 items-center gap-1.5 text-xs sm:text-sm">
                  <span className={`shrink-0 font-black ${nameClass}`}>{banner.actorName}</span>
                  <span className="text-[#8c6b3d]">·</span>
                  <span className="truncate font-extrabold text-[#2c1a0e]">{banner.skillName}</span>
                </div>
                {patternMeta && (
                  <span
                    className={`shrink-0 inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-black shadow-sm ${patternMeta.badgeClass}`}
                  >
                    <span>{patternMeta.icon}</span>
                    <span>{banner.patternTag}</span>
                  </span>
                )}
              </div>
            </div>
          );
        })()}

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
              {(hud?.reserveEnemies ?? 0) > 0 && (
                <span className="rounded-md border border-amber-400/70 bg-rose-900/90 px-1.5 py-0.5 text-[10px] font-black text-amber-200">
                  +{hud!.reserveEnemies} 증원 대기
                </span>
              )}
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

        {inspectedUnit && !hud?.finished && (() => {
          const u = inspectedUnit;
          const badge = getUnitRoleBadge(u);
          const hpPct = Math.min(100, Math.max(0, (u.hp / Math.max(1, u.maxHp)) * 100));
          const patternMeta = u.basicPattern ? PATTERN_META[u.basicPattern] : null;
          const portraitUrl = getUnitPortraitUrl(u);
          const isDead = u.state === 'dead';

          return (
            <aside
              aria-label="유닛 상세 정보"
              className="parchment-board absolute bottom-4 left-4 z-30 w-[330px] max-w-[92vw] rounded-2xl border-[3px] border-[#8c6b3d] p-3 text-[#2c1a0e] shadow-xl"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border-2 border-[#8c6b3d] bg-[#fbf3df]">
                    <img
                      src={portraitUrl}
                      alt={u.name}
                      className={`h-11 w-11 object-contain ${isDead ? 'grayscale opacity-60' : ''}`}
                      draggable={false}
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1">
                      <h2 className="truncate text-sm font-black text-[#2c1a0e]">{u.name}</h2>
                      <span className={`rounded border px-1.5 py-0.5 text-[10px] font-black leading-none ${badge.className}`}>
                        {badge.label}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[11px] font-bold text-[#6b4d2a]">
                      {slotLabel(u.gridCol, u.gridRow)}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setInspectedUnitId(null)}
                  aria-label="상세 정보 닫기"
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#8c6b3d] bg-[#fbf3df] text-[#4a321f] hover:bg-[#efe0be]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* HP 바 및 보호막 */}
              <div className="mt-2.5">
                <div className="mb-1 flex items-center justify-between text-[11px] font-black">
                  <span className="text-[#4a321f]">체력</span>
                  <span className="font-mono text-[#2c1a0e]">
                    {Math.max(0, Math.ceil(u.hp))} / {Math.ceil(u.maxHp)}
                    {u.shieldHp > 0 && (
                      <span className="ml-1.5 text-sky-800">🛡️ +{Math.ceil(u.shieldHp)}</span>
                    )}
                  </span>
                </div>
                <div className="h-2.5 overflow-hidden rounded-full border border-[#6b4d2a] bg-[#3b2412]/20">
                  <div
                    className={`h-full transition-all duration-150 ${u.isAlly ? 'bg-emerald-600' : 'bg-rose-600'}`}
                    style={{ width: `${hpPct}%` }}
                  />
                </div>
              </div>

              {/* 핵심 능력치 4칸 그리드 */}
              <div className="mt-2.5 grid grid-cols-4 gap-1.5 text-center">
                <div className="rounded-lg border border-[#b89763] bg-[#fbf3df] px-1 py-1.5">
                  <div className="text-[10px] font-bold text-[#6b4d2a]">공격력</div>
                  <div className="font-mono text-xs font-black text-[#2c1a0e]">{Math.round(u.atk)}</div>
                </div>
                <div className="rounded-lg border border-[#b89763] bg-[#fbf3df] px-1 py-1.5">
                  <div className="text-[10px] font-bold text-[#6b4d2a]">방어력</div>
                  <div className="font-mono text-xs font-black text-[#2c1a0e]">{Math.round(u.def)}</div>
                </div>
                <div className="rounded-lg border border-[#b89763] bg-[#fbf3df] px-1 py-1.5">
                  <div className="text-[10px] font-bold text-[#6b4d2a]">속도</div>
                  <div className="font-mono text-xs font-black text-[#2c1a0e]">{Math.round(u.spd)}</div>
                </div>
                <div className="rounded-lg border border-[#b89763] bg-[#fbf3df] px-1 py-1.5">
                  <div className="text-[10px] font-bold text-[#6b4d2a]">치명/회피</div>
                  <div className="font-mono text-[10px] font-black leading-tight text-[#2c1a0e]">
                    {Math.round(u.critRate * 100)}%/{Math.round(u.evasion * 100)}%
                  </div>
                </div>
              </div>

              {/* 공격 범위 패턴 / 무기 스킬 / 부대 설명 */}
              {(patternMeta || u.weaponSkill || u.unitDesc) && (
                <div className="mt-2.5 space-y-1.5 rounded-xl border border-[#b89763] bg-[#fbf3df]/90 p-2 text-[11px] leading-snug">
                  {patternMeta && (
                    <div className="flex items-center gap-2">
                      <PatternMiniGrid pattern={u.basicPattern!} size="sm" showLabel />
                      <span className="truncate text-[#4a321f]">{patternMeta.desc}</span>
                    </div>
                  )}
                  {u.weaponSkill && (
                    <div className="flex items-start gap-2 rounded-lg border border-[#d6b984] bg-[#f4e6c9]/70 p-1.5">
                      <PatternMiniGrid
                        pattern={skillPatternFor(u.weaponSkill.motion)}
                        size="sm"
                        showLabel
                        className="shrink-0"
                      />
                      <div className="min-w-0 font-bold text-[#3b2412]">
                        <span className="text-amber-900">[{u.weaponSkill.name}]</span>{' '}
                        <span className="font-semibold text-[#5c3d22]">{u.weaponSkill.description}</span>
                      </div>
                    </div>
                  )}
                  {u.unitDesc && (
                    <div className="text-[#5c3d22]">{u.unitDesc}</div>
                  )}
                </div>
              )}

              {/* 특수 특성 칩 */}
              {(u.isArmored || u.isFlying || u.isHealer || (u.grudgeBonusPct ?? 0) > 0 || u.statusTag || isDead) && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {u.isArmored && (
                    <span className="rounded-md border border-slate-500 bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-800">
                      🛡️ 철갑: 일반공격 경감·스킬 유효
                    </span>
                  )}
                  {u.isFlying && (
                    <span className="rounded-md border border-sky-600 bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold text-sky-900">
                      🪽 비행: 궁수 대공 특효
                    </span>
                  )}
                  {u.isHealer && (
                    <span className="rounded-md border border-emerald-600 bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-900">
                      ✨ 치유: 도적 피격 시 봉인
                    </span>
                  )}
                  {(u.grudgeBonusPct ?? 0) > 0 && (
                    <span className="rounded-md border border-rose-700 bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-900">
                      💢 원한 +{u.grudgeBonusPct}%
                    </span>
                  )}
                  {u.statusTag && (
                    <span className="rounded-md border border-amber-700 bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                      현재 상태: {u.statusTag}
                    </span>
                  )}
                  {isDead && (
                    <span className="rounded-md border border-stone-600 bg-stone-200 px-1.5 py-0.5 text-[10px] font-black text-stone-800">
                      쓰러짐
                    </span>
                  )}
                </div>
              )}
            </aside>
          );
        })()}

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
