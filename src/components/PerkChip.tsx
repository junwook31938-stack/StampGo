import { MAX_PERK_LEVEL, PERKS, perkDesc } from '../rules/perks';
import type { PerkId } from '../types/game';

/** 능력 이름표. 올려 두면 설명이 나온다 */
export function PerkChip({
  id,
  level,
  fromWeapon,
}: {
  id: PerkId;
  level?: number;
  fromWeapon?: boolean;
}) {
  const perk = PERKS[id];
  const displayLv = level ?? 1;
  const tooltip = `${perkDesc(id, displayLv)}${fromWeapon ? ' (장착 무기 보너스 포함)' : ''}`;
  const toneClass =
    level !== undefined && level >= MAX_PERK_LEVEL
      ? 'border-rose-700 bg-gradient-to-r from-amber-300 to-rose-300 text-rose-950'
      : level !== undefined && level >= 5
      ? 'border-amber-800 bg-amber-300 text-[#22140a]'
      : 'border-amber-700 bg-amber-200 text-[#3a2513]';

  return (
    <span
      title={tooltip}
      className={`inline-flex items-center gap-0.5 whitespace-nowrap rounded border px-2 py-0.5 text-xs font-black ${toneClass}`}
    >
      <span aria-hidden>{perk.icon}</span>
      <span>{perk.name}</span>
      {level !== undefined && (
        <span className="ml-0.5 rounded bg-black/15 px-1 font-mono text-[10px] leading-tight">
          {level >= MAX_PERK_LEVEL ? 'MAX' : `Lv.${level}`}
        </span>
      )}
      {fromWeapon && (
        <span aria-label="장착 무기 보너스" className="text-[11px] leading-none">
          🗡
        </span>
      )}
    </span>
  );
}
