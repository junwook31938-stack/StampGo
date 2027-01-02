import { WEAPONS } from '../data/weapons';
import type { Contract, LootItem, Mercenary, ShopOffer, WeaponData, WorldEventModifiers } from '../types/game';
import { createRng } from '../utils/rng';

export const RIVAL_BUYER_GUILDS = ['은빛 창단', '황금 저울', '검은 까마귀', '붉은 송곳니'] as const;

export const LOOT_CATALOG: Omit<LootItem, 'id' | 'sourceTitle'>[] = [
  { catalogId: 'item_blackmarket_chest', iconId: 'item_blackmarket_chest', name: '산적 장물 상자', rarity: 'contraband', baseValue: 95 },
  { catalogId: 'item_treasure_map', iconId: 'item_treasure_map', name: '고대 보물지도', rarity: 'rare', baseValue: 80 },
  { catalogId: 'gift_ruby_brooch', iconId: 'gift_ruby_brooch', name: '귀족 루비 브로치', rarity: 'rare', baseValue: 75 },
  { catalogId: 'gift_dwarf_ale', iconId: 'gift_dwarf_ale', name: '밀수 드워프 에일 통', rarity: 'common', baseValue: 42 },
  { catalogId: 'gift_elf_poetry', iconId: 'gift_elf_poetry', name: '엘프 고서적', rarity: 'common', baseValue: 48 },
  { catalogId: 'item_indulgence_scroll', iconId: 'item_indulgence_scroll', name: '위조 통행증 다발', rarity: 'contraband', baseValue: 65 },
  { catalogId: 'gift_whetstone', iconId: 'gift_whetstone', name: '군용 숫돌 꾸러미', rarity: 'common', baseValue: 38 },
  { catalogId: 'item_camp_rations', iconId: 'item_camp_rations', name: '약탈 군량미 포대', rarity: 'common', baseValue: 35 },
];

const roundTo5 = (value: number) => Math.round(value / 5) * 5;

const pick = <T>(rng: () => number, list: T[]): T => list[Math.floor(rng() * list.length)];

/** 등급별 가중치. 난도가 높을수록 값나가는 물건이 나온다 */
function rarityWeights(contract: Contract, boss: boolean): Record<LootItem['rarity'], number> {
  if (boss) return { common: 25, rare: 45, contraband: 30 };
  if (contract.difficulty >= 4) return { common: 35, rare: 40, contraband: 25 };
  if (contract.difficulty === 3) return { common: 50, rare: 32, contraband: 18 };
  return { common: 70, rare: 22, contraband: 8 };
}

/** 승리한 전투의 전리품. 전투 시드로 정해 다시 뽑을 수 없다 */
export function rollBattleLoot(seed: number, contract: Contract): LootItem[] {
  const rng = createRng(seed ^ 0x6b2f1d39);
  const boss = contract.kind === 'midboss' || contract.kind === 'stageboss';
  const count = boss || contract.difficulty >= 3 ? 2 : 1;
  const weights = rarityWeights(contract, boss);

  return Array.from({ length: count }, (_, i) => {
    let roll = rng() * (weights.common + weights.rare + weights.contraband);
    const rarity: LootItem['rarity'] =
      (roll -= weights.common) < 0 ? 'common' : roll - weights.rare < 0 ? 'rare' : 'contraband';
    const item = pick(rng, LOOT_CATALOG.filter((l) => l.rarity === rarity));
    return { ...item, id: `loot_${contract.id}_${seed}_${i}`, sourceTitle: contract.title };
  });
}

/** 지하 암시장 레벨(0~3)별 장물 매각가 배율 */
const LOOT_BLACKMARKET_MULT = [1, 1.25, 1.4, 1.55];

export function lootSellPrice(item: LootItem, blackmarketLevel: number, mods: WorldEventModifiers): number {
  const market = LOOT_BLACKMARKET_MULT[blackmarketLevel] ?? 1;
  const contraband = blackmarketLevel > 0 && item.rarity === 'contraband' ? 1.15 : 1;
  return roundTo5(item.baseValue * market * contraband * mods.lootSellMult);
}

export function weaponSellPrice(weaponId: string, blackmarketLevel: number, mods: WorldEventModifiers): number {
  const w: WeaponData | undefined = WEAPONS[weaponId];
  if (!w) return 0;
  const base = w.perk ? 165 + w.atkBonus * 4 : 55 + w.atkBonus * 3;
  return Math.round(base * (blackmarketLevel > 0 ? 1.2 : 1) * mods.lootSellMult);
}

export function mercSalePrice(merc: Mercenary, blackmarketLevel: number, mods: WorldEventModifiers): number {
  const base = 110 + merc.level * 45 + (merc.perks?.length ?? 0) * 50;
  const condition = Math.max(0.55, 1 - merc.injury * 0.004 - merc.fatigue * 0.002);
  return roundTo5(base * condition * (blackmarketLevel > 0 ? 1.15 : 1) * mods.mercSaleMult);
}

const CONSUMABLES: (Pick<ShopOffer, 'kind' | 'name' | 'desc' | 'iconId'> & { basePrice: number })[] = [
  { kind: 'consumable_heal', name: '치료 연고', desc: '선택한 용병의 부상 -20', iconId: 'item_heal_salve', basePrice: 65 },
  { kind: 'consumable_rest', name: '드워프 에일', desc: '선택한 용병의 피로 -26', iconId: 'gift_dwarf_ale', basePrice: 50 },
  { kind: 'consumable_clue', name: '정찰 나침반', desc: '산적왕 추적도 +12%', iconId: 'item_scout_compass', basePrice: 75 },
  { kind: 'consumable_reconcile', name: '화해의 차', desc: '가장 사이가 나쁜 한 쌍의 친밀도 +25', iconId: 'item_reconcile_tea', basePrice: 60 },
];

/**
 * 이번 턴의 상점 진열품: 보급품 4종과 무기 1점.
 * 암시장이 있으면 무기 자리에 아직 없는 유물 무기가 올라온다.
 */
export function generateShopOffers(
  turn: number,
  blackmarketLevel: number,
  ownedWeapons: string[],
  mods: WorldEventModifiers
): ShopOffer[] {
  const rng = createRng((turn * 1103515245) ^ (blackmarketLevel * 7919) ^ 0x13579bdf);

  const offers: ShopOffer[] = CONSUMABLES.map(({ basePrice, ...item }) => ({
    ...item,
    id: `shop_${turn}_${item.kind}`,
    price: Math.round(basePrice * mods.careCostMult),
    sold: false,
  }));

  const all = Object.values(WEAPONS);
  const owned = new Set(ownedWeapons);
  const normals = all.filter((w) => !w.isHeirloom && !w.perk);
  const unownedNormals = normals.filter((w) => !owned.has(w.id));
  const relics = blackmarketLevel > 0 ? all.filter((w) => w.perk && !owned.has(w.id)) : [];
  const weapon = pick(rng, relics.length > 0 ? relics : unownedNormals.length > 0 ? unownedNormals : normals);
  // 유물은 사자마자 되팔아 이득을 보지 못하도록 가장 비싼 매각가보다 높게 매긴다
  const basePrice = weapon.perk
    ? weapon.atkBonus >= 17
      ? 340
      : 330
    : Math.min(280, Math.max(180, 180 + (weapon.atkBonus - 4) * 10));

  offers.push({
    id: `shop_${turn}_weapon_${weapon.id}`,
    kind: 'weapon',
    name: weapon.name,
    desc: weapon.description,
    weaponId: weapon.id,
    price: Math.round(basePrice * mods.careCostMult),
    sold: false,
    ...(weapon.perk ? { blackmarketOnly: true } : {}),
  });
  return offers;
}
