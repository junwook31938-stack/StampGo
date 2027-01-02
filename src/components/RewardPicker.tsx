import { useState } from 'react';
import { WEAPONS } from '../data/weapons';
import { CLASSES } from '../data/classes';
import { computeGuildRoomBuffs } from '../data/guildRooms';
import {
  MAX_PERK_LEVEL,
  PERKS,
  learnedPerkLevelOf,
  learnedPerksOf,
  perkDesc,
  perkSlotCap,
  perkSlotCapDetail,
} from '../rules/perks';
import { skillPatternFor } from '../rules/tacticalGrid';
import { useGameStore } from '../store/useGameStore';
import type { RewardOption } from '../types/game';
import { getStampUrl, getWeaponSpriteUrl } from '../utils/assetUrls';
import { playStampThud } from '../utils/soundFx';
import { CharacterAvatar } from './CharacterAvatar';
import { PatternMiniGrid } from './PatternMiniGrid';

/** 이긴 뒤 세 가지 보상 가운데 하나를 고른다. 무기는 누구에게 줄지까지 이어서 정한다 */
export function RewardPicker() {
  const options = useGameStore((s) => s.pendingRewards);
  const roster = useGameStore((s) => s.roster);
  const scouts = useGameStore((s) => s.scoutCandidates);
  const gold = useGameStore((s) => s.gold);
  const guildRooms = useGameStore((s) => s.guildRooms);
  const takeReward = useGameStore((s) => s.takeReward);
  const [weaponIndex, setWeaponIndex] = useState<number | null>(null);

  const roomBuffs = computeGuildRoomBuffs(guildRooms);

  const cardOf = (o: RewardOption) => {
    if (o.kind === 'weapon') {
      const w = WEAPONS[o.weaponId];
      const perk = PERKS[w.perk!];
      return {
        tag: '무기',
        title: w.name,
        sub: `${w.groupLabel} · 공격 +${w.atkBonus}`,
        perk,
        weaponSkillName: w.weaponSkill.name,
        skillPattern: skillPatternFor(w.weaponSkill.motion),
        disabled: false,
        disabledReason: undefined as string | undefined,
        cardTitle: undefined as string | undefined,
        art: <img src={getWeaponSpriteUrl(w.spriteKey ?? '')} alt="" className="h-20 w-20 object-contain" />,
      };
    }
    if (o.kind === 'trait') {
      const m = roster.find((r) => r.id === o.mercId);
      const learned = m ? learnedPerksOf(m) : [];
      const cap = m ? perkSlotCap(m) : 0;
      const capDetail = m ? perkSlotCapDetail(m) : undefined;
      const curLv = m ? learnedPerkLevelOf(m, o.perk) : 0;
      const nextLv = o.nextLevel ?? (curLv > 0 ? Math.min(MAX_PERK_LEVEL, curLv + 1) : 1);
      const isUpgrade = o.isUpgrade ?? curLv > 0;
      const basePerk = PERKS[o.perk];
      const nextDesc = perkDesc(o.perk, nextLv);
      const extraDesc = isUpgrade
        ? ` (현재 Lv.${curLv} 대비 강화)`
        : m && learned.length + 1 >= cap
        ? ' (마지막 특성 슬롯 사용)'
        : '';
      return {
        tag: isUpgrade ? '특성 강화' : '신규 특성',
        title: m?.name ?? '',
        sub: m
          ? `${CLASSES[m.classId].name} Lv.${m.level} · 슬롯 ${learned.length}/${cap}${
              learned.length >= cap ? ' (만석)' : ''
            }`
          : '',
        perk: {
          icon: basePerk.icon,
          name: isUpgrade
            ? `${basePerk.name} Lv.${curLv} → Lv.${nextLv}`
            : `${basePerk.name} Lv.1 습득`,
          desc: `${nextDesc}${extraDesc}`,
        },
        disabled: false,
        disabledReason: undefined as string | undefined,
        cardTitle: capDetail?.reasons.join(' · '),
        art: m && <CharacterAvatar merc={m} size="lg" />,
      };
    }
    if (o.kind === 'recruit') {
      const m = scouts.find((r) => r.id === o.scoutId);
      const isFull = roster.length >= roomBuffs.maxRosterCap;
      const isPoor = gold < o.cost;
      const disabledReason = isFull ? '정원 가득' : isPoor ? '골드 부족' : undefined;
      return {
        tag: '인재 영입',
        title: m?.name ?? '',
        sub: m ? `${CLASSES[m.classId].name} Lv.${m.level} · 계약금 ${o.cost}G` : '',
        perk: o.perk
          ? PERKS[o.perk]
          : {
              icon: '🤝',
              name: `계약금 ${o.cost}G (할인 영입)`,
              desc: '정가 240G 대신 할인된 비용으로 즉시 영입합니다.',
            },
        disabled: Boolean(disabledReason),
        disabledReason,
        cardTitle: undefined as string | undefined,
        art: m && <CharacterAvatar merc={m} size="lg" />,
      };
    }
    if (o.kind === 'medkit') {
      const m = roster.find((r) => r.id === o.mercId);
      return {
        tag: '응급 약재',
        title: m ? `${m.name} 치료` : '응급 치료',
        sub: m ? `${CLASSES[m.classId].name} Lv.${m.level}` : '',
        perk: {
          icon: '🩹',
          name: `부상 -${o.healInjury}`,
          desc: '지목된 용병의 부상을 즉시 가라앉힙니다.',
        },
        disabled: false,
        disabledReason: undefined as string | undefined,
        cardTitle: undefined as string | undefined,
        art: m ? (
          <CharacterAvatar merc={m} size="lg" />
        ) : (
          <img src={getStampUrl('approve')} alt="" className="h-20 w-20 object-contain" />
        ),
      };
    }
    if (o.kind === 'drill') {
      const m = roster.find((r) => r.id === o.mercId);
      return {
        tag: '실전 교본',
        title: m ? `${m.name} 특훈` : '실전 특훈',
        sub: m ? `${CLASSES[m.classId].name} Lv.${m.level}` : '',
        perk: {
          icon: '📘',
          name: `경험치 +${o.expGain}`,
          desc: '지목된 용병이 실전 요령을 빠르게 익힙니다.',
        },
        disabled: false,
        disabledReason: undefined as string | undefined,
        cardTitle: undefined as string | undefined,
        art: m ? (
          <CharacterAvatar merc={m} size="lg" />
        ) : (
          <img src={getStampUrl('approve')} alt="" className="h-20 w-20 object-contain" />
        ),
      };
    }
    if (o.kind === 'feast') {
      return {
        tag: '소규모 특식',
        title: '출격 특식',
        sub: '',
        perk: {
          icon: '🍖',
          name: `출격 생존자 피로 -${o.relief}`,
          desc: '함께 살아 돌아온 출격 용병들이 기운을 되찾습니다.',
        },
        disabled: false,
        disabledReason: undefined as string | undefined,
        cardTitle: undefined as string | undefined,
        art: <img src={getStampUrl('approve')} alt="" className="h-20 w-20 object-contain" />,
      };
    }
    return {
      tag: '사례금',
      title: '두둑한 주머니',
      sub: '',
      perk: {
        icon: '💰',
        name: `+${o.amount}G`,
        desc: '의뢰인이 보수를 더 얹어 줍니다.',
      },
      disabled: false,
      disabledReason: undefined as string | undefined,
      cardTitle: undefined as string | undefined,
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
              disabled={c.disabled}
              title={c.cardTitle}
              onClick={() => {
                if (o.kind === 'weapon') {
                  setWeaponIndex(i);
                } else {
                  playStampThud();
                  takeReward(i);
                }
              }}
              className={`parchment-card flex flex-col items-center gap-1 rounded-2xl border-[3px] p-4 text-center transition ${
                c.disabled
                  ? 'cursor-not-allowed border-[#8c6b3d] opacity-60'
                  : weaponIndex === i
                  ? 'border-amber-500 ring-4 ring-amber-300'
                  : 'border-[#8c6b3d] hover:-translate-y-1 hover:border-amber-500'
              }`}
            >
              <div className="flex items-center gap-1.5">
                <span className="rounded bg-[#8c6b3d] px-2 py-0.5 text-xs font-black text-white">{c.tag}</span>
                {c.disabledReason && (
                  <span className="rounded bg-rose-700 px-2 py-0.5 text-xs font-black text-white">
                    {c.disabledReason}
                  </span>
                )}
              </div>
              <span className="flex h-24 items-center justify-center">{c.art}</span>
              <span className="text-lg font-black leading-tight">{c.title}</span>
              <span className="min-h-4 text-sm font-bold text-stone-700">{c.sub}</span>
              <span className="mt-1 w-full rounded-lg bg-amber-200 px-2 py-1 text-base font-black">
                {c.perk.icon} {c.perk.name}
              </span>
              {c.skillPattern && c.weaponSkillName && (
                <div className="mt-1 flex w-full flex-col items-center gap-1 rounded-lg border border-[#bfa170] bg-[#fbf1da] px-2 py-1.5">
                  <span className="text-xs font-black text-[#4d351d]">스킬: {c.weaponSkillName}</span>
                  <PatternMiniGrid pattern={c.skillPattern} size="sm" showLabel />
                </div>
              )}
              <span className="text-sm font-bold leading-snug text-stone-800">{c.perk.desc}</span>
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
                onClick={() => {
                  playStampThud();
                  takeReward(weaponIndex, m.id);
                }}
                className="parchment-card flex items-center gap-1.5 rounded-xl p-1.5 text-left hover:ring-2 hover:ring-amber-500"
              >
                <CharacterAvatar merc={m} size="xs" shape="circle" />
                <span className="min-w-0 text-xs font-bold leading-tight">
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
            onClick={() => {
              playStampThud();
              takeReward(weaponIndex);
            }}
            className="steel-btn mt-2 min-h-[40px] w-full rounded-xl text-sm font-black"
          >
            지금은 무기고에 넣어 두기
          </button>
        </div>
      )}
    </section>
  );
}
