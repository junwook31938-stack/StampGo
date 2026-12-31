import { headIncludesRaceFeatures } from '../data/avatarAnchors';
import type {
  ClassId,
  MercAppearance,
  Mercenary,
  MercenaryPersonality,
  RaceId,
} from '../types/game';

/** 두상별 피부 틴트 팔레트 (목·팔·다리 톤 동기화) */
export const HEAD_SKIN_TINTS: Record<string, string> = {
  head_human_peach: '#F2C9A8',
  head_human_tan: '#D9A77F',
  head_human_pale: '#F3DFD2',
  head_human_veteran: '#DCAC86',
  head_elf_fair: '#F6E2CE',
  head_elf_wood: '#DEC09C',
  head_dwarf_rosy: '#E5A888',
  head_dwarf_older: '#D5A07D',
  head_orc_olive: '#6F994D',
  head_orc_scarred: '#5F8442',
  head_tiefling_crimson: '#B83232',
  head_tiefling_violet: '#7E4D88',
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
  const headId = headPool[seed % headPool.length];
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
    const isPatched = quirks.includes('greedy') || quirks.includes('heirloom_refusal');
    outfitId = isPatched ? 'outfit_wizard_patched' : 'outfit_wizard';
    armsId = isPatched ? 'arm_wizard_patched' : 'arm_wizard_star';
    bootsId = 'leg_base_bare';
  } else if (classId === 'barbarian') {
    outfitId = 'outfit_barbarian';
    armsId = 'arm_barbarian_fur';
    bootsId = 'boot_barbarian_fur';
  }
  if (habit === 'drunkard' && facility === 'lounge') {
    outfitId = 'outfit_tavern_apron';
    armsId = 'arm_tavern_apron';
  }

  // 4) 종족 머리/등 파츠 (head에 뿔/귀가 이미 그려진 경우 raceHead 자동 숨김)
  let raceHeadId: string | undefined;
  let backId: string | undefined;
  if (raceId === 'tiefling') {
    backId = temp === 'stoic_mind' && seed % 2 === 0 ? 'back_angel_wings' : 'back_demon_tail';
  } else if (raceId === 'beastkin') {
    backId = headId.includes('fox') ? 'back_fox_tail' : 'back_wolf_tail';
  }
  if (!headIncludesRaceFeatures(headId)) {
    if (raceId === 'elf') raceHeadId = 'race_ear_elf';
    else if (raceId === 'tiefling') raceHeadId = 'race_horn_demon';
    else if (raceId === 'beastkin') raceHeadId = 'race_ear_wolf';
  }

  // 5) 헤어/수염 (hair)
  let hairId: string | undefined;
  if (raceId === 'dwarf') {
    hairId = 'hair_dwarf_beard';
  } else if (raceId === 'orc') {
    hairId = classId === 'mage' ? 'hair_topknot_bone' : 'hair_punk_mohawk';
  } else if (classId === 'barbarian') {
    hairId = 'hair_topknot_bone';
  } else {
    hairId = seed % 2 === 0 ? 'hair_spiky_tint' : undefined;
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

  // 9) 만화적 소품 (traitProp) — 투구 착용 시 눈 가리는 안경류 제외, 랜덤 하트선글라스 제거
  let traitPropId: string | undefined;
  const wearsHeavyHelm = hatId === 'hat_dwarf_helm' || hatId === 'hat_knight_helm';
  if (injury >= 25) {
    traitPropId = 'prop_cheek_bandage';
  } else if (quirks.includes('greedy') && !wearsHeavyHelm) {
    traitPropId = 'prop_eye_monocle';
  } else if (quirks.includes('heirloom_refusal')) {
    traitPropId = 'prop_forehead_talisman';
  } else if (raceId === 'tiefling' && habit === 'chatterbox') {
    traitPropId = 'prop_mouth_rose';
  } else if (habit === 'gambler' && !wearsHeavyHelm) {
    traitPropId = 'prop_eye_eyepatch';
  } else if (classId === 'mage' && temp === 'stoic_mind') {
    traitPropId = 'prop_eye_spiral_glasses';
  }

  // 10) 1·2차 B급 코믹 이펙트 (comics + comics_2)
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

  return {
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
}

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
