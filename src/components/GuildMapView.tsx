import { AlertCircle, BellRing, Compass, Flame, Navigation, ScrollText } from 'lucide-react';
import { TERRAIN_LIST } from '../data/terrains';
import { useGameStore } from '../store/useGameStore';
import { getBackgroundUrl, getMapMarkerUrl, getTerrainIconUrl } from '../utils/assetUrls';

/**
 * MAP 탭: 원목 프레임 + 양피지 대륙 원정 지도 (5대 지형 노드, 출발/복귀 점선, 3T 사건 예고)
 * 좁은 뷰포트에서도 '철벽 성벽'과 '용병 길드 본부'가 겹치지 않도록 좌표 분리 반영.
 */
export function GuildMapView() {
  const {
    expeditions,
    contracts,
    worldForecast,
    eventFeed,
    lastSettled,
    setActiveTab,
    selectContract,
    dismissLastSettled,
  } = useGameStore();

  const arrivedExpeditions = expeditions.filter((e) => e.phase === 'arrived');

  // bg_world_map.png 고정 기준 좌표 (% 단위)
  const NODE_POS: Record<string, { x: number; y: number }> = {
    forest: { x: 24, y: 32 },
    night: { x: 62, y: 18 },
    mountain: { x: 81, y: 40 },
    rampart: { x: 26, y: 72 },
    swamp: { x: 70, y: 73 },
  };

  return (
    <div className="mx-auto grid max-w-[1520px] grid-cols-1 gap-4 lg:grid-cols-12">
      {lastSettled && (
        <div className="parchment-card col-span-1 flex flex-wrap items-center justify-between gap-3 rounded-2xl px-5 py-3 lg:col-span-12">
          <div>
            <div className="text-sm font-black">
              {lastSettled.result.victory ? '🏆 원정 승리 보고서' : '🩸 원정 철수 보고서'} —{' '}
              {lastSettled.expeditionTitle}
            </div>
            <div className="text-xs font-bold text-stone-700">
              처치 {lastSettled.result.enemiesKilled}/{lastSettled.result.enemiesTotal} · MVP{' '}
              <strong>{lastSettled.result.mvpName}</strong> · COMBO {lastSettled.result.comboCount} ·
              CLASH {lastSettled.result.clashCount} · 자충우돌 {lastSettled.result.bumpCount} (복귀 중)
            </div>
          </div>
          <button
            type="button"
            onClick={dismissLastSettled}
            className="brass-btn min-h-[44px] rounded-xl px-4 text-xs font-black"
          >
            확인
          </button>
        </div>
      )}

      {/* 좌측 8컬럼: 대륙 원정 지도 */}
      <section className="wood-frame flex flex-col gap-3 rounded-2xl p-3 lg:col-span-8">
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <h2 className="flex items-center gap-2 text-sm font-black text-amber-200 sm:text-base">
            <Compass className="h-5 w-5 text-amber-400" />
            대륙 원정 작전 지도
          </h2>
          <div className="ribbon-banner flex items-center gap-2 rounded-xl px-3 py-1 text-xs font-black">
            <Flame className="h-4 w-4 text-orange-600" />
            <span>{worldForecast.title}</span>
            <span className="rounded-md border border-[#160d07] bg-orange-500 px-1.5 py-0.5 font-mono text-[11px] text-white">
              {worldForecast.turnsUntil}T
            </span>
          </div>
        </div>

        {/* 대륙 원정 지도 (bg_world_map.png 순수 배경 + 마커 연동) */}
        <div className="parchment-board relative aspect-[16/9] w-full overflow-hidden rounded-xl">
          <img
            src={getBackgroundUrl('bg_world_map')}
            alt="대륙 원정 지도"
            draggable={false}
            className="pointer-events-none absolute inset-0 h-full w-full object-cover"
          />

          <svg className="pointer-events-none absolute inset-0 h-full w-full">
            {expeditions.map((exp) => {
              const pos = NODE_POS[exp.contract.terrainId];
              const isReturn = exp.phase === 'returning';
              const isArrived = exp.phase === 'arrived';
              return (
                <line
                  key={exp.id}
                  x1="50%"
                  y1="50%"
                  x2={`${pos.x}%`}
                  y2={`${pos.y}%`}
                  stroke={isArrived ? '#e11d48' : isReturn ? '#0284c7' : '#fef08a'}
                  strokeWidth={isArrived ? 4 : 3}
                  strokeDasharray="8 6"
                />
              );
            })}
          </svg>

          {/* 중앙 길드 본부 (50%, 50%) */}
          <div
            className="absolute z-10 -translate-x-1/2 -translate-y-1/2"
            style={{ left: '50%', top: '50%' }}
          >
            <div className="flex flex-col items-center">
              <img
                src={getMapMarkerUrl('map_token_banner')}
                alt="용병 길드 본부"
                className="h-14 w-14 object-contain drop-shadow-[0_4px_6px_rgba(0,0,0,0.65)]"
              />
              <span className="-mt-1 rounded-md border-2 border-[#160d07] bg-[#2a1c12]/95 px-2.5 py-0.5 text-[10px] font-black text-amber-200 shadow">
                용병 길드 본부
              </span>
            </div>
          </div>

          {/* 5대 지형 노드 */}
          {TERRAIN_LIST.map((terrain) => {
            const pos = NODE_POS[terrain.id];
            const matchingContract = contracts.find((c) => c.terrainId === terrain.id);
            const nodeExps = expeditions.filter((e) => e.contract.terrainId === terrain.id);
            const hasArrived = nodeExps.some((e) => e.phase === 'arrived');
            const isForecastTarget = worldForecast.terrainId === terrain.id;
            const pinKey = hasArrived
              ? 'map_badge_arrived'
              : matchingContract?.isBlind
              ? 'map_pin_secret'
              : matchingContract?.namedBoss
              ? 'map_pin_boss'
              : matchingContract && matchingContract.difficulty >= 4
              ? 'map_pin_urgent'
              : 'map_pin_contract';
            const nodeTitle = matchingContract
              ? `${matchingContract.title} · 난이도 ★${matchingContract.difficulty} · 보상 ${matchingContract.rewardGold.toLocaleString()}G`
              : `${terrain.name} — 현재 대기 중`;

            return (
              <div
                key={terrain.id}
                className="absolute z-10 -translate-x-1/2 -translate-y-1/2"
                style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
              >
                <button
                  type="button"
                  title={nodeTitle}
                  onClick={() => {
                    if (hasArrived) setActiveTab('contracts');
                    else if (matchingContract) selectContract(matchingContract.id);
                  }}
                  className={`relative flex flex-col items-center rounded-xl border-[2.5px] border-[#160d07] px-2.5 py-1 text-center shadow-lg transition hover:scale-105 ${
                    isForecastTarget ? 'ring-2 ring-orange-400 ring-offset-1 ring-offset-[#160d07]' : ''
                  } ${
                    hasArrived
                      ? 'animate-bounce bg-rose-600/95 text-white'
                      : 'bg-[#362417]/92 text-amber-100 hover:bg-[#493120]'
                  }`}
                >
                  {isForecastTarget && (
                    <span
                      title={`사건 예고: ${worldForecast.title} (${worldForecast.turnsUntil}T)`}
                      className="absolute -right-2.5 -top-2.5 z-20 flex h-6 w-6 items-center justify-center rounded-full border-2 border-[#160d07] bg-orange-500 shadow"
                    >
                      <img
                        src={getMapMarkerUrl('map_event_war')}
                        alt={worldForecast.title}
                        className="h-4 w-4 animate-pulse object-contain"
                      />
                    </span>
                  )}
                  <img
                    src={getMapMarkerUrl(pinKey)}
                    alt={terrain.name}
                    className="-mt-6 mb-0.5 h-10 w-10 object-contain drop-shadow-[0_3px_4px_rgba(0,0,0,0.6)]"
                  />
                  <span className="flex items-center gap-1 text-[11px] font-black">
                    <img
                      src={getTerrainIconUrl(terrain.id)}
                      alt={terrain.name}
                      className="h-4 w-4 rounded object-contain"
                    />
                    {terrain.name}
                  </span>
                  <span className="text-[9px] opacity-85">
                    {hasArrived
                      ? 'ARRIVED!'
                      : matchingContract
                      ? `왕복 ${matchingContract.travelTurns + matchingContract.returnTurns}T`
                      : '대기'}
                  </span>
                </button>

                {nodeExps.map((exp) => (
                  <div
                    key={exp.id}
                    className={`mt-1 flex items-center justify-center gap-1 rounded-full border-2 border-[#160d07] px-2 py-0.5 text-center text-[10px] font-black shadow ${
                      exp.phase === 'arrived'
                        ? 'bg-rose-500 text-white'
                        : exp.phase === 'returning'
                        ? 'bg-sky-400 text-[#160d07]'
                        : 'bg-amber-400 text-[#160d07]'
                    }`}
                  >
                    <img
                      src={getMapMarkerUrl(
                        exp.phase === 'arrived'
                          ? 'map_badge_arrived'
                          : exp.phase === 'returning'
                          ? 'map_token_wagon'
                          : 'map_token_cavalry'
                      )}
                      alt=""
                      className="h-3.5 w-3.5 object-contain"
                    />
                    <span>
                      {exp.phase === 'arrived'
                        ? '전투 대기'
                        : exp.phase === 'returning'
                        ? `복귀 ${exp.turnsRemaining}T`
                        : `도착 ${exp.turnsRemaining}T`}
                    </span>
                  </div>
                ))}
              </div>
            );
          })}
        </div>

        {/* 진행 중 원정대 바 */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {expeditions.length === 0 ? (
            <div className="parchment-card col-span-full flex items-center justify-between rounded-xl px-4 py-2.5 text-xs font-bold">
              <span>파견된 원정대가 없습니다. CONTRACTS 탭에서 부대를 파견해 보세요.</span>
              <button
                type="button"
                disabled={contracts.length === 0}
                onClick={() => contracts[0] && selectContract(contracts[0].id)}
                className="brass-btn min-h-[40px] rounded-xl px-3.5 text-xs font-black disabled:opacity-40"
              >
                의뢰 편성 →
              </button>
            </div>
          ) : (
            expeditions.map((exp) => (
              <div
                key={exp.id}
                className="parchment-card flex items-center justify-between rounded-xl px-3.5 py-2"
              >
                <div>
                  <div className="flex items-center gap-1 text-xs font-black">
                    <Navigation className="h-3.5 w-3.5 text-amber-800" />
                    {exp.contract.title}
                  </div>
                  <div className="text-[11px] text-stone-700">
                    {exp.partyIds.length}명 ·{' '}
                    {exp.phase === 'arrived'
                      ? '목적지 도착!'
                      : exp.phase === 'returning'
                      ? `복귀 ${exp.turnsRemaining}T`
                      : `도착 ${exp.turnsRemaining}T`}
                  </div>
                </div>
                {exp.phase === 'arrived' ? (
                  <button
                    type="button"
                    onClick={() => setActiveTab('contracts')}
                    className="brass-btn min-h-[40px] rounded-xl px-3 text-xs font-black"
                  >
                    전투
                  </button>
                ) : (
                  <span className="rounded-lg border-2 border-[#160d07] bg-[#2a1c12] px-2.5 py-1 font-mono text-xs font-black text-amber-200">
                    {exp.turnsRemaining}T
                  </span>
                )}
              </div>
            ))
          )}
        </div>
      </section>

      {/* 우측 4컬럼: 도착 알림 + 사건 피드 */}
      <aside className="flex flex-col gap-3 lg:col-span-4">
        {arrivedExpeditions.length > 0 && (
          <div className="wood-frame rounded-2xl p-2.5">
            <div className="parchment-board flex items-center justify-between gap-2 rounded-xl p-3">
              <div>
                <div className="flex items-center gap-1.5 text-sm font-black text-rose-800">
                  <BellRing className="h-4 w-4 text-rose-600" />
                  ARRIVED! ({arrivedExpeditions.length})
                </div>
                <p className="text-[11px] font-bold text-stone-700">전투를 관전하거나 스킵하세요.</p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('contracts')}
                className="brass-btn min-h-[44px] rounded-xl px-3.5 text-xs font-black"
              >
                WATCH / SKIP
              </button>
            </div>
          </div>
        )}

        <div className="wood-frame flex-1 rounded-2xl p-2.5">
          <div className="parchment-board flex h-full flex-col rounded-xl p-3.5">
            <h3 className="mb-2.5 flex items-center gap-1.5 text-sm font-black text-[#4d341b]">
              <ScrollText className="h-4 w-4 text-amber-800" />
              길드 사건 일지
            </h3>
            <div className="max-h-[380px] flex-1 space-y-2 overflow-y-auto pr-1">
              {eventFeed.map((item) => (
                <div
                  key={item.id}
                  className="rounded-lg border border-[#a98a5b] bg-[#f7ecd5] px-2.5 py-2 text-xs font-semibold text-[#2a1c11]"
                >
                  <span className="mr-1.5 rounded bg-[#2a1c12] px-1.5 py-0.5 font-mono text-[10px] font-black text-amber-200">
                    T{item.turn}
                  </span>
                  {item.text}
                </div>
              ))}
            </div>
            <div className="mt-2.5 flex items-center gap-1.5 text-[11px] font-bold text-stone-700">
              <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-800" />
              <span>우하단 END TURN으로 턴을 진행합니다.</span>
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}
