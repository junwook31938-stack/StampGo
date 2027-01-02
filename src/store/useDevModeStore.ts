import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface DevModeState {
  /** 개발자 검증 모드 활성화 여부 (전투 디버그 바·100회 승률 검증기·치트 표시) */
  enabled: boolean;
  /** 의뢰 편성 화면에 정밀 승률(%) 숫자를 표기할지 여부 (기본 false: 봉인·위험도만 표기) */
  showExactWinRate: boolean;
  setEnabled: (enabled: boolean) => void;
  toggleEnabled: () => void;
  setShowExactWinRate: (show: boolean) => void;
  toggleShowExactWinRate: () => void;
}

export const useDevModeStore = create<DevModeState>()(
  persist(
    (set) => ({
      enabled: false,
      showExactWinRate: false,
      setEnabled: (enabled) => set({ enabled }),
      toggleEnabled: () => set((s) => ({ enabled: !s.enabled })),
      setShowExactWinRate: (showExactWinRate) => set({ showExactWinRate }),
      toggleShowExactWinRate: () => set((s) => ({ showExactWinRate: !s.showExactWinRate })),
    }),
    {
      name: 'stampgo-dev-mode-v1',
    }
  )
);
