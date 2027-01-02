import { useState } from 'react';
import { WEAPONS } from '../data/weapons';
import { CLASSES } from '../data/classes';
import { PERKS } from '../rules/perks';
import { FEAST_RELIEF, PURSE_GOLD } from '../rules/rewards';
import { useGameStore } from '../store/useGameStore';
import type { RewardOption } from '../types/game';
import { getStampUrl, getWeaponSpriteUrl } from '../utils/assetUrls';
import { CharacterAvatar } from './CharacterAvatar';

/** 이긴 뒤 세 가지 보상 가운데 하나를 고른다. 무기는 누구에게 줄지까지 이어서 정한다 */
export function RewardPicker() {
  const options = useGameStore((s) => s.pendingRewards);
  const roster = useGameStore((s) => s.roster);
  const scouts = useGameStore((s) => s.scoutCandidates);
  const takeReward = useGameStore((s) => s.takeReward);
  const [weaponIndex, setWeaponIndex] = useState<number | null>(null);

  const cardOf = (o: RewardOption) => {
    if (o.kind === 'weapon') {
      const w = WEAPONS[o.weaponId];
      const perk = PERKS[w.perk!];
      return {
        tag: '무기',
        title: w.name,
        sub: `${w.groupLabel} · 공격 +${w.atkBonus}`,
        perk,
        art: <img src={getWeaponSpriteUrl(w.spriteKey ?? '')} alt="" className="h-20 w-20 object-contain" />,
      };
    }
    if (o.kind === 'trait') {
      const m = roster.find((r) => r.id === o.mercId);
      return {
        tag: '가르침',
        title: m?.name ?? '',
        sub: m ? `${CLASSES[m.classId].name} Lv.${m.level} · 새 특성` : '',
        perk: PERKS[o.perk],
        art: m && <CharacterAvatar merc={m} size="lg" />,
      };
    }
    if (o.kind === 'recruit') {
      const m = scouts.find((r) => r.id === o.scoutId);
      return {
        tag: '인재 영입',
        title: m?.name ?? '',
        sub: m ? `${CLASSES[m.classId].name} Lv.${m.level}, 영입비 없음` : '',
        perk: PERKS[o.perk],
        art: m && <CharacterAvatar merc={m} size="lg" />,
      };
    }
    const feast = o.kind === 'feast';
    return {
      tag: feast ? '잔치' : '사례금',
      title: feast ? '승리 잔치' : '두둑한 주머니',
      sub: '',
      perk: {
        icon: feast ? '🍖' : '💰',
        name: feast ? `모두 피로 -${FEAST_RELIEF}` : `+${PURSE_GOLD}G`,
        desc: feast ? '길드의 모든 용병이 기운을 되찾습니다.' : '의뢰인이 보수를 더 얹어 줍니다.',
      },
      art: <img src={getStampUrl('approve')} alt="" className="h-20 w-20 object-contain" />,
    };
  };

  return (
    <section className="mt-4">
      <h3 className="text-base font-black">보상을 하나 고르세요</h3>
      <div className="mt-2 grid gap-3 sm:grid-cols-3">
        {options.map((o, i) => {
          const c = cardOf(o);
          return (
            <button
              key={i}
              type="button"
              onClick={() => (o.kind === 'weapon' ? setWeaponIndex(i) : takeReward(i))}
              className={`parchment-card flex flex-col items-center gap-1 rounded-2xl border-[3px] p-3 text-center transition hover:-translate-y-1 hover:border-amber-500 ${
                weaponIndex === i ? 'border-amber-500 ring-4 ring-amber-300' : 'border-[#8c6b3d]'
              }`}
            >
              <span className="rounded bg-[#8c6b3d] px-2 py-0.5 text-[11px] font-black text-white">{c.tag}</span>
              <span className="flex h-24 items-center justify-center">{c.art}</span>
              <span className="text-base font-black leading-tight">{c.title}</span>
              <span className="min-h-4 text-xs font-bold text-stone-700">{c.sub}</span>
              <span className="mt-1 w-full rounded-lg bg-amber-200 px-2 py-1 text-sm font-black">
                {c.perk.icon} {c.perk.name}
              </span>
              <span className="text-xs font-bold leading-snug text-stone-800">{c.perk.desc}</span>
            </button>
          );
        })}
      </div>

      {weaponIndex !== null && (
        <div className="mt-3">
          <h4 className="text-sm font-black">누구에게 줄까요?</h4>
          <div className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {roster.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => takeReward(weaponIndex, m.id)}
                className="parchment-card flex items-center gap-1.5 rounded-xl p-1.5 text-left hover:ring-2 hover:ring-amber-500"
              >
                <CharacterAvatar merc={m} size="xs" shape="circle" />
                <span className="min-w-0 text-[11px] font-bold leading-tight">
                  <span className="block font-black">
                    {m.name} <span className="font-bold text-stone-600">{CLASSES[m.classId].name}</span>
                  </span>
                  <span className="block truncate text-stone-700">지금: {WEAPONS[m.weaponId]?.name}</span>
                </span>
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => takeReward(weaponIndex)}
            className="steel-btn mt-2 min-h-[40px] w-full rounded-xl text-sm font-black"
          >
            지금은 무기고에 넣어 두기
          </button>
        </div>
      )}
    </section>
  );
}
