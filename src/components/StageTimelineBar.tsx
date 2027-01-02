import { Coins, Crown, Search, Swords } from 'lucide-react';
import { computeIntelLevel } from '../rules/intel';
import {
  CLUE_MILESTONES,
  INTEL_ROOM_CLUE_PER_LEVEL,
  SCOUT_STAFF_CLUE_BONUS,
  isMidBossUnlocked,
  isStageBossUnlocked,
} from '../rules/raid';
import { STAGE_1, nextPayday, totalWages } from '../rules/stage';
import { WORLD_EVENT_EFFECT_LABELS } from '../rules/worldEvents';
import { useGameStore } from '../store/useGameStore';

/**
 * 전 탭 공통 상시 스테이지 타임라인 바 (원목/양피지 톤).
 * - 턴 & 마감 위기감
 * - 급여일 카운트다운
 * - 산적왕 추적도 게이지 (40% 중간보스 / 100% 산적왕 요새)
 * - 해금 시 [총력 출격 개시!] 버튼 / 미해금 시 다음 목표 칩
 */
export function StageTimelineBar() {
  const {
    turn,
    gold,
    roster,
    bossClues,
    midBossDone,
    pendingRewards,
    upcomingEvents,
    staffSlots,
    guildRooms,
    contracts,
    selectContract,
    openRaidSetup,
    setActiveTab,
  } = useGameStore();

  const activeInvasion = contracts.find((c) => c.kind === 'invasion');

  const intelLevel = computeIntelLevel(staffSlots, roster, guildRooms);
  const activeEvents = upcomingEvents.filter((e) => e.status === 'active');

  const daysLeft = Math.max(0, STAGE_1.endTurn - turn);
  const payTurn = nextPayday(turn);
  const payDaysLeft = Math.max(0, payTurn - turn);
  const wages = totalWages(roster);
  const goldShort = gold < wages;

  const midUnlocked = isMidBossUnlocked(turn, bossClues);
  const stageBossUnlocked = isStageBossUnlocked(turn, bossClues);
  const clampedClues = Math.max(0, Math.min(100, bossClues));
  const hasPendingRewards = pendingRewards.length > 0;

  const clueTooltip = `의뢰 승리·중간보스 처치·첩보실(+${INTEL_ROOM_CLUE_PER_LEVEL}%/Lv)·정찰 스태프(+${SCOUT_STAFF_CLUE_BONUS}%)·밀고서로 단서를 모아 ${STAGE_1.boss.from}턴 전에 산적왕 요새를 조기 해금할 수 있습니다.`;

  const deadlineBadgeClass =
    daysLeft <= 7
      ? 'animate-pulse border-rose-300 bg-rose-700 text-white'
      : daysLeft <= 15
      ? 'border-amber-300 bg-amber-600 text-[#1c1108]'
      : 'border-[#6b4d2a] bg-[#3a2616] text-amber-100';

  return (
    <div className="z-10 flex w-full shrink-0 flex-wrap items-center justify-between gap-2 border-b-[2.5px] border-[#160d07] bg-gradient-to-r from-[#4b321d] via-[#5e3f25] to-[#4b321d] px-4 py-1.5 text-xs text-[#f6e8c9] shadow-md xl:flex-nowrap">
      {/* 좌측: 턴 마감 & 급여일 */}
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <div className="flex items-center gap-1.5 rounded-lg border border-[#160d07] bg-[#f4e5c4] px-2.5 py-1 font-black text-[#23150b]">
          <span className="font-mono text-xs xl:text-sm">
            턴 {turn}/{STAGE_1.endTurn}
          </span>
          <span
            className={`rounded border px-1.5 py-0.5 font-mono text-[11px] font-black leading-none ${deadlineBadgeClass}`}
          >
            마감 D-{daysLeft}
          </span>
        </div>

        <div
          className={`flex items-center gap-1.5 rounded-lg border-2 px-2.5 py-1 font-black ${
            goldShort
              ? 'border-rose-400 bg-rose-900/80 text-rose-100'
              : 'border-[#160d07] bg-[#2a1c12]/90 text-amber-200'
          }`}
        >
          <Coins className={`h-3.5 w-3.5 shrink-0 ${goldShort ? 'text-rose-300' : 'text-amber-400'}`} />
          <span className="whitespace-nowrap font-mono">
            급여 {payDaysLeft === 0 ? 'D-Day' : `D-${payDaysLeft}`} ({wages}G)
          </span>
          {goldShort && (
            <span className="rounded bg-rose-600 px-1 py-0.5 text-[10px] font-black leading-none text-white">
              부족!
            </span>
          )}
        </div>

        <span
          title="Lv.0 미해독 / Lv.1 숨은 적 규모 추정 / Lv.2+ ? 숨은 적 정체 완전 해독"
          className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-[#160d07] bg-[#f4e5c4] px-2 py-1 text-xs font-black text-[#23150b]"
        >
          🔍 첩보 Lv.{intelLevel}
        </span>

        {activeInvasion && (
          <button
            type="button"
            title={`${activeInvasion.title} — 미저지 시: ${activeInvasion.invasionPenalty?.summary ?? '길드 피해'}`}
            onClick={() => {
              selectContract(activeInvasion.id);
              setActiveTab('contracts');
            }}
            className="animate-pulse shrink-0 whitespace-nowrap rounded-lg border-2 border-amber-200 bg-gradient-to-r from-rose-900 via-red-700 to-rose-900 px-2.5 py-1 text-xs font-black text-amber-100 shadow-[0_0_10px_rgba(244,63,94,0.65)] transition hover:brightness-110"
          >
            🚨 침공{' '}
            {activeInvasion.expiresTurn !== undefined && activeInvasion.expiresTurn <= turn
              ? 'D-Day!'
              : `D-${Math.max(1, (activeInvasion.expiresTurn ?? turn) - turn)}`}
          </button>
        )}

        {activeEvents.map((ev) => (
          <span
            key={ev.id}
            title={WORLD_EVENT_EFFECT_LABELS[ev.tag]}
            className={`shrink-0 whitespace-nowrap rounded-lg border px-2 py-1 text-xs font-black text-white ${
              ev.tag === '한파'
                ? 'border-sky-300 bg-sky-700'
                : ev.tag === '기근' || ev.tag === '전쟁'
                ? 'border-rose-300 bg-rose-700'
                : ev.tag === '축제'
                ? 'border-emerald-300 bg-emerald-700'
                : 'border-amber-300 bg-amber-700'
            }`}
          >
            {ev.tag}
          </span>
        ))}
      </div>

      {/* 중앙: 산적왕 추적도 게이지 */}
      <div
        className="flex min-w-0 flex-1 items-center justify-start gap-2.5 xl:justify-center"
        title={clueTooltip}
      >
        <div className="flex shrink-0 items-center gap-1 font-black text-amber-200">
          <Search className="h-3.5 w-3.5 text-amber-400" />
          <span className="whitespace-nowrap">산적왕 추적</span>
        </div>

        <div className="relative h-3.5 w-44 shrink-0 rounded-full border-2 border-[#160d07] bg-[#2b1c11] shadow-inner xl:w-64">
          {/* 게이지 채움 */}
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              stageBossUnlocked
                ? 'bg-gradient-to-r from-amber-400 via-orange-500 to-rose-500'
                : 'bg-gradient-to-r from-amber-600 to-amber-300'
            }`}
            style={{ width: `${stageBossUnlocked ? 100 : clampedClues}%` }}
          />

          {/* 40% 중간보스 마커 */}
          <span
            title={
              midBossDone
                ? '중간보스 스크릭 처치 완료'
                : midUnlocked
                ? '중간보스 스크릭 해금됨'
                : `단서 ${CLUE_MILESTONES.midBoss}% 도달 시 중간보스 해금`
            }
            className={`absolute -top-2 flex h-6 w-6 -translate-x-1/2 items-center justify-center rounded-full border-2 text-[11px] leading-none shadow ${
              midBossDone
                ? 'border-emerald-200 bg-emerald-700 text-white'
                : midUnlocked
                ? 'border-amber-200 bg-amber-500 text-[#1c1108]'
                : 'border-[#6b4d2a] bg-[#3a2616] text-stone-300'
            }`}
            style={{ left: `${CLUE_MILESTONES.midBoss}%` }}
          >
            <Swords className="h-3 w-3" />
          </span>

          {/* 100% 산적왕 요새 마커 */}
          <span
            title={
              stageBossUnlocked
                ? '산적왕 요새 위치 포착! 총력 출격 가능'
                : `단서 ${CLUE_MILESTONES.stageBoss}% 또는 ${STAGE_1.boss.from}턴 도달 시 해금`
            }
            className={`absolute -top-2 right-0 flex h-6 w-6 translate-x-1/3 items-center justify-center rounded-full border-2 text-[11px] leading-none shadow ${
              stageBossUnlocked
                ? 'animate-pulse border-amber-200 bg-rose-600 text-amber-200'
                : 'border-[#6b4d2a] bg-[#3a2616] text-stone-300'
            }`}
          >
            <Crown className="h-3 w-3" />
          </span>
        </div>

        <span
          className={`shrink-0 whitespace-nowrap font-mono text-xs font-black xl:text-sm ${
            stageBossUnlocked ? 'text-amber-300' : 'text-[#f6e8c9]'
          }`}
        >
          {stageBossUnlocked ? '요새 위치 포착!' : `추적도 ${bossClues}%`}
        </span>
      </div>

      {/* 우측: 행동 버튼 / 다음 목표 칩 */}
      <div className="flex shrink-0 items-center">
        {stageBossUnlocked ? (
          <button
            type="button"
            disabled={hasPendingRewards}
            onClick={() => openRaidSetup()}
            title={hasPendingRewards ? '보상을 먼저 고르세요' : '3개 전선 총력 출격 편성을 엽니다'}
            className="animate-pulse whitespace-nowrap rounded-lg border-2 border-amber-200 bg-gradient-to-r from-rose-700 via-red-600 to-amber-600 px-3 py-1 text-xs font-black text-amber-50 shadow-[0_0_12px_rgba(251,191,36,0.65)] transition hover:brightness-110 disabled:animate-none disabled:cursor-not-allowed disabled:opacity-50 xl:text-sm"
          >
            👑 총력 출격 개시!
          </button>
        ) : !midBossDone && midUnlocked ? (
          <button
            type="button"
            onClick={() => setActiveTab('contracts')}
            className="whitespace-nowrap rounded-lg border-2 border-amber-300 bg-gradient-to-b from-[#f7ebd0] to-[#e4cb99] px-2.5 py-1 text-xs font-black text-[#23150b] shadow transition hover:brightness-105"
          >
            ⚔️ 중간보스 [스크릭] 의뢰 게시판 등장!
          </button>
        ) : !midBossDone ? (
          <span className="whitespace-nowrap rounded-lg border border-[#8c6b3d] bg-[#f4e5c4]/95 px-2.5 py-1 text-xs font-black text-[#3a2513]">
            다음 목표: 단서 {CLUE_MILESTONES.midBoss}% (중간보스 스크릭 해금)
          </span>
        ) : (
          <span className="whitespace-nowrap rounded-lg border border-[#8c6b3d] bg-[#f4e5c4]/95 px-2.5 py-1 text-xs font-black text-[#3a2513]">
            다음 목표: 단서 {CLUE_MILESTONES.stageBoss}% (산적왕 총력 출격 해금)
          </span>
        )}
      </div>
    </div>
  );
}
