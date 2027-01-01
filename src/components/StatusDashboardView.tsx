import { useEffect, useState } from 'react';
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
  ShieldAlert,
  Sparkles,
  Swords,
  X,
} from 'lucide-react';
import { useGameStore } from '../store/useGameStore';
import type { Expedition, ExpeditionMidEvent, Mercenary } from '../types/game';
import { getMapMarkerUrl, getSealUrl } from '../utils/assetUrls';
import { CharacterAvatar } from './CharacterAvatar';

interface ActiveMidEventModal {
  expeditionId: string;
  expeditionTitle: string;
  event: ExpeditionMidEvent;
}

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
 * - 중앙(50%): 착수한 의뢰 (콤팩트 1줄 마차 진행 트랙 + 중간 돌발 이벤트 핀 + 도착 배지)
 * - 우측(25%): 대륙 사건 예고 (날씨·징조 배너 + 사건 카드 리스트)
 * - 스태프 5인 패널 제외 (길드 본부 탭에서만 관리)
 */
export function StatusDashboardView() {
  const {
    expeditions,
    roster,
    eventFeed,
    upcomingEvents,
    lastSettled,
    gold,
    setActiveTab,
    setModal,
    resolveExpeditionMidEvent,
    dismissLastSettled,
  } = useGameStore();

  const [activeMidModal, setActiveMidModal] = useState<ActiveMidEventModal | null>(null);

  useEffect(() => {
    if (!activeMidModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveMidModal(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeMidModal]);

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

  const renderExpeditionRow = (exp: Expedition, index: number) => {
    const party = exp.partyIds
      .map((id) => roster.find((m) => m.id === id))
      .filter((m): m is Mercenary => Boolean(m));

    const total = Math.max(1, exp.totalPhaseTurns);
    const elapsed =
      exp.phase === 'arrived'
        ? total
        : Math.max(0, Math.min(total, total - exp.turnsRemaining));
    const progressPct =
      exp.phase === 'arrived'
        ? 92
        : exp.phase === 'returning'
        ? Math.max(8, Math.min(90, 92 - (elapsed / total) * 84))
        : Math.max(8, Math.min(90, 8 + (elapsed / total) * 82));

    const midEvents = exp.midEvents ?? [];
    const triggeredUnresolved = midEvents.find(
      (ev) => !ev.resolved && exp.phase === 'outbound' && elapsed >= ev.triggerTurn
    );
    const hasPendingEvent = midEvents.some((ev) => !ev.resolved && exp.phase === 'outbound');

    const statusBadge =
      exp.phase === 'arrived'
        ? { text: '도착!', cls: 'bg-amber-400 text-[#160d07] border-[#160d07]' }
        : triggeredUnresolved
        ? { text: '이벤트 발생!', cls: 'bg-rose-600 text-white border-[#160d07] animate-pulse' }
        : exp.phase === 'returning'
        ? { text: '복귀 중', cls: 'bg-sky-600 text-white border-[#160d07]' }
        : hasPendingEvent
        ? { text: '이벤트 대기', cls: 'bg-amber-100 text-amber-900 border-[#a98a5b]' }
        : { text: '진행 중', cls: 'bg-[#efe0bf] text-[#3a2513] border-[#a98a5b]' };

    const handleRowClick = () => {
      if (exp.phase === 'arrived') {
        setModal('arrival');
      } else if (triggeredUnresolved) {
        setActiveMidModal({
          expeditionId: exp.id,
          expeditionTitle: `${index + 1}호 원정대: ${exp.contract.title}`,
          event: triggeredUnresolved,
        });
      }
    };

    return (
      <div
        key={exp.id}
        onClick={handleRowClick}
        className={`parchment-card relative flex items-center gap-3 rounded-xl px-3 py-2.5 transition ${
          exp.phase === 'arrived' || triggeredUnresolved
            ? 'cursor-pointer ring-2 ring-amber-400/80 hover:brightness-105'
            : 'hover:brightness-[1.02]'
        }`}
      >
        {/* 1) 판정 밀랍 인장 */}
        <img
          src={getSealUrl(exp.sealKind ?? 'contested')}
          alt={exp.sealKind ?? 'seal'}
          className="h-12 w-12 shrink-0 object-contain drop-shadow"
        />

        {/* 2) 참여 용병 미니 초상화 (2~3인 + 초과 시 +N) */}
        <div className="flex shrink-0 items-center -space-x-2">
          {party.slice(0, 3).map((m) => (
            <CharacterAvatar
              merc={m}
              key={m.id}
              size="sm"
              shape="circle"
            />
          ))}
          {party.length > 3 && (
            <span className="z-10 flex h-8 w-8 items-center justify-center rounded-full border-2 border-[#160d07] bg-[#2a1c12] text-[10px] font-black text-amber-200">
              +{party.length - 3}
            </span>
          )}
        </div>

        {/* 3) 의뢰명 & 점선 마차 진행 트랙 */}
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <div className="truncate text-sm font-black text-[#22140a]">
              {index + 1}호 원정대: {exp.contract.title}
            </div>
            {exp.phase === 'arrived' && (
              <span className="shrink-0 rounded-md border border-[#160d07] bg-amber-300 px-1.5 py-0.5 text-[10px] font-black text-[#160d07] shadow-sm">
                ARRIVED!
              </span>
            )}
          </div>

          {/* 마차 도로 트랙 */}
          <div className="relative mt-3 h-7 w-full">
            {/* 점선 도로 라인 */}
            <div className="absolute inset-x-2 top-1/2 -translate-y-1/2 border-t-[3px] border-dashed border-[#8d6e47]" />

            {/* 출발점 도트 */}
            <span className="absolute left-1.5 top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full border border-[#160d07] bg-[#8d6e47]" />

            {/* 턴 노드 도트 */}
            {Array.from({ length: Math.max(0, total - 1) }).map((_, ti) => {
              const pct = 8 + ((ti + 1) / total) * 82;
              return (
                <span
                  key={ti}
                  style={{ left: `${pct}%` }}
                  className="absolute top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#9e7d54]"
                />
              );
            })}

            {/* 중간 돌발 이벤트 핀 (! 핀) */}
            {exp.phase === 'outbound' &&
              midEvents.map((ev) => {
                const evPct = 8 + (ev.triggerTurn / total) * 82;
                const isReached = elapsed >= ev.triggerTurn && !ev.resolved;
                const isAmbush = ev.type === 'ambush';
                return (
                  <button
                    key={ev.id}
                    type="button"
                    title={`${ev.title}${ev.resolved ? ' (처리 완료)' : isReached ? ' — 클릭하여 해결!' : ` (${ev.triggerTurn}턴차 지점에서 발생 예정)`}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (isReached) {
                        setActiveMidModal({
                          expeditionId: exp.id,
                          expeditionTitle: `${index + 1}호 원정대: ${exp.contract.title}`,
                          event: ev,
                        });
                      }
                    }}
                    style={{ left: `${evPct}%` }}
                    className={`absolute -top-2 z-20 flex h-6 w-6 -translate-x-1/2 items-center justify-center rounded-full border-2 border-[#160d07] text-xs font-black shadow transition ${
                      ev.resolved
                        ? 'cursor-default bg-stone-400 text-stone-700 opacity-50'
                        : isAmbush
                        ? `bg-rose-600 text-white ${isReached ? 'cursor-pointer scale-110 animate-bounce ring-2 ring-amber-300' : 'cursor-help opacity-85'}`
                        : `bg-amber-400 text-[#160d07] ${isReached ? 'cursor-pointer scale-110 animate-bounce ring-2 ring-white' : 'cursor-help opacity-85'}`
                    }`}
                  >
                    !
                  </button>
                );
              })}

            {/* 목재 마차 아이콘 */}
            <div
              style={{ left: `${progressPct}%` }}
              className="pointer-events-none absolute top-1/2 z-10 -translate-x-1/2 -translate-y-1/2 transition-all duration-300"
            >
              <img
                src={getMapMarkerUrl('map_token_wagon')}
                alt="원정 마차"
                className={`h-8 w-8 object-contain drop-shadow-[0_2px_3px_rgba(0,0,0,0.45)] ${
                  exp.phase === 'returning' ? '-scale-x-100' : ''
                }`}
              />
            </div>

            {/* 목적지 체크 깃발 */}
            <div className="absolute right-0 top-1/2 -translate-y-1/2">
              <Flag className="h-5 w-5 text-[#22140a]" />
            </div>
          </div>
        </div>

        {/* 4) 우측 턴 & 상태 배지 */}
        <div className="flex w-24 shrink-0 flex-col items-end gap-1 text-right">
          <span className="w-full rounded-md border border-[#8c6b3d] bg-[#f8edd7] px-2 py-0.5 text-center font-mono text-xs font-black text-[#23150b]">
            {elapsed}/{total} 턴
          </span>
          <span
            className={`w-full rounded-md border px-2 py-0.5 text-center text-[10px] font-black ${statusBadge.cls}`}
          >
            {statusBadge.text}
          </span>
        </div>
      </div>
    );
  };

  return (
    <div className="mx-auto flex max-w-[1560px] flex-col gap-3">
      {/* 최근 정산 배너 */}
      {lastSettled && (
        <div className="parchment-card flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-2.5">
          <div>
            <div className="text-sm font-black">
              {lastSettled.result.victory ? '🏆 원정 승리 보고서' : '🩸 원정 철수 보고서'} —{' '}
              {lastSettled.expeditionTitle}
            </div>
            <div className="text-xs font-bold text-stone-700">
              처치 {lastSettled.result.enemiesKilled}/{lastSettled.result.enemiesTotal} · MVP{' '}
              <strong>{lastSettled.result.mvpName}</strong> · COMBO {lastSettled.result.comboCount} ·
              CLASH {lastSettled.result.clashCount}
            </div>
          </div>
          <button
            type="button"
            onClick={dismissLastSettled}
            className="brass-btn min-h-[38px] rounded-xl px-4 text-xs font-black"
          >
            확인
          </button>
        </div>
      )}

      {/* 확정 3단 대시보드 (좌 25% / 중 50% / 우 25%) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* 좌측 25% (3컬럼): 길드 일지 */}
        <aside className="wood-frame flex flex-col rounded-2xl p-2.5 lg:col-span-3">
          <div className="mb-2 flex items-center justify-center gap-1.5 rounded-lg bg-[#2a1c12]/80 py-1.5 text-sm font-black tracking-wider text-amber-200">
            <ScrollText className="h-4 w-4 text-amber-400" />
            길드 일지
          </div>
          <div className="parchment-board flex h-[calc(100dvh-220px)] min-h-[440px] max-h-[580px] flex-col rounded-xl p-3">
            <div className="flex-1 space-y-2 overflow-y-auto pr-1">
              {eventFeed.map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-start gap-2 rounded-lg border border-[#c9ab7a] bg-[#f8edd7] px-2.5 py-2 text-xs text-[#2a1c11]"
                >
                  <div className="mt-0.5">{getLogIcon(entry.text, entry.tone)}</div>
                  <div className="min-w-0 flex-1 leading-snug">
                    <span className="mr-1 rounded bg-[#2a1c12] px-1 py-0.5 font-mono text-[9px] font-black text-amber-200">
                      {entry.turn}T
                    </span>
                    <span className="font-bold">{entry.text}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </aside>

        {/* 중앙 50% (6컬럼): 착수한 의뢰 (콤팩트 1줄 마차 진행 리스트) */}
        <section className="wood-frame flex flex-col rounded-2xl p-2.5 lg:col-span-6">
          <div className="mb-2 flex items-center justify-center gap-2 rounded-lg bg-[#2a1c12]/80 py-1.5 text-sm font-black tracking-wider text-amber-200">
            <ScrollText className="h-4 w-4 text-amber-400" />
            착수한 의뢰 ({expeditions.length})
          </div>

          <div className="parchment-board flex h-[calc(100dvh-220px)] min-h-[440px] max-h-[580px] flex-col gap-2.5 overflow-y-auto rounded-xl p-3">
            {expeditions.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-3 py-12 text-center">
                <img
                  src={getMapMarkerUrl('map_token_wagon')}
                  alt="원정 마차"
                  className="h-16 w-16 object-contain opacity-65"
                />
                <div>
                  <div className="text-base font-black text-[#3a2513]">
                    현재 진행 중인 원정대가 없습니다.
                  </div>
                  <p className="mt-1 text-xs font-bold text-stone-600">
                    [의뢰] 탭에서 파티를 편성하고 도장을 찍어 출격시키면 마차 행군 현황이 이곳에 표시됩니다.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('contracts')}
                  className="brass-btn flex min-h-[44px] items-center gap-1.5 rounded-xl px-5 text-xs font-black"
                >
                  <Send className="h-4 w-4" /> 의뢰 게시판으로 이동
                </button>
              </div>
            ) : (
              expeditions.map((exp, idx) => renderExpeditionRow(exp, idx))
            )}
          </div>
        </section>

        {/* 우측 25% (3컬럼): 대륙 사건 예고 */}
        <aside className="wood-frame flex flex-col rounded-2xl p-2.5 lg:col-span-3">
          <div className="mb-2 flex items-center justify-center gap-1.5 rounded-lg bg-[#2a1c12]/80 py-1.5 text-sm font-black text-amber-200">
            <Flame className="h-4 w-4 text-orange-400" />
            대륙 사건 예고
          </div>

          <div className="parchment-board flex h-[calc(100dvh-220px)] min-h-[440px] max-h-[580px] flex-col gap-2.5 rounded-xl p-3">
            {/* 상단 날씨·징조 배너 */}
            <div className="relative flex h-24 shrink-0 items-center justify-between overflow-hidden rounded-xl border-2 border-[#160d07] bg-gradient-to-b from-[#334c66] via-[#4a657d] to-[#2b3f52] px-4 text-amber-100 shadow-inner">
              <div className="flex items-center gap-2.5">
                <CloudLightning className="h-9 w-9 text-amber-300 drop-shadow" />
                <div>
                  <div className="text-xs font-black text-amber-200">대륙 기상 · 징조</div>
                  <div className="text-[10px] text-sky-100">
                    진행 중 {upcomingEvents.filter((e) => e.status === 'active').length}건 · 예고{' '}
                    {upcomingEvents.filter((e) => e.status === 'upcoming').length}건
                  </div>
                </div>
              </div>
            </div>

            {/* 사건 카드 리스트 */}
            <div className="flex-1 space-y-2 overflow-y-auto pr-0.5">
              {upcomingEvents.map((ev) => {
                const isActive = ev.status === 'active';
                return (
                  <div
                    key={ev.id}
                    title={ev.description}
                    className="parchment-card flex items-center gap-2.5 rounded-xl px-2.5 py-2"
                  >
                    <img
                      src={getMapMarkerUrl(EVENT_ICON_MAP[ev.iconKind])}
                      alt={ev.tag}
                      className="h-9 w-9 shrink-0 object-contain"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-black text-[#22140a]">
                        [{ev.tag}] {ev.title}
                      </div>
                      <span
                        className={`mt-1 inline-block rounded px-1.5 py-0.5 text-[10px] font-black text-white ${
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

      {/* 원정 도중 돌발 이벤트 처리 모달 */}
      {activeMidModal && (
        <div
          onClick={() => setActiveMidModal(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="wood-frame w-full max-w-md rounded-2xl p-3"
          >
            <div className="parchment-board rounded-xl p-5">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  {activeMidModal.event.type === 'ambush' ? (
                    <ShieldAlert className="h-6 w-6 text-rose-700" />
                  ) : (
                    <Sparkles className="h-6 w-6 text-amber-700" />
                  )}
                  <div>
                    <div className="text-[11px] font-black text-amber-900">
                      {activeMidModal.expeditionTitle}
                    </div>
                    <h3 className="text-base font-black text-[#22140a]">
                      {activeMidModal.event.title}
                    </h3>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveMidModal(null)}
                  className="rounded-lg bg-[#24160d] p-1 text-stone-300 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <p className="mt-3 rounded-lg border border-[#bfa170] bg-[#f7ecd5] p-3 text-xs font-bold leading-relaxed text-[#2a1c11]">
                {activeMidModal.event.description ??
                  '행군 도중 돌발 상황이 발생했습니다. 원정대의 대응 방침을 결정해 도장을 찍으세요.'}
              </p>

              <div className="mt-4 grid grid-cols-1 gap-2">
                <button
                  type="button"
                  disabled={activeMidModal.event.type === 'merchant' && gold < 60}
                  onClick={() => {
                    resolveExpeditionMidEvent(
                      activeMidModal.expeditionId,
                      activeMidModal.event.id,
                      'bold'
                    );
                    setActiveMidModal(null);
                  }}
                  className="brass-btn flex min-h-[46px] flex-col items-center justify-center rounded-xl px-4 py-1.5 text-xs font-black disabled:opacity-45"
                >
                  <span>
                    {activeMidModal.event.type === 'merchant'
                      ? '보급품 거래 (-60G · 피로 -15 · 명성 +5)'
                      : activeMidModal.event.type === 'ambush'
                      ? '정면 돌파 격파 (+85G · 명성 +8 · 피로 +8)'
                      : '유적 보급품 탐색 (+110G · 피로 +6)'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    resolveExpeditionMidEvent(
                      activeMidModal.expeditionId,
                      activeMidModal.event.id,
                      'safe'
                    );
                    setActiveMidModal(null);
                  }}
                  className="steel-btn flex min-h-[44px] flex-col items-center justify-center rounded-xl px-4 py-1.5 text-xs font-black"
                >
                  <span>
                    {activeMidModal.event.type === 'merchant'
                      ? '정보 교환만 하고 이동 (+25G)'
                      : activeMidModal.event.type === 'ambush'
                      ? '안전 우회 기동 (피로 +4)'
                      : '신속 행군 우선 (도착 -1턴 단축)'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
