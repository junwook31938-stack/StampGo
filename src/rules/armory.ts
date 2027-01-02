import type { Mercenary } from '../types/game';

/** 무기를 건넨다. 무기고에 있으면 꺼내고 쓰던 것을 넣으며, 길드에 있는 다른 용병의 것이면 서로 바꾼다 */
export function handOverWeapon(
  roster: Mercenary[],
  armory: string[],
  mercId: string,
  weaponId: string
): { roster: Mercenary[]; armory: string[] } | null {
  const merc = roster.find((m) => m.id === mercId);
  if (!merc || merc.expeditionId || merc.weaponId === weaponId) return null;

  const idx = armory.indexOf(weaponId);
  if (idx >= 0) {
    return {
      roster: roster.map((m) => (m.id === mercId ? { ...m, weaponId } : m)),
      armory: [...armory.slice(0, idx), ...armory.slice(idx + 1), merc.weaponId],
    };
  }
  const owner = roster.find((m) => m.weaponId === weaponId && !m.expeditionId);
  if (!owner) return null;
  return {
    roster: roster.map((m) =>
      m.id === mercId ? { ...m, weaponId } : m.id === owner.id ? { ...m, weaponId: merc.weaponId } : m
    ),
    armory,
  };
}
