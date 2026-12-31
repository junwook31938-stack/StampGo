export type AvatarSlotKey =
  | 'back'
  | 'body'
  | 'outfit'
  | 'raceHead'
  | 'hair'
  | 'face'
  | 'traitProp'
  | 'hat'
  | 'comicFx'
  | 'weapon';

export interface SlotAnchorConfig {
  zIndex: number;
  dx: number;
  dy: number;
  anchorX: number;
  anchorY: number;
  scale: number;
  scaleX?: number;
}

/**
 * 256×256 기준 캔버스, 발바닥 원점 (128, 230) = 로컬 (0, 0) 기준.
 * 지시서 3-1 앵커 & 오프셋 마스터 데이터.
 */
export const AVATAR_CANVAS_SIZE = 256;
export const AVATAR_FOOT_ORIGIN = { x: 128, y: 230 } as const;

export const DEFAULT_AVATAR_ANCHORS: Record<AvatarSlotKey, SlotAnchorConfig> = {
  back: { zIndex: 0, dx: -42, dy: -52, anchorX: 0.5, anchorY: 0.5, scale: 0.85 },
  body: { zIndex: 1, dx: 0, dy: 0, anchorX: 0.5, anchorY: 0.9, scale: 1.0 },
  outfit: { zIndex: 2, dx: 0, dy: -6, anchorX: 0.5, anchorY: 0.9, scale: 0.78 },
  raceHead: { zIndex: 3, dx: 0, dy: -142, anchorX: 0.5, anchorY: 0.5, scale: 0.82 },
  hair: { zIndex: 4, dx: 0, dy: -158, anchorX: 0.5, anchorY: 0.5, scale: 0.85 },
  face: { zIndex: 5, dx: 8, dy: -138, anchorX: 0.5, anchorY: 0.5, scale: 0.62 },
  traitProp: { zIndex: 6, dx: 8, dy: -140, anchorX: 0.5, anchorY: 0.5, scale: 0.52 },
  hat: { zIndex: 7, dx: 0, dy: -162, anchorX: 0.5, anchorY: 0.85, scale: 0.82 },
  comicFx: { zIndex: 8, dx: 46, dy: -172, anchorX: 0.5, anchorY: 0.5, scale: 0.55 },
  weapon: { zIndex: 9, dx: 44, dy: -64, anchorX: 0.2, anchorY: 0.5, scale: 1.3 },
};

/** 파츠 ID별 미세 오프셋 오버라이드 */
export const PART_OFFSET_OVERRIDES: Record<string, Partial<SlotAnchorConfig>> = {
  // back: 꼬리 vs 날개
  back_demon_tail: { dx: -42, dy: -52, scale: 0.85 },
  back_wolf_tail: { dx: -42, dy: -52, scale: 0.85 },
  back_fox_tail: { dx: -42, dy: -52, scale: 0.85 },
  back_angel_wings: { dx: 0, dy: -76, scale: 0.95 },

  // raceHead: 뿔 vs 귀
  race_horn_demon: { dx: 0, dy: -172, scale: 0.82 },
  race_ear_elf: { dx: 0, dy: -142, scale: 0.82 },
  race_ear_wolf: { dx: 0, dy: -142, scale: 0.82 },
  race_ear_fox: { dx: 0, dy: -142, scale: 0.82 },

  // hair: 헤어 vs 수염
  hair_dwarf_beard: { dx: 4, dy: -108, scale: 0.85 },
  hair_spiky_tint: { dx: 0, dy: -158, scale: 0.85 },
  hair_topknot_bone: { dx: 0, dy: -158, scale: 0.85 },
  hair_punk_mohawk: { dx: 0, dy: -162, scale: 0.85 },

  // traitProp
  prop_mouth_rose: { dx: 14, dy: -110, scale: 0.52 },
  prop_eye_monocle: { dx: 8, dy: -140, scale: 0.54 },
  prop_eye_heart_glasses: { dx: 8, dy: -140, scale: 0.58 },
  prop_eye_eyepatch: { dx: 8, dy: -140, scale: 0.54 },
  prop_eye_spiral_glasses: { dx: 8, dy: -140, scale: 0.58 },
  prop_forehead_talisman: { dx: 6, dy: -162, scale: 0.48 },
  prop_cheek_bandage: { dx: -14, dy: -124, scale: 0.48 },
  prop_head_halo: { dx: 0, dy: -206, scale: 0.55 },

  // hat: 후드는 조금 낮게
  hat_assassin_hood: { dx: 0, dy: -132, scale: 0.88 },

  // comicFx
  fx_gloom_cloud: { dx: 0, dy: -214, scale: 0.55 },
  fx_stun_stars: { dx: 0, dy: -214, scale: 0.55 },
  fx_hearts: { dx: 46, dy: -172, scale: 0.55 },
  fx_sweat_drops: { dx: 46, dy: -172, scale: 0.55 },
  fx_anger_vein: { dx: 46, dy: -172, scale: 0.55 },
  fx_escaping_ghost: { dx: 46, dy: -172, scale: 0.55 },
  fx_floating_coins: { dx: 46, dy: -172, scale: 0.55 },
  fx_bubbles: { dx: 46, dy: -172, scale: 0.55 },
};

export function resolveSlotAnchor(
  slot: AvatarSlotKey,
  partId?: string,
  bodyId?: string,
  overrides?: Partial<Record<AvatarSlotKey, Partial<SlotAnchorConfig>>>
): SlotAnchorConfig {
  const base = DEFAULT_AVATAR_ANCHORS[slot];
  const partOv = partId ? PART_OFFSET_OVERRIDES[partId] : undefined;
  const userOv = overrides?.[slot];
  const resolved: SlotAnchorConfig = {
    ...base,
    ...partOv,
    ...userOv,
  };
  if (slot === 'outfit' && bodyId === 'body_stocky') {
    resolved.scaleX = (resolved.scaleX ?? 1) * 1.08;
  }
  return resolved;
}
