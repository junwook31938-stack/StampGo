import { PERKS } from '../rules/perks';
import type { PerkId } from '../types/game';

/** 능력 이름표. 올려 두면 설명이 나온다 */
export function PerkChip({ id }: { id: PerkId }) {
  const perk = PERKS[id];
  return (
    <span
      title={perk.desc}
      className="inline-flex items-center gap-0.5 whitespace-nowrap rounded border border-amber-700 bg-amber-200 px-1.5 py-0.5 text-[10px] font-black text-[#3a2513]"
    >
      <span aria-hidden>{perk.icon}</span>
      {perk.name}
    </span>
  );
}
