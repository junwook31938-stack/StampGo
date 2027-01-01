import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { AvatarSlotKey, SlotAnchorConfig } from '../data/avatarAnchors';
import type { MercAppearance } from '../types/game';

export type GlobalAnchorOverrides = Partial<Record<AvatarSlotKey, Partial<SlotAnchorConfig>>>;
export type MercAppearanceOverride = Partial<MercAppearance>;

interface AvatarStudioState {
  globalAnchors: GlobalAnchorOverrides;
  mercOverrides: Record<string, MercAppearanceOverride>;
  setGlobalSlotAnchor: (slot: AvatarSlotKey, patch: Partial<SlotAnchorConfig>) => void;
  resetGlobalAnchors: () => void;
  setMercPart: <K extends keyof MercAppearance>(
    mercId: string,
    key: K,
    value: MercAppearance[K] | undefined
  ) => void;
  resetMercOverride: (mercId: string) => void;
  resetAll: () => void;
}

/**
 * 사용자가 '외형·위치 스튜디오'에서 수정한 파츠 교체 및 슬롯 오프셋을
 * SdAvatar / PixiArenaRenderer / GuildSceneRenderer 전체에 즉시 반영 & localStorage 영구 저장.
 */
export const useAvatarStudioStore = create<AvatarStudioState>()(
  persist(
    (set) => ({
      globalAnchors: {},
      mercOverrides: {},

      setGlobalSlotAnchor: (slot, patch) =>
        set((state) => ({
          globalAnchors: {
            ...state.globalAnchors,
            [slot]: {
              ...state.globalAnchors[slot],
              ...patch,
            },
          },
        })),

      resetGlobalAnchors: () => set({ globalAnchors: {} }),

      setMercPart: (mercId, key, value) =>
        set((state) => ({
          mercOverrides: {
            ...state.mercOverrides,
            [mercId]: {
              ...state.mercOverrides[mercId],
              [key]: value,
            },
          },
        })),

      resetMercOverride: (mercId) =>
        set((state) => {
          const next = { ...state.mercOverrides };
          delete next[mercId];
          return { mercOverrides: next };
        }),

      resetAll: () => set({ globalAnchors: {}, mercOverrides: {} }),
    }),
    {
      name: 'stampgo-avatar-studio-v1',
      version: 1,
      // v0의 globalAnchors는 절대 좌표라 기준점 정합 방식의 상대 보정값과 호환되지 않는다.
      // 용병별 파츠 교체는 유지하고, 이전 좌표는 legacyGlobalAnchors로 보관만 한다.
      migrate: (persisted, version) => {
        const old = (persisted ?? {}) as Partial<AvatarStudioState>;
        if (version >= 1) return old as AvatarStudioState;
        return {
          ...old,
          globalAnchors: {},
          legacyGlobalAnchors: old.globalAnchors,
        } as unknown as AvatarStudioState;
      },
    }
  )
);
