import type {
  ClassId,
  MercAppearance,
  Mercenary,
  MercenaryPersonality,
  RaceId,
} from '../types/game';

/** 종족별 피부 틴트 팔레트 */
export const RACE_SKIN_TINTS: Record<RaceId, string> = {
  human: '#F2D2B6',
  elf: '#F4DDC6',
  dwarf: '#E0B289',
  orc: '#6D9C4B',
  beastkin: '#D3A374',
  tiefling: '#B83232',
};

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
 * 종족 × 직업 × 성격 × 상태를 6단(+back/hair/traitProp/comicFx) B급 SD 파츠 레시피로 자동 매핑.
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

  // 2) 복장 (outfit)
  let outfitId = 'outfit_basic_tunic';
  if (classId === 'warrior') {
    outfitId = temp === 'stoic_mind' || seed % 3 === 0 ? 'outfit_paladin' : 'outfit_knight';
  } else if (classId === 'rogue') {
    outfitId = 'outfit_assassin';
  } else if (classId === 'archer') {
    outfitId = 'outfit_ranger';
  } else if (classId === 'mage') {
    outfitId = quirks.includes('greedy') || quirks.includes('heirloom_refusal')
      ? 'outfit_wizard_patched'
      : 'outfit_wizard';
  } else if (classId === 'barbarian') {
    outfitId = 'outfit_barbarian';
  }
  if (habit === 'drunkard' && facility === 'lounge') {
    outfitId = 'outfit_tavern_apron';
  }

  // 3) 종족 머리/등 파츠 (raceHead / back)
  let raceHeadId: string | undefined;
  let backId: string | undefined;
  if (raceId === 'tiefling') {
    raceHeadId = 'race_horn_demon';
    backId = temp === 'stoic_mind' && seed % 2 === 0 ? 'back_angel_wings' : 'back_demon_tail';
  } else if (raceId === 'elf') {
    raceHeadId = 'race_ear_elf';
  } else if (raceId === 'beastkin') {
    const isFox = seed % 2 === 0;
    raceHeadId = isFox ? 'race_ear_fox' : 'race_ear_wolf';
    backId = isFox ? 'back_fox_tail' : 'back_wolf_tail';
  }

  // 4) 헤어/수염 (hair)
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

  // 5) B급 모자/투구 (hat)
  let hatId: string | undefined;
  if (classId === 'warrior') {
    hatId = raceId === 'dwarf' ? 'hat_dwarf_helm' : seed % 4 === 0 ? 'hat_paper_crown' : 'hat_knight_helm';
  } else if (classId === 'rogue') {
    hatId = 'hat_assassin_hood';
  } else if (classId === 'archer') {
    hatId = 'hat_ranger_feather';
  } else if (classId === 'mage') {
    hatId = raceId === 'orc' || quirks.includes('greedy') ? 'hat_wizard_patched' : 'hat_nightcap';
  } else if (classId === 'barbarian') {
    hatId = raceId === 'elf' ? 'hat_cooking_pot' : seed % 3 === 0 ? 'hat_cooking_pot' : undefined;
  }
  if (facility === 'clinic') {
    hatId = 'hat_nightcap';
  }

  // 후드 착용 시 hair 숨김 규칙
  if (hatId === 'hat_assassin_hood') {
    hairId = undefined;
  }

  // 6) 표정 (face): 길드 상태 우선 -> 성격 기본
  let faceId = 'face_deadpan';
  if (injury >= 65) {
    faceId = 'face_ko_xx';
  } else if (fatigue >= 75) {
    faceId = 'face_overworked';
  } else if (facility === 'clinic') {
    faceId = 'face_peaceful_sleep';
  } else if (habit === 'drunkard') {
    faceId = 'face_drunk_dizzy';
  } else if (quirks.includes('greedy') || habit === 'gambler') {
    faceId = 'face_coin_greedy';
  } else if (temp === 'berserker') {
    faceId = 'face_berserk_rage';
  } else if (temp === 'aggressive') {
    faceId = 'face_fierce_grit';
  } else if (temp === 'cowardly') {
    faceId = 'face_panic_terror';
  } else if (habit === 'chatterbox') {
    faceId = 'face_wink_smug';
  } else if (temp === 'stoic_mind') {
    faceId = 'face_deadpan';
  } else if (habit === 'train_maniac') {
    faceId = 'face_star_hype';
  } else if (temp === 'cautious') {
    faceId = 'face_sly_cat';
  }

  // 7) 만화적 소품 (traitProp)
  let traitPropId: string | undefined;
  if (injury >= 25) {
    traitPropId = 'prop_cheek_bandage';
  } else if (quirks.includes('greedy')) {
    traitPropId = 'prop_eye_monocle';
  } else if (quirks.includes('heirloom_refusal')) {
    traitPropId = 'prop_forehead_talisman';
  } else if (raceId === 'tiefling' && habit === 'chatterbox') {
    traitPropId = 'prop_mouth_rose';
  } else if (habit === 'gambler') {
    traitPropId = 'prop_eye_eyepatch';
  } else if (classId === 'mage' && temp === 'stoic_mind') {
    traitPropId = 'prop_eye_spiral_glasses';
  } else if (seed % 5 === 0) {
    traitPropId = 'prop_eye_heart_glasses';
  }

  // 8) 만화적 상태 이펙트 (comicFx)
  let comicFxId: string | undefined;
  if (injury >= 65) {
    comicFxId = 'fx_escaping_ghost';
  } else if (fatigue >= 70) {
    comicFxId = 'fx_gloom_cloud';
  } else if (facility === 'clinic') {
    comicFxId = 'fx_bubbles';
  } else if (habit === 'drunkard') {
    comicFxId = 'fx_bubbles';
  } else if (quirks.includes('greedy')) {
    comicFxId = 'fx_floating_coins';
  } else if (temp === 'berserker') {
    comicFxId = 'fx_anger_vein';
  } else if (temp === 'cowardly') {
    comicFxId = 'fx_sweat_drops';
  } else if (habit === 'chatterbox') {
    comicFxId = 'fx_hearts';
  }

  return {
    bodyId,
    outfitId,
    raceHeadId,
    hairId,
    backId,
    faceId,
    traitPropId,
    hatId,
    comicFxId,
    skinTint: RACE_SKIN_TINTS[raceId],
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
