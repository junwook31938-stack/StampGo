import { useEffect, useState, type ReactNode } from 'react';
import {
  Coins,
  Crown,
  FlaskConical,
  Hammer,
  Home,
  Hourglass,
  SlidersHorizontal,
  Store,
  Telescope,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { isMercAvailableForSortie } from '../rules/guildRooms';
import { isStageBossUnlocked } from '../rules/raid';
import { STAGE_1 } from '../rules/stage';
import { useDevModeStore } from '../store/useDevModeStore';
import { useGameStore } from '../store/useGameStore';
import type { MainTab } from '../types/game';
import {
  isSfxMuted,
  playPaperFlip,
  playStampThud,
  subscribeSfxMuted,
  toggleSfxMuted,
} from '../utils/soundFx';
import { AvatarDebugModal } from './AvatarDebugModal';
import { DevToolsModal } from './DevToolsModal';
import { HoldButton } from './HoldButton';
import { StageTimelineBar } from './StageTimelineBar';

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
    gold,
    renown,
    activeTab,
    roster,
    petitions,
    pendingRewards,
    bossClues,
    lootBag,
    toast,
    setActiveTab,
    setModal,
    setShowMainMenu,
    openRaidSetup,
    endTurn,
    clearToast,
  } = useGameStore();
  const devEnabled = useDevModeStore((s) => s.enabled);
  const [avatarDebugOpen, setAvatarDebugOpen] = useState(false);
  const [devModalOpen, setDevModalOpen] = useState(false);
  const [muted, setMuted] = useState(() => isSfxMuted());

  useEffect(() => subscribeSfxMuted(setMuted), []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => clearToast(), 3200);
    return () => window.clearTimeout(t);
  }, [toast, clearToast]);

  const readyCount = roster.filter((m) => isMercAvailableForSortie(m)).length;
  const pendingPetitions = petitions.filter((p) => p.status === 'pending').length;
  const hasPendingRewards = pendingRewards.length > 0;
  const raidUnlocked = isStageBossUnlocked(turn, bossClues);

  return (
    <div className="safe-shell tavern-bg relative flex h-[100dvh] w-full flex-col overflow-hidden text-[#f3e6cc]">
      {/* 상단 원목 헤더 바 */}
      <header className="wood-frame z-20 flex shrink-0 flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-6 lg:flex-nowrap">
        <div className="flex shrink-0 items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowMainMenu(true)}
            title="메인 메뉴로 돌아가기"
            className="flex min-h-[46px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border-[2.5px] border-[#160d07] bg-gradient-to-b from-[#6e5d48] to-[#4a3c2d] px-3 text-sm font-black text-[#faeacc] shadow-[0_3px_0_#160d07] hover:brightness-110"
          >
            <Home className="h-4 w-4 shrink-0" />
            <span className="hidden xl:inline">메인 메뉴</span>
          </button>
          <div className="ribbon-banner hidden items-center gap-1 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-black tracking-tight text-[#23150b] xl:flex">
            <span>도장 찍고 출격!</span>
          </div>
          <button
            type="button"
            onClick={() => {
              if (raidUnlocked) openRaidSetup();
              else if (onOpenFinalePreview) onOpenFinalePreview();
            }}
            title={
              raidUnlocked
                ? '클릭하여 3전선 [총력 출격] 명령서 열기'
                : `산적왕 추적도 ${bossClues}% (100% 또는 ${STAGE_1.boss.from}턴에 총력 출격 해금)`
            }
            className="ribbon-banner flex min-h-[46px] shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-3.5 py-1.5 transition hover:brightness-105"
          >
            <span className="font-mono text-sm font-black tracking-tight xl:text-base">
              스테이지 {STAGE_1.number} · {turn} / {STAGE_1.endTurn}턴
            </span>
          </button>
        </div>

        <nav className="flex shrink-0 items-end gap-1.5">
          {TABS.map((tab) => {
            const active = activeTab === tab.id;
            const showBadge = tab.id === 'map' && pendingPetitions > 0;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  if (!active) playPaperFlip();
                  setActiveTab(tab.id);
                }}
                className={`relative min-h-[46px] whitespace-nowrap rounded-t-xl rounded-b-md px-4 text-sm font-black tracking-wider transition xl:px-5 xl:text-base ${
                  active
                    ? 'folder-tab-active -mb-[3px] pb-2 pt-1.5 text-[#24160b]'
                    : 'folder-tab-idle py-1.5 text-[#e8d4b2] hover:brightness-110'
                }`}
              >
                {tab.label}
                {showBadge && (
                  <span
                    aria-label={`미처리 결재 ${pendingPetitions}건`}
                    className="absolute -right-1.5 -top-2 flex h-5 min-w-[22px] items-center justify-center rounded-full border-2 border-[#160d07] bg-gradient-to-b from-amber-400 to-rose-600 px-1 text-xs font-black leading-none text-white shadow"
                  >
                    {pendingPetitions}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => setAvatarDebugOpen(true)}
            className="flex min-h-[46px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border-[2.5px] border-[#160d07] bg-gradient-to-b from-[#6e5d48] to-[#4a3c2d] px-3 text-sm font-black text-[#faeacc] shadow-[0_3px_0_#160d07] hover:brightness-110"
            title="개발용 SD 아바타 오프셋 튜닝 디버그"
          >
            <SlidersHorizontal className="h-4 w-4 shrink-0" />
            <span className="hidden xl:inline">외형 편집</span>
          </button>

          <button
            type="button"
            onClick={() => setDevModalOpen(true)}
            className={`flex min-h-[46px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border-[2.5px] px-3 text-sm font-black shadow-[0_3px_0_#160d07] hover:brightness-110 ${
              devEnabled
                ? 'border-amber-300 bg-gradient-to-b from-amber-600 to-amber-800 text-amber-50'
                : 'border-[#160d07] bg-gradient-to-b from-[#5d5144] to-[#3f352b] text-[#faeacc]'
            }`}
            title="개발자 검증 도구 모달 열기"
          >
            <FlaskConical className="h-4 w-4 shrink-0" />
            <span className="hidden xl:inline">개발자</span>
          </button>

          <button
            type="button"
            onClick={() => {
              playPaperFlip();
              setModal('scout');
            }}
            className="flex min-h-[46px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border-[2.5px] border-[#160d07] bg-gradient-to-b from-[#8b6844] to-[#5e4228] px-3 text-sm font-black text-[#faeacc] shadow-[0_3px_0_#160d07] hover:brightness-110"
            title="SCOUT / BLACK MARKET"
          >
            <Telescope className="h-4 w-4 shrink-0" />
            <span className="hidden xl:inline">스카우트</span>
          </button>

          <button
            type="button"
            onClick={() => {
              playPaperFlip();
              setModal('shop');
            }}
            className="relative flex min-h-[46px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border-[2.5px] border-[#160d07] bg-gradient-to-b from-[#8b6844] to-[#5e4228] px-3 text-sm font-black text-[#faeacc] shadow-[0_3px_0_#160d07] hover:brightness-110"
            title="길드 상점 · 암시장 교역소"
          >
            <Store className="h-4 w-4 shrink-0" />
            <span className="hidden xl:inline">상점</span>
            {lootBag.length > 0 && (
              <span
                aria-label={`장물 ${lootBag.length}개`}
                className="absolute -right-1.5 -top-2 flex h-5 min-w-[22px] items-center justify-center rounded-full border-2 border-[#160d07] bg-gradient-to-b from-amber-300 to-amber-500 px-1 text-xs font-black leading-none text-[#160d07] shadow"
              >
                {lootBag.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              playPaperFlip();
              setModal('forge');
            }}
            className="flex min-h-[46px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border-[2.5px] border-[#160d07] bg-gradient-to-b from-[#8b6844] to-[#5e4228] px-3 text-sm font-black text-[#faeacc] shadow-[0_3px_0_#160d07] hover:brightness-110"
            title="길드가 가진 무기를 나눠 줍니다"
          >
            <Hammer className="h-4 w-4 shrink-0" />
            <span className="hidden xl:inline">무기고</span>
          </button>

          <button
            type="button"
            onClick={() => toggleSfxMuted()}
            title={muted ? '효과음 켜기' : '효과음 끄기'}
            aria-label={muted ? '효과음 켜기' : '효과음 끄기'}
            className={`flex min-h-[46px] w-[46px] shrink-0 items-center justify-center rounded-xl border-[2.5px] border-[#160d07] shadow-[0_3px_0_#160d07] hover:brightness-110 ${
              muted
                ? 'bg-gradient-to-b from-[#5d4638] to-[#3f2e24] text-stone-300'
                : 'bg-gradient-to-b from-[#8b6844] to-[#5e4228] text-amber-200'
            }`}
          >
            {muted ? <VolumeX className="h-4 w-4 shrink-0" /> : <Volume2 className="h-4 w-4 shrink-0" />}
          </button>

          <div className="hidden shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border-[2.5px] border-[#160d07] bg-[#24160d] px-3.5 py-2 sm:flex">
            <Coins className="h-4 w-4 text-amber-400" />
            <span className="font-mono text-sm font-black text-amber-200 xl:text-base">
              {gold.toLocaleString()}
            </span>
            <span className="text-stone-600">|</span>
            <Crown className="h-4 w-4 text-amber-300" />
            <span className="font-mono text-sm font-black text-amber-100 xl:text-base">{renown}</span>
          </div>

          {/* 출격 버튼과 헷갈리지 않게 늘 오른쪽 위에 두고, 다른 색으로, 꾹 눌러야 넘어가게 한다 */}
          {hasPendingRewards ? (
            <button
              type="button"
              disabled
              title="보상을 먼저 고르세요"
              className="steel-btn ml-1 flex min-h-[48px] shrink-0 cursor-not-allowed items-center gap-2 whitespace-nowrap rounded-xl px-3.5 opacity-60"
            >
              <Hourglass className="h-5 w-5 shrink-0" />
              <span className="flex flex-col items-start leading-tight">
                <span className="text-sm font-black">보상을 먼저 고르세요</span>
                <span className="text-xs font-bold">출격 가능 {readyCount}명</span>
              </span>
            </button>
          ) : (
            <HoldButton
              onHold={() => {
                playStampThud();
                endTurn();
              }}
              title={`꾹 누르면 ${turn}턴을 마칩니다`}
              className="steel-btn ml-1 min-h-[48px] shrink-0 whitespace-nowrap rounded-xl px-3.5"
            >
              <Hourglass className="h-5 w-5 shrink-0" />
              <span className="flex flex-col items-start leading-tight">
                <span className="text-sm font-black">꾹 눌러 턴 종료</span>
                <span className="text-xs font-bold">출격 가능 {readyCount}명</span>
              </span>
            </HoldButton>
          )}
        </div>
      </header>

      {/* 전 탭 공통 상시 스테이지 타임라인 바 */}
      <StageTimelineBar />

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
        className={`relative flex-1 overflow-y-auto px-3 py-3 sm:px-5 sm:py-3.5 ${
          activeTab === 'guild' ? 'pb-2' : 'pb-6'
        }`}
      >
        {children}
      </main>

      <AvatarDebugModal open={avatarDebugOpen} onClose={() => setAvatarDebugOpen(false)} />
      <DevToolsModal open={devModalOpen} onClose={() => setDevModalOpen(false)} />
    </div>
  );
}
