import { BATTLE_STANCES, stanceOf } from '../rules/battleStance';
import { STAGE_1 } from '../rules/stage';
import { CLASSES } from '../data/classes';
import { STAT_META } from '../data/traits';
import { perksOf } from '../rules/perks';
import type { Mercenary } from '../types/game';
import { CharacterAvatar } from './CharacterAvatar';
import { PerkChip } from './PerkChip';

/** 피로와 부상 막대. 높을수록 나쁘다 */
export function ConditionBars({ merc }: { merc: Mercenary }) {
  const rows = [
    {
      label: '피로',
      value: merc.fatigue,
      max: 100,
      color: merc.fatigue > 60 ? 'bg-rose-600' : merc.fatigue > 30 ? 'bg-amber-500' : 'bg-emerald-600',
    },
    {
      label: '부상',
      value: merc.injury,
      max: STAGE_1.retireInjury,
      color: merc.injury >= 40 ? 'bg-rose-600' : 'bg-amber-500',
    },
  ];
  return (
    <div className="w-full space-y-0.5">
      {rows.map((r) => (
        <div key={r.label} className="flex items-center gap-1 text-[11px] font-black text-[#3a2513]">
          <span className="w-6 shrink-0">{r.label}</span>
          <div className="h-2 flex-1 overflow-hidden rounded-full border border-[#8c6b3d] bg-[#fbf1da]">
            <div className={`h-full ${r.color}`} style={{ width: `${Math.min(100, (r.value / r.max) * 100)}%` }} />
          </div>
          <span className="w-6 shrink-0 text-right font-mono">{r.value}</span>
        </div>
      ))}
    </div>
  );
}

export function StanceBadge({ merc }: { merc: Mercenary }) {
  const stance = BATTLE_STANCES[stanceOf(merc)];
  return (
    <span
      title={stance.desc}
      className={`whitespace-nowrap rounded px-1.5 py-0.5 text-[10px] font-black ${stance.badge}`}
    >
      {stance.name}
    </span>
  );
}

/** 편성 전에 비교할 수 있게 한 장에 모은 용병 상태: 레벨, 전투력, 전투 성향, 피로, 부상, 스탯 */
export function MercStatusCard({ merc, power }: { merc: Mercenary; power: number }) {
  return (
    <div className="w-full text-left text-[#23150b]">
      <div className="flex items-center gap-2">
        <CharacterAvatar merc={merc} size="sm" />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-1">
            <span className="truncate text-sm font-black">{merc.name}</span>
            <span className="shrink-0 text-[11px] font-bold text-stone-700">Lv.{merc.level}</span>
          </div>
          <div className="mt-0.5 flex items-center justify-between gap-1">
            <span className="truncate text-[11px] font-bold text-stone-700">
              {CLASSES[merc.classId].name} · 전투력 {power}
            </span>
          </div>
        </div>
      </div>
      <div className="mt-1.5">
        <ConditionBars merc={merc} />
      </div>
      <div className="mt-1.5 grid grid-cols-4 gap-x-2 text-[10px] leading-4">
        {STAT_META.map((s) => (
          <div key={s.key} title={s.desc} className="flex justify-between">
            <span className="text-stone-600">{s.label}</span>
            <span className="font-mono font-black">{merc.stats[s.key]}</span>
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-1">
        <StanceBadge merc={merc} />
        {perksOf(merc).map((id) => (
          <PerkChip key={id} id={id} />
        ))}
        {merc.staffRole && (
          <span className="rounded bg-emerald-800 px-1.5 py-0.5 text-[10px] font-black text-white">스태프</span>
        )}
      </div>
    </div>
  );
}
