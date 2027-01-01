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
import { getStampUrl } from '../utils/assetUrls';
import { AvatarDebugModal } from './AvatarDebugModal';

interface TopNavShellProps {
  children: ReactNode;
  onOpenFinalePreview?: () => void;
}

const TABS: { id: MainTab; label: string }[] = [
  { id: 'map', label: '현황' },
  { id: 'contracts', label: '의뢰' },
  { id: 'guild', label: '길드 본부' },
  { id: 'roster', label: '명단' },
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
      <header className="wood-frame z-20 flex shrink-0 flex-wrap items-center justify-between gap-2 px-3 py-2 sm:px-5 lg:flex-nowrap">
        <div className="flex shrink-0 items-center gap-2">
          <div className="ribbon-banner hidden items-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-black tracking-tight text-[#23150b] xl:flex">
            <span>도장 찍고 출격!</span>
          </div>
          <button
            type="button"
            onClick={onOpenFinalePreview}
            title="클릭하여 200턴 피날레(ASSEMBLE) 3전선 배치 시안 미리보기"
            className="ribbon-banner flex min-h-[42px] shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-3 py-1.5 transition hover:brightness-105"
          >
            <span className="font-mono text-xs font-black tracking-tight sm:text-sm">
              TURN {turn} / {maxTurns}
            </span>
          </button>
        </div>

        <nav className="flex shrink-0 items-end gap-1">
          {TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[42px] whitespace-nowrap rounded-t-xl rounded-b-md border-[2.5px] px-3 py-1.5 text-xs font-black tracking-wider transition xl:px-4 xl:text-sm ${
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

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setAvatarDebugOpen(true)}
            className="flex min-h-[42px] items-center justify-center gap-1 whitespace-nowrap rounded-xl border-[2.5px] border-[#160d07] bg-gradient-to-b from-[#6e5d48] to-[#4a3c2d] px-2.5 text-xs font-black text-[#faeacc] shadow-[0_3px_0_#160d07] hover:brightness-110"
            title="개발용 SD 아바타 오프셋 튜닝 디버그"
          >
            <SlidersHorizontal className="h-4 w-4 shrink-0" />
            <span className="hidden xl:inline">외형 편집</span>
          </button>

          <button
            type="button"
            onClick={() => setModal('scout')}
            className="flex min-h-[42px] items-center justify-center gap-1 whitespace-nowrap rounded-xl border-[2.5px] border-[#160d07] bg-gradient-to-b from-[#8b6844] to-[#5e4228] px-2.5 text-xs font-black text-[#faeacc] shadow-[0_3px_0_#160d07] hover:brightness-110"
            title="SCOUT / BLACK MARKET"
          >
            <Telescope className="h-4 w-4 shrink-0" />
            <span className="hidden xl:inline">스카우트</span>
          </button>

          <button
            type="button"
            onClick={() => setModal('forge')}
            className="flex min-h-[42px] items-center justify-center gap-1 whitespace-nowrap rounded-xl border-[2.5px] border-[#160d07] bg-gradient-to-b from-[#8b6844] to-[#5e4228] px-2.5 text-xs font-black text-[#faeacc] shadow-[0_3px_0_#160d07] hover:brightness-110"
            title="VAULT & INHERIT / ENGRAVE"
          >
            <Hammer className="h-4 w-4 shrink-0" />
            <span className="hidden xl:inline">대장간</span>
          </button>

          <button
            type="button"
            onClick={() => setModal('arrival')}
            className={`relative flex min-h-[42px] items-center gap-1 whitespace-nowrap rounded-xl px-3 text-xs font-black tracking-wide transition ${
              arrivedCount > 0
                ? 'brass-btn animate-pulse shadow-[0_0_20px_rgba(245,180,50,0.75)]'
                : 'steel-btn opacity-80'
            }`}
          >
            <BellRing className="h-4 w-4 shrink-0" />
            <span>도착</span>
            {arrivedCount > 0 && (
              <span className="rounded-full border border-[#160d07] bg-rose-600 px-1.5 py-0.5 text-[10px] font-black text-white">
                {arrivedCount}
              </span>
            )}
          </button>

          <div className="hidden shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border-[2.5px] border-[#160d07] bg-[#24160d] px-2.5 py-2 sm:flex">
            <Coins className="h-4 w-4 text-amber-400" />
            <span className="font-mono text-xs font-black text-amber-200 xl:text-sm">
              {gold.toLocaleString()}
            </span>
            <span className="text-stone-600">|</span>
            <Crown className="h-4 w-4 text-amber-300" />
            <span className="font-mono text-xs font-black text-amber-100 xl:text-sm">{renown}</span>
          </div>

          {/* 다른 탭에서도 자리를 비워 둬 탭 이동 시 상단 메뉴가 흔들리지 않게 한다 */}
            <button
              type="button"
              onClick={endTurn}
              disabled={turn >= maxTurns || activeTab !== 'guild'}
              title={movingCount > 0 ? `행군 중 ${movingCount}팀` : '턴 종료'}
              className={`brass-btn flex min-h-[42px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 text-xs font-black tracking-wider disabled:opacity-40 ${
                activeTab === 'guild' ? '' : 'invisible hidden lg:order-first lg:flex'
              }`}
            >
              <span>턴 종료</span>
              <StepForward className="h-4 w-4 shrink-0" />
            </button>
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
      <main
        className={`relative flex-1 overflow-y-auto px-3 py-3 sm:px-5 sm:py-4 ${
          activeTab === 'guild' ? 'pb-2' : 'pb-24'
        }`}
      >
        {children}
      </main>

      {/* 우하단 고정 황동 END TURN 버튼 (GUILD 탭에서는 헤더 우측에 컴팩트 배치) */}
      <AvatarDebugModal open={avatarDebugOpen} onClose={() => setAvatarDebugOpen(false)} />
      {activeTab !== 'guild' && (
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
            className="brass-btn pointer-events-auto relative flex min-h-[58px] min-w-[196px] items-center justify-center gap-2.5 rounded-2xl px-5 pr-7 text-base font-black tracking-wider disabled:opacity-40"
          >
            <div className="flex flex-col items-start leading-tight">
              <span className="text-base font-black">턴 종료</span>
              <span className="text-[10px] font-black tracking-widest opacity-80">END TURN</span>
            </div>
            <StepForward className="h-5 w-5 shrink-0" />
            <img
              src={getStampUrl('dispatch')}
              alt="밀랍 인장"
              className="pointer-events-none -mr-2 h-11 w-11 shrink-0 object-contain drop-shadow-[0_2px_3px_rgba(0,0,0,0.45)]"
            />
          </button>
        </div>
      )}
    </div>
  );
}
