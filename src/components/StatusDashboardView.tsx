import {
  AlertTriangle,
  Beer,
  CloudLightning,
  Coins,
  Flag,
  Flame,
  Hammer,
  ScrollText,
  Send,
  Sparkles,
  Swords,
} from 'lucide-react';
import { isStageBossUnlocked } from '../rules/raid';
import { STAGE_1, nextPayday, totalWages } from '../rules/stage';
import { WORLD_EVENT_EFFECT_LABELS, computeWorldEventModifiers } from '../rules/worldEvents';
import { useGameStore } from '../store/useGameStore';
import type { Expedition, Mercenary } from '../types/game';
import { getMapMarkerUrl, getSealUrl } from '../utils/assetUrls';
import { CharacterAvatar } from './CharacterAvatar';
import { PetitionDesk } from './PetitionDesk';

const EVENT_ICON_MAP = {
  plague: 'map_event_plague',
  war: 'map_event_war',
  blizzard: 'map_event_blizzard',
  festival: 'map_event_festival',
  monster: 'map_pin_boss',
} as const;

/**
 * 시안(착수한 의뢰 콤팩트.png) 기반 메인 탭 1 [현황] 3단 대시보드:
 * - 좌측(25%): 길드 일지 (턴별 로그 피드)
 * - 중앙(50%): 착수한 의뢰 (이번 턴에 처리한 의뢰와 결과)
 * - 우측(25%): 대륙 사건 예고 (날씨·징조 배너 + 사건 카드 리스트)
 * - 스태프 5인 패널 제외 (길드 본부 탭에서만 관리)
 */
export function StatusDashboardView() {
  const {
    expeditions,
    roster,
    eventFeed,
    upcomingEvents,
    gold,
    contracts,
    selectContract,
    setActiveTab,
    turn,
    bossClues,
    openRaidSetup,
    unpaidStreak,
  } = useGameStore();

  const activeInvasion = contracts.find((c) => c.kind === 'invasion');

  const wages = totalWages(roster);
  const payTurn = nextPayday(turn);
  const short = gold < wages;
  const raidUnlocked = isStageBossUnlocked(turn, bossClues);
  const worldMods = computeWorldEventModifiers(upcomingEvents);
  const bossText = raidUnlocked
    ? `요새 위치 포착! 지금 3전선 총력 출격을 개시할 수 있습니다 (${STAGE_1.endTurn}턴까지)`
    : `추적도 ${bossClues}% · 의뢰·첩보실·밀고서로 100% 달성 시 조기 해금 (${STAGE_1.boss.from}턴 자동 해금)`;

  const getLogIcon = (text: string, tone: string) => {
    if (tone === 'arrival' || text.includes('ARRIVED') || text.includes('도착')) {
      return <Flag className="h-4 w-4 shrink-0 text-amber-600" />;
    }
    if (text.includes('매복') || text.includes('습격') || text.includes('돌발')) {
      return <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />;
    }
    if (text.includes('치료') || text.includes('의무실')) {
      return <Sparkles className="h-4 w-4 shrink-0 text-emerald-600" />;
    }
    if (text.includes('대장간') || text.includes('유품') || text.includes('증축')) {
      return <Hammer className="h-4 w-4 shrink-0 text-stone-700" />;
    }
    if (text.includes('주점') || text.includes('에일') || text.includes('라운지')) {
      return <Beer className="h-4 w-4 shrink-0 text-amber-700" />;
    }
    if (text.includes('G') || text.includes('골드') || text.includes('보상')) {
      return <Coins className="h-4 w-4 shrink-0 text-amber-600" />;
    }
    return <Swords className="h-4 w-4 shrink-0 text-stone-700" />;
  };

  const renderExpeditionRow = (exp: Expedition) => {
    const party = exp.partyIds
      .map((id) => roster.find((m) => m.id === id))
      .filter((m): m is Mercenary => Boolean(m));
    return (
      <div key={exp.id} className="parchment-card flex items-center gap-3 rounded-xl px-3 py-2.5">
        <img
          src={getSealUrl(exp.sealKind ?? 'contested')}
          alt=""
          className="h-12 w-12 shrink-0 object-contain drop-shadow"
        />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-black text-[#22140a]">{exp.contract.title}</div>
          <div className="mt-1 flex items-center -space-x-1.5">
            {party.map((m) => (
              <CharacterAvatar merc={m} key={m.id} size="xs" shape="circle" />
            ))}
          </div>
        </div>
        <div className="shrink-0 text-right text-xs font-black">
          <div className={exp.victory ? 'text-emerald-800' : 'text-rose-800'}>
            {exp.victory ? '완료' : '실패'}
          </div>
          <div className="text-stone-600">다음 턴 출격 가능</div>
        </div>
      </div>
    );
  };

  return (
    <div className="mx-auto flex w-full max-w-[1880px] flex-col gap-3">
      {/* 스테이지 목표와 급여 */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <div className="parchment-card flex items-center justify-between gap-3 rounded-2xl px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-3">
            <Flag className="h-6 w-6 shrink-0 text-rose-700" />
            <div className="min-w-0">
              <div className="text-base font-black">
                목표: {STAGE_1.endTurn}턴 안에 {STAGE_1.boss.name} 처치
              </div>
              <div className="text-sm font-bold text-stone-700">{bossText}</div>
            </div>
          </div>
          {raidUnlocked && (
            <button
              type="button"
              onClick={() => openRaidSetup()}
              className="shrink-0 whitespace-nowrap rounded-xl border-2 border-amber-200 bg-gradient-to-r from-rose-700 to-amber-600 px-3 py-1.5 text-xs font-black text-amber-50 shadow hover:brightness-110"
            >
              👑 총력 출격 편성
            </button>
          )}
        </div>
        <div
          className={`parchment-card flex items-center gap-3 rounded-2xl px-4 py-2.5 ${
            short ? 'ring-2 ring-rose-600' : ''
          }`}
        >
          <Coins className="h-6 w-6 shrink-0 text-amber-700" />
          <div>
            <div className="text-base font-black">
              급여 {wages}G · {payTurn === turn ? '이번 턴을 끝내면 지급' : `${payTurn - turn}턴 뒤 지급`}
            </div>
            <div className={`text-sm font-bold ${short ? 'text-rose-700' : 'text-stone-700'}`}>
              {short
                ? unpaidStreak > 0
                  ? `${wages - gold}G가 모자랍니다. 이번에도 밀리면 파산합니다.`
                  : `${wages - gold}G가 모자랍니다. 밀리면 용병 한 명이 은퇴합니다.`
                : `지급 뒤 ${gold - wages}G가 남습니다.`}
            </div>
          </div>
        </div>
      </div>

      {/* 적 침공 긴급 경보 배너 */}
      {activeInvasion && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-[2.5px] border-amber-200 bg-gradient-to-r from-rose-900 via-red-700 to-rose-900 px-4 py-3 text-amber-100 shadow-lg">
          <div className="min-w-0">
            <div className="text-base font-black">
              🚨 적 침공 경보: {activeInvasion.title}
            </div>
            <div className="text-sm font-bold text-rose-100">
              기한 내 미저지 시 피해: {activeInvasion.invasionPenalty?.summary ?? '길드 피해'}
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              selectContract(activeInvasion.id);
              setActiveTab('contracts');
            }}
            className="shrink-0 whitespace-nowrap rounded-xl border-2 border-[#160d07] bg-gradient-to-b from-[#f7ebd0] to-[#e4cb99] px-4 py-2 text-xs font-black text-[#23150b] shadow transition hover:brightness-105"
          >
            침공 저지 출격 →
          </button>
        </div>
      )}

      {/* 확정 3단 대시보드 (좌 25% / 중 50% / 우 25%) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* 좌측 25% (3컬럼): 길드 일지 */}
        <aside className="wood-frame flex flex-col rounded-2xl p-2.5 lg:col-span-3">
          <div className="mb-2 flex items-center justify-center gap-1.5 rounded-lg bg-[#2a1c12]/80 py-1.5 text-base font-black tracking-wider text-amber-200">
            <ScrollText className="h-4 w-4 text-amber-400" />
            길드 일지
          </div>
          <div className="parchment-board flex h-[calc(100dvh-230px)] min-h-[460px] flex-col rounded-xl p-3">
            <div className="flex-1 space-y-2 overflow-y-auto pr-1">
              {eventFeed.map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-start gap-2 rounded-lg border border-[#c9ab7a] bg-[#f8edd7] px-2.5 py-2 text-sm text-[#2a1c11]"
                >
                  <div className="mt-0.5">{getLogIcon(entry.text, entry.tone)}</div>
                  <div className="min-w-0 flex-1 leading-snug">
                    <span className="mr-1 rounded bg-[#2a1c12] px-1.5 py-0.5 font-mono text-xs font-black text-amber-200">
                      {entry.turn}T
                    </span>
                    <span className="font-bold">{entry.text}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </aside>

        {/* 중앙 50% (6컬럼): 오늘의 길드 결재함 + 이번 턴에 처리한 의뢰 */}
        <section className="wood-frame flex flex-col rounded-2xl p-2.5 lg:col-span-6">
          <div className="mb-2 flex items-center justify-center gap-2 rounded-lg bg-[#2a1c12]/80 py-1.5 text-base font-black tracking-wider text-amber-200">
            <ScrollText className="h-4 w-4 text-amber-400" />
            결재함 · 이번 턴 의뢰 ({expeditions.length})
          </div>

          <div className="parchment-board flex h-[calc(100dvh-230px)] min-h-[460px] flex-col gap-3 overflow-y-auto rounded-xl p-3">
            <PetitionDesk />

            <div className="border-t border-[#c9ab7a] pt-3">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-black text-[#3a2513]">
                <Swords className="h-3.5 w-3.5 text-amber-800" />
                이번 턴에 처리한 의뢰 ({expeditions.length})
              </div>
              {expeditions.length === 0 ? (
                <div className="parchment-card flex flex-col items-center justify-center gap-2.5 rounded-xl px-4 py-6 text-center">
                  <img
                    src={getMapMarkerUrl('map_token_wagon')}
                    alt="원정 마차"
                    className="h-14 w-14 object-contain opacity-65"
                  />
                  <div>
                    <div className="text-sm font-black text-[#3a2513]">
                      이번 턴에는 아직 출격하지 않았습니다.
                    </div>
                    <p className="mt-1 text-xs font-bold text-stone-600">
                      의뢰를 고르고 도장을 찍으면 바로 출격합니다. 한 턴에 여러 의뢰를 맡을 수 있습니다.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('contracts')}
                    className="brass-btn flex min-h-[40px] items-center gap-1.5 rounded-xl px-4 text-xs font-black"
                  >
                    <Send className="h-4 w-4" /> 의뢰 게시판으로 이동
                  </button>
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  {expeditions.map(renderExpeditionRow)}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* 우측 25% (3컬럼): 대륙 사건 예고 */}
        <aside className="wood-frame flex flex-col rounded-2xl p-2.5 lg:col-span-3">
          <div className="mb-2 flex items-center justify-center gap-1.5 rounded-lg bg-[#2a1c12]/80 py-1.5 text-base font-black text-amber-200">
            <Flame className="h-4 w-4 text-orange-400" />
            대륙 사건 예고
          </div>

          <div className="parchment-board flex h-[calc(100dvh-230px)] min-h-[460px] flex-col gap-2.5 rounded-xl p-3">
            {/* 상단 날씨·징조 배너 */}
            <div className="relative flex shrink-0 flex-col gap-2 overflow-hidden rounded-xl border-2 border-[#160d07] bg-gradient-to-b from-[#334c66] via-[#4a657d] to-[#2b3f52] px-4 py-3 text-amber-100 shadow-inner">
              <div className="flex items-center gap-2.5">
                <CloudLightning className="h-8 w-8 shrink-0 text-amber-300 drop-shadow" />
                <div>
                  <div className="text-sm font-black text-amber-200">대륙 기상 · 징조</div>
                  <div className="text-xs text-sky-100">
                    진행 중 {upcomingEvents.filter((e) => e.status === 'active').length}건 · 예고{' '}
                    {upcomingEvents.filter((e) => e.status === 'upcoming').length}건
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {worldMods.activeLabels.length > 0 ? (
                  worldMods.activeLabels.map((label) => (
                    <span
                      key={label}
                      className="rounded-md border border-amber-300/60 bg-amber-100/95 px-2 py-0.5 text-xs font-black text-[#2a1a0c]"
                    >
                      {label}
                    </span>
                  ))
                ) : (
                  <span className="rounded-md bg-sky-100/20 px-2 py-0.5 text-xs font-bold text-sky-100">
                    현재 특이 기상 없음
                  </span>
                )}
              </div>
            </div>

            {/* 사건 카드 리스트 */}
            <div className="flex-1 space-y-2 overflow-y-auto pr-0.5">
              {upcomingEvents.map((ev) => {
                const isActive = ev.status === 'active';
                const effectText = WORLD_EVENT_EFFECT_LABELS[ev.tag];
                return (
                  <div
                    key={ev.id}
                    title={ev.description}
                    className={`parchment-card flex items-start gap-2.5 rounded-xl px-2.5 py-2 ${
                      isActive ? 'ring-2 ring-amber-500/80' : ''
                    }`}
                  >
                    <img
                      src={getMapMarkerUrl(EVENT_ICON_MAP[ev.iconKind])}
                      alt={ev.tag}
                      className="h-10 w-10 shrink-0 object-contain"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-black text-[#22140a]">
                        [{ev.tag}] {ev.title}
                      </div>
                      <div
                        className={`mt-0.5 text-xs font-bold leading-snug ${
                          isActive ? 'text-amber-900' : 'text-stone-700'
                        }`}
                      >
                        {isActive ? `적용 중: ${effectText}` : effectText}
                      </div>
                      <span
                        className={`mt-1 inline-block rounded px-1.5 py-0.5 text-xs font-black text-white ${
                          isActive
                            ? ev.tag === '한파'
                              ? 'bg-sky-600'
                              : 'bg-amber-600'
                            : ev.tag === '기근' || ev.tag === '전쟁'
                            ? 'bg-rose-700'
                            : 'bg-emerald-700'
                        }`}
                      >
                        {isActive ? `${ev.turnsLeft}턴 지속` : `${ev.turnsLeft}턴 후 발생`}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
