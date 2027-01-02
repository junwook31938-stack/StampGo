import { useEffect, useState } from 'react';
import { Crown, Flame, Skull, Sparkles, Star, Sword } from 'lucide-react';
import { CLASSES } from '../data/classes';
import { RACES } from '../data/races';
import { COMBAT_TEMPERAMENTS, LOUNGE_HABITS, QUIRKS, STAT_META } from '../data/traits';
import { WEAPONS } from '../data/weapons';
import { MERC_UNAVAILABLE_LABELS } from '../rules/guildRooms';
import { learnedPerksOf, perkEntriesOf, perkSlotCap, perkSlotCapDetail } from '../rules/perks';
import { basicPatternFor, PATTERN_META, skillPatternFor } from '../rules/tacticalGrid';
import { severanceOf, wageOf } from '../rules/stage';
import { PatternMiniGrid } from './PatternMiniGrid';
import { PerkChip } from './PerkChip';
import { useGameStore } from '../store/useGameStore';
import { getClassIconUrl, getRaceIconUrl, getStampUrl } from '../utils/assetUrls';
import { playPaperFlip, playStampThud, playWoodClack } from '../utils/soundFx';
import { getVeteranBonus } from '../utils/veteranSystem';
import { CharacterAvatar } from './CharacterAvatar';
import { WaxSealStamp } from './WaxSealStamp';

/**
 * ROSTER 화면 (고도화):
 * - 좌측 상세 패널: 성격 3~4슬롯 카테고리별 색상 뱃지 + 호버 효과 툴팁
 * - 스탯 영역: 2열×4행 컴팩트 그리드 (전투 4종 / 운영·유틸 4종 구분 헤더 + 수치 + 바 그래프)
 * - 무기 카드: [무기 스킬명 · 쿨타임 · 상태 태그] 표시 및 빠른 교체
 */
export function MercenaryChronicle() {
  const hasRoster = useGameStore((s) => s.roster.length > 0);
  const fallen = useGameStore((s) => s.fallen);
  return (
    <div className="flex flex-col gap-4">
      {hasRoster ? (
        <ActiveRoster />
      ) : (
        <div className="parchment-card mx-auto rounded-xl px-6 py-8 text-sm font-black">
          남은 용병이 없습니다. 상단 스카우트에서 새 용병을 고용하세요.
        </div>
      )}
      {fallen.length > 0 && (
        <section className="parchment-board mx-auto w-full max-w-[1880px] rounded-2xl p-4">
          <h2 className="mb-2 text-base font-black text-[#4d351d]">떠난 용병 ({fallen.length}명)</h2>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {fallen.map((f) => (
              <div key={f.merc.id} className="parchment-card flex items-center gap-2.5 rounded-xl p-2">
                <CharacterAvatar merc={f.merc} size="xs" shape="circle" />
                <div className="min-w-0 text-xs">
                  <div className="font-black">
                    {f.merc.name} Lv.{f.merc.level} (
                    {f.fate === 'dead'
                      ? '사망'
                      : f.fate === 'dismissed'
                      ? '해고'
                      : f.fate === 'sold'
                      ? '이적'
                      : '은퇴'})
                  </div>
                  <div className="truncate font-bold text-stone-600" title={f.cause}>
                    {f.turn}턴 {f.cause}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function ActiveRoster() {
  const {
    roster,
    relationships,
    gold,
    selectedRosterMercId,
    selectRosterMerc,
    equipWeapon,
    dismissMercenary,
    armory,
  } = useGameStore();

  const [hoveredTooltip, setHoveredTooltip] = useState<{ title: string; desc: string } | null>(null);
  const [hoveredPortrait, setHoveredPortrait] = useState(false);
  const [sortBy, setSortBy] = useState<'default' | 'level' | 'kills' | 'fatigue'>('default');
  const [dismissConfirmOpen, setDismissConfirmOpen] = useState(false);
  const [dismissStampActive, setDismissStampActive] = useState(false);

  const sortedRoster = [...roster].sort((a, b) => {
    if (sortBy === 'level') return b.level - a.level;
    if (sortBy === 'kills') return b.kills - a.kills;
    if (sortBy === 'fatigue') return a.fatigue - b.fatigue;
    return 0;
  });

  const merc = roster.find((m) => m.id === selectedRosterMercId) ?? roster[0];

  useEffect(() => {
    setDismissConfirmOpen(false);
    setDismissStampActive(false);
  }, [merc.id]);
  const race = RACES[merc.raceId];
  const cls = CLASSES[merc.classId];
  const weapon = WEAPONS[merc.weaponId] ?? WEAPONS[cls.defaultWeaponId];

  const mercRelations = relationships.filter(
    (r) => r.sourceId === merc.id || r.targetId === merc.id
  );
  const closeBondNames = mercRelations
    .filter((r) => r.type === 'lover' || r.type === 'best_friend')
    .map((r) => {
      const otherId = r.sourceId === merc.id ? r.targetId : r.sourceId;
      return roster.find((m) => m.id === otherId)?.name;
    })
    .filter((name): name is string => Boolean(name));
  const wage = wageOf(merc);
  const severance = severanceOf(merc);
  const isErrand = merc.unavailableReason === 'errand';
  const canDismiss = !merc.expeditionId && !isErrand && roster.length > 1;
  const canAffordSeverance = gold >= severance;

  const combatTemp = COMBAT_TEMPERAMENTS[merc.personality.combatTemperament];
  const loungeHabit = LOUNGE_HABITS[merc.personality.loungeHabit];
  const quirkList = merc.personality.quirks.map((q) => ({ id: q, meta: QUIRKS[q] }));

  const combatStats = STAT_META.filter((s) => s.group === 'combat');
  const utilityStats = STAT_META.filter((s) => s.group === 'utility');

  return (
    <div className="mx-auto flex w-full max-w-[1880px] flex-col gap-3">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* 좌측 5컬럼: 영웅 대형 양피지 카드 (성격 3~4슬롯 + 8대 스탯 2열x4행 + 무기 스킬 카드) */}
        <section className="wood-frame rounded-2xl p-2.5 lg:col-span-5">
          <div className="parchment-board relative flex h-full flex-col justify-between gap-3 rounded-xl py-4 pl-7 pr-4">
            {/* 바인더 펀치 구멍 3개 */}
            <div className="pointer-events-none absolute inset-y-6 left-2 flex flex-col justify-between">
              <span className="dossier-punch-hole" />
              <span className="dossier-punch-hole" />
              <span className="dossier-punch-hole" />
            </div>

            {/* 신상 기록부 상단 헤더 바 */}
            <div className="-mt-1 flex items-center justify-between border-b border-dashed border-[#bfa170] pb-1.5 text-[11px] font-black tracking-wider text-[#7c5a32]">
              <span>GUILD DOSSIER · 신상 기록부</span>
              <span className="font-mono">NO.{merc.id.slice(-4).toUpperCase()} · Lv.{merc.level}</span>
            </div>

            {/* 우측 상단 고무도장 뱃지 */}
            {(() => {
              const vet = getVeteranBonus(merc);
              const isResting =
                merc.unavailableReason === 'leave' ||
                merc.unavailableReason === 'medical' ||
                merc.unavailableReason === 'rest' ||
                merc.facility === 'clinic';
              const isOnDuty =
                merc.unavailableReason === 'errand' ||
                merc.unavailableReason === 'drill';
              const stampText =
                vet.tier > 0
                  ? '백전노장'
                  : isResting
                  ? '휴가·요양'
                  : isOnDuty
                  ? '임무·특훈'
                  : '고용됨';
              const stampColor =
                vet.tier > 0
                  ? 'border-amber-700 text-amber-800 bg-amber-100/70'
                  : isResting
                  ? 'border-sky-700 text-sky-800 bg-sky-100/70'
                  : isOnDuty
                  ? 'border-emerald-700 text-emerald-800 bg-emerald-100/70'
                  : 'border-rose-700 text-rose-800 bg-rose-100/60';
              if (vet.tier > 0) {
                return (
                  <img
                    src={getStampUrl('veteran')}
                    alt="백전노장"
                    draggable={false}
                    style={{ ['--stamp-rot' as string]: '-7deg' }}
                    className="animate-stamp-slam-big pointer-events-none absolute right-2.5 top-9 z-10 h-16 w-16 select-none object-contain opacity-95 mix-blend-multiply drop-shadow-[0_2px_4px_rgba(0,0,0,0.2)]"
                  />
                );
              }
              return (
                <div
                  className={`pointer-events-none absolute right-3.5 top-11 z-10 -rotate-6 select-none rounded-md border-2 border-dashed px-2.5 py-0.5 text-[11px] font-black tracking-widest opacity-90 shadow-sm ${stampColor}`}
                >
                  {stampText}
                </div>
              );
            })()}

            {/* 상단 프로필 헤더 */}
            <div className="flex items-center gap-3 pr-20">
              <div
                className="relative flex flex-col items-center transition-transform duration-150 hover:scale-105"
                onMouseEnter={() => setHoveredPortrait(true)}
                onMouseLeave={() => setHoveredPortrait(false)}
              >
                {/* 금속 클립 SVG */}
                <svg
                  viewBox="0 0 24 44"
                  className="pointer-events-none absolute -left-2 -top-3 z-20 h-9 w-5 -rotate-12 text-[#5c5146] drop-shadow"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                >
                  <path d="M8 14v18a5 5 0 0 0 10 0V9a7 7 0 0 0-14 0v21" />
                </svg>
                <Crown className="-mb-1.5 z-10 h-5 w-5 fill-amber-400 text-[#160d07]" />
                <CharacterAvatar
                  merc={merc}
                  size="lg"
                  pose={hoveredPortrait ? 'action' : 'idle'}
                />
                <div className="ribbon-banner -mt-2 z-10 flex items-center gap-0.5 rounded-md px-2 py-0.5">
                  {Array.from({ length: Math.min(5, merc.level + 1) }).map((_, i) => (
                    <Star key={i} className="h-3 w-3 fill-amber-400 text-[#160d07]" />
                  ))}
                </div>
              </div>

              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <h1 className="text-xl font-black text-[#22140a]">{merc.name}</h1>
                  <span className="rounded bg-[#2a1c12] px-2 py-0.5 font-mono text-xs font-black text-amber-200">
                    Lv.{merc.level}
                  </span>
                  {(() => {
                    const vet = getVeteranBonus(merc);
                    return vet.tier > 0 ? (
                      <span
                        title={`출격 ${merc.missionsCompleted ?? 0}회 달성 — 주력 스탯/HP +${vet.statBoostPct}% · 명중 +${vet.accuracyBonus}%`}
                        className="rounded bg-amber-500 px-2 py-0.5 text-xs font-black text-[#160d07]"
                      >
                        🎖️ {vet.badgeLabel} +{vet.statBoostPct}%
                      </span>
                    ) : null;
                  })()}
                  {merc.staffRole && (
                    <span className="rounded bg-emerald-800 px-2 py-0.5 text-xs font-black text-emerald-100">
                      스태프 근무
                    </span>
                  )}
                  {merc.unavailableReason && (
                    <span
                      className={`rounded px-2 py-0.5 text-xs font-black ${
                        MERC_UNAVAILABLE_LABELS[merc.unavailableReason].badgeClass
                      }`}
                    >
                      {MERC_UNAVAILABLE_LABELS[merc.unavailableReason].label}
                    </span>
                  )}
                </div>
                <p className="flex items-center gap-1 text-sm font-bold text-stone-700">
                  <img
                    src={getRaceIconUrl(merc.raceId)}
                    alt={race.name}
                    className="h-4 w-4 object-contain"
                  />
                  {race.name}
                  <img
                    src={getClassIconUrl(merc.classId)}
                    alt={cls.name}
                    className="ml-0.5 h-4 w-4 object-contain"
                  />
                  {cls.name} · “{merc.epithet}”
                </p>
                <div className="flex flex-wrap gap-2 text-sm font-bold text-stone-700">
                  <span>참전 {merc.battles}회</span>
                  <span>·</span>
                  <span>{merc.kills}처치</span>
                  <span>·</span>
                  <span>피로 {merc.fatigue}%</span>
                  {merc.injury > 0 && <span className="text-rose-700">· 부상 {merc.injury}%</span>}
                </div>
              </div>
            </div>

            {/* 성격 3~4슬롯 태그 영역 (카테고리별 색상 뱃지 + 호버 툴팁) */}
            <div className="relative rounded-xl border-2 border-[#bfa170] bg-[#f7ecd5] p-2.5">
              <div className="mb-1.5 flex items-center justify-between text-xs font-black text-[#634624]">
                <span>성격 · 특성 ({2 + quirkList.length}슬롯)</span>
                <span className="font-normal opacity-80">호버하여 효과 확인</span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {/* 전투 기질 (붉은/주황 계열) */}
                <span
                  onMouseEnter={() =>
                    setHoveredTooltip({
                      title: `[전투 기질] ${combatTemp.name}`,
                      desc: `${combatTemp.shortDesc} — ${combatTemp.detail}`,
                    })
                  }
                  onMouseLeave={() => setHoveredTooltip(null)}
                  className="cursor-help rounded-lg border-2 border-[#160d07] bg-rose-600 px-3 py-1 text-xs font-black text-white shadow-sm"
                >
                  ⚔ {combatTemp.name}
                </span>

                {/* 길드 습관 (하늘/청록 계열) */}
                <span
                  onMouseEnter={() =>
                    setHoveredTooltip({
                      title: `[길드 습관] ${loungeHabit.name}`,
                      desc: `${loungeHabit.shortDesc} — ${loungeHabit.detail}`,
                    })
                  }
                  onMouseLeave={() => setHoveredTooltip(null)}
                  className="cursor-help rounded-lg border-2 border-[#160d07] bg-sky-600 px-3 py-1 text-xs font-black text-white shadow-sm"
                >
                  🏠 {loungeHabit.name}
                </span>

                {/* 특수 적성 1~2개 (보라/에메랄드 계열) */}
                {quirkList.map(({ id, meta }) => {
                  const isNegative = id === 'altitude_sickness' || id === 'heirloom_refusal';
                  return (
                    <span
                      key={id}
                      onMouseEnter={() =>
                        setHoveredTooltip({
                          title: `[특수 적성] ${meta.name}`,
                          desc: `${meta.shortDesc} — ${meta.detail}`,
                        })
                      }
                      onMouseLeave={() => setHoveredTooltip(null)}
                      className={`cursor-help rounded-lg border-2 border-[#160d07] px-3 py-1 text-xs font-black text-white shadow-sm ${
                        isNegative ? 'bg-amber-700' : 'bg-emerald-700'
                      }`}
                    >
                      ✦ {meta.name}
                    </span>
                  );
                })}
              </div>

              {/* 고정 높이 호버 효과 안내 박스 (CLS 방지) */}
              <div className="mt-2 min-h-[52px] rounded-lg border-2 border-[#160d07] bg-[#21150d] px-3 py-2 text-xs text-amber-100 shadow-lg">
                {hoveredTooltip ? (
                  <>
                    <div className="font-black text-amber-300">{hoveredTooltip.title}</div>
                    <div className="mt-0.5 text-xs leading-snug text-stone-200">
                      {hoveredTooltip.desc}
                    </div>
                  </>
                ) : (
                  <div className="flex h-full items-center text-xs text-stone-400">
                    위 성격 · 특성 배지에 마우스를 올리면 상세 효과가 여기에 표시됩니다.
                  </div>
                )}
              </div>
            </div>

            {/* 8대 스탯 2열×4행 컴팩트 그리드 (전투 4종 / 운영·유틸 4종 구분) */}
            <div className="grid grid-cols-2 gap-3 rounded-xl border-2 border-[#bfa170] bg-[#f5e7c9] p-3">
              {/* 좌열: 전투 4종 */}
              <div className="space-y-1.5">
                <div className="border-b border-[#b99966] pb-0.5 text-xs font-black tracking-wider text-rose-900">
                  전투 스탯 (4)
                </div>
                {combatStats.map((st) => {
                  const val = merc.stats[st.key];
                  return (
                    <div
                      key={st.key}
                      title={`${st.label}(${st.code}): ${st.desc}`}
                      className="space-y-0.5"
                    >
                      <div className="flex items-center justify-between text-sm font-black">
                        <span>
                          <span className="font-mono text-xs text-stone-600">{st.code}</span>{' '}
                          {st.label}
                        </span>
                        <span className="font-mono text-sm">{val}</span>
                      </div>
                      <div className="h-2.5 w-full overflow-hidden rounded-full border border-[#160d07] bg-stone-800">
                        <div
                          className={`h-full ${st.barColor}`}
                          style={{ width: `${Math.min(100, val)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* 우열: 운영·유틸 4종 */}
              <div className="space-y-1.5 border-l border-dashed border-[#b99966] pl-3">
                <div className="border-b border-[#b99966] pb-0.5 text-xs font-black tracking-wider text-sky-900">
                  운영 · 유틸 (4)
                </div>
                {utilityStats.map((st) => {
                  const val = merc.stats[st.key];
                  return (
                    <div
                      key={st.key}
                      title={`${st.label}(${st.code}): ${st.desc}`}
                      className="space-y-0.5"
                    >
                      <div className="flex items-center justify-between text-sm font-black">
                        <span>
                          <span className="font-mono text-xs text-stone-600">{st.code}</span>{' '}
                          {st.label}
                        </span>
                        <span className="font-mono text-sm">{val}</span>
                      </div>
                      <div className="h-2.5 w-full overflow-hidden rounded-full border border-[#160d07] bg-stone-800">
                        <div
                          className={`h-full ${st.barColor}`}
                          style={{ width: `${Math.min(100, val)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {(() => {
              const learned = learnedPerksOf(merc);
              const cap = perkSlotCap(merc);
              const capDetail = perkSlotCapDetail(merc);
              const entries = perkEntriesOf(merc);
              const emptySlots = Math.max(0, cap - learned.length);
              return (
                <div className="w-full rounded-xl border-2 border-[#bfa170] bg-[#f7ecd5] p-2.5">
                  <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1 text-xs">
                    <span className="font-black text-[#634624]">
                      전투 특성 ({learned.length}/{cap}슬롯)
                    </span>
                    <span className="text-[11px] font-bold text-[#7c5c36]">
                      {capDetail.reasons.join(' · ')}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {entries.map((e) => (
                      <PerkChip
                        key={e.id}
                        id={e.id}
                        level={e.level}
                        fromWeapon={e.fromWeapon}
                      />
                    ))}
                    {Array.from({ length: emptySlots }).map((_, idx) => (
                      <span
                        key={`empty-${idx}`}
                        className="inline-flex items-center whitespace-nowrap rounded border border-dashed border-[#a68658] bg-[#fbf1da]/70 px-2 py-0.5 text-xs font-bold text-[#8c6b3d]"
                      >
                        + 빈 슬롯
                      </span>
                    ))}
                  </div>
                </div>
              );
            })()}

            {/* 하단 장착 무기 / 유품 & 무기 고유 스킬 배너 */}
            <div className="relative w-full space-y-2 rounded-xl border-[3px] border-[#160d07] bg-gradient-to-r from-[#4b3114] via-[#6b461d] to-[#4b3114] p-3 text-amber-100 shadow-inner">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-sm font-black text-amber-200">
                  <Sword className="h-4 w-4 text-amber-300" />
                  {weapon.name}
                </span>
                <div className="flex items-center gap-1">
                  <span className="rounded bg-black/45 px-2 py-0.5 text-xs font-bold text-stone-200">
                    {weapon.groupLabel}
                  </span>
                  {weapon.isHeirloom && (
                    <span className="rounded-md border border-[#160d07] bg-amber-300 px-2 py-0.5 text-xs font-black text-[#1c1108]">
                      {weapon.generation >= 3 ? '3G+' : `${weapon.generation}G`}
                    </span>
                  )}
                </div>
              </div>

              {/* 무기 고유 액티브 스킬 요약 배지 */}
              <div
                title={weapon.weaponSkill.description}
                className="flex flex-wrap items-center justify-between gap-1 rounded-lg border border-amber-500/40 bg-black/35 px-2.5 py-1.5 text-xs"
              >
                <span className="flex items-center gap-1 font-black text-amber-300">
                  <Sparkles className="h-3.5 w-3.5" />
                  [{weapon.weaponSkill.name} · {weapon.weaponSkill.cooldown}s · {weapon.weaponSkill.statusTagLabel}]
                </span>
              </div>

              {/* 기본 공격 · 무기 스킬 3×3 범위 도식 */}
              {(() => {
                const basicPat = basicPatternFor(merc.classId, weapon.style);
                const skillPat = skillPatternFor(weapon.weaponSkill.motion);
                return (
                  <div className="grid grid-cols-1 gap-1.5 rounded-lg border border-[#bfa170] bg-[#f7ecd5] px-2.5 py-2 text-[#2b1a0c] sm:grid-cols-2">
                    <div className="flex flex-col gap-1">
                      <span className="text-[11px] font-black text-[#634624]">기본 공격 범위</span>
                      <PatternMiniGrid pattern={basicPat} size="xs" showLabel />
                    </div>
                    <div className="flex flex-col gap-1 sm:border-l sm:border-dashed sm:border-[#bfa170] sm:pl-2.5">
                      <span className="text-[11px] font-black text-[#634624]">무기 스킬 범위</span>
                      <PatternMiniGrid pattern={skillPat} size="sm" showLabel />
                      <span className="text-[11px] font-bold leading-snug text-stone-700">
                        {PATTERN_META[skillPat].desc}
                      </span>
                    </div>
                  </div>
                );
              })()}

              <div className="flex items-center justify-between gap-2">
                <p className="line-clamp-1 text-xs text-amber-100/80">
                  {weapon.weaponSkill.description}
                </p>
                {!merc.expeditionId && !isErrand && (
                  <select
                    value={merc.weaponId}
                    onChange={(e) => {
                      playWoodClack();
                      equipWeapon(merc.id, e.target.value);
                    }}
                    className="shrink-0 rounded-md border border-amber-400/50 bg-[#1e130b] px-2 py-1 text-xs font-bold text-amber-100"
                    title="무기 즉시 교체"
                  >
                    {[...new Set([merc.weaponId, ...armory])].map((id) => WEAPONS[id]).map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} ({w.weaponSkill.name})
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>

            {/* 급여 · 퇴직금 안내 및 계약 해지 버튼 / 확인 패널 */}
            <div className="relative rounded-xl border-2 border-[#bfa170] bg-[#f7ecd5] p-2.5 text-xs text-[#22140a]">
              {dismissStampActive && (
                <div className="pointer-events-none absolute left-1/2 top-1/2 z-20 -translate-x-1/2 -translate-y-1/2">
                  <WaxSealStamp stampId="reject" size={110} />
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm font-bold text-stone-700">
                  급여 <strong className="text-[#22140a]">{wage}G</strong>/7턴 · 퇴직금{' '}
                  <strong className="text-[#22140a]">{severance}G</strong>
                </div>
                <button
                  type="button"
                  disabled={!canDismiss}
                  title={isErrand ? '외주 호위 중에는 계약을 해지할 수 없습니다' : undefined}
                  onClick={() => setDismissConfirmOpen((open) => !open)}
                  className="rounded-lg border-2 border-stone-700 bg-stone-600 px-3 py-1 text-xs font-black text-white hover:bg-stone-700 disabled:opacity-40"
                >
                  계약 해지
                </button>
              </div>
              {dismissConfirmOpen && (
                <div className="mt-2 space-y-1.5 rounded-lg border-2 border-stone-600 bg-[#fbf1da] p-2.5 text-xs">
                  <div className="font-black text-[#22140a]">
                    {merc.name}의 계약을 해지하시겠습니까?
                  </div>
                  <div className="font-bold text-stone-700">
                    퇴직금 <span className={canAffordSeverance ? 'text-amber-900' : 'text-rose-700'}>{severance}G</span> 차감
                    {!canAffordSeverance && ' (골드 부족)'}
                  </div>
                  <div className="font-bold text-stone-700">
                    반환 무기: {WEAPONS[merc.weaponId]?.name ?? '없음'} → 무기고 반환
                  </div>
                  {closeBondNames.length > 0 && (
                    <div className="font-bold text-rose-800">
                      연인/절친 ({closeBondNames.join(', ')}) 사기 저하: 피로 +12
                    </div>
                  )}
                  <div className="flex items-center justify-end gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => setDismissConfirmOpen(false)}
                      className="rounded-lg border border-stone-500 bg-stone-200 px-2.5 py-1 text-xs font-black text-stone-800"
                    >
                      취소
                    </button>
                    <button
                      type="button"
                      disabled={!canDismiss || !canAffordSeverance || dismissStampActive}
                      onClick={() => {
                        playStampThud();
                        setDismissStampActive(true);
                        window.setTimeout(() => {
                          dismissMercenary(merc.id);
                          setDismissStampActive(false);
                          setDismissConfirmOpen(false);
                        }, 300);
                      }}
                      className="rounded-lg border-2 border-stone-900 bg-stone-700 px-2.5 py-1 text-xs font-black text-white disabled:opacity-40"
                    >
                      해지 도장 찍기
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* 우측 7컬럼: 상단(관계 + 적대 원한) / 하단(두루마리 연대기 타임라인) */}
        <section className="wood-frame flex flex-col gap-3 rounded-2xl p-2.5 lg:col-span-7">
          <div className="parchment-board grid grid-cols-1 gap-4 rounded-xl p-4 sm:grid-cols-2">
            {/* 아군 관계 2x2 */}
            <div>
              <h3 className="mb-2 text-sm font-black text-[#5c3e1e]">아군 관계도 ({mercRelations.length})</h3>
              {mercRelations.length === 0 ? (
                <div className="rounded-lg border border-dashed border-[#9b7d51] py-8 text-center text-sm font-bold text-stone-600">
                  아직 깊은 관계가 없습니다
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  {mercRelations.map((rel) => {
                    const otherId = rel.sourceId === merc.id ? rel.targetId : rel.sourceId;
                    const other = roster.find((m) => m.id === otherId);
                    if (!other) return null;
                    const icon =
                      rel.type === 'lover'
                        ? '♥'
                        : rel.type === 'best_friend'
                        ? '★'
                        : rel.type === 'rival'
                        ? '⚡'
                        : '⚔';
                    const badgeBg =
                      rel.type === 'lover'
                        ? 'bg-rose-500 text-white'
                        : rel.type === 'best_friend'
                        ? 'bg-emerald-500 text-white'
                        : rel.type === 'rival'
                        ? 'bg-amber-400 text-[#160d07]'
                        : 'bg-red-600 text-white';

                    return (
                      <div key={rel.id} className="flex items-center gap-2">
                        <div className="relative">
                          <CharacterAvatar
                            merc={other}
                            size="sm"
                            shape="circle"
                          />
                          <span
                            className={`absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full border-2 border-[#160d07] text-xs font-black ${badgeBg}`}
                          >
                            {icon}
                          </span>
                        </div>
                        <div className="min-w-0">
                          <div className="truncate text-sm font-black">{other.name}</div>
                          <div className="text-xs font-bold text-stone-700">
                            {rel.label} ({rel.affinity >= 0 ? `+${rel.affinity}` : rel.affinity})
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 적대 세력 / 네임드 원한 다크 박스 */}
            <div className="rounded-xl border-2 border-[#2a1c12] bg-[#5a4b3c] p-3 text-amber-100 shadow-inner">
              <h3 className="mb-2 flex items-center gap-1.5 text-sm font-black text-rose-200">
                <Skull className="h-4 w-4 text-rose-300" />
                적대 세력 · 네임드 원한 ({merc.grudges.length})
              </h3>
              {merc.grudges.length === 0 ? (
                <div className="py-6 text-center text-sm text-stone-300">
                  새겨진 적대 원한이 없습니다
                </div>
              ) : (
                <div className="space-y-2">
                  {merc.grudges.map((g) => (
                    <div
                      key={g.id}
                      className="flex items-center justify-between gap-2 rounded-lg border-2 border-[#160d07] bg-[#36281f] px-3 py-2"
                    >
                      <div>
                        <div className="text-sm font-black text-rose-200">
                          {g.factionName} · {g.nemesisName}
                        </div>
                        <div className="text-xs text-stone-300">{g.reason}</div>
                      </div>
                      <span className="flex shrink-0 items-center gap-0.5 rounded-full border border-[#160d07] bg-rose-600 px-2 py-0.5 text-xs font-black text-white">
                        <Flame className="h-3 w-3" /> {g.intensity}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* 하단: 두루마리 턴별 연대기 타임라인 */}
          <div className="parchment-board flex-1 rounded-xl p-4">
            <h3 className="mb-3 text-sm font-black text-[#5c3e1e]">개인 연대기 두루마리</h3>
            <div className="max-h-[460px] space-y-2.5 overflow-y-auto pr-1">
              {merc.chronicle.length === 0 ? (
                <div className="py-8 text-center text-sm text-stone-600">기록된 서사가 없습니다.</div>
              ) : (
                merc.chronicle.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex items-center gap-3 border-b border-dashed border-[#a98a5b] pb-2"
                  >
                    <span className="flex h-8 w-12 shrink-0 items-center justify-center rounded-full border-2 border-[#160d07] bg-[#f8edd7] font-mono text-xs font-black text-[#24160b]">
                      {entry.turn}T
                    </span>
                    <span className="text-sm font-bold text-[#2b1c10]">{entry.summary}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </section>
      </div>

      {/* 하단 로스터 정렬 및 전환 스트립 */}
      <div className="wood-frame flex flex-col gap-2 rounded-2xl p-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <span className="text-xs font-black text-amber-200">
            용병 로스터 ({roster.length}명)
          </span>
          <div className="flex items-center gap-1.5">
            {(
              [
                { id: 'default', label: '기본순' },
                { id: 'level', label: '레벨순' },
                { id: 'kills', label: '처치순' },
                { id: 'fatigue', label: '피로낮은순' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSortBy(opt.id)}
                className={`rounded-lg border px-2.5 py-1 text-xs font-black transition ${
                  sortBy === opt.id
                    ? 'border-amber-300 bg-amber-400 text-[#160d07]'
                    : 'border-[#160d07] bg-[#2a1d14] text-stone-300 hover:bg-[#3a281c]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
        <div className="flex gap-2 overflow-x-auto">
          {sortedRoster.map((m) => {
            const active = m.id === merc.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  if (!active) playPaperFlip();
                  selectRosterMerc(m.id);
                }}
                className={`flex min-h-[60px] shrink-0 items-center gap-2 rounded-xl border-2 px-3 py-1.5 transition ${
                  active
                    ? 'border-amber-300 bg-[#f4e4c1] text-[#23150b]'
                    : 'border-[#160d07] bg-[#2a1d14] text-stone-300 hover:bg-[#3a281c]'
                }`}
              >
                <CharacterAvatar merc={m} size="xs" />
                <div className="text-left">
                  <div className="text-sm font-black">{m.name}</div>
                  <div className="text-xs opacity-75">Lv.{m.level}</div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
