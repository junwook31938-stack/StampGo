import type { ClassId, RaceId } from '../types/game';

/** 아군 길드원 2등신 SD 완성형 16종 스프라이트 ID 목록 (우측 15° 통일) */
export const ALL_ALLY_SPRITE_IDS = [
  'ally_garend',
  'ally_silvana',
  'ally_torgrim',
  'ally_gromsh',
  'ally_kaira',
  'ally_maljara',
  'ally_lianna',
  'ally_brunhilda',
  'ally_valentin',
  'ally_nira',
  'ally_zargas',
  'ally_ulgar',
  'ally_bruno',
  'ally_gruma',
  'ally_harbin',
  'ally_velis',
] as const;

export type AllySpriteId = (typeof ALL_ALLY_SPRITE_IDS)[number];

/** 다키스트 던전식 기합/공격 스냅 컷 ID 변환 (`ally_garend` -> `ally_garend_action`) */
export function allyActionSpriteId(id: AllySpriteId): string {
  return `${id}_action`;
}

/** 다키스트 던전식 피격/방어 스냅 컷 ID 변환 (`ally_garend` -> `ally_garend_hit`) */
export function allyHitSpriteId(id: AllySpriteId): string {
  return `${id}_hit`;
}

export const ALL_ALLY_ACTION_SPRITE_IDS: string[] = ALL_ALLY_SPRITE_IDS.map(allyActionSpriteId);
export const ALL_ALLY_HIT_SPRITE_IDS: string[] = ALL_ALLY_SPRITE_IDS.map(allyHitSpriteId);

/** 적군 16종 기합/공격 스냅 컷 ID 변환 (`enemy_goblin_infantry` -> `enemy_goblin_infantry_action`) */
export function enemyActionSpriteId(enemySpriteId: string): string {
  return `${enemySpriteId}_action`;
}

/** 초기 길드원 8명(m1~m8) + 스카우트 8명(sc_1~sc_8) + 타 길드 용병(gst_*) 1:1 매핑 */
const ALLY_SPRITE_BY_ID: Record<string, AllySpriteId> = {
  m1: 'ally_garend',
  m2: 'ally_silvana',
  m3: 'ally_torgrim',
  m4: 'ally_gromsh',
  m5: 'ally_kaira',
  m6: 'ally_maljara',
  m7: 'ally_lianna',
  m8: 'ally_brunhilda',
  sc_1: 'ally_valentin',
  sc_2: 'ally_nira',
  sc_3: 'ally_zargas',
  sc_4: 'ally_ulgar',
  sc_5: 'ally_bruno',
  sc_6: 'ally_gruma',
  sc_7: 'ally_harbin',
  sc_8: 'ally_velis',
  // 타 길드 용병 10인 매핑
  gst_hagen: 'ally_garend',
  gst_sera: 'ally_silvana',
  gst_morgan: 'ally_maljara',
  gst_rokk: 'ally_gromsh',
  gst_finn: 'ally_kaira',
  gst_dagna: 'ally_torgrim',
  gst_ilse: 'ally_velis',
  gst_odile: 'ally_lianna',
  gst_brandt: 'ally_brunhilda',
  gst_vargo: 'ally_nira',
};

const ALLY_SPRITE_BY_RACE_CLASS: Partial<Record<`${RaceId}:${ClassId}`, AllySpriteId>> = {
  'human:warrior': 'ally_garend',
  'human:archer': 'ally_harbin',
  'human:cleric': 'ally_valentin',
  'human:bannerman': 'ally_garend',
  'elf:archer': 'ally_silvana',
  'elf:cleric': 'ally_lianna',
  'elf:mage': 'ally_lianna',
  'dwarf:warrior': 'ally_torgrim',
  'dwarf:bannerman': 'ally_brunhilda',
  'dwarf:barbarian': 'ally_torgrim',
  'orc:barbarian': 'ally_gromsh',
  'orc:mage': 'ally_gruma',
  'orc:warrior': 'ally_gromsh',
  'beastkin:rogue': 'ally_kaira',
  'beastkin:archer': 'ally_nira',
  'beastkin:warrior': 'ally_ulgar',
  'beastkin:barbarian': 'ally_bruno',
  'tiefling:mage': 'ally_maljara',
  'tiefling:rogue': 'ally_zargas',
};

const ALLY_SPRITE_BY_CLASS: Record<ClassId, AllySpriteId> = {
  warrior: 'ally_garend',
  rogue: 'ally_kaira',
  archer: 'ally_silvana',
  mage: 'ally_velis',
  barbarian: 'ally_gromsh',
  cleric: 'ally_lianna',
  bannerman: 'ally_brunhilda',
};

/** 용병 ID → 종족+직업 → 직업 순으로 완성형 SD 스프라이트 ID 결정 */
export function resolveAllySpriteId(input: {
  id?: string;
  raceId: RaceId;
  classId: ClassId;
}): AllySpriteId {
  if (input.id && input.id in ALLY_SPRITE_BY_ID) {
    return ALLY_SPRITE_BY_ID[input.id];
  }
  const byPair = ALLY_SPRITE_BY_RACE_CLASS[`${input.raceId}:${input.classId}`];
  if (byPair) return byPair;
  return ALLY_SPRITE_BY_CLASS[input.classId];
}
