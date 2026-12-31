export type AvatarSlotKey =
  | 'back'
  | 'body'
  | 'boots'
  | 'outfit'
  | 'arms'
  | 'head'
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
 * 실측 바운딩 박스 기준 보정:
 * - body_*: 머리 중심 dy ≈ -146 (폭 128px), 목 y ≈ -80, 몸통 높이 ≈ 87px
 * - head_*: bbox 210~220px -> scale 0.62 (표시 폭 ~136px로 body 머리를 깔끔히 덮음)
 * - outfit_*: bbox 205~220px -> scale 0.56 (몸통 어깨~허리에 맞춤, stocky는 scaleX 1.16)
 * - hat_*: bbox 190~220px -> scale 0.62~0.70 (head 위에 자연스럽게 얹힘)
 * - face_*: 256 정규화 기준 scale 0.38 (head 얼굴 안쪽에 정확히 배치)
 */
export const AVATAR_CANVAS_SIZE = 256;
export const AVATAR_FOOT_ORIGIN = { x: 128, y: 230 } as const;

export const DEFAULT_AVATAR_ANCHORS: Record<AvatarSlotKey, SlotAnchorConfig> = {
  back: { zIndex: 0, dx: -44, dy: -46, anchorX: 0.5, anchorY: 0.5, scale: 0.56 },
  body: { zIndex: 1, dx: 0, dy: 0, anchorX: 0.5, anchorY: 0.9, scale: 1.0 },
  boots: { zIndex: 1.5, dx: 0, dy: 2, anchorX: 0.5, anchorY: 0.9, scale: 0.52 },
  outfit: { zIndex: 2, dx: 0, dy: 4, anchorX: 0.5, anchorY: 0.9, scale: 0.56 },
  arms: { zIndex: 2.5, dx: 0, dy: -46, anchorX: 0.5, anchorY: 0.5, scale: 0.62 },
  head: { zIndex: 3, dx: 0, dy: -146, anchorX: 0.5, anchorY: 0.5, scale: 0.62 },
  raceHead: { zIndex: 4, dx: 0, dy: -152, anchorX: 0.5, anchorY: 0.5, scale: 0.62 },
  hair: { zIndex: 5, dx: 0, dy: -168, anchorX: 0.5, anchorY: 0.5, scale: 0.66 },
  face: { zIndex: 6, dx: 4, dy: -142, anchorX: 0.5, anchorY: 0.5, scale: 0.38 },
  traitProp: { zIndex: 7, dx: 6, dy: -140, anchorX: 0.5, anchorY: 0.5, scale: 0.42 },
  hat: { zIndex: 8, dx: 0, dy: -176, anchorX: 0.5, anchorY: 0.5, scale: 0.64 },
  comicFx: { zIndex: 9, dx: 54, dy: -182, anchorX: 0.5, anchorY: 0.5, scale: 0.42 },
  weapon: { zIndex: 10, dx: 44, dy: -64, anchorX: 0.2, anchorY: 0.8, scale: 1.3 },
};

/** 파츠 ID별 미세 오프셋 오버라이드 */
export const PART_OFFSET_OVERRIDES: Record<string, Partial<SlotAnchorConfig>> = {
  // back: 꼬리 vs 날개
  back_demon_tail: { dx: -44, dy: -46, scale: 0.56 },
  back_wolf_tail: { dx: -44, dy: -46, scale: 0.56 },
  back_fox_tail: { dx: -44, dy: -46, scale: 0.56 },
  back_angel_wings: { dx: 0, dy: -62, scale: 0.85 },

  // head: 종족 두상별 미세 보정
  head_human_peach: { dx: 0, dy: -146, scale: 0.61 },
  head_human_tan: { dx: 0, dy: -146, scale: 0.61 },
  head_human_pale: { dx: 0, dy: -146, scale: 0.61 },
  head_human_veteran: { dx: 0, dy: -146, scale: 0.61 },
  head_elf_fair: { dx: 0, dy: -146, scale: 0.65 },
  head_elf_wood: { dx: 0, dy: -146, scale: 0.65 },
  head_dwarf_rosy: { dx: 0, dy: -144, scale: 0.63 },
  head_dwarf_older: { dx: 0, dy: -144, scale: 0.63 },
  head_orc_olive: { dx: 0, dy: -146, scale: 0.64 },
  head_orc_scarred: { dx: 0, dy: -146, scale: 0.64 },
  head_tiefling_crimson: { dx: 0, dy: -152, scale: 0.64 },
  head_tiefling_violet: { dx: 0, dy: -152, scale: 0.64 },
  head_beast_wolf_silver: { dx: 0, dy: -150, scale: 0.64 },
  head_beast_wolf_dark: { dx: 0, dy: -150, scale: 0.64 },
  head_beast_fox_orange: { dx: 0, dy: -150, scale: 0.64 },
  head_beast_bear_tawny: { dx: 0, dy: -148, scale: 0.64 },

  // raceHead: 뿔 vs 귀
  race_horn_demon: { dx: 0, dy: -176, scale: 0.64 },
  race_ear_elf: { dx: 0, dy: -146, scale: 0.64 },
  race_ear_wolf: { dx: 0, dy: -146, scale: 0.64 },
  race_ear_fox: { dx: 0, dy: -146, scale: 0.64 },

  // hair: 헤어 vs 수염 (hair_dwarf_beard는 global_white_holes로 얼굴 구멍 투명화 완료)
  hair_dwarf_beard: { dx: 0, dy: -136, scale: 0.72 },
  hair_spiky_tint: { dx: 0, dy: -168, scale: 0.66 },
  hair_topknot_bone: { dx: 0, dy: -168, scale: 0.68 },
  hair_punk_mohawk: { dx: 0, dy: -172, scale: 0.68 },

  // hat: 모든 투구/모자를 head 크기에 맞춰 자연스럽게 얹기 (눈썹/표정 노출)
  hat_knight_helm: { dx: 0, dy: -192, anchorY: 0.5, scale: 0.6 },
  hat_dwarf_helm: { dx: 0, dy: -196, anchorY: 0.5, scale: 0.62 },
  hat_assassin_hood: { dx: 0, dy: -156, anchorY: 0.5, scale: 0.78 },
  hat_wizard_patched: { dx: 0, dy: -198, anchorY: 0.5, scale: 0.62 },
  hat_cooking_pot: { dx: 0, dy: -200, anchorY: 0.5, scale: 0.56 },
  hat_ranger_feather: { dx: 0, dy: -196, anchorY: 0.5, scale: 0.6 },
  hat_paper_crown: { dx: 0, dy: -206, anchorY: 0.5, scale: 0.42 },
  hat_nightcap: { dx: 0, dy: -200, anchorY: 0.5, scale: 0.56 },

  // 3차 보강 정면 15° 통일 모자/투구 (hatf_*)
  hatf_knight_open: { dx: 0, dy: -174, anchorY: 0.5, scale: 0.68 },
  hatf_paladin_circlet: { dx: 0, dy: -182, anchorY: 0.5, scale: 0.62 },
  hatf_dwarf_horned: { dx: 0, dy: -180, anchorY: 0.5, scale: 0.68 },
  hatf_barbarian_band: { dx: 0, dy: -178, anchorY: 0.5, scale: 0.64 },
  hatf_assassin_hood: { dx: 0, dy: -148, anchorY: 0.5, scale: 0.78 },
  hatf_cleric_coif: { dx: 0, dy: -148, anchorY: 0.5, scale: 0.76 },
  hatf_ranger_feather: { dx: 0, dy: -188, anchorY: 0.5, scale: 0.66 },
  hatf_wizard_star: { dx: 0, dy: -196, anchorY: 0.5, scale: 0.7 },
  hatf_wizard_patched: { dx: 0, dy: -196, anchorY: 0.5, scale: 0.7 },
  hatf_cooking_pot: { dx: 0, dy: -196, anchorY: 0.5, scale: 0.62 },
  hatf_paper_crown: { dx: 0, dy: -202, anchorY: 0.5, scale: 0.52 },
  hatf_nightcap: { dx: 0, dy: -194, anchorY: 0.5, scale: 0.62 },
  hatf_straw_hat: { dx: 0, dy: -192, anchorY: 0.5, scale: 0.68 },
  hatf_merchant_beret: { dx: 0, dy: -192, anchorY: 0.5, scale: 0.66 },
  hatf_pirate_bicorne: { dx: 0, dy: -194, anchorY: 0.5, scale: 0.68 },
  hatf_smith_goggles: { dx: 0, dy: -182, anchorY: 0.5, scale: 0.64 },

  // traitProp
  prop_mouth_rose: { dx: 16, dy: -116, scale: 0.3 },
  prop_eye_monocle: { dx: 8, dy: -144, scale: 0.38 },
  prop_eye_heart_glasses: { dx: 4, dy: -144, scale: 0.44 },
  prop_eye_eyepatch: { dx: 6, dy: -144, scale: 0.38 },
  prop_eye_spiral_glasses: { dx: 4, dy: -144, scale: 0.44 },
  prop_forehead_talisman: { dx: 4, dy: -168, scale: 0.36 },
  prop_cheek_bandage: { dx: -14, dy: -128, scale: 0.36 },
  prop_head_halo: { dx: 0, dy: -210, scale: 0.44 },

  // comicFx (1차 & 2차)
  fx_gloom_cloud: { dx: 0, dy: -212, scale: 0.46 },
  fx_stun_stars: { dx: 0, dy: -212, scale: 0.46 },
  fx_hearts: { dx: 54, dy: -180, scale: 0.4 },
  fx_sweat_drops: { dx: 54, dy: -178, scale: 0.4 },
  fx_anger_vein: { dx: 54, dy: -182, scale: 0.4 },
  fx_escaping_ghost: { dx: 54, dy: -182, scale: 0.42 },
  fx_floating_coins: { dx: 54, dy: -180, scale: 0.42 },
  fx_bubbles: { dx: 54, dy: -180, scale: 0.42 },

  fx2_chuuni_flame: { dx: -30, dy: -164, scale: 0.42 },
  fx2_snot_bubble: { dx: 18, dy: -126, scale: 0.28 },
  fx2_star_burst: { dx: 76, dy: -198, scale: 0.34 },
  fx2_white_flag: { dx: 56, dy: -116, scale: 0.46 },
  fx2_angry_steam: { dx: 52, dy: -176, scale: 0.42 },
  fx2_clang_spark: { dx: 0, dy: -206, scale: 0.46 },
  fx2_waterfall_tears: { dx: 4, dy: -134, scale: 0.42 },
  fx2_empty_wallet: { dx: 54, dy: -172, scale: 0.42 },
  fx2_broken_heart: { dx: 54, dy: -182, scale: 0.4 },
  fx2_beer_mug: { dx: 56, dy: -166, scale: 0.4 },
  fx2_gold_pouch: { dx: 56, dy: -166, scale: 0.4 },
  fx2_exclaim: { dx: 48, dy: -190, scale: 0.4 },
  fx2_question: { dx: 48, dy: -190, scale: 0.4 },
  fx2_zzz: { dx: 54, dy: -190, scale: 0.42 },
  fx2_speech_bubble: { dx: 58, dy: -194, scale: 0.48 },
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
    resolved.scaleX = (resolved.scaleX ?? 1) * 1.16;
  }
  if (slot === 'outfit' && bodyId === 'body_slim') {
    resolved.scaleX = (resolved.scaleX ?? 1) * 0.88;
  }
  return resolved;
}

/** 귀·뿔이 이미 그려진 두상 목록 — 1차 별도 raceHead 자동 숨김 */
export function headIncludesRaceFeatures(headId?: string): boolean {
  if (!headId) return false;
  return (
    headId.startsWith('head_elf_') ||
    headId.startsWith('head_tiefling_') ||
    headId.startsWith('head_beast_')
  );
}
