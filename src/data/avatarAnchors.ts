import type { ClassId, RaceId } from '../types/game';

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
  | 'comicFx';

/** 스튜디오에서 조정하는 슬롯별 보정값. 기준점 정합 결과에 더해지는 상대값이다. */
export interface SlotAnchorConfig {
  dx: number;
  dy: number;
  /** 배율 (1 = 정합된 크기 그대로) */
  scale: number;
}

export const DEFAULT_SLOT_ADJUST: SlotAnchorConfig = { dx: 0, dy: 0, scale: 1 };

/** 모든 파츠 PNG를 이 크기의 정사각 좌표계로 환산해 다룬다. */
export const AVATAR_CANVAS_SIZE = 256;

/**
 * 리그 좌표계: 원점 = 두 발 사이 지면, y는 위로 갈수록 음수, 두개골 폭 = 100.
 *
 * 크롭 파이프라인이 모든 파츠를 220px로 꽉 채워 저장하므로 PNG 중심이나 크기에는 의미가 없다.
 * 그래서 파츠마다 실측한 해부학 기준점(눈·턱·챙·어깨)을 아래 리그 지점에 맞춘다.
 */
export const RIG = {
  skullWidth: 100,
  chinY: -116,
  torsoX: 2,
  collarY: -127,
  /** 눈 중심에서 모자 챙(앞면 아래 끝)까지의 높이 */
  browLift: 17,
  shoulderNear: { x: -37, y: -103 },
  shoulderFar: { x: 39, y: -103 },
  /** 정지 자세에서 팔을 몸 바깥으로 벌리는 각도(rad) */
  armSpread: 0.2,
  tailRoot: { x: -10, y: -40 },
  faceScale: 0.35,
  outfitScale: 0.47,
  bootsScale: 0.35,
  armScale: 0.36,
} as const;

/** 프레임형 아바타(SdAvatar)에서 리그를 256 캔버스에 앉히는 배율과 지면 위치 */
export const AVATAR_STAGE = { scale: 0.84, footX: 128, footY: 249 } as const;

/** 작은 초상(목록·원형)에서 얼굴이 보이도록 머리와 어깨만 확대하는 배율과 기준점 (256 프레임 좌표) */
export const AVATAR_PORTRAIT = { scale: 1.55, originX: 134, originY: 78, shiftY: 14 } as const;

export const SLOT_Z: Record<AvatarSlotKey, number> = {
  back: 0,
  body: 1,
  arms: 1.2, // 소매가 어깨 절단면을 덮도록 복장 뒤에 둔다
  boots: 1.5,
  outfit: 2,
  head: 3,
  raceHead: 4,
  hair: 5,
  face: 6,
  traitProp: 7,
  hat: 8,
  comicFx: 9,
};

/* ------------------------------------------------------------------ */
/* 파츠별 실측 기준점 (모두 256px PNG 좌표)                                  */
/* ------------------------------------------------------------------ */

export interface HeadMarks {
  /** 귀를 뺀 두개골 중심 x와 폭 */
  cx: number;
  w: number;
  top: number;
  chin: number;
  eyeX: number;
  eyeY: number;
  /** 수인: 표정에서는 눈만 쓰고, 코끝이 여기 오도록 전용 코·입(muzzle_*)을 붙인다 */
  muzzle?: { x: number; y: number; scale: number };
  /** 어깨 뒤로 넘어가는 머리카락 그림(`<id>_back`)이 따로 있다 */
  backHair?: boolean;
  /** 수염이 입을 덮어 표정은 눈만 쓴다 */
  beard?: boolean;
}

const HUMAN: HeadMarks = { cx: 129, w: 192, top: 18, chin: 236, eyeX: 142, eyeY: 138 };
const ELF: HeadMarks = { cx: 134, w: 160, top: 36, chin: 219, eyeX: 148, eyeY: 128 };

export const HEAD_MARKS: Record<string, HeadMarks> = {
  head_human_peach: HUMAN,
  head_human_pale: HUMAN,
  head_human_tan: { ...HUMAN, w: 188, eyeX: 146, eyeY: 132 },
  head_human_veteran: { ...HUMAN, w: 188, eyeX: 146, eyeY: 132 },
  head_elf_fair: ELF,
  head_elf_wood: ELF,
  head_dwarf_rosy: { cx: 130, w: 190, top: 20, chin: 233, eyeX: 148, eyeY: 120 },
  head_dwarf_older: { cx: 132, w: 190, top: 18, chin: 236, eyeX: 146, eyeY: 120 },
  head_orc_olive: { cx: 136, w: 174, top: 21, chin: 233, eyeX: 150, eyeY: 120 },
  head_orc_scarred: { cx: 136, w: 174, top: 21, chin: 233, eyeX: 150, eyeY: 120 },
  head_tiefling_crimson: { cx: 141, w: 160, top: 60, chin: 236, eyeX: 153, eyeY: 142 },
  head_tiefling_violet: { cx: 135, w: 160, top: 58, chin: 236, eyeX: 149, eyeY: 142 },
  head_beast_wolf_silver: { cx: 130, w: 186, top: 50, chin: 232, eyeX: 151, eyeY: 142, muzzle: { x: 178, y: 187, scale: 0.95 } },
  head_beast_wolf_dark: { cx: 130, w: 186, top: 50, chin: 234, eyeX: 154, eyeY: 138, muzzle: { x: 180, y: 185, scale: 0.95 } },
  head_beast_fox_orange: { cx: 130, w: 186, top: 60, chin: 236, eyeX: 150, eyeY: 140, muzzle: { x: 173, y: 193, scale: 0.8 } },
  head_beast_bear_tawny: { cx: 128, w: 196, top: 38, chin: 227, eyeX: 146, eyeY: 116, muzzle: { x: 169, y: 162, scale: 1 } },
};
export const DEFAULT_HEAD_MARKS = HUMAN;

/** 완성형 머리(unit_*)의 공통 규격: 모두 두개골 폭 100, 중심 x 128, 턱 y 197 (scripts/unit_heads.py) */
const unit = (eyeX: number, eyeY: number, extra: Partial<HeadMarks> = {}): HeadMarks => ({
  cx: 128, w: 100, top: 80, chin: 197, eyeX, eyeY, ...extra,
});

/** 용병 고유의 완성형 머리. 머리카락·귀·뿔·모자가 한 장에 그려져 있고 눈·코·입만 비어 있다. */
export interface UnitHead {
  /** 이 머리의 주인. 없으면 종족·직업이 맞는 다른 용병에게 쓴다 */
  mercId?: string;
  match?: { raceId: RaceId; classId: ClassId };
  baseHead: string;
  marks: HeadMarks;
}
export const UNIT_HEADS: Record<string, UnitHead> = {
  unit_garend: { mercId: 'm1', baseHead: 'head_human_tan', marks: unit(144, 145) },
  unit_silvana: { mercId: 'm2', baseHead: 'head_elf_fair', marks: unit(141, 146, { backHair: true }) },
  unit_torgrim: { mercId: 'm3', baseHead: 'head_dwarf_older', marks: unit(149, 137, { beard: true, backHair: true }) },
  unit_gromsh: { mercId: 'm4', baseHead: 'head_orc_olive', marks: unit(136, 132) },
  unit_kaira: { mercId: 'm5', baseHead: 'head_beast_fox_orange', marks: unit(139, 145, { backHair: true, muzzle: { x: 151, y: 174, scale: 0.43 } }) },
  unit_maljara: { mercId: 'm6', baseHead: 'head_tiefling_crimson', marks: unit(139, 146, { backHair: true }) },
  unit_lianna: { mercId: 'm7', baseHead: 'head_elf_wood', marks: unit(141, 146, { backHair: true }) },
  unit_brunhilda: { mercId: 'm8', baseHead: 'head_dwarf_rosy', marks: unit(137, 138) },
  // 영입 후보
  unit_valentin: { mercId: 'sc_1', baseHead: 'head_human_pale', marks: unit(135, 146) },
  unit_nira: { mercId: 'sc_2', baseHead: 'head_beast_wolf_silver', marks: unit(139, 149, { muzzle: { x: 154, y: 173, scale: 0.51 } }) },
  unit_zargas: { mercId: 'sc_3', baseHead: 'head_tiefling_crimson', marks: unit(136, 138) },
  // 새 얼굴
  unit_wolf_warrior: { match: { raceId: 'beastkin', classId: 'warrior' }, baseHead: 'head_beast_wolf_dark', marks: unit(141, 145, { muzzle: { x: 155, y: 171, scale: 0.51 } }) },
  unit_bear_barbarian: { match: { raceId: 'beastkin', classId: 'barbarian' }, baseHead: 'head_beast_bear_tawny', marks: unit(137, 140, { muzzle: { x: 149, y: 164, scale: 0.51 } }) },
  unit_orc_shaman: { match: { raceId: 'orc', classId: 'mage' }, baseHead: 'head_orc_scarred', marks: unit(136, 132) },
  unit_veteran_archer: { match: { raceId: 'human', classId: 'archer' }, baseHead: 'head_human_veteran', marks: unit(137, 142) },
  unit_violet_mage: { match: { raceId: 'tiefling', classId: 'mage' }, baseHead: 'head_tiefling_violet', marks: unit(137, 138) },
};
for (const [id, u] of Object.entries(UNIT_HEADS)) HEAD_MARKS[id] = u.marks;

export const isUnitHead = (headId?: string): boolean => !!headId && headId in UNIT_HEADS;
export const unitHeadFor = (mercId?: string, raceId?: RaceId, classId?: ClassId): string | undefined => {
  const ids = Object.keys(UNIT_HEADS);
  return (
    (mercId && ids.find((id) => UNIT_HEADS[id].mercId === mercId)) ||
    ids.find((id) => UNIT_HEADS[id].match?.raceId === raceId && UNIT_HEADS[id].match?.classId === classId && !!raceId)
  );
};
/** 사람 두개골에 맞춘 머리카락은 수인의 귀·털과 맞지 않는다 */
export const headAllowsHair = (headId?: string): boolean => !headId?.startsWith('head_beast_');

/** 표정별 두 눈의 중심 y와, 눈만 쓸 때 잘라낼 아래 경계 y */
export const FACE_MARKS: Record<string, { eyeY: number; eyesEnd?: number }> = {
  face_default_aloof: { eyeY: 117 },
  face_default_cheeky: { eyeY: 116 },
  face_default_cheerful_f: { eyeY: 117 },
  face_default_derpy: { eyeY: 117 },
  face_default_fang_cat: { eyeY: 112 },
  face_default_freckles: { eyeY: 113 },
  face_default_grumpy: { eyeY: 107, eyesEnd: 130 },
  face_default_heroic: { eyeY: 106 },
  face_default_nervous: { eyeY: 116 },
  face_default_orc_tusk: { eyeY: 100, eyesEnd: 116 },
  face_default_rookie: { eyeY: 114 },
  face_default_scarred: { eyeY: 107 },
  face_default_serene: { eyeY: 110 },
  face_default_sleepy: { eyeY: 110 },
  face_default_smirk: { eyeY: 109 },
  face_default_stoic: { eyeY: 96 },
  face_berserk_rage: { eyeY: 94, eyesEnd: 127 },
  face_coin_greedy: { eyeY: 103, eyesEnd: 142 },
  face_deadpan: { eyeY: 106 },
  face_drunk_dizzy: { eyeY: 110, eyesEnd: 158 },
  face_fierce_grit: { eyeY: 97 },
  face_heart_eyes: { eyeY: 110, eyesEnd: 150 },
  face_hit_wince: { eyeY: 99, eyesEnd: 124 },
  face_ko_xx: { eyeY: 102, eyesEnd: 142 },
  face_overworked: { eyeY: 110, eyesEnd: 155 },
  face_panic_terror: { eyeY: 111, eyesEnd: 146 },
  face_peaceful_sleep: { eyeY: 124 },
  face_sly_cat: { eyeY: 135 },
  face_soul_shock: { eyeY: 95, eyesEnd: 134 },
  face_star_hype: { eyeY: 114, eyesEnd: 146 },
  face_teary_puppy: { eyeY: 112, eyesEnd: 240 },
  face_wink_smug: { eyeY: 109 },
};
export const DEFAULT_FACE_MARKS = { eyeY: 110 };

/** muzzle_* PNG에서 코 중심 */
export const MUZZLE_PIVOT = { x: 128, y: 110 } as const;

const MUZZLE_BY_FACE: Record<string, string> = {
  face_default_cheeky: 'smile',
  face_default_cheerful_f: 'laugh',
  face_default_derpy: 'sleepy',
  face_default_fang_cat: 'smile',
  face_default_grumpy: 'pout',
  face_default_heroic: 'smile',
  face_default_nervous: 'worry',
  face_default_orc_tusk: 'snarl',
  face_default_scarred: 'pout',
  face_default_sleepy: 'sleepy',
  face_default_smirk: 'smile',
  face_berserk_rage: 'snarl',
  face_coin_greedy: 'laugh',
  face_drunk_dizzy: 'worry',
  face_fierce_grit: 'snarl',
  face_heart_eyes: 'laugh',
  face_hit_wince: 'snarl',
  face_ko_xx: 'worry',
  face_overworked: 'worry',
  face_panic_terror: 'shock',
  face_peaceful_sleep: 'sleepy',
  face_sly_cat: 'smile',
  face_soul_shock: 'shock',
  face_star_hype: 'laugh',
  face_teary_puppy: 'worry',
  face_wink_smug: 'smile',
};

/** 표정에 어울리는 수인 코·입 파츠 */
export function muzzleForFace(faceId: string): string {
  return `muzzle_${MUZZLE_BY_FACE[faceId] ?? 'neutral'}`;
}

/**
 * 모자: 머리가 들어가는 구멍의 중심 x·폭 w와, 이마에 닿는 앞챙 아래 끝 y.
 * fit은 두개골 대비 여유(1보다 크면 헐렁), lift는 챙을 눈썹보다 더 올리는 양.
 */
export interface HatMarks {
  cx: number;
  w: number;
  brimY: number;
  fit?: number;
  lift?: number;
  /** 얼굴 구멍을 얼굴 중심에 맞추는 후드형 */
  hood?: boolean;
}

export const HAT_MARKS: Record<string, HatMarks> = {
  hatf_knight_open: { cx: 128, w: 156, brimY: 152, fit: 1.1 },
  hatf_paladin_circlet: { cx: 128, w: 158, brimY: 136, fit: 1.1 },
  hatf_dwarf_horned: { cx: 128, w: 160, brimY: 142, fit: 1.1 },
  hatf_barbarian_band: { cx: 128, w: 172, brimY: 164, fit: 1.1 },
  hatf_smith_goggles: { cx: 128, w: 166, brimY: 112, fit: 1.08 },
  hatf_assassin_hood: { cx: 128, w: 117, brimY: 128, hood: true },
  hatf_cleric_coif: { cx: 128, w: 117, brimY: 128, hood: true },
  hatf_ranger_feather: { cx: 108, w: 168, brimY: 182, fit: 1.12 },
  hatf_wizard_star: { cx: 127, w: 128, brimY: 156, fit: 1.06 },
  hatf_wizard_patched: { cx: 127, w: 128, brimY: 156, fit: 1.06 },
  hatf_cooking_pot: { cx: 98, w: 154, brimY: 160, fit: 1.08 },
  hatf_paper_crown: { cx: 128, w: 190, brimY: 178, fit: 0.9, lift: 12 },
  hatf_nightcap: { cx: 92, w: 150, brimY: 138, fit: 1.1 },
  hatf_straw_hat: { cx: 128, w: 128, brimY: 128, fit: 1.06 },
  hatf_merchant_beret: { cx: 124, w: 150, brimY: 156, fit: 1.1 },
  hatf_pirate_bicorne: { cx: 128, w: 128, brimY: 130, fit: 1.06 },
};
export const DEFAULT_HAT_MARKS: HatMarks = { cx: 128, w: 165, brimY: 170, fit: 1.08 };

/** 헤어: 원본 시트에서 마네킹 머리(폭 100)와 같은 축척으로 환산한 두개골 중심·폭·눈높이 */
export const HAIR_MARKS: Record<string, { cx: number; w: number; eyeY: number }> = {
  hair_spiky_tint: { cx: 126, w: 158, eyeY: 146 },
  hair_topknot_bone: { cx: 140, w: 150, eyeY: 150 },
  hair_punk_mohawk: { cx: 128, w: 152, eyeY: 146 },
  hair_dwarf_beard: { cx: 138, w: 128, eyeY: 100 },
  hair_short_brown: { cx: 128, w: 152, eyeY: 146 },
  hair_long_blonde: { cx: 128, w: 152, eyeY: 146 },
  hair_bob_red: { cx: 128, w: 152, eyeY: 146 },
  hair_ponytail_black: { cx: 128, w: 152, eyeY: 146 },
};
export const DEFAULT_HAIR_MARKS = { cx: 128, w: 150, eyeY: 146 };

type Point = readonly [number, number];
/** 좌우 팔이 한 장에 들어 있으므로 반으로 나눠 각 어깨 관절 [가까운 팔, 먼 팔]에 건다. */
export interface ArmMarks {
  near: Point;
  far: Point;
  /** 맨팔(arm_base_idle) 대비 원본 시트 축척 비율 */
  ratio: number;
  /** 소매·완갑만 있어 피부색 맨팔(arm_base_fist)을 밑에 깔아야 하는 파츠 */
  needsBase?: boolean;
}

/** draft_sheets.py의 팔: 모든 소매가 맨팔(arm_base_fist)과 같은 자리에 그려져 있다 */
const DRAFT_ARM: ArmMarks = { near: [82, 50], far: [176, 50], ratio: 1 };

export const ARM_MARKS: Record<string, ArmMarks> = {
  arm_base_idle: { near: [82, 50], far: [178, 50], ratio: 1 },
  arm_base_cheer: { near: [90, 98], far: [166, 98], ratio: 1 },
  arm_base_ready: { near: [66, 76], far: [160, 76], ratio: 1 },
  arm_paladin_gauntlet: { near: [80, 72], far: [179, 72], ratio: 1.07 },
  arm_knight_gauntlet: { near: [80, 72], far: [174, 72], ratio: 1.07 },
  arm_base_fist: DRAFT_ARM,
  arm_ranger_leaf: { ...DRAFT_ARM, needsBase: true },
  arm_rogue_bracer: { ...DRAFT_ARM, needsBase: true },
  arm_barbarian_fur: { ...DRAFT_ARM, needsBase: true },
  arm_wizard_star: { ...DRAFT_ARM, needsBase: true },
  arm_wizard_patched: { ...DRAFT_ARM, needsBase: true },
  arm_tavern_apron: { ...DRAFT_ARM, needsBase: true },
};

/** 옷·바지·신발을 한 장으로 그린 완성형 몸통. 옷과 신발이 이 조합일 때 조각 대신 쓴다.
 * shoulder: 소매가 넓은 옷에서 팔 윗부분이 밖으로 나오지 않게 어깨를 안쪽·아래로 옮기고 그만큼 더 벌린다. */
export const BODY_SETS: Record<string, { boots: string; setId: string; shoulder?: { dx: number; dy: number; spread: number } }> = {
  outfit_paladin: { boots: 'boot_paladin_greaves', setId: 'set_paladin' },
  outfit_knight: { boots: 'boot_knight_iron', setId: 'set_knight' },
  outfit_assassin: { boots: 'boot_rogue_stealth', setId: 'set_assassin' },
  outfit_ranger: { boots: 'boot_rogue_stealth', setId: 'set_ranger' },
  outfit_wizard: { boots: 'boot_wizard_star', setId: 'set_wizard', shoulder: { dx: 8, dy: 6, spread: 0.16 } },
  outfit_wizard_patched: { boots: 'boot_wizard_patched', setId: 'set_wizard_patched', shoulder: { dx: 10, dy: 6, spread: 0.2 } },
  outfit_barbarian: { boots: 'boot_barbarian_fur', setId: 'set_barbarian' },
  outfit_tavern_apron: { boots: 'boot_rogue_stealth', setId: 'set_tavern', shoulder: { dx: 7, dy: 6, spread: 0.12 } },
};
/** 완성형 몸통의 공통 규격 (scripts/unit_bodies.py) */
export const BODY_SET_MARKS = { cx: 128, soleY: 236, scale: 1 / 1.6 } as const;

/** 신발 바닥 y */
export const BOOT_SOLE_Y: Record<string, number> = {
  leg_base_bare: 204,
  boot_paladin_greaves: 212,
  boot_knight_iron: 212,
  boot_rogue_stealth: 199,
  boot_barbarian_fur: 201,
  boot_wizard_star: 206,
  boot_wizard_patched: 206,
};

/** 눈 중심 기준 얼굴 소품 오프셋 */
export const PROP_OFFSETS: Record<string, { dx: number; dy: number; scale: number }> = {
  prop_mouth_rose: { dx: 2, dy: 31, scale: 0.28 },
  prop_eye_monocle: { dx: 20, dy: 3, scale: 0.2 },
  prop_eye_heart_glasses: { dx: 0, dy: 0, scale: 0.35 },
  prop_eye_eyepatch: { dx: 19, dy: 0, scale: 0.22 },
  prop_eye_spiral_glasses: { dx: 0, dy: 0, scale: 0.36 },
  prop_forehead_talisman: { dx: 2, dy: -26, scale: 0.24 },
  prop_cheek_bandage: { dx: -28, dy: 20, scale: 0.16 },
  prop_head_halo: { dx: -6, dy: -78, scale: 0.38 },
  fx2_snot_bubble: { dx: 14, dy: 20, scale: 0.22 },
  fx2_waterfall_tears: { dx: 0, dy: 14, scale: 0.35 },
};

/** 코믹 FX 위치 (256 프레임 좌표). 얼굴을 가리지 않게 모서리에 둔다. */
export const FX_FRAME_POS: Record<string, { x: number; y: number; scale: number }> = {
  fx_gloom_cloud: { x: 128, y: 34, scale: 0.32 },
  fx_stun_stars: { x: 128, y: 34, scale: 0.32 },
  fx2_clang_spark: { x: 128, y: 34, scale: 0.32 },
  fx2_chuuni_flame: { x: 42, y: 46, scale: 0.28 },
  fx2_white_flag: { x: 212, y: 110, scale: 0.34 },
  fx2_speech_bubble: { x: 212, y: 46, scale: 0.32 },
};
export const DEFAULT_FX_POS = { x: 213, y: 50, scale: 0.28 };

/** 귀·뿔이 이미 그려진 두상 목록 — 1차 별도 raceHead 자동 숨김 */
export function headIncludesRaceFeatures(headId?: string): boolean {
  if (!headId) return false;
  return (
    headId.startsWith('unit_') ||
    headId.startsWith('head_elf_') ||
    headId.startsWith('head_tiefling_') ||
    headId.startsWith('head_beast_')
  );
}
