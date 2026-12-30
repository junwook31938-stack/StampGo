import type { ReactNode } from 'react';
import {
  BellRing,
  Coins,
  Crown,
  Hammer,
  StepForward,
  Telescope,
} from 'lucide-react';
import { useGameStore } from '../store/useGameStore';
import type { MainTab } from '../types/game';

interface TopNavShellProps {
  children: ReactNode;
  onOpenFinalePreview?: () => void;
}

const TABS: { id: MainTab; label: string }[] = [
  { id: 'map', label: 'MAP' },
  { id: 'contracts', label: 'CONTRACTS' },
  { id: 'guild', label: 'GUILD' },
  { id: 'roster', label: 'ROSTER' },
];

export function TopNavShell({ children, onOpenFinalePreview }: TopNavShellProps) {
  const {
    turn,
    maxTurns,
    gold,
    renown,
    activeTab,
    expeditions,
    setActiveTab,
    setModal,
    endTurn,
  } = useGameStore();

  const arrivedCount = expeditions.filter((e) => e.phase === 'arrived').length;
  const movingCount = expeditions.filter((e) => e.phase !== 'arrived').length;

  return (
    <div className="safe-shell tavern-bg relative flex h-[100dvh] w-full flex-col overflow-hidden text-[#f3e6cc]">
      {/* 시안 4~8 공통 상단 원목 헤더 바 */}
      <header className="wood-frame z-20 flex shrink-0 flex-wrap items-center justify-between gap-2 px-3 py-2 sm:px-5">
        {/* 좌측: 양피지 리본 TURN X / 200 배너 (클릭 시 200턴 피날레 ASSEMBLE 미리보기 가능) */}
        <button
          type="button"
          onClick={onOpenFinalePreview}
          title="클릭하여 200턴 피날레(ASSEMBLE) 3전선 배치 시안 미리보기"
          className="ribbon-banner flex min-h-[44px] items-center gap-2 rounded-lg px-4 py-1.5 transition hover:brightness-105"
        >
          <span className="font-mono text-sm font-black tracking-tight sm:text-base">
            TURN {turn} / {maxTurns}
          </span>
        </button>

        {/* 중앙: 4대 메인 탭 (활성 탭은 양피지 폴더 스타일로 돌출) */}
        <nav className="flex items-end gap-1.5">
          {TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[44px] rounded-t-xl rounded-b-md border-[2.5px] px-4 py-1.5 text-xs font-black tracking-wider transition sm:px-5 sm:text-sm ${
                  active
                    ? 'border-[#160d07] bg-gradient-to-b from-[#f7ebd0] to-[#e4cb99] text-[#24160b] shadow-[inset_0_2px_0_rgba(255,255,255,0.85),0_3px_0_#160d07]'
                    : 'border-[#160d07] bg-gradient-to-b from-[#6c4a2e] to-[#4e341e] text-[#e8d4b2] hover:brightness-110'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>

        {/* 우측: 망원경(SCOUT) + 모루(FORGE) + 황금 ARRIVED! + 골드/명성 */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setModal('scout')}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border-[2.5px] border-[#160d07] bg-gradient-to-b from-[#8b6844] to-[#5e4228] text-[#faeacc] shadow-[0_3px_0_#160d07] hover:brightness-110"
            title="SCOUT / BLACK MARKET"
          >
            <Telescope className="h-5 w-5" />
          </button>

          <button
            type="button"
            onClick={() => setModal('forge')}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border-[2.5px] border-[#160d07] bg-gradient-to-b from-[#8b6844] to-[#5e4228] text-[#faeacc] shadow-[0_3px_0_#160d07] hover:brightness-110"
            title="VAULT & INHERIT / ENGRAVE"
          >
            <Hammer className="h-5 w-5" />
          </button>

          <button
            type="button"
            onClick={() => setModal('arrival')}
            className={`relative flex min-h-[44px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-black tracking-wide transition sm:text-sm ${
              arrivedCount > 0
                ? 'brass-btn animate-pulse shadow-[0_0_20px_rgba(245,180,50,0.75)]'
                : 'steel-btn opacity-80'
            }`}
          >
            <BellRing className="h-4 w-4" />
            <span>ARRIVED!</span>
            {arrivedCount > 0 && (
              <span className="rounded-full border border-[#160d07] bg-rose-600 px-1.5 py-0.5 text-[10px] font-black text-white">
                {arrivedCount}
              </span>
            )}
          </button>

          <div className="hidden items-center gap-2 rounded-xl border-[2.5px] border-[#160d07] bg-[#24160d] px-3 py-2 sm:flex">
            <Coins className="h-4 w-4 text-amber-400" />
            <span className="font-mono text-sm font-black text-amber-200">{gold.toLocaleString()}</span>
            <span className="text-stone-600">|</span>
            <Crown className="h-4 w-4 text-amber-300" />
            <span className="font-mono text-sm font-black text-amber-100">{renown}</span>
          </div>
        </div>
      </header>

      {/* 메인 콘텐츠 영역 */}
      <main className="relative flex-1 overflow-y-auto px-3 py-3 pb-24 sm:px-5 sm:py-4">
        {children}
      </main>

      {/* 우하단 고정 황동 END TURN 버튼 (시안 4, 6, 7, 8 공통) */}
      <div className="pointer-events-none fixed bottom-4 right-4 z-30 flex items-center gap-2.5 sm:bottom-5 sm:right-6">
        {movingCount > 0 && (
          <div className="parchment-card pointer-events-auto hidden rounded-xl px-3 py-2 text-xs font-black sm:block">
            행군 중 {movingCount}팀
          </div>
        )}
        <button
          type="button"
          onClick={endTurn}
          disabled={turn >= maxTurns}
          className="brass-btn pointer-events-auto flex min-h-[54px] min-w-[164px] items-center justify-center gap-2 rounded-2xl px-6 text-base font-black tracking-wider disabled:opacity-40"
        >
          <span>END TURN</span>
          <StepForward className="h-5 w-5" />
        </button>
      </div>
    </div>
  );
}
