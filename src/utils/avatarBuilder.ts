import { UNIT_HEADS, headIncludesRaceFeatures, isUnitHead, unitHeadFor } from '../data/avatarAnchors';
import { useAvatarStudioStore } from '../store/useAvatarStudioStore';
import type {
  ClassId,
  MercAppearance,
  Mercenary,
  MercenaryPersonality,
  RaceId,
} from '../types/game';

/** 두상별 피부 틴트 팔레트 (목·팔·다리 톤 동기화) */
export const HEAD_SKIN_TINTS: Record<string, string> = {
  head_human_peach: '#FFE8C2',
  head_human_tan: '#FBBD92',
  head_human_pale: '#FFF7E1',
  head_human_veteran: '#E8AD86',
  head_elf_fair: '#FFFFE8',
  head_elf_wood: '#FFC792',
  head_dwarf_rosy: '#FFDEBB',
  head_dwarf_older: '#F6B489',
  head_orc_olive: '#B5C172',
  head_orc_scarred: '#8A9D6A',
  head_tiefling_crimson: '#F15C57',
  head_tiefling_violet: '#C79ED9',
  head_beast_wolf_silver: '#B8BCC4',
  head_beast_wolf_dark: '#5E626A',
  head_beast_fox_orange: '#DA7F38',
  head_beast_bear_tawny: '#9D6E48',
};

export const RACE_SKIN_TINTS: Record<RaceId, string> = {
  human: '#F2C9A8',
  elf: '#F6E2CE',
  dwarf: '#E5A888',
  orc: '#6F994D',
  beastkin: '#B8BCC4',
  tiefling: '#B83232',
};

export const HEAD_IDS_BY_RACE: Record<RaceId, string[]> = {
  human: ['head_human_peach', 'head_human_tan', 'head_human_pale', 'head_human_veteran'],
  elf: ['head_elf_fair', 'head_elf_wood'],
  dwarf: ['head_dwarf_rosy', 'head_dwarf_older'],
  orc: ['head_orc_olive', 'head_orc_scarred'],
  tiefling: ['head_tiefling_crimson', 'head_tiefling_violet'],
  beastkin: [
    'head_beast_wolf_silver',
    'head_beast_wolf_dark',
    'head_beast_fox_orange',
    'head_beast_bear_tawny',
  ],
};

export const ALL_HEAD_IDS = Object.values(HEAD_IDS_BY_RACE).flat();

const HUMANOID_HAIR_IDS = [
  'hair_spiky_tint', 'hair_short_brown', 'hair_long_blonde', 'hair_bob_red', 'hair_ponytail_black',
];

export const ALL_DEFAULT_FACE_IDS = [
  'face_default_heroic', 'face_default_cheerful_f', 'face_default_rookie', 'face_default_smirk',
  'face_default_stoic', 'face_default_grumpy', 'face_default_serene', 'face_default_aloof',
  'face_default_derpy', 'face_default_sleepy', 'face_default_cheeky', 'face_default_nervous',
  'face_default_orc_tusk', 'face_default_fang_cat', 'face_default_freckles', 'face_default_scarred',
];

export const ALL_COMICS2_IDS = [
  'fx2_chuuni_flame', 'fx2_snot_bubble', 'fx2_star_burst', 'fx2_white_flag',
  'fx2_angry_steam', 'fx2_clang_spark', 'fx2_speed_lines', 'fx2_waterfall_tears',
  'fx2_empty_wallet', 'fx2_broken_heart', 'fx2_beer_mug', 'fx2_gold_pouch',
  'fx2_exclaim', 'fx2_question', 'fx2_zzz', 'fx2_speech_bubble',
];

/** 머리 전체를 감싸는 후드/두건: 수염 포함 모든 hair 숨김 */
const HOOD_HAT_IDS = ['hat_assassin_hood', 'hatf_assassin_hood', 'hatf_cleric_coif'];
/** 머리를 덮는 투구: 수염 외 hair 숨김 */
const HELM_HAT_IDS = ['hat_knight_helm', 'hat_dwarf_helm', 'hatf_knight_open', 'hatf_dwarf_horned'];
/** 머리 위에 얹기만 해서 머리카락이 그대로 보이는 모자 */
const OPEN_HAT_IDS = ['hat_paper_crown', 'hatf_paper_crown'];

/** 모자×헤어 겹침 규칙. clipAtBrim이면 모자 챙 위쪽 머리카락을 잘라낸다. */
export function resolveHairUnderHat(hatId?: string, hairId?: string): { partId?: string; clipAtBrim: boolean } {
  if (!hairId || (hatId && HOOD_HAT_IDS.includes(hatId))) return { clipAtBrim: false };
  if (!hatId || OPEN_HAT_IDS.includes(hatId)) return { partId: hairId, clipAtBrim: false };
  if (HELM_HAT_IDS.includes(hatId) && hairId !== 'hair_dwarf_beard') return { clipAtBrim: false };
  return { partId: hairId, clipAtBrim: true };
}

/** 투구 착용 시 눈을 가리는 안경/안대 소품은 숨김 */
export function resolveTraitPropUnderHat(hatId?: string, propId?: string): string | undefined {
  return hatId && HELM_HAT_IDS.includes(hatId) && propId?.startsWith('prop_eye_') ? undefined : propId;
}

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export interface AvatarRecipeInput {
  id?: string;
  name?: string;
  raceId: RaceId;
  classId: ClassId;
  personality?: MercenaryPersonality;
  fatigue?: number;
  injury?: number;
  facility?: Mercenary['facility'];
  appearance?: MercAppearance;
}

/**
 * 종족 × 직업 × 성격 × 상태를 2차 확장 모듈형 B급 SD 파츠 레시피로 자동 매핑.
 * - headId + defaultFaceId 필수 포함
 * - head_elf_* / head_tiefling_* / head_beast_* 일 때 중복 raceHead 자동 숨김
 * - 평소에는 faces_default/*, 특수 성격/상태 변화 시에만 1차 faces/* 오버라이드
 */
export function buildMercAppearance(input: AvatarRecipeInput): MercAppearance {
  if (input.appearance) return input.appearance;

  const seed = hashSeed(`${input.id ?? ''}:${input.name ?? ''}:${input.raceId}:${input.classId}`);
  const { raceId, classId, personality, fatigue = 0, injury = 0, facility } = input;
  const temp = personality?.combatTemperament;
  const habit = personality?.loungeHabit;
  const quirks = personality?.quirks ?? [];

  // 1) 체형 (body)
  let bodyId: MercAppearance['bodyId'] = 'body_standard';
  if (raceId === 'dwarf' || raceId === 'orc') {
    bodyId = 'body_stocky';
  } else if (raceId === 'elf' || classId === 'rogue' || classId === 'archer') {
    bodyId = 'body_slim';
  }

  // 2) 종족별 B급 SD 두상 (headId) + 피부색 동기화
  const headPool = HEAD_IDS_BY_RACE[raceId];
  const isFemaleDwarf = raceId === 'dwarf' && (input.name?.includes('힐다') || input.id === 'm8');
  const headId = isFemaleDwarf ? 'head_dwarf_rosy' : headPool[seed % headPool.length];
  const skinTint = HEAD_SKIN_TINTS[headId] ?? RACE_SKIN_TINTS[raceId];

  // 3) 복장 (outfit) + 3차 보강 팔/손/다리 (arms / boots)
  let outfitId = 'outfit_basic_tunic';
  let armsId = 'arm_base_idle';
  let bootsId = 'leg_base_bare';
  if (classId === 'warrior') {
    const isPal = temp === 'stoic_mind' || seed % 3 === 0;
    outfitId = isPal ? 'outfit_paladin' : 'outfit_knight';
    armsId = isPal ? 'arm_paladin_gauntlet' : 'arm_knight_gauntlet';
    bootsId = isPal ? 'boot_paladin_greaves' : 'boot_knight_iron';
  } else if (classId === 'rogue') {
    outfitId = 'outfit_assassin';
    armsId = 'arm_rogue_bracer';
    bootsId = 'boot_rogue_stealth';
  } else if (classId === 'archer') {
    outfitId = 'outfit_ranger';
    armsId = 'arm_ranger_leaf';
    bootsId = 'boot_rogue_stealth';
  } else if (classId === 'mage') {
    const isPatched = raceId === 'orc' || quirks.includes('greedy') || quirks.includes('heirloom_refusal');
    outfitId = isPatched ? 'outfit_wizard_patched' : 'outfit_wizard';
    armsId = isPatched ? 'arm_wizard_patched' : 'arm_wizard_star';
    bootsId = isPatched ? 'boot_wizard_patched' : 'boot_wizard_star';
  } else if (classId === 'barbarian') {
    outfitId = 'outfit_barbarian';
    armsId = 'arm_barbarian_fur';
    bootsId = 'boot_barbarian_fur';
  }
  if (classId === 'cleric') {
    outfitId = 'outfit_paladin';
    armsId = 'arm_paladin_gauntlet';
    bootsId = 'boot_wizard_star';
  } else if (classId === 'bannerman') {
    outfitId = 'outfit_knight';
    armsId = 'arm_knight_gauntlet';
    bootsId = 'boot_knight_iron';
  }
  if (habit === 'drunkard' && facility === 'lounge') {
    outfitId = 'outfit_tavern_apron';
    armsId = 'arm_tavern_apron';
    bootsId = 'boot_rogue_stealth';
  }

  // 4) 종족 머리/등 파츠 (head에 뿔/귀가 이미 그려진 경우 raceHead 자동 숨김)
  let raceHeadId: string | undefined;
  let backId: string | undefined;
  if (raceId === 'tiefling') {
    backId = temp === 'stoic_mind' && seed % 2 === 0 ? 'back_angel_wings' : tailForHead(headId) ?? 'back_demon_tail';
  } else if (raceId === 'beastkin') {
    backId = tailForHead(headId);
  }
  if (!headIncludesRaceFeatures(headId)) {
    if (raceId === 'elf') raceHeadId = 'race_ear_elf';
    else if (raceId === 'tiefling') raceHeadId = 'race_horn_demon';
    else if (raceId === 'beastkin') raceHeadId = 'race_ear_wolf';
  }

  // 5) 헤어/수염 (hair)
  let hairId: string | undefined;
  if (raceId === 'dwarf') {
    hairId = isFemaleDwarf ? 'hair_spiky_tint' : 'hair_dwarf_beard';
  } else if (raceId === 'orc') {
    hairId = classId === 'mage' ? 'hair_topknot_bone' : 'hair_punk_mohawk';
  } else if (classId === 'barbarian') {
    hairId = 'hair_topknot_bone';
  } else {
    // 수인은 사람 머리카락이 귀와 겹치므로 쓰지 않고, 나머지 종족은 다섯 가지 머리 중 하나
    hairId =
      raceId === 'beastkin'
        ? undefined
        : HUMANOID_HAIR_IDS[Math.floor(seed / 7) % HUMANOID_HAIR_IDS.length];
  }

  // 6) B급 모자/투구 (정면 15° 통일 내부 투명 hatf_* 우선) — 티플링은 뿔 보호를 위해 평소 미착용
  let hatId: string | undefined;
  if (raceId !== 'tiefling') {
    if (classId === 'warrior') {
      hatId =
        raceId === 'dwarf'
          ? 'hatf_dwarf_horned'
          : temp === 'stoic_mind'
          ? 'hatf_paladin_circlet'
          : seed % 4 === 0
          ? 'hatf_paper_crown'
          : 'hatf_knight_open';
    } else if (classId === 'rogue') {
      hatId = 'hatf_assassin_hood';
    } else if (classId === 'archer') {
      hatId = 'hatf_ranger_feather';
    } else if (classId === 'mage') {
      hatId =
        raceId === 'orc' || quirks.includes('greedy')
          ? 'hatf_wizard_patched'
          : 'hatf_wizard_star';
    } else if (classId === 'cleric') {
      hatId = 'hatf_cleric_coif';
    } else if (classId === 'bannerman') {
      hatId = 'hatf_merchant_beret';
    } else if (classId === 'barbarian') {
      hatId = seed % 3 === 0 ? 'hatf_cooking_pot' : 'hatf_barbarian_band';
    }
  }
  if (facility === 'clinic' && raceId !== 'tiefling') {
    hatId = 'hatf_nightcap';
  }
  if (hatId === 'hatf_assassin_hood' || hatId === 'hat_assassin_hood' || hatId === 'hatf_cleric_coif') {
    hairId = undefined;
  }

  // 7) 기본 일상 표정 (faces_default)
  let defaultFaceId = 'face_default_heroic';
  if (raceId === 'orc') {
    defaultFaceId = 'face_default_orc_tusk';
  } else if (raceId === 'beastkin' || raceId === 'tiefling') {
    defaultFaceId = 'face_default_fang_cat';
  } else if (headId === 'head_human_veteran' || headId === 'head_dwarf_older') {
    defaultFaceId = seed % 2 === 0 ? 'face_default_grumpy' : 'face_default_scarred';
  } else if (temp === 'stoic_mind') {
    defaultFaceId = 'face_default_stoic';
  } else if (temp === 'cautious') {
    defaultFaceId = 'face_default_serene';
  } else if (temp === 'cowardly') {
    defaultFaceId = 'face_default_nervous';
  } else if (habit === 'loner') {
    defaultFaceId = 'face_default_aloof';
  } else if (habit === 'chatterbox') {
    defaultFaceId = 'face_default_cheerful_f';
  } else if (habit === 'gambler') {
    defaultFaceId = 'face_default_smirk';
  } else {
    const fallbackPool = [
      'face_default_heroic',
      'face_default_rookie',
      'face_default_derpy',
      'face_default_cheeky',
      'face_default_freckles',
    ];
    defaultFaceId = fallbackPool[seed % fallbackPool.length];
  }

  // 8) 2단 표정 스왑: 특수 성격/상태 변화일 때만 1차 faces/* 로 오버라이드
  let faceId = defaultFaceId;
  if (injury >= 65) {
    faceId = 'face_ko_xx';
  } else if (fatigue >= 75) {
    faceId = 'face_overworked';
  } else if (facility === 'clinic') {
    faceId = 'face_peaceful_sleep';
  } else if (habit === 'drunkard') {
    faceId = 'face_drunk_dizzy';
  } else if (quirks.includes('greedy')) {
    faceId = 'face_coin_greedy';
  } else if (quirks.includes('heirloom_refusal')) {
    faceId = 'face_panic_terror';
  } else if (habit === 'chatterbox' && raceId === 'tiefling') {
    faceId = 'face_wink_smug';
  } else if (temp === 'berserker') {
    faceId = 'face_berserk_rage';
  }

  // 9) 만화적 소품 (traitProp) — 투구 착용 시 눈/이마 가리는 소품 제외, 특수 눈 표정 시 안경 제외
  let traitPropId: string | undefined;
  const wearsHeavyHelm =
    hatId === 'hat_dwarf_helm' ||
    hatId === 'hat_knight_helm' ||
    hatId === 'hatf_dwarf_horned' ||
    hatId === 'hatf_knight_open' ||
    hatId === 'hatf_barbarian_band';
  const hasSpecialEyes =
    faceId === 'face_coin_greedy' ||
    faceId === 'face_drunk_dizzy' ||
    faceId === 'face_berserk_rage' ||
    faceId === 'face_ko_xx';

  if (injury >= 25) {
    traitPropId = 'prop_cheek_bandage';
  } else if (quirks.includes('greedy') && !wearsHeavyHelm && !hasSpecialEyes) {
    traitPropId = 'prop_eye_monocle';
  } else if (quirks.includes('heirloom_refusal') && !wearsHeavyHelm && !hatId) {
    traitPropId = 'prop_forehead_talisman';
  } else if (raceId === 'tiefling' && habit === 'chatterbox') {
    traitPropId = 'prop_mouth_rose';
  } else if (habit === 'gambler' && !wearsHeavyHelm && !hasSpecialEyes) {
    traitPropId = 'prop_eye_eyepatch';
  } else if (classId === 'mage' && temp === 'stoic_mind' && !hasSpecialEyes) {
    traitPropId = 'prop_eye_spiral_glasses';
  }

  // 10) 용병을 대표하는 만화 효과. 평소에는 그리지 않고 상호작용할 때만 머리 위에 띄운다
  let comicFxId: string | undefined;
  if (injury >= 65) {
    comicFxId = 'fx2_white_flag';
  } else if (fatigue >= 70) {
    comicFxId = 'fx_gloom_cloud';
  } else if (facility === 'clinic') {
    comicFxId = 'fx2_zzz';
  } else if (habit === 'drunkard') {
    comicFxId = 'fx2_beer_mug';
  } else if (quirks.includes('greedy')) {
    comicFxId = 'fx2_empty_wallet';
  } else if (temp === 'berserker') {
    comicFxId = 'fx2_angry_steam';
  } else if (temp === 'cowardly') {
    comicFxId = 'fx_sweat_drops';
  } else if (habit === 'train_maniac') {
    comicFxId = 'fx2_chuuni_flame';
  } else if (hatId === 'hat_paper_crown') {
    comicFxId = 'fx2_star_burst';
  } else if (habit === 'chatterbox') {
    comicFxId = 'fx_hearts';
  }

  const baseRecipe: MercAppearance = {
    bodyId,
    headId,
    defaultFaceId,
    outfitId,
    armsId,
    bootsId,
    raceHeadId,
    hairId,
    backId,
    faceId,
    traitPropId,
    hatId,
    comicFxId,
    skinTint,
  };

  // 사용자가 아바타 스튜디오에서 커스텀 저장한 파츠가 있으면 우선 적용
  if (input.id) {
    const custom = useAvatarStudioStore.getState().mercOverrides[input.id];
    if (custom) {
      const merged: MercAppearance = { ...baseRecipe, ...custom };
      // 완성형 머리가 있는 용병은, 스튜디오에서 일반 두상을 고른 경우에만 조각 파츠로 조립한다
      if (!custom.headId) return withUnitHead(merged, unitHeadFor(input.id, raceId, classId));
      if (isUnitHead(custom.headId)) return withUnitHead(merged, custom.headId);
      if (custom.headId && HEAD_SKIN_TINTS[custom.headId] && !custom.skinTint) {
        merged.skinTint = HEAD_SKIN_TINTS[custom.headId];
      }
      return merged;
    }
  }
  return withUnitHead(baseRecipe, unitHeadFor(input.id, raceId, classId));
}

/** 머리 색에 맞는 꼬리. 곰은 꼬리가 거의 보이지 않아 없다. */
function tailForHead(headId: string): string | undefined {
  if (headId.includes('fox')) return 'back_fox_tail';
  if (headId.includes('wolf_dark')) return 'back_wolf_tail_dark';
  if (headId.includes('wolf')) return 'back_wolf_tail';
  if (headId.includes('tiefling_violet')) return 'back_demon_tail_violet';
  if (headId.includes('tiefling')) return 'back_demon_tail';
  return undefined;
}

/** 완성형 머리로 교체한다. 머리카락·귀·모자는 이미 그려져 있으므로 조각 파츠를 뺀다. */
function withUnitHead(recipe: MercAppearance, headId?: string): MercAppearance {
  if (!headId) return recipe;
  const base = UNIT_HEADS[headId].baseHead;
  const backId = recipe.backId?.includes('_tail') ? tailForHead(base) : recipe.backId;
  return {
    ...recipe,
    headId,
    skinTint: HEAD_SKIN_TINTS[base],
    backId,
    hairId: undefined,
    hatId: undefined,
    raceHeadId: undefined,
  };
}

/** 사용자 친화적 아바타 스튜디오 파츠 카탈로그 */
export const AVATAR_PART_CATALOG = {
  heads: [...Object.keys(UNIT_HEADS), ...ALL_HEAD_IDS],
  faces: [
    ...ALL_DEFAULT_FACE_IDS,
    'face_wink_smug', 'face_coin_greedy', 'face_drunk_dizzy', 'face_deadpan',
    'face_berserk_rage', 'face_fierce_grit', 'face_star_hype', 'face_sly_cat',
    'face_panic_terror', 'face_hit_wince', 'face_soul_shock', 'face_ko_xx',
    'face_overworked', 'face_peaceful_sleep', 'face_teary_puppy', 'face_heart_eyes',
  ],
  hats: [
    'hatf_knight_open', 'hatf_paladin_circlet', 'hatf_dwarf_horned', 'hatf_barbarian_band',
    'hatf_assassin_hood', 'hatf_ranger_feather', 'hatf_wizard_star', 'hatf_wizard_patched',
    'hatf_cooking_pot', 'hatf_paper_crown', 'hatf_nightcap', 'hatf_straw_hat',
    'hatf_merchant_beret', 'hatf_cleric_coif', 'hatf_pirate_bicorne', 'hatf_smith_goggles',
  ],
  outfits: [
    'outfit_paladin', 'outfit_knight', 'outfit_assassin', 'outfit_barbarian',
    'outfit_wizard', 'outfit_wizard_patched', 'outfit_ranger', 'outfit_tavern_apron', 'outfit_basic_tunic',
  ],
  arms: [
    'arm_base_idle', 'arm_base_fist', 'arm_base_cheer', 'arm_base_ready',
    'arm_paladin_gauntlet', 'arm_knight_gauntlet', 'arm_rogue_bracer', 'arm_barbarian_fur',
    'arm_wizard_star', 'arm_wizard_patched', 'arm_ranger_leaf', 'arm_tavern_apron',
  ],
  boots: [
    'leg_base_bare', 'boot_paladin_greaves', 'boot_knight_iron', 'boot_rogue_stealth', 'boot_barbarian_fur',
    'boot_wizard_star', 'boot_wizard_patched',
  ],
  hairs: [
    'hair_spiky_tint', 'hair_dwarf_beard', 'hair_topknot_bone', 'hair_punk_mohawk',
    'hair_short_brown', 'hair_long_blonde', 'hair_bob_red', 'hair_ponytail_black',
  ],
  props: [
    'prop_mouth_rose', 'prop_eye_monocle', 'prop_forehead_talisman', 'prop_eye_heart_glasses',
    'prop_eye_eyepatch', 'prop_eye_spiral_glasses', 'prop_head_halo', 'prop_cheek_bandage',
  ],
  comics: [
    'fx_hearts', 'fx_sweat_drops', 'fx_anger_vein', 'fx_escaping_ghost',
    'fx_floating_coins', 'fx_bubbles', 'fx_stun_stars', 'fx_gloom_cloud',
    ...ALL_COMICS2_IDS,
  ],
} as const;

/** 디버그 튜닝 모달용 B급 조합 샘플 6종 */
export const AVATAR_DEBUG_SAMPLES: { label: string; input: AvatarRecipeInput }[] = [
  {
    label: '티플링+성기사+난봉꾼',
    input: {
      id: 'dbg_1',
      name: '카시안',
      raceId: 'tiefling',
      classId: 'warrior',
      personality: { combatTemperament: 'stoic_mind', loungeHabit: 'chatterbox', quirks: [] },
    },
  },
  {
    label: '오크+마법사+짠돌이',
    input: {
      id: 'dbg_2',
      name: '그롬',
      raceId: 'orc',
      classId: 'mage',
      personality: { combatTemperament: 'cautious', loungeHabit: 'gambler', quirks: ['greedy'] },
    },
  },
  {
    label: '인간+암살자+유품거부',
    input: {
      id: 'dbg_3',
      name: '레이븐',
      raceId: 'human',
      classId: 'rogue',
      personality: { combatTemperament: 'aggressive', loungeHabit: 'loner', quirks: ['heirloom_refusal'] },
    },
  },
  {
    label: '엘프+야만전사+애주가',
    input: {
      id: 'dbg_4',
      name: '실피',
      raceId: 'elf',
      classId: 'barbarian',
      personality: { combatTemperament: 'berserker', loungeHabit: 'drunkard', quirks: [] },
    },
  },
  {
    label: '수인+궁수+잠꾸러기',
    input: {
      id: 'dbg_5',
      name: '루피',
      raceId: 'beastkin',
      classId: 'archer',
      facility: 'clinic',
      personality: { combatTemperament: 'cowardly', loungeHabit: 'loner', quirks: ['nocturnal'] },
    },
  },
  {
    label: '드워프+전사+과로상태',
    input: {
      id: 'dbg_6',
      name: '토린',
      raceId: 'dwarf',
      classId: 'warrior',
      fatigue: 88,
      injury: 32,
      personality: { combatTemperament: 'aggressive', loungeHabit: 'train_maniac', quirks: ['swamp_immune'] },
    },
  },
];
