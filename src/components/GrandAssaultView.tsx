import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Crown,
  Flame,
  Shield,
  Sparkles,
  Swords,
  Zap,
} from 'lucide-react';
import { CLASSES } from '../data/classes';
import { TERRAINS } from '../data/terrains';
import { effectiveStaffSlotsForParty, sealFromWinRate } from '../engine/battleSetup';
import { computeMercenaryPower, computeStaffBuffs } from '../engine/readinessSeal';
import { getFatigueTier, hasForcedMarchMembers } from '../rules/fatigue';
import { canHeal, coveredByAllies, groupName, threatsOf } from '../rules/forces';
import { MERC_UNAVAILABLE_LABELS, isMercAvailableForSortie } from '../rules/guildRooms';
import { computeIntelLevel, isHiddenRevealed } from '../rules/intel';
import {
  RAID_WING_DEBUFF_PCT,
  STAGE_1_RAID_FRONTS,
  createStage1RaidContracts,
} from '../rules/raid';
import { STAGE_1 } from '../rules/stage';
import { computeWorldEventModifiers } from '../rules/worldEvents';
import { useDevModeStore } from '../store/useDevModeStore';
import { useGameStore } from '../store/useGameStore';
import type {
  ActiveRaidState,
  ClassId,
  Contract,
  Mercenary,
  RaidFrontId,
  RaidFrontOutcome,
  ReadinessSealKind,
  Relationship,
  StaffBuffSummary,
} from '../types/game';
import { getSealUrl } from '../utils/assetUrls';
import { useBattleForecast } from '../utils/useBattleForecast';
import { CharacterAvatar } from './CharacterAvatar';
import { EnemyChips } from './EnemyIntelPanel';
import { ConditionBars, StanceBadge } from './MercStatusCard';
import { WaxSealStamp } from './WaxSealStamp';

const FRONT_ORDER: RaidFrontId[] = ['gate', 'citadel', 'flank'];

const SEAL_LABELS: Record<ReadinessSealKind, string> = {
  favored: '우세 인장',
  contested: '주의 인장',
  perilous: '위험 인장',
  blind: '미확인 봉인',
};

const SEAL_BADGE_CLASS: Record<ReadinessSealKind, string> = {
  favored: 'bg-emerald-700 text-white',
  contested: 'bg-amber-600 text-white',
  perilous: 'bg-rose-700 text-white',
  blind: 'bg-stone-600 text-white',
};

export interface GrandAssaultViewProps {
  onBack?: () => void;
}

interface RaidFrontCardProps {
  frontId: RaidFrontId;
  contract: Contract;
  assignedMercs: Mercenary[];
  relationships: Relationship[];
  staffBuffs: StaffBuffSummary;
  intelLevel: number;
  extraEnemyMult: number;
  isActive: boolean;
  showExactWinRate: boolean;
  onSelect: () => void;
  onRemoveMerc: (mercId: string) => void;
}

function RaidFrontCard({
  frontId,
  contract,
  assignedMercs,
  relationships,
  staffBuffs,
  intelLevel,
  extraEnemyMult,
  isActive,
  showExactWinRate,
  onSelect,
  onRemoveMerc,
}: RaidFrontCardProps) {
  const meta = STAGE_1_RAID_FRONTS[frontId];
  const terrain = TERRAINS[contract.terrainId];
  const revealHidden = isHiddenRevealed(intelLevel);
  const forecast = useBattleForecast(assignedMercs, contract, relationships, staffBuffs, {
    revealHidden,
    extraEnemyMult,
  });

  const sealKind: ReadinessSealKind | null =
    assignedMercs.length === 0
      ? null
      : forecast
      ? sealFromWinRate(forecast.winRate)
      : null;

  const missingNeeds = useMemo(() => {
    const visibleEnemies = revealHidden
      ? contract.enemies.map((g) => (g.hidden ? { ...g, hidden: false } : g))
      : contract.enemies;
    const needs: { text: string; classes: ClassId[]; covered: boolean }[] = threatsOf(
      visibleEnemies
    ).map((t) => ({
      text: t.text,
      classes: t.classes,
      covered: coveredByAllies(t, contract.allies),
    }));
    if (contract.allies.some((g) => !g.guest)) {
      needs.push({
        text: '병사들을 살릴 사람',
        classes: ['cleric', 'bannerman'],
        covered: canHeal(contract.allies),
      });
    }
    return needs;
  }, [contract, revealHidden]);

  return (
    <section
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect();
        }
      }}
      className={`parchment-board flex cursor-pointer flex-col rounded-2xl border-[3px] p-4 text-[#23150b] transition-all ${
        isActive
          ? 'border-amber-500 ring-4 ring-amber-400/70 shadow-[0_8px_24px_rgba(180,120,20,0.28)]'
          : meta.required
          ? 'border-rose-700/80 hover:border-amber-500'
          : 'border-[#8c6b3d] hover:border-amber-500'
      }`}
    >
      {/* 1. 전선 헤더 */}
      <div className="flex flex-wrap items-start justify-between gap-2 border-b-2 border-[#c9ae7c] pb-2.5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded bg-[#3a2513] px-2 py-0.5 text-xs font-black text-amber-200">
              {meta.order}전선
            </span>
            <h2 className="text-base font-black text-[#22140a]">{meta.name}</h2>
            {isActive && (
              <span className="rounded-full bg-amber-500 px-2.5 py-0.5 text-xs font-black text-[#22140a] shadow-sm">
                배정 대상
              </span>
            )}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs font-bold">
            <span className="rounded border border-[#8c6b3d] bg-[#f7ecd5] px-2 py-0.5 text-[#3a2513]">
              지형: {terrain.name}
            </span>
            {meta.required ? (
              <span className="rounded bg-rose-700 px-2 py-0.5 text-white">필수</span>
            ) : (
              <span className="rounded bg-sky-800 px-2 py-0.5 text-white">
                선택 · 승리 시 본진 적 -{RAID_WING_DEBUFF_PCT}%
              </span>
            )}
          </div>
        </div>
        <span
          className={`shrink-0 rounded-lg px-2.5 py-1 text-sm font-black ${
            assignedMercs.length > 0
              ? 'bg-emerald-800 text-amber-100'
              : meta.required
              ? 'bg-rose-100 text-rose-800 border border-rose-500'
              : 'bg-[#e8d5b0] text-[#3a2513]'
          }`}
        >
          편성 {assignedMercs.length}/{meta.maxSlots}명
        </span>
      </div>

      {/* 2. 준비 봉인 + 적·아군 요약 + 누가 필요할까 */}
      <div className="mt-3 flex items-center gap-3 rounded-xl border border-[#c9ae7c] bg-[#f7ecd5] p-2.5">
        <div className="flex h-14 w-14 shrink-0 items-center justify-center">
          {sealKind ? (
            <img
              src={getSealUrl(sealKind)}
              alt={SEAL_LABELS[sealKind]}
              className="h-14 w-14 object-contain drop-shadow"
            />
          ) : (
            <div className="flex h-12 w-12 items-center justify-center rounded-full border-2 border-dashed border-[#9b7d51] text-xs font-black text-[#8c6b3d]">
              {assignedMercs.length === 0 ? '대기' : '...'}
            </div>
          )}
        </div>
        <div className="min-w-0 flex-1 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            {sealKind ? (
              <span className={`rounded px-2 py-0.5 font-black ${SEAL_BADGE_CLASS[sealKind]}`}>
                {SEAL_LABELS[sealKind]}
              </span>
            ) : (
              <span className="font-black text-stone-600">
                {assignedMercs.length === 0 ? '용병을 배치해 예측 확인' : '전투 시뮬레이션 중...'}
              </span>
            )}
            {showExactWinRate && forecast && assignedMercs.length > 0 && (
              <span className="font-mono font-black text-[#22140a]">
                예상 승률 {forecast.winRate}%
              </span>
            )}
          </div>
          <div className="mt-1.5 flex flex-wrap gap-1 text-[11px] font-bold">
            <EnemyChips contract={contract} intelLevel={intelLevel} />
          </div>
          <div className="mt-1 text-[11px] font-bold text-sky-900">
            아군 선봉:{' '}
            {contract.allies
              .map((g) => `${groupName(g, 'ally')}${g.count > 1 ? ` ×${g.count}` : ''}`)
              .join(', ')}
          </div>
        </div>
      </div>

      {/* 누가 필요할까 요약 */}
      <div className="mt-2 rounded-lg border border-[#c9ae7c] bg-[#fbf1da] px-2.5 py-2 text-xs">
        <div className="font-black text-[#3a2513]">누가 필요할까</div>
        <ul className="mt-1 space-y-0.5 font-bold">
          {missingNeeds.map((n) => {
            const mine = assignedMercs.filter((m) => n.classes.includes(m.classId));
            return (
              <li key={n.text} className="flex flex-wrap items-baseline gap-x-1.5 leading-snug">
                <span>{n.text}</span>
                {mine.length > 0 ? (
                  <span className="text-emerald-800">✓ {mine.map((m) => m.name).join(', ')}</span>
                ) : n.covered ? (
                  <span className="text-sky-800">아군 부대 담당</span>
                ) : (
                  <span className="text-rose-700">
                    부족: {n.classes.map((c) => CLASSES[c].name).join('/')}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </div>

      {/* 3. 편성 슬롯 그리드 */}
      <div className="mt-3 grid flex-1 grid-cols-2 gap-2">
        {Array.from({ length: meta.maxSlots }).map((_, idx) => {
          const merc = assignedMercs[idx];
          if (!merc) {
            return (
              <div
                key={`empty_${idx}`}
                className="flex min-h-[112px] flex-col items-center justify-center rounded-xl border-2 border-dashed border-[#a68658] bg-[#f3e4c3]/60 text-sm font-black text-[#8c6b3d]"
              >
                + {idx + 1}번
              </div>
            );
          }
          const tier = getFatigueTier(merc.fatigue);
          return (
            <button
              key={merc.id}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onRemoveMerc(merc.id);
              }}
              title="클릭하여 편성 해제"
              className="group flex flex-col items-start rounded-xl border-2 border-[#7a5a2e] bg-[#fff8ea] p-2 text-left transition hover:border-rose-600 hover:bg-rose-50"
            >
              <div className="flex w-full items-center gap-2">
                <CharacterAvatar merc={merc} size="md" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate text-sm font-black text-[#22140a]">{merc.name}</span>
                    {tier.id !== 'fresh' && (
                      <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-black ${tier.badgeClass}`}>
                        {tier.label}
                      </span>
                    )}
                  </div>
                  <div className="truncate text-xs font-bold text-stone-600">
                    {CLASSES[merc.classId].name} · Lv.{merc.level}
                  </div>
                </div>
              </div>
              <div className="mt-1.5 w-full">
                <ConditionBars merc={merc} />
              </div>
              <div className="mt-1.5 flex w-full items-center justify-between gap-1">
                <StanceBadge merc={merc} />
                <span className="text-[11px] font-black text-rose-700 opacity-0 transition group-hover:opacity-100">
                  해제 ×
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}

export function GrandAssaultView({ onBack }: GrandAssaultViewProps) {
  const activeRaid = useGameStore((s) => s.activeRaid);
  if (activeRaid && activeRaid.awaitingNext) {
    return <RaidBriefingView activeRaid={activeRaid} />;
  }
  return <RaidPlannerView onBack={onBack} />;
}

function RaidBriefingView({ activeRaid }: { activeRaid: ActiveRaidState }) {
  const { roster, advanceGrandAssault, abortGrandAssault } = useGameStore();
  const [confirmAbort, setConfirmAbort] = useState(false);

  const nextFrontId = activeRaid.queue[activeRaid.currentIndex + 1];
  const nextFrontMeta = nextFrontId ? STAGE_1_RAID_FRONTS[nextFrontId] : null;
  const outcomeMap = new Map<RaidFrontId, RaidFrontOutcome>(
    activeRaid.outcomes.map((o) => [o.frontId, o])
  );

  return (
    <div className="safe-shell h-[100dvh] w-full overflow-y-auto bg-[#efe2c6] text-[#23150b]">
      <div className="mx-auto flex w-full max-w-[1880px] flex-col gap-4 p-4 lg:p-6">
        {/* 상단 헤더 */}
        <header className="wood-frame flex flex-wrap items-center justify-between gap-3 rounded-2xl px-5 py-3 text-[#f3e6cc]">
          <div className="flex items-center gap-2.5">
            <Crown className="h-6 w-6 text-amber-300" />
            <h1 className="text-lg font-black lg:text-xl">
              👑 총력 출격 진행 중 — 산적왕의 요새 공략
            </h1>
          </div>
          <span className="ribbon-banner rounded-xl px-4 py-1.5 text-sm font-black">
            완료 {activeRaid.outcomes.length} / {activeRaid.queue.length} 전선
          </span>
        </header>

        {/* 본진 약화 보너스 강조 배너 */}
        {activeRaid.citadelDebuffPct > 0 && (
          <div className="flex items-center justify-center gap-2 rounded-2xl border-[3px] border-amber-600 bg-gradient-to-r from-amber-100 via-orange-100 to-amber-100 px-5 py-3 text-base font-black text-rose-800 shadow">
            <Flame className="h-6 w-6 text-orange-600" />
            <span>
              🔥 본진 산적왕 부대 전력 -{activeRaid.citadelDebuffPct}% 약화 적용 중!
            </span>
          </div>
        )}

        {/* 3개 전선 진행 카드 */}
        <main className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {FRONT_ORDER.map((frontId) => {
            const meta = STAGE_1_RAID_FRONTS[frontId];
            const outcome = outcomeMap.get(frontId);
            const isNext = nextFrontId === frontId;
            const isQueued = activeRaid.queue.includes(frontId);
            const assignedIds = activeRaid.assignments[frontId] ?? [];
            const assignedMercs = assignedIds
              .map((id) => roster.find((m) => m.id === id))
              .filter((m): m is Mercenary => Boolean(m));
            const survivorNames = outcome
              ? outcome.survivorIds
                  .map((id) => roster.find((m) => m.id === id)?.name)
                  .filter((n): n is string => Boolean(n))
              : [];

            return (
              <section
                key={frontId}
                className={`parchment-board relative flex flex-col rounded-2xl border-[3px] p-5 ${
                  isNext
                    ? 'border-amber-500 ring-4 ring-amber-400/70 shadow-[0_8px_24px_rgba(180,120,20,0.28)]'
                    : outcome?.victory
                    ? 'border-emerald-700'
                    : outcome
                    ? 'border-rose-700'
                    : 'border-[#9b7d51] opacity-85'
                }`}
              >
                <div className="flex items-start justify-between gap-2 border-b-2 border-[#c9ae7c] pb-2.5">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-black">{meta.name}</h2>
                      {isNext && (
                        <span className="rounded-full bg-amber-500 px-2.5 py-0.5 text-xs font-black text-[#22140a]">
                          다음 투입
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs font-bold text-stone-600">{meta.subtitle}</p>
                  </div>
                  {outcome ? (
                    <span
                      className={`rounded-lg px-2.5 py-1 text-xs font-black text-white ${
                        outcome.victory ? 'bg-emerald-700' : 'bg-rose-700'
                      }`}
                    >
                      {outcome.victory ? '승리' : '패배'}
                    </span>
                  ) : isQueued ? (
                    <span className="rounded-lg bg-amber-200 px-2.5 py-1 text-xs font-black text-[#3a2513]">
                      대기 중
                    </span>
                  ) : (
                    <span className="rounded-lg bg-stone-300 px-2.5 py-1 text-xs font-black text-stone-700">
                      미편성
                    </span>
                  )}
                </div>

                {outcome ? (
                  <div className="relative mt-3 flex-1 space-y-2 text-sm">
                    <div className="pointer-events-none absolute -top-2 right-1 opacity-85">
                      <WaxSealStamp
                        stampId={outcome.victory ? 'approve' : 'reject'}
                        size={86}
                      />
                    </div>
                    <div className="font-bold text-[#3a2513]">
                      적 처치:{' '}
                      <span className="font-mono font-black">
                        {outcome.enemiesKilled} / {outcome.enemiesTotal}
                      </span>
                    </div>
                    {outcome.mvpName && (
                      <div className="font-bold text-amber-900">
                        MVP: <span className="font-black">{outcome.mvpName}</span>
                      </div>
                    )}
                    <div className="font-bold text-emerald-900">
                      생존: {survivorNames.length > 0 ? survivorNames.join(', ') : '없음'}
                    </div>
                    {outcome.casualties.length > 0 && (
                      <div className="rounded-xl border border-rose-400 bg-rose-50 p-2.5 text-xs">
                        <div className="font-black text-rose-800">
                          이탈자 ({outcome.casualties.length}명)
                        </div>
                        <ul className="mt-1 space-y-0.5 font-bold text-rose-900">
                          {outcome.casualties.map((c) => (
                            <li key={c.merc.id}>
                              {c.merc.name} — {c.fate === 'dead' ? '전사' : '은퇴'} ({c.cause})
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                ) : isQueued ? (
                  <div className="mt-3 flex-1">
                    <div className="mb-2 text-xs font-black text-[#3a2513]">
                      배정 용병 ({assignedMercs.length}명)
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {assignedMercs.map((m) => (
                        <div
                          key={m.id}
                          className="flex items-center gap-1.5 rounded-xl border border-[#8c6b3d] bg-[#fbf1da] px-2 py-1"
                        >
                          <CharacterAvatar merc={m} size="sm" />
                          <span className="text-xs font-black">{m.name}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="mt-3 flex flex-1 items-center justify-center rounded-xl border-2 border-dashed border-[#c9ae7c] p-4 text-xs font-bold text-stone-600">
                    이 전선은 편성하지 않았습니다.
                  </div>
                )}
              </section>
            );
          })}
        </main>

        {/* 하단 액션 바 */}
        <footer className="wood-frame flex flex-wrap items-center justify-between gap-3 rounded-2xl px-5 py-3.5 text-[#f3e6cc]">
          <button
            type="button"
            onClick={() => {
              if (!confirmAbort) {
                setConfirmAbort(true);
                return;
              }
              setConfirmAbort(false);
              abortGrandAssault();
            }}
            className={`min-h-[48px] rounded-xl border-2 px-4 text-sm font-black transition ${
              confirmAbort
                ? 'border-rose-300 bg-rose-700 text-white'
                : 'border-stone-500 bg-stone-700 text-stone-100 hover:bg-stone-600'
            }`}
          >
            {confirmAbort ? '정말 철수할까요? (다시 클릭)' : '작전 철수 (남은 전선 취소)'}
          </button>

          {nextFrontMeta && (
            <button
              type="button"
              onClick={() => {
                setConfirmAbort(false);
                advanceGrandAssault();
              }}
              className="flex min-h-[52px] items-center gap-2 rounded-2xl border-[3px] border-[#160d07] bg-gradient-to-b from-amber-300 via-amber-400 to-amber-600 px-7 text-base font-black text-[#22140a] shadow-[0_4px_0_#160d07] transition hover:brightness-110 active:translate-y-0.5"
            >
              <Swords className="h-5 w-5" />
              <span>⚔️ 다음 전선 투입: [{nextFrontMeta.name}] 출격!</span>
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}

function RaidPlannerView({ onBack }: GrandAssaultViewProps) {
  const {
    turn,
    roster,
    relationships,
    staffSlots,
    guildRooms,
    guests,
    upcomingEvents,
    launchGrandAssault,
    closeRaidSetup,
  } = useGameStore();
  const showExactWinRate = useDevModeStore((s) => s.showExactWinRate);

  const [assignments, setAssignments] = useState<Record<RaidFrontId, string[]>>({
    gate: [],
    citadel: [],
    flank: [],
  });
  const [activeFront, setActiveFront] = useState<RaidFrontId>('citadel');
  const [forcedConfirmed, setForcedConfirmed] = useState(false);
  const [dispatching, setDispatching] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const handleBack = () => {
    closeRaidSetup();
    onBack?.();
  };
  const contracts = useMemo(
    () => createStage1RaidContracts(turn, guests, 0),
    [turn, guests]
  );

  const allAssignedIds = useMemo(
    () => [...assignments.gate, ...assignments.citadel, ...assignments.flank],
    [assignments]
  );
  const assignedSet = useMemo(() => new Set(allAssignedIds), [allAssignedIds]);

  const effectiveStaffSlots = useMemo(
    () => effectiveStaffSlotsForParty(staffSlots, allAssignedIds),
    [staffSlots, allAssignedIds]
  );
  const staffBuffs = useMemo(
    () => computeStaffBuffs(effectiveStaffSlots, roster, guildRooms),
    [effectiveStaffSlots, roster, guildRooms]
  );
  const worldMods = useMemo(
    () => computeWorldEventModifiers(upcomingEvents),
    [upcomingEvents]
  );
  const intelLevel = useMemo(
    () => computeIntelLevel(effectiveStaffSlots, roster, guildRooms),
    [effectiveStaffSlots, roster, guildRooms]
  );

  const availableMercs = useMemo(
    () => roster.filter((m) => isMercAvailableForSortie(m)),
    [roster]
  );
  const waitingMercs = useMemo(
    () => availableMercs.filter((m) => !assignedSet.has(m.id)),
    [availableMercs, assignedSet]
  );
  const unavailableMercs = useMemo(
    () => roster.filter((m) => !isMercAvailableForSortie(m)),
    [roster]
  );

  const assignedAllMercs = useMemo(
    () =>
      allAssignedIds
        .map((id) => roster.find((m) => m.id === id))
        .filter((m): m is Mercenary => Boolean(m)),
    [allAssignedIds, roster]
  );
  const forcedMarchMercs = useMemo(
    () => hasForcedMarchMembers(assignedAllMercs),
    [assignedAllMercs]
  );

  const handleAssignMerc = (mercId: string) => {
    setNotice(null);
    const meta = STAGE_1_RAID_FRONTS[activeFront];
    if (assignments[activeFront].length >= meta.maxSlots) {
      const openFront = FRONT_ORDER.find(
        (id) => assignments[id].length < STAGE_1_RAID_FRONTS[id].maxSlots
      );
      setNotice(
        openFront
          ? `${meta.name} 슬롯이 가득 찼습니다. [${STAGE_1_RAID_FRONTS[openFront].name}]을 선택해 배치하세요.`
          : '모든 전선 슬롯이 가득 찼습니다.'
      );
      return;
    }
    setAssignments((prev) => ({
      ...prev,
      [activeFront]: [...prev[activeFront], mercId],
    }));
  };

  const handleRemoveMerc = (frontId: RaidFrontId, mercId: string) => {
    setNotice(null);
    setAssignments((prev) => ({
      ...prev,
      [frontId]: prev[frontId].filter((id) => id !== mercId),
    }));
  };

  const handleAutoAssign = () => {
    setNotice(null);
    const sorted = [...availableMercs].sort(
      (a, b) =>
        computeMercenaryPower(b, 'rampart', staffBuffs.weaponAtkBonusPct) -
        computeMercenaryPower(a, 'rampart', staffBuffs.weaponAtkBonusPct)
    );
    const next: Record<RaidFrontId, string[]> = { gate: [], citadel: [], flank: [] };
    const fillOrder: RaidFrontId[] = ['citadel', 'gate', 'flank'];

    for (const merc of sorted) {
      // 본진 우선(최소 2명) 후 균등 분배
      const target =
        next.citadel.length < Math.min(2, STAGE_1_RAID_FRONTS.citadel.maxSlots)
          ? 'citadel'
          : fillOrder
              .filter((id) => next[id].length < STAGE_1_RAID_FRONTS[id].maxSlots)
              .sort((a, b) => next[a].length - next[b].length)[0];
      if (!target) break;
      next[target].push(merc.id);
    }
    setAssignments(next);
    setForcedConfirmed(false);
    setNotice('출격 가능한 용병을 본진 우선 → 성문 → 측면 순으로 자동 배치했습니다.');
  };

  const canLaunch =
    assignments.citadel.length > 0 &&
    (forcedMarchMercs.length === 0 || forcedConfirmed) &&
    !dispatching;

  const handleLaunch = () => {
    if (!canLaunch) return;
    setDispatching(true);
    window.setTimeout(() => {
      const res = launchGrandAssault(assignments, forcedConfirmed);
      setDispatching(false);
      if (!res.ok && res.message) setNotice(res.message);
    }, 260);
  };

  return (
    <div className="safe-shell relative h-[100dvh] w-full overflow-y-auto bg-[#efe2c6] text-[#23150b]">
      {dispatching && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-amber-950/15">
          <WaxSealStamp stampId="dispatch" size={170} />
        </div>
      )}

      <div className="mx-auto flex w-full max-w-[1880px] flex-col gap-4 p-4 lg:p-5">
        {/* 상단 헤더 */}
        <header className="wood-frame flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3 text-[#f3e6cc]">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleBack}
              className="steel-btn flex min-h-[42px] items-center gap-1.5 rounded-xl px-3.5 text-sm font-black"
            >
              <ArrowLeft className="h-4 w-4" />
              길드로 돌아가기
            </button>
            <span className="rounded-lg border border-amber-700/60 bg-[#3a2513] px-3 py-1.5 font-mono text-sm font-black text-amber-200">
              스테이지 {STAGE_1.number} · {turn}/{STAGE_1.endTurn}턴
            </span>
          </div>

          <div className="ribbon-banner rounded-xl px-6 py-1.5 text-center">
            <div className="flex items-center justify-center gap-2 text-base font-black text-[#22140a] lg:text-lg">
              <Crown className="h-5 w-5 text-amber-700" />
              총력 출격 · 산적왕 크라그의 요새
            </div>
            <div className="text-xs font-bold tracking-wider text-[#5c3d1e]">
              GRAND ASSAULT — 3개 전선 동시 작전 명령서
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleAutoAssign}
              className="flex min-h-[42px] items-center gap-1.5 rounded-xl border-2 border-[#160d07] bg-gradient-to-b from-amber-300 to-amber-500 px-3.5 text-sm font-black text-[#22140a] shadow-[0_3px_0_#160d07] hover:brightness-110"
            >
              <Zap className="h-4 w-4" />
              자동 균등 편성
            </button>
            <span className="rounded-xl border border-amber-700/60 bg-[#3a2513] px-3 py-1.5 text-sm font-black text-amber-100">
              총 편성 {allAssignedIds.length} / 출격 가능 {availableMercs.length}명
            </span>
          </div>
        </header>

        {notice && (
          <div className="flex items-center gap-2 rounded-xl border-2 border-amber-600 bg-amber-100 px-4 py-2 text-sm font-bold text-[#3a2513]">
            <Sparkles className="h-4 w-4 shrink-0 text-amber-700" />
            <span>{notice}</span>
          </div>
        )}

        {/* 중앙 3개 전선 카드 */}
        <main className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {FRONT_ORDER.map((frontId) => {
            const assignedMercs = assignments[frontId]
              .map((id) => roster.find((m) => m.id === id))
              .filter((m): m is Mercenary => Boolean(m));
            return (
              <RaidFrontCard
                key={frontId}
                frontId={frontId}
                contract={contracts[frontId]}
                assignedMercs={assignedMercs}
                relationships={relationships}
                staffBuffs={staffBuffs}
                intelLevel={intelLevel}
                extraEnemyMult={worldMods.enemyPowerMult}
                isActive={activeFront === frontId}
                showExactWinRate={showExactWinRate}
                onSelect={() => setActiveFront(frontId)}
                onRemoveMerc={(mercId) => handleRemoveMerc(frontId, mercId)}
              />
            );
          })}
        </main>

        {/* 하단 대기 로스터 & 최종 총력 출격 결재 바 */}
        <footer className="parchment-board flex flex-col gap-3 rounded-2xl border-[3px] border-[#8c6b3d] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-black text-[#22140a]">
              <Shield className="h-4 w-4 text-amber-800" />
              <span>
                대기 로스터 — 클릭 시 현재 선택 전선(
                <span className="text-amber-800">{STAGE_1_RAID_FRONTS[activeFront].name}</span>
                )에 배정
              </span>
            </div>
            <span className="text-xs font-bold text-stone-600">
              미배정 {waitingMercs.length}명 · 출격 불가 {unavailableMercs.length}명
            </span>
          </div>

          <div className="flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
            {/* 대기/불가 용병 목록 */}
            <div className="flex min-w-0 flex-1 flex-wrap gap-2 overflow-x-auto pb-1">
              {waitingMercs.map((m) => {
                const tier = getFatigueTier(m.fatigue);
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => handleAssignMerc(m.id)}
                    className="flex min-w-[168px] items-center gap-2 rounded-xl border-2 border-[#7a5a2e] bg-[#fff8ea] px-2.5 py-2 text-left transition hover:border-amber-500 hover:bg-amber-50"
                  >
                    <CharacterAvatar merc={m} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1">
                        <span className="truncate text-sm font-black">{m.name}</span>
                        {tier.id !== 'fresh' && (
                          <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-black ${tier.badgeClass}`}>
                            {tier.label}
                          </span>
                        )}
                      </div>
                      <div className="truncate text-xs font-bold text-stone-600">
                        {CLASSES[m.classId].name} · 피로 {m.fatigue}
                      </div>
                    </div>
                  </button>
                );
              })}

              {unavailableMercs.map((m) => {
                const reasonLabel = m.unavailableReason
                  ? MERC_UNAVAILABLE_LABELS[m.unavailableReason].label
                  : '출격 중';
                const reasonClass = m.unavailableReason
                  ? MERC_UNAVAILABLE_LABELS[m.unavailableReason].badgeClass
                  : 'bg-stone-600 text-white';
                return (
                  <div
                    key={m.id}
                    className="flex min-w-[168px] cursor-not-allowed items-center gap-2 rounded-xl border border-stone-400 bg-stone-200/80 px-2.5 py-2 opacity-70"
                  >
                    <CharacterAvatar merc={m} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-black text-stone-700">{m.name}</div>
                      <span className={`mt-0.5 inline-block rounded px-1.5 py-0.5 text-[10px] font-black ${reasonClass}`}>
                        {reasonLabel}
                      </span>
                    </div>
                  </div>
                );
              })}

              {waitingMercs.length === 0 && unavailableMercs.length === 0 && (
                <div className="flex items-center gap-1.5 text-sm font-bold text-emerald-800">
                  <CheckCircle2 className="h-4 w-4" />
                  모든 출격 가능 용병이 배치되었습니다.
                </div>
              )}
            </div>

            {/* 우측 강행 출격 경고 + 최종 결재 버튼 */}
            <div className="flex shrink-0 flex-col items-end gap-2">
              {forcedMarchMercs.length > 0 && (
                <label className="flex cursor-pointer items-center gap-2 rounded-xl border-2 border-rose-600 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-900">
                  <input
                    type="checkbox"
                    checked={forcedConfirmed}
                    onChange={(e) => setForcedConfirmed(e.target.checked)}
                    className="h-4 w-4 accent-rose-700"
                  />
                  <AlertTriangle className="h-4 w-4 shrink-0 text-rose-700" />
                  <span>
                    강행 출격 경고 ({forcedMarchMercs.map((m) => m.name).join(', ')} 피로 90+) 승인
                  </span>
                </label>
              )}

              {assignments.citadel.length === 0 && (
                <div className="text-xs font-black text-rose-700">
                  요새 본진에 1명 이상 편성하세요
                </div>
              )}

              <button
                type="button"
                disabled={!canLaunch}
                onClick={handleLaunch}
                className={`flex min-h-[54px] items-center gap-2 rounded-2xl border-[3px] border-[#160d07] px-7 text-base font-black shadow-[0_4px_0_#160d07] transition ${
                  canLaunch
                    ? 'bg-gradient-to-b from-amber-300 via-amber-400 to-amber-600 text-[#22140a] hover:brightness-110 active:translate-y-0.5'
                    : 'cursor-not-allowed bg-stone-300 text-stone-500 shadow-none'
                }`}
              >
                <Crown className="h-5 w-5" />
                <span>👑 총력 출격 도장 찍기!</span>
              </button>
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
}
