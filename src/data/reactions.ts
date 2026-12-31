import { CLASSES } from './classes';
import { TERRAINS } from './terrains';
import { WEAPONS } from './weapons';
import type { Mercenary, ReactionMatch, Relationship, StatusTag, TerrainId } from '../types/game';

export interface ReactionRule {
  id: string;
  kind: 'combo' | 'clash';
  firstTag: StatusTag;
  secondTag: StatusTag;
  bidirectional?: boolean;
  name: string;
  damageMult: number;
  vfxColor: number;
  calloutHex: string;
  relationDelta: number;
  clearsStatus: boolean;
  logKey: string;
  description: string;
}

export const REACTION_RULES: ReactionRule[] = [
  {
    id: 'combo_electro_chain',
    kind: 'combo',
    firstTag: 'wet',
    secondTag: 'lightning',
    name: '감전 연쇄',
    damageMult: 1.55,
    vfxColor: 0x38bdf8,
    calloutHex: '#38bdf8',
    relationDelta: 4,
    clearsStatus: false,
    logKey: 'electro_chain',
    description: '젖음 + 번개: 전류가 주변으로 퍼지며 큰 추가 피해',
  },
  {
    id: 'combo_shatter',
    kind: 'combo',
    firstTag: 'frost',
    secondTag: 'heavy_knockback',
    name: '빙결 파쇄',
    damageMult: 1.72,
    vfxColor: 0x7dd3fc,
    calloutHex: '#7dd3fc',
    relationDelta: 5,
    clearsStatus: true,
    logKey: 'shatter',
    description: '냉기/빙결 + 강타/넉백: 얼어붙은 적을 산산조각 냄',
  },
  {
    id: 'combo_execute',
    kind: 'combo',
    firstTag: 'stun',
    secondTag: 'vital_strike',
    name: '처형 일격',
    damageMult: 1.65,
    vfxColor: 0xfde047,
    calloutHex: '#fde047',
    relationDelta: 5,
    clearsStatus: true,
    logKey: 'execute',
    description: '기절 + 급소: 무방비한 적에게 치명적인 처형 피해',
  },
  {
    id: 'combo_detonate',
    kind: 'combo',
    firstTag: 'poison_oil',
    secondTag: 'fire',
    name: '독화 폭연',
    damageMult: 1.68,
    vfxColor: 0xf97316,
    calloutHex: '#fb923c',
    relationDelta: 5,
    clearsStatus: true,
    logKey: 'detonate',
    description: '독/기름 + 화염: 광역 연쇄 폭발을 일으킴',
  },
  {
    id: 'combo_anti_air',
    kind: 'combo',
    firstTag: 'heavy_knockback',
    secondTag: 'arrow_rain',
    name: '대공 요격',
    damageMult: 1.52,
    vfxColor: 0xa3e635,
    calloutHex: '#bef264',
    relationDelta: 4,
    clearsStatus: false,
    logKey: 'anti_air',
    description: '띄움/넉백 + 화살비/대공: 밀려난 적 무리를 집중 사격',
  },

  // CLASH (상쇄)
  {
    id: 'clash_thermal',
    kind: 'clash',
    firstTag: 'fire',
    secondTag: 'frost',
    bidirectional: true,
    name: '열기 상쇄',
    damageMult: 0.62,
    vfxColor: 0x94a3b8,
    calloutHex: '#cbd5e1',
    relationDelta: -5,
    clearsStatus: true,
    logKey: 'thermal_clash',
    description: '화염 ↔ 냉기: 서로 상태를 지우며 피해 38% 감소 (반복 시 불화)',
  },
  {
    id: 'clash_zone_knock',
    kind: 'clash',
    firstTag: 'meteor_zone',
    secondTag: 'heavy_knockback',
    name: '진형 이탈',
    damageMult: 0.72,
    vfxColor: 0xf87171,
    calloutHex: '#fca5a5',
    relationDelta: -3,
    clearsStatus: false,
    logKey: 'zone_knock_clash',
    description: '장판/운석 + 광역 넉백: 적이 장판 밖으로 밀려나 화력 손실',
  },
  {
    id: 'clash_holy_curse',
    kind: 'clash',
    firstTag: 'holy',
    secondTag: 'curse',
    bidirectional: true,
    name: '기운 반발',
    damageMult: 0.68,
    vfxColor: 0xe879f9,
    calloutHex: '#f0abfc',
    relationDelta: -4,
    clearsStatus: true,
    logKey: 'holy_curse_clash',
    description: '신성 ↔ 저주: 상반된 기운이 충돌해 위력이 약화됨',
  },
];

export const HARMONIZED_THERMAL_COMBO: ReactionRule = {
  id: 'combo_steam_nova',
  kind: 'combo',
  firstTag: 'fire',
  secondTag: 'frost',
  bidirectional: true,
  name: '열빙 증기폭발',
  damageMult: 1.82,
  vfxColor: 0xe879f9,
  calloutHex: '#f5d0fe',
  relationDelta: 8,
  clearsStatus: true,
  logKey: 'steam_nova',
  description: '절친/연인 또는 2G+ 유품 조화: 화염↔냉기 상쇄를 희귀 증기 폭발로 전환!',
};

export function lookupReaction(
  firstTag: StatusTag,
  secondTag: StatusTag,
  canHarmonizeFireFrost = false
): ReactionRule | null {
  for (const rule of REACTION_RULES) {
    const direct = rule.firstTag === firstTag && rule.secondTag === secondTag;
    const reverse = rule.bidirectional && rule.firstTag === secondTag && rule.secondTag === firstTag;
    if (direct || reverse) {
      if (rule.id === 'clash_thermal' && canHarmonizeFireFrost) {
        return HARMONIZED_THERMAL_COMBO;
      }
      return rule;
    }
  }
  return null;
}

/**
 * 용병의 클래스 기본 태그 + 장착 무기 기본 태그 + 무기 고유 스킬 상태 태그를 모두 수집한다.
 */
export function getMercenaryTags(merc: Mercenary): StatusTag[] {
  const cls = CLASSES[merc.classId];
  const weapon = WEAPONS[merc.weaponId] ?? WEAPONS[cls.defaultWeaponId];
  const set = new Set<StatusTag>(cls.defaultTags);

  if (weapon.statusTag) {
    if (weapon.statusTag === 'frost' || weapon.statusTag === 'holy') {
      set.delete('fire');
    }
    set.add(weapon.statusTag);
  }
  if (weapon.weaponSkill?.statusTag) {
    if (weapon.weaponSkill.statusTag === 'frost') {
      set.delete('fire');
    }
    set.add(weapon.weaponSkill.statusTag);
  }

  return Array.from(set);
}

/**
 * 편성 화면 전용 정적 반응 조회 (시뮬레이터 미실행).
 * 장착 무기 스킬의 상태 태그까지 자동 반영하여 COMBO / CLASH 칩을 반환한다.
 */
export function evaluatePartyReactions(
  party: Mercenary[],
  relationships: Relationship[],
  terrainId: TerrainId
): ReactionMatch[] {
  const matches: ReactionMatch[] = [];
  const seenKey = new Set<string>();
  const terrain = TERRAINS[terrainId];

  const isBondedPair = (aId: string, bId: string) =>
    relationships.some(
      (r) =>
        (r.type === 'lover' || r.type === 'best_friend') &&
        ((r.sourceId === aId && r.targetId === bId) || (r.sourceId === bId && r.targetId === aId))
    );

  if (terrain.ambientTag) {
    for (const merc of party) {
      const tags = getMercenaryTags(merc);
      for (const t of tags) {
        const rule = lookupReaction(terrain.ambientTag, t, false);
        if (!rule) continue;
        const key = `${rule.id}_terrain_${merc.id}`;
        if (seenKey.has(key)) continue;
        seenKey.add(key);
        matches.push({
          id: key,
          kind: rule.kind,
          name: rule.name,
          tagA: terrain.ambientTag,
          tagB: t,
          sourceMercName: terrain.name,
          targetMercName: merc.name,
          damageMult: rule.damageMult,
          description: rule.description,
        });
      }
    }
  }

  for (let i = 0; i < party.length; i++) {
    for (let j = i + 1; j < party.length; j++) {
      const a = party[i];
      const b = party[j];
      const tagsA = getMercenaryTags(a);
      const tagsB = getMercenaryTags(b);
      const wA = WEAPONS[a.weaponId];
      const wB = WEAPONS[b.weaponId];
      const canHarmonize =
        isBondedPair(a.id, b.id) ||
        Boolean(wA?.resolvesFireFrostClash) ||
        Boolean(wB?.resolvesFireFrostClash);

      for (const ta of tagsA) {
        for (const tb of tagsB) {
          const rule = lookupReaction(ta, tb, canHarmonize) ?? lookupReaction(tb, ta, canHarmonize);
          if (!rule) continue;
          const key = `${rule.id}_${a.id}_${b.id}`;
          if (seenKey.has(key)) continue;
          seenKey.add(key);
          matches.push({
            id: key,
            kind: rule.kind,
            name: rule.name,
            tagA: ta,
            tagB: tb,
            sourceMercName: a.name,
            targetMercName: b.name,
            damageMult: rule.damageMult,
            description: rule.description,
            harmonized: rule.id === HARMONIZED_THERMAL_COMBO.id,
          });
        }
      }
    }
  }

  return matches.sort((x, y) => (x.kind === y.kind ? 0 : x.kind === 'combo' ? -1 : 1)).slice(0, 8);
}
