import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Crown,
  Heart,
  HelpCircle,
  Scale,
  Send,
  Shield,
  ShieldAlert,
  Sparkles,
  Star,
  Swords,
  Zap,
} from 'lucide-react';
import { CLASSES } from '../data/classes';
import { TERRAINS } from '../data/terrains';
import { WEAPONS, WEAPON_LIST } from '../data/weapons';
import { evaluateReadinessSeal } from '../engine/readinessSeal';
import { useGameStore } from '../store/useGameStore';
import type { Mercenary, ReadinessSealKind, RelationType } from '../types/game';
import { CharacterAvatar } from './CharacterAvatar';

const RELATION_STYLE: Record<
  RelationType,
  { badge: string; ring: string; chip: string; icon: string }
> = {
  lover: {
    badge: 'bg-rose-500 text-white',
    ring: 'ring-4 ring-rose-400 border-rose-500 shadow-[0_0_24px_rgba(244,63,94,0.65)]',
    chip: 'border-[#160d07] bg-rose-500 text-white',
    icon: '♥',
  },
  best_friend: {
    badge: 'bg-emerald-500 text-white',
    ring: 'ring-4 ring-emerald-400 border-emerald-500 shadow-[0_0_24px_rgba(16,185,129,0.6)]',
    chip: 'border-[#160d07] bg-emerald-600 text-white',
    icon: '★',
  },
  rival: {
    badge: 'bg-amber-400 text-[#1c1108]',
    ring: 'ring-4 ring-amber-400 border-amber-500 shadow-[0_0_24px_rgba(245,158,11,0.65)]',
    chip: 'border-[#160d07] bg-amber-500 text-[#1c1108]',
    icon: '⚡',
  },
  nemesis: {
    badge: 'bg-red-600 text-white',
    ring: 'ring-4 ring-red-500 border-red-600 shadow-[0_0_24px_rgba(220,38,38,0.65)]',
    chip: 'border-[#160d07] bg-red-600 text-white',
    icon: '⚔',
  },
};

const SEAL_VISUAL: Record<
  ReadinessSealKind,
  { bg: string; ring: string; text: string; icon: typeof Shield }
> = {
  favored: {
    bg: 'from-emerald-500 via-emerald-700 to-emerald-950',
    ring: 'border-emerald-300',
    text: 'text-emerald-800',
    icon: Shield,
  },
  contested: {
    bg: 'from-amber-400 via-amber-600 to-amber-900',
    ring: 'border-amber-200',
    text: 'text-amber-800',
    icon: Scale,
  },
  perilous: {
    bg: 'from-rose-500 via-red-700 to-red-950',
    ring: 'border-rose-300',
    text: 'text-rose-800',
    icon: ShieldAlert,
  },
  blind: {
    bg: 'from-purple-500 via-indigo-700 to-indigo-950',
    ring: 'border-purple-300',
    text: 'text-purple-900',
    icon: HelpCircle,
  },
};

/**
 * 시안 8 기반 3단 가로 레이아웃 (CONTRACTS):
 * - 좌측: 의뢰 방패/특수(?) 카드 선택 + 선택 의뢰 양피지 상세(지형·별·보상·왕복 턴)
 * - 중앙: 대형 양피지 보드 (상단 케미/COMBO/CLASH 칩 + 3x2 6인 초상화 그리드 + 하단 대기 용병 독)
 * - 우측: 중세식 대형 밀랍 봉인 인장(Wax Seal) + 천칭 바 + 미니 인장 3종 + DISPATCH
 */
export function PartyBuilder() {
  const {
    roster,
    relationships,
    contracts,
    selectedContractId,
    partyIds,
    selectContract,
    togglePartyMember,
    equipWeapon,
    dispatchExpedition,
  } = useGameStore();

  const [hoveredMercId, setHoveredMercId] = useState<string | null>(null);
  const [pinnedMercId, setPinnedMercId] = useState<string | null>(null);
  const [hoveredRelationId, setHoveredRelationId] = useState<string | null>(null);
  const [pinnedRelationId, setPinnedRelationId] = useState<string | null>(null);
  const [editingWeaponMercId, setEditingWeaponMercId] = useState<string | null>(null);

  const contract = contracts.find((c) => c.id === selectedContractId) ?? contracts[0];
  const terrain = TERRAINS[contract.terrainId];

  const availableRoster = useMemo(() => roster.filter((m) => !m.expeditionId), [roster]);
  const partyMembers = useMemo(
    () =>
      partyIds
        .map((id) => availableRoster.find((m) => m.id === id))
        .filter((m): m is Mercenary => Boolean(m)),
    [partyIds, availableRoster]
  );

  const readiness = useMemo(
    () => evaluateReadinessSeal(partyMembers, contract, relationships),
    [partyMembers, contract, relationships]
  );

  const activeRelationId = hoveredRelationId ?? pinnedRelationId;
  const activeMercId = hoveredMercId ?? pinnedMercId;

  const highlightMap = useMemo(() => {
    const map = new Map<string, { type: RelationType; label: string; pct: number }>();
    if (activeRelationId) {
      const syn = readiness.activeSynergies.find((s) => s.relation.id === activeRelationId);
      if (syn) {
        map.set(syn.memberA.id, { type: syn.relation.type, label: syn.relation.label, pct: syn.powerModifierPct });
        map.set(syn.memberB.id, { type: syn.relation.type, label: syn.relation.label, pct: syn.powerModifierPct });
      }
      return map;
    }
    if (activeMercId) {
      for (const rel of relationships) {
        if (rel.sourceId === activeMercId || rel.targetId === activeMercId) {
          const otherId = rel.sourceId === activeMercId ? rel.targetId : rel.sourceId;
          const pct = rel.type === 'lover' ? 16 : rel.type === 'best_friend' ? 13 : rel.type === 'rival' ? 11 : -18;
          map.set(otherId, { type: rel.type, label: rel.label, pct });
        }
      }
    }
    return map;
  }, [activeMercId, activeRelationId, relationships, readiness.activeSynergies]);

  const sealInfo = SEAL_VISUAL[readiness.seal];
  const SealIcon = sealInfo.icon;

  return (
    <div className="mx-auto grid max-w-7xl grid-cols-1 gap-4 lg:grid-cols-12">
      {/* 좌측 3컬럼: 의뢰 방패 선택 + 선택 의뢰 양피지 카드 */}
      <aside className="flex flex-col gap-3 lg:col-span-3">
        {/* 상단 의뢰 선택 방패 2x2 */}
        <div className="wood-frame grid grid-cols-2 gap-2 rounded-2xl p-2.5">
          {contracts.map((c) => {
            const active = c.id === contract.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => selectContract(c.id)}
                className={`flex min-h-[70px] flex-col items-center justify-center rounded-xl border-[2.5px] p-2 text-center transition ${
                  c.isBlind
                    ? active
                      ? 'border-purple-300 bg-gradient-to-b from-purple-700 to-indigo-950 text-purple-100 shadow-[0_0_16px_rgba(168,85,247,0.65)]'
                      : 'border-[#160d07] bg-purple-950/80 text-purple-200 hover:brightness-110'
                    : active
                    ? 'border-amber-300 bg-gradient-to-b from-[#f6e8c8] to-[#dec089] text-[#23150b] shadow-[0_0_12px_rgba(245,180,50,0.45)]'
                    : 'border-[#160d07] bg-[#2a1d14] text-stone-300 hover:bg-[#3a281c]'
                }`}
              >
                <div className="flex items-center gap-1">
                  {c.isBlind ? <HelpCircle className="h-5 w-5" /> : <Crown className="h-4 w-4 text-amber-500" />}
                </div>
                <span className="mt-1 line-clamp-1 text-[11px] font-black">{c.title}</span>
                <span className="text-[10px] opacity-80">왕복 {c.travelTurns + c.returnTurns}T</span>
              </button>
            );
          })}
        </div>

        {/* 하단 선택 의뢰 양피지 카드 */}
        <div className="wood-frame flex-1 rounded-2xl p-2.5">
          <div className="parchment-board flex h-full flex-col items-center justify-between rounded-xl p-4 text-center">
            <div className="w-full space-y-2">
              {/* 지형 미니 디오라마 뱃지 */}
              <div
                className="mx-auto flex h-24 w-full flex-col items-center justify-center rounded-xl border-2 border-[#160d07] shadow-inner"
                style={{
                  background: `radial-gradient(circle at 50% 40%, #${terrain.floorAccentColor.toString(16).padStart(6, '0')}, #${terrain.floorBaseColor.toString(16).padStart(6, '0')})`,
                }}
              >
                <span className="rounded-full border-2 border-[#160d07] bg-[#f5e7c9] px-3 py-0.5 text-xs font-black text-[#24160b]">
                  {terrain.name}
                </span>
                <span className="mt-1 text-[11px] font-bold text-amber-100 drop-shadow">
                  {terrain.subtitle}
                </span>
              </div>

              <h2 className="text-sm font-black leading-snug">{contract.title}</h2>
              <p className="text-[11px] leading-relaxed text-stone-700">{contract.description}</p>

              {/* 별 난이도 */}
              <div className="flex justify-center gap-0.5 text-amber-600">
                {Array.from({ length: 5 }).map((_, i) => (
                  <Star
                    key={i}
                    className={`h-4 w-4 ${i < contract.difficulty ? 'fill-amber-400 text-[#160d07]' : 'text-stone-400'}`}
                  />
                ))}
              </div>
            </div>

            <div className="mt-3 w-full space-y-2 border-t border-amber-900/20 pt-2.5">
              <div className="flex justify-between text-xs font-black">
                <span>적 {contract.enemyCount}마리</span>
                <span className="text-amber-800">+{contract.rewardGold}G</span>
              </div>
              <div className="mx-auto inline-flex items-center gap-1.5 rounded-full border-2 border-[#160d07] bg-[#dcc497] px-4 py-1 font-mono text-xs font-black">
                <span>편도 {contract.travelTurns}T · 왕복 {contract.travelTurns + contract.returnTurns}T</span>
              </div>
            </div>
          </div>
        </div>
      </aside>

      {/* 중앙 6컬럼: 대형 양피지 보드 (케미/COMBO/CLASH 칩 + 3x2 6인 초상화 그리드 + 대기 독) */}
      <section className="wood-frame rounded-2xl p-2.5 lg:col-span-6">
        <div className="parchment-board flex h-full flex-col justify-between gap-3 rounded-xl p-4">
          {/* 상단: 케미 칩 + COMBO/CLASH 칩 (호버 & 탭 토글 병행) */}
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            {readiness.activeSynergies.map((syn) => {
              const st = RELATION_STYLE[syn.relation.type];
              const pinned = pinnedRelationId === syn.relation.id;
              return (
                <button
                  key={syn.relation.id}
                  type="button"
                  onMouseEnter={() => setHoveredRelationId(syn.relation.id)}
                  onMouseLeave={() => setHoveredRelationId(null)}
                  onClick={() =>
                    setPinnedRelationId((prev) => (prev === syn.relation.id ? null : syn.relation.id))
                  }
                  className={`flex min-h-[36px] items-center gap-1.5 rounded-lg border-2 px-3 py-1 text-xs font-black shadow-sm transition ${
                    st.chip
                  } ${pinned ? 'scale-105 ring-2 ring-[#160d07]' : ''}`}
                >
                  <span>{st.icon}</span>
                  <span>
                    {syn.memberA.name}·{syn.memberB.name}
                  </span>
                </button>
              );
            })}

            {readiness.reactionMatches.map((rx) => (
              <span
                key={rx.id}
                title={rx.description}
                className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg border-2 border-[#160d07] px-2.5 py-1 text-[11px] font-black shadow-sm ${
                  rx.kind === 'combo'
                    ? 'bg-sky-600 text-white'
                    : 'bg-orange-600 text-white'
                }`}
              >
                {rx.kind === 'combo' ? <Zap className="h-3.5 w-3.5" /> : <AlertTriangle className="h-3.5 w-3.5" />}
                {rx.kind === 'combo' ? 'COMBO' : 'CLASH'} {rx.name}
              </span>
            ))}

            {readiness.activeSynergies.length === 0 && readiness.reactionMatches.length === 0 && (
              <span className="text-xs font-bold text-stone-600">
                아래 대기 용병을 탭해 6인 원정대를 편성하세요 (케미 & COMBO/CLASH 자동 계산)
              </span>
            )}
          </div>

          {/* 중앙: 3x2 6인 대형 카툰 초상화 슬롯 */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {Array.from({ length: 6 }).map((_, idx) => {
              const merc = partyMembers[idx];
              if (!merc) {
                return (
                  <div
                    key={`slot_${idx}`}
                    className="flex h-36 flex-col items-center justify-center rounded-xl border-2 border-dashed border-[#8a6d45] bg-[#e4d2ad]/50 text-xs font-bold text-[#7d623e]"
                  >
                    <span className="text-2xl opacity-50">+</span>
                    <span>슬롯 {idx + 1}</span>
                  </div>
                );
              }

              const cls = CLASSES[merc.classId];
              const weapon = WEAPONS[merc.weaponId] ?? WEAPONS[cls.defaultWeaponId];
              const hl = highlightMap.get(merc.id);
              const hpPct = Math.max(15, 100 - merc.injury);
              const staminaPct = Math.max(5, 100 - merc.fatigue);

              return (
                <div
                  key={merc.id}
                  onMouseEnter={() => setHoveredMercId(merc.id)}
                  onMouseLeave={() => setHoveredMercId(null)}
                  className={`relative flex flex-col items-center rounded-xl border-[2.5px] bg-[#efe0bf] p-2.5 transition ${
                    hl ? RELATION_STYLE[hl.type].ring : 'border-[#160d07]'
                  }`}
                >
                  {/* 좌상단 관계 코너 뱃지 (호버/탭 하이라이트 시) */}
                  {hl && (
                    <span
                      className={`absolute -left-2 -top-2 z-10 flex h-7 w-7 items-center justify-center rounded-lg border-2 border-[#160d07] text-xs font-black shadow ${RELATION_STYLE[hl.type].badge}`}
                      title={`${hl.label} (${hl.pct > 0 ? `+${hl.pct}%` : `${hl.pct}%`})`}
                    >
                      {RELATION_STYLE[hl.type].icon}
                    </span>
                  )}

                  {/* 우상단 모바일 관계 고정 / 해제 버튼 */}
                  <button
                    type="button"
                    onClick={() => setPinnedMercId((p) => (p === merc.id ? null : merc.id))}
                    className={`absolute right-1.5 top-1.5 z-10 flex h-6 w-6 items-center justify-center rounded-md border border-[#160d07] text-[10px] ${
                      pinnedMercId === merc.id ? 'bg-rose-500 text-white' : 'bg-[#d8be8f] text-[#2a1a0e]'
                    }`}
                    title="관계 하이라이트 고정(탭)"
                  >
                    <Heart className="h-3 w-3" />
                  </button>

                  {/* 초상화 클릭 시 편성 해제 */}
                  <button
                    type="button"
                    onClick={() => togglePartyMember(merc.id)}
                    className="flex flex-col items-center"
                    title="클릭하여 파티에서 제외"
                  >
                    <CharacterAvatar
                      raceId={merc.raceId}
                      classId={merc.classId}
                      name={merc.name}
                      size="md"
                    />
                    <div className="mt-1.5 text-xs font-black text-[#23150b]">
                      {merc.name}{' '}
                      <span className="text-[10px] font-bold text-stone-600">Lv.{merc.level}</span>
                    </div>
                  </button>

                  {/* 체력 / 컨디션 2단 미니 바 (시안 8 스타일) */}
                  <div className="mt-1.5 w-full space-y-1">
                    <div className="h-1.5 w-full overflow-hidden rounded-full border border-[#160d07] bg-stone-800">
                      <div className="h-full bg-emerald-500" style={{ width: `${hpPct}%` }} />
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full border border-[#160d07] bg-stone-800">
                      <div className="h-full bg-amber-400" style={{ width: `${staminaPct}%` }} />
                    </div>
                  </div>

                  {/* 장착 무기 빠른 변경 토글 */}
                  <button
                    type="button"
                    onClick={() =>
                      setEditingWeaponMercId((cur) => (cur === merc.id ? null : merc.id))
                    }
                    className="mt-1.5 w-full truncate rounded border border-[#8c6b3d] bg-[#e2cda3] px-1.5 py-0.5 text-[10px] font-bold text-[#3a2513] hover:bg-[#d8be8a]"
                  >
                    {weapon.name}
                  </button>
                  {editingWeaponMercId === merc.id && (
                    <select
                      value={merc.weaponId}
                      onChange={(e) => {
                        equipWeapon(merc.id, e.target.value);
                        setEditingWeaponMercId(null);
                      }}
                      className="mt-1 w-full rounded border-2 border-[#160d07] bg-[#24170f] px-1 py-1 text-[10px] text-amber-100"
                    >
                      {WEAPON_LIST.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              );
            })}
          </div>

          {/* 하단: 대기 용병 퀵 선택 독 (시안 8 하단 초상화 스트립) */}
          <div className="border-t-2 border-[#b79867] pt-2.5">
            <div className="mb-1.5 flex items-center justify-between text-[11px] font-black text-[#4d351d]">
              <span>대기 로스터 (클릭하여 편성/해제)</span>
              <span>
                편성 {partyMembers.length}/6 · 대기 {availableRoster.length}명
              </span>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              {roster.map((m) => {
                const onExp = Boolean(m.expeditionId);
                const inParty = partyIds.includes(m.id) && !onExp;
                return (
                  <button
                    key={m.id}
                    type="button"
                    disabled={onExp}
                    onClick={() => togglePartyMember(m.id)}
                    className={`relative flex flex-col items-center rounded-lg border-2 p-1 transition ${
                      onExp
                        ? 'border-stone-500 opacity-35'
                        : inParty
                        ? 'border-amber-600 bg-amber-300/60 ring-2 ring-amber-500'
                        : 'border-[#160d07] bg-[#dcc598] hover:brightness-105'
                    }`}
                  >
                    <CharacterAvatar
                      raceId={m.raceId}
                      classId={m.classId}
                      name={m.name}
                      size="xs"
                    />
                    <span className="mt-0.5 text-[10px] font-black text-[#23150b]">{m.name}</span>
                    {onExp && (
                      <span className="absolute inset-0 flex items-center justify-center rounded-lg bg-black/60 text-[9px] font-black text-amber-200">
                        원정중
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* 우측 3컬럼: 대형 밀랍 봉인 인장(Wax Seal) + 천칭 바 + 미니 인장 3종 + DISPATCH */}
      <aside className="flex flex-col gap-3 lg:col-span-3">
        <div className="wood-frame flex-1 rounded-2xl p-2.5">
          <div className="parchment-board flex h-full flex-col items-center justify-between rounded-xl p-4 text-center">
            <div className="text-xs font-black tracking-widest text-[#6b4d2a]">
              WAX READINESS SEAL
            </div>

            {/* 대형 밀랍 봉인 인장 */}
            <div className="my-2 flex flex-col items-center">
              <div
                className={`relative flex h-32 w-32 flex-col items-center justify-center rounded-full border-[5px] ${sealInfo.ring} bg-gradient-to-br ${sealInfo.bg} shadow-[0_8px_22px_rgba(0,0,0,0.55),inset_0_3px_6px_rgba(255,255,255,0.35)]`}
              >
                <SealIcon className="h-11 w-11 text-white drop-shadow" />
                <span className="mt-1 font-mono text-lg font-black text-white drop-shadow">
                  {readiness.winRateEstimate !== null ? `${readiness.winRateEstimate}%` : '???'}
                </span>
              </div>

              <h3 className={`mt-2.5 text-base font-black ${sealInfo.text}`}>{readiness.sealTitle}</h3>
              <p className="text-[11px] font-bold text-stone-700">{readiness.sealSubtitle}</p>
            </div>

            {/* 천칭 기울기 바 */}
            <div className="w-full space-y-1">
              <div className="flex justify-between text-[10px] font-black text-stone-600">
                <span>위험</span>
                <span>천칭</span>
                <span>우세</span>
              </div>
              <div className="relative h-3 w-full overflow-hidden rounded-full border-2 border-[#160d07] bg-stone-800">
                <div className="absolute inset-y-0 left-1/2 w-0.5 bg-white/50" />
                <div
                  className={`h-full transition-all duration-300 ${
                    readiness.seal === 'favored'
                      ? 'bg-emerald-500'
                      : readiness.seal === 'contested'
                      ? 'bg-amber-400'
                      : readiness.seal === 'blind'
                      ? 'bg-purple-500'
                      : 'bg-rose-500'
                  }`}
                  style={{ width: `${Math.round(((readiness.balanceTilt + 1) / 2) * 100)}%` }}
                />
              </div>
            </div>

            {/* 미니 인장 3종 */}
            <div className="mt-2 grid w-full grid-cols-3 gap-1.5 text-[10px] font-black">
              <div className="rounded-lg border-2 border-[#160d07] bg-[#e2cda2] py-1.5">
                <div className="text-stone-600">지형</div>
                <div className={readiness.terrainModifierPct >= 0 ? 'text-emerald-800' : 'text-rose-700'}>
                  {readiness.terrainModifierPct >= 0 ? `+${readiness.terrainModifierPct}%` : `${readiness.terrainModifierPct}%`}
                </div>
              </div>
              <div className="rounded-lg border-2 border-[#160d07] bg-[#e2cda2] py-1.5">
                <div className="text-stone-600">결속</div>
                <div className={readiness.chemiModifierPct >= 0 ? 'text-emerald-800' : 'text-rose-700'}>
                  {readiness.chemiModifierPct >= 0 ? `+${readiness.chemiModifierPct}%` : `${readiness.chemiModifierPct}%`}
                </div>
              </div>
              <div className="rounded-lg border-2 border-[#160d07] bg-[#e2cda2] py-1.5">
                <div className="text-stone-600">상태</div>
                <div className={readiness.fatiguePenaltyPct <= 10 ? 'text-emerald-800' : 'text-rose-700'}>
                  -{readiness.fatiguePenaltyPct}%
                </div>
              </div>
            </div>

            {/* 전력 비교 */}
            <div className="mt-2 flex items-center gap-1.5 text-[11px] font-bold text-stone-700">
              <Swords className="h-3.5 w-3.5 text-amber-800" />
              <span>
                파티 {readiness.partyPower} vs 적 {readiness.enemyPower ?? '???'}
              </span>
            </div>
          </div>
        </div>

        {/* DISPATCH 버튼 */}
        <button
          type="button"
          onClick={dispatchExpedition}
          disabled={partyMembers.length === 0}
          className="brass-btn flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl text-base font-black tracking-wider disabled:opacity-40"
        >
          <Send className="h-5 w-5" />
          <span>DISPATCH ({contract.travelTurns}T)</span>
        </button>

        {readiness.warnings.length > 0 && (
          <div className="rounded-xl border-2 border-rose-800 bg-rose-950/80 px-3 py-2 text-[11px] text-rose-100">
            <div className="flex items-center gap-1 font-black text-rose-300">
              <Sparkles className="h-3.5 w-3.5" /> 출격 전 주의사항
            </div>
            <p className="mt-0.5 line-clamp-2">{readiness.warnings[0]}</p>
          </div>
        )}
      </aside>
    </div>
  );
}
