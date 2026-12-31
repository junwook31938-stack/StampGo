import { useEffect, useState, type ReactNode } from 'react';
import {
  BellRing,
  Coins,
  Crown,
  Hammer,
  SlidersHorizontal,
  StepForward,
  Telescope,
} from 'lucide-react';
import { useGameStore } from '../store/useGameStore';
import type { MainTab } from '../types/game';
import { AvatarDebugModal } from './AvatarDebugModal';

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
    toast,
    setActiveTab,
    setModal,
    endTurn,
    clearToast,
  } = useGameStore();
  const [avatarDebugOpen, setAvatarDebugOpen] = useState(false);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => clearToast(), 3200);
    return () => window.clearTimeout(t);
  }, [toast, clearToast]);

  const arrivedCount = expeditions.filter((e) => e.phase === 'arrived').length;
  const movingCount = expeditions.filter((e) => e.phase !== 'arrived').length;

  return (
    <div className="safe-shell tavern-bg relative flex h-[100dvh] w-full flex-col overflow-hidden text-[#f3e6cc]">
      {/* 상단 원목 헤더 바 */}
      <header className="wood-frame z-20 flex shrink-0 flex-wrap items-center justify-between gap-2 px-3 py-2 sm:px-5">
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

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setAvatarDebugOpen(true)}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border-[2.5px] border-[#160d07] bg-gradient-to-b from-[#6e5d48] to-[#4a3c2d] text-[#faeacc] shadow-[0_3px_0_#160d07] hover:brightness-110"
            title="개발용 SD 아바타 오프셋 튜닝 디버그"
          >
            <SlidersHorizontal className="h-4 w-4" />
          </button>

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

      {/* 전역 토스트 알림 (시설 교체·정원 초과·원정 중 배정 불가 안내) */}
      {toast && (
        <div className="pointer-events-none fixed left-1/2 top-20 z-50 -translate-x-1/2 px-4">
          <button
            type="button"
            onClick={clearToast}
            className={`pointer-events-auto rounded-xl border-[2.5px] border-[#160d07] px-4 py-2 text-xs font-black shadow-2xl ${
              toast.tone === 'warn'
                ? 'bg-rose-600 text-white'
                : toast.tone === 'success'
                ? 'bg-emerald-600 text-white'
                : 'bg-[#f4e5c4] text-[#23150b]'
            }`}
          >
            {toast.text}
          </button>
        </div>
      )}

      {/* 메인 콘텐츠 영역 */}
      <main className="relative flex-1 overflow-y-auto px-3 py-3 pb-24 sm:px-5 sm:py-4">
        {children}
      </main>

      {/* 우하단 고정 황동 END TURN 버튼 */}
      <AvatarDebugModal open={avatarDebugOpen} onClose={() => setAvatarDebugOpen(false)} />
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
