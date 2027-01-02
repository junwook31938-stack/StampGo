import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Coins,
  Crown,
  HelpCircle,
  Scale,
  Send,
  Shield,
  ShieldAlert,
  Star,
  Zap,
} from 'lucide-react';
import { CLASSES } from '../data/classes';
import { TERRAINS } from '../data/terrains';
import { WEAPONS } from '../data/weapons';
import { computeMercenaryPower, computeStaffBuffs, evaluateReadinessSeal } from '../engine/readinessSeal';
import { sealFromWinRate } from '../engine/battleSetup';
import { PERKS, perksOf } from '../rules/perks';
import { REWARD_THEMES } from '../rules/rewards';
import { useGameStore } from '../store/useGameStore';
import type { Mercenary, ReadinessSealKind, RelationType } from '../types/game';
import { getSealUrl, getTerrainIconUrl } from '../utils/assetUrls';
import { useBattleForecast } from '../utils/useBattleForecast';
import { CharacterAvatar } from './CharacterAvatar';
import { EnemyChips, EnemyIntelPanel } from './EnemyIntelPanel';
import { ConditionBars, MercStatusCard, StanceBadge } from './MercStatusCard';
import { PerkChip } from './PerkChip';
import { WaxSealStamp } from './WaxSealStamp';

const RELATION_STYLE: Record<
  RelationType,
  { badge: string; ring: string; chip: string; icon: string }
> = {
  lover: {
    badge: 'bg-rose-500 text-white',
    ring: 'ring-4 ring-rose-400 border-rose-500 shadow-[0_0_22px_rgba(244,63,94,0.65)]',
    chip: 'border-[#160d07] bg-rose-500 text-white',
    icon: '♥',
  },
  best_friend: {
    badge: 'bg-emerald-500 text-white',
    ring: 'ring-4 ring-emerald-400 border-emerald-500 shadow-[0_0_22px_rgba(16,185,129,0.6)]',
    chip: 'border-[#160d07] bg-emerald-600 text-white',
    icon: '★',
  },
  rival: {
    badge: 'bg-amber-400 text-[#1c1108]',
    ring: 'ring-4 ring-amber-400 border-amber-500 shadow-[0_0_22px_rgba(245,158,11,0.65)]',
    chip: 'border-[#160d07] bg-amber-500 text-[#1c1108]',
    icon: '⚡',
  },
  nemesis: {
    badge: 'bg-red-600 text-white',
    ring: 'ring-4 ring-red-500 border-red-600 shadow-[0_0_22px_rgba(220,38,38,0.65)]',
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
 * CONTRACTS 편성 화면:
 * - 1열: 의뢰 목록
 * - 2열: 고른 의뢰의 상세, 적 정보, 준비 봉인과 승률, 출격 버튼
 * - 3열: 케미/COMBO/CLASH 칩 + 출격 슬롯 + 미편성 대기 로스터(편성된 용병 제외)
 * - 마우스 호버 시에만 3단계 시각 위계 적용 (비호버 시 모든 카드 100% 선명·활성, 클릭/언마운트 시 잔상 즉시 해제)
 */
export function PartyBuilder() {
  const {
    roster,
    relationships,
    contracts,
    selectedContractId,
    partyIds,
    staffSlots,
    selectContract,
    togglePartyMember,
    equipWeapon,
    armory,
    dispatchExpedition,
    turn,
  } = useGameStore();

  const [hoveredMercId, setHoveredMercId] = useState<string | null>(null);
  const [hoveredRelationId, setHoveredRelationId] = useState<string | null>(null);
  const [editingWeaponMercId, setEditingWeaponMercId] = useState<string | null>(null);
  const [dispatchStamped, setDispatchStamped] = useState(false);
  const [benchSort, setBenchSort] = useState<'default' | 'power' | 'level' | 'fatigue'>('default');

  const contract = contracts.find((c) => c.id === selectedContractId) ?? contracts[0];
  const terrain = TERRAINS[contract.terrainId];

  const staffBuffs = useMemo(() => computeStaffBuffs(staffSlots, roster), [staffSlots, roster]);
  const availableRoster = useMemo(() => roster.filter((m) => !m.expeditionId), [roster]);

  const partyMembers = useMemo(
    () =>
      partyIds
        .map((id) => availableRoster.find((m) => m.id === id))
        .filter((m): m is Mercenary => Boolean(m)),
    [partyIds, availableRoster]
  );

  // 대기 로스터에서는 현재 파티에 선택된 용병을 제외하여 중복 없이 깔끔하게 표시
  const standbyBench = useMemo(() => {
    const filtered = roster.filter((m) => !partyIds.includes(m.id));
    if (benchSort === 'power') {
      const power = (m: Mercenary) =>
        computeMercenaryPower(m, contract.terrainId, staffBuffs.weaponAtkBonusPct);
      return [...filtered].sort((a, b) => power(b) - power(a));
    }
    if (benchSort === 'level') {
      return [...filtered].sort((a, b) => b.level - a.level);
    }
    if (benchSort === 'fatigue') {
      return [...filtered].sort((a, b) => a.fatigue - b.fatigue);
    }
    return filtered;
  }, [roster, partyIds, benchSort, contract.terrainId, staffBuffs]);

  // 파티 편성이나 선택 의뢰가 변경될 때 호버 잔상 방지
  useEffect(() => {
    setHoveredMercId(null);
    setHoveredRelationId(null);
  }, [partyIds, contract.id]);

  const baseReadiness = useMemo(
    () => evaluateReadinessSeal(partyMembers, contract, relationships, staffBuffs),
    [partyMembers, contract, relationships, staffBuffs]
  );
  const forecast = useBattleForecast(partyMembers, contract, relationships, staffBuffs);

  // 인장과 승률은 어림 공식 대신 실제 전투를 미리 돌린 결과를 쓴다
  const readiness = useMemo(() => {
    if (!forecast || contract.isBlind) return baseReadiness;
    const seal = sealFromWinRate(forecast.winRate);
    const text = {
      favored: { sealTitle: '우세 인장', sealSubtitle: '승산이 높습니다' },
      contested: { sealTitle: '주의 인장', sealSubtitle: '질 수도 있는 접전입니다' },
      perilous: { sealTitle: '위험 인장', sealSubtitle: '질 가능성이 더 큽니다' },
      blind: { sealTitle: '미확인 봉인', sealSubtitle: '정보 부족' },
    }[seal];
    return { ...baseReadiness, seal, ...text, winRateEstimate: forecast.winRate };
  }, [baseReadiness, forecast, contract.isBlind]);
  const forecasting = partyMembers.length > 0 && !forecast;

  const hasAnyHover = Boolean(hoveredMercId || hoveredRelationId);

  // 현재 실제 호버 중인 용병/케미 태그 기준 관계 동료 맵
  const highlightMap = useMemo(() => {
    const map = new Map<string, { type: RelationType; label: string; pct: number }>();
    if (hoveredRelationId) {
      const syn = readiness.activeSynergies.find((s) => s.relation.id === hoveredRelationId);
      if (syn) {
        map.set(syn.memberA.id, {
          type: syn.relation.type,
          label: syn.relation.label,
          pct: syn.powerModifierPct,
        });
        map.set(syn.memberB.id, {
          type: syn.relation.type,
          label: syn.relation.label,
          pct: syn.powerModifierPct,
        });
      }
      return map;
    }
    if (hoveredMercId) {
      for (const rel of relationships) {
        if (rel.sourceId === hoveredMercId || rel.targetId === hoveredMercId) {
          const otherId = rel.sourceId === hoveredMercId ? rel.targetId : rel.sourceId;
          const pct =
            rel.type === 'lover'
              ? 16
              : rel.type === 'best_friend'
              ? 13
              : rel.type === 'rival'
              ? 11
              : -18;
          map.set(otherId, { type: rel.type, label: rel.label, pct });
        }
      }
    }
    return map;
  }, [hoveredMercId, hoveredRelationId, relationships, readiness.activeSynergies]);

  const sealInfo = SEAL_VISUAL[readiness.seal];

  // 3단계 시각 위계 (마우스 호버 중일 때만 적용, 비호버 시 모든 카드 100% 활성 상태)
  const getCardTierState = (mercId: string) => {
    if (!hasAnyHover) {
      return {
        isHoveredSelf: false,
        isRelatedToHovered: false,
        isUnrelatedDimmed: false,
        relatedInfo: undefined,
      };
    }
    const isHoveredSelf = hoveredMercId === mercId && !hoveredRelationId;
    const relatedInfo = highlightMap.get(mercId);
    const isRelatedToHovered = Boolean(relatedInfo) && !isHoveredSelf;
    const isUnrelatedDimmed = !isHoveredSelf && !isRelatedToHovered;
    return { isHoveredSelf, isRelatedToHovered, isUnrelatedDimmed, relatedInfo };
  };

  const handleToggleMerc = (mercId: string) => {
    // 클릭으로 카드가 이동/언마운트될 때 onMouseLeave 미호출로 인한 호버 잔상 원천 차단
    setHoveredMercId(null);
    setHoveredRelationId(null);
    togglePartyMember(mercId);
  };

  const powerOf = (m: Mercenary) =>
    computeMercenaryPower(m, contract.terrainId, staffBuffs.weaponAtkBonusPct);
  const sortieFatigue = Math.round(
    contract.fatigueCost * (1 - staffBuffs.sortieFatigueReductionPct / 100)
  );

  return (
    <div className="mx-auto grid max-w-[1520px] grid-cols-1 items-start gap-3 lg:grid-cols-[230px_minmax(340px,1fr)_minmax(0,1.6fr)]">
      {/* 1열: 의뢰 목록 */}
      <aside className="wood-frame flex flex-col gap-2.5 rounded-2xl p-3">
        <div className="flex items-center justify-between px-1">
          <h2 className="flex items-center gap-1.5 text-xs font-black tracking-wider text-amber-200">
            <Crown className="h-4 w-4 text-amber-400" />
            의뢰 게시판 ({contracts.length})
          </h2>
          <span className="text-[10px] text-stone-400">선택해 상세 확인</span>
        </div>

        <div className="flex flex-col gap-2 overflow-y-auto pr-0.5">
          {contracts.map((c) => {
            const active = c.id === contract.id;
            const cTerrain = TERRAINS[c.terrainId];

            return (
              <button
                key={c.id}
                type="button"
                onClick={() => selectContract(c.id)}
                className={`flex w-full flex-col gap-1.5 rounded-xl border-[2.5px] p-3 text-left transition ${
                  c.isBlind
                    ? active
                      ? 'border-purple-300 bg-gradient-to-r from-purple-800 to-indigo-950 text-purple-100 shadow-[0_0_16px_rgba(168,85,247,0.55)]'
                      : 'border-[#160d07] bg-purple-950/75 text-purple-200 hover:brightness-110'
                    : active
                    ? 'border-amber-400 bg-gradient-to-b from-[#f7ebd0] to-[#e4cb99] text-[#23150b] shadow-[0_0_14px_rgba(245,180,50,0.45)]'
                    : 'border-[#160d07] bg-[#2a1d14] text-stone-200 hover:bg-[#38271b]'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span
                    className={`rounded border px-1.5 py-0.5 text-[10px] font-black ${cTerrain.badgeColor}`}
                  >
                    {cTerrain.name}
                  </span>
                  <div className="flex items-center gap-0.5">
                    {c.isBlind ? (
                      <span className="inline-flex items-center gap-0.5 rounded bg-purple-900 px-1.5 py-0.5 text-[10px] font-black text-purple-100">
                        <HelpCircle className="h-3 w-3" /> ? 특수
                      </span>
                    ) : (
                      Array.from({ length: c.difficulty }).map((_, i) => (
                        <Star
                          key={i}
                          className="h-3 w-3 fill-amber-400 text-[#160d07]"
                        />
                      ))
                    )}
                  </div>
                </div>

                <div className="text-xs font-black leading-snug">
                  {c.kind === 'stageboss' ? '👑 ' : c.kind === 'midboss' ? '⚔️ ' : ''}
                  {c.title}
                </div>
                <div className="flex flex-wrap gap-1 text-[10px] font-black">
                  <EnemyChips contract={c} />
                  {c.rewardTheme && (
                    <span className="rounded bg-amber-200 px-1.5 py-0.5 text-[#3a2513]">
                      {REWARD_THEMES[c.rewardTheme].icon} {REWARD_THEMES[c.rewardTheme].name}
                    </span>
                  )}
                </div>
                {c.expiresTurn !== undefined && (
                  <div
                    className={`text-[10px] font-black ${
                      c.expiresTurn - turn <= 1
                        ? active
                          ? 'text-rose-700'
                          : 'text-rose-300'
                        : 'opacity-80'
                    }`}
                  >
                    {c.expiresTurn <= turn ? '이번 턴 마감' : `${c.expiresTurn - turn}턴 뒤 마감`}
                  </div>
                )}

                <div className="flex items-center justify-between text-[11px] font-bold opacity-85">
                  <span>
                    {c.client} · 내 자리 {c.slots}명
                  </span>
                  <span className={active && !c.isBlind ? 'text-amber-900' : 'text-amber-300'}>
                    +{c.rewardGold}G
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </aside>

      {/* 2열: 고른 의뢰의 상세, 적 정보, 준비 봉인, 출격 */}
      <section className={`wood-frame flex flex-col gap-2 rounded-2xl p-2.5 ${dispatchStamped ? 'animate-card-shake' : ''}`}>
        <div className="parchment-board relative flex flex-col gap-2.5 rounded-xl p-3">
          {dispatchStamped && (
            <div className="pointer-events-none absolute right-2 top-2 z-30">
              <WaxSealStamp stampId="dispatch" size={116} />
            </div>
          )}

          <div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-black ${terrain.badgeColor}`}
              >
                <img src={getTerrainIconUrl(contract.terrainId)} alt="" className="h-3.5 w-3.5 object-contain" />
                {terrain.name}
              </span>
              <span className="inline-flex items-center gap-0.5" aria-label={`난이도 ${contract.difficulty}`}>
                {Array.from({ length: 5 }).map((_, i) => (
                  <Star
                    key={i}
                    className={`h-3.5 w-3.5 ${
                      i < contract.difficulty ? 'fill-amber-400 text-[#160d07]' : 'text-stone-400'
                    }`}
                  />
                ))}
              </span>
            </div>
            <h1 className="mt-1 text-lg font-black leading-tight text-[#22140a]">{contract.title}</h1>
            <p className="mt-1 border-l-4 border-[#a67c45] pl-2.5 text-[13px] font-bold leading-snug text-stone-800">
              <span className="text-[#6b4d2a]">{contract.client}: </span>
              {contract.requestNote ?? contract.description}
            </p>
            <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs font-black text-[#3a2513]">
              <span className="inline-flex items-center gap-1">
                <Coins className="h-4 w-4 text-amber-700" /> 보수 {contract.rewardGold}G
              </span>
              <span>명성 +{contract.rewardRenown}</span>
              <span>출격 피로 +{sortieFatigue}</span>
            </div>
            {contract.rewardTheme && (
              <p className="mt-1 text-xs font-bold text-[#3a2513]">
                {REWARD_THEMES[contract.rewardTheme].icon} {REWARD_THEMES[contract.rewardTheme].desc}
              </p>
            )}
          </div>

          <EnemyIntelPanel contract={contract} party={partyMembers} />

          <div className="border-t-2 border-[#b79867] pt-2">
            <div className="flex items-center gap-3">
              <img
                src={getSealUrl(readiness.seal)}
                alt={readiness.sealTitle}
                className="h-20 w-20 shrink-0 object-contain drop-shadow-[0_6px_10px_rgba(0,0,0,0.35)]"
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <span className="font-mono text-2xl font-black text-[#22140a]">
                    {forecasting
                      ? '계산 중'
                      : readiness.winRateEstimate !== null
                      ? `승률 ${readiness.winRateEstimate}%`
                      : '승률 ???'}
                  </span>
                  <span className={`text-sm font-black ${sealInfo.text}`}>{readiness.sealTitle}</span>
                </div>
                <p className="text-[11px] font-bold text-stone-700">
                  {forecast ? `예상 사망 ${forecast.avgDeaths.toFixed(1)}명. ` : ''}
                  {readiness.blindHint ?? readiness.sealSubtitle}
                </p>
                <div className="mt-1 flex flex-wrap gap-1 text-[11px] font-black">
                  {[
                    { label: '지형', pct: readiness.terrainModifierPct, good: readiness.terrainModifierPct >= 0 },
                    { label: '결속', pct: readiness.chemiModifierPct, good: readiness.chemiModifierPct >= 0 },
                    { label: '상태', pct: -readiness.fatiguePenaltyPct, good: readiness.fatiguePenaltyPct <= 10 },
                  ].map((m) => (
                    <span key={m.label} className="rounded border border-[#8c6b3d] bg-[#f7ecd5] px-1.5 py-0.5 text-stone-700">
                      {m.label}{' '}
                      <span className={m.good ? 'text-emerald-800' : 'text-rose-700'}>
                        {m.pct > 0 ? '+' : ''}
                        {m.pct}%
                      </span>
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {readiness.warnings.length > 0 && (
            <p className="flex items-start gap-1.5 rounded-lg border border-rose-700 bg-rose-100 px-2 py-1 text-[11px] font-bold text-rose-900">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              {readiness.warnings[0]}
            </p>
          )}
          <p className="text-[11px] font-bold text-stone-700">
            쓰러진 용병은 사망합니다. 부대가 4분의 1만 남거나 내 용병이 모두 쓰러지면 집니다.
            {contract.enemies.some((g) => g.hidden) && ' 승률은 ?를 빼고 계산한 값입니다.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            if (dispatchStamped) return;
            setDispatchStamped(true);
            window.setTimeout(() => {
              dispatchExpedition(forecast?.winRate);
              setDispatchStamped(false);
            }, 220);
          }}
          disabled={partyMembers.length === 0 || forecasting}
          className="brass-btn sticky bottom-3 z-20 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl text-base font-black tracking-wider disabled:opacity-40"
        >
          <Send className="h-5 w-5" />
          <span>도장 찍고 출격!</span>
          {partyMembers.length > 0 && !forecasting && readiness.winRateEstimate !== null && (
            <span className="font-mono text-sm">승률 {readiness.winRateEstimate}%</span>
          )}
        </button>
      </section>

      {/* 3열: 케미 칩, 출격 파티, 대기 용병 */}
      <section
        onMouseLeave={() => {
          setHoveredMercId(null);
          setHoveredRelationId(null);
        }}
        className="wood-frame flex flex-col gap-3 rounded-2xl p-2.5"
      >
        {/* 케미/COMBO 칩 + 출격 파티 슬롯 + 미편성 대기 로스터 */}
        <div className="parchment-board flex flex-1 flex-col justify-between gap-3 rounded-xl p-4">
          {/* 케미 칩 + COMBO/CLASH 칩 */}
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            {readiness.activeSynergies.map((syn) => {
              const st = RELATION_STYLE[syn.relation.type];
              return (
                <button
                  key={syn.relation.id}
                  type="button"
                  onMouseEnter={() => {
                    setHoveredMercId(null);
                    setHoveredRelationId(syn.relation.id);
                  }}
                  onMouseLeave={() => setHoveredRelationId(null)}
                  className={`flex min-h-[34px] items-center gap-1.5 rounded-lg border-2 px-3 py-1 text-xs font-black shadow-sm transition hover:scale-105 ${st.chip}`}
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
                className={`inline-flex min-h-[32px] items-center gap-1 rounded-lg border-2 border-[#160d07] px-2.5 py-1 text-[11px] font-black shadow-sm ${
                  rx.kind === 'combo' ? 'bg-sky-600 text-white' : 'bg-orange-600 text-white'
                }`}
              >
                {rx.kind === 'combo' ? (
                  <Zap className="h-3.5 w-3.5" />
                ) : (
                  <AlertTriangle className="h-3.5 w-3.5" />
                )}
                {rx.kind === 'combo' ? 'COMBO' : 'CLASH'} {rx.name}
              </span>
            ))}

            {readiness.activeSynergies.length === 0 && readiness.reactionMatches.length === 0 && (
              <span className="text-xs font-bold text-stone-600">
                아래에서 용병을 눌러 {contract.slots}자리를 채우세요. 올려 두면 관계가 보입니다.
              </span>
            )}
          </div>

          {/* 출격 파티 슬롯 (한 줄로 낮게 두어 아래 용병 목록이 바로 보이게 한다) */}
          <div className="grid grid-cols-3 gap-1.5 pt-1.5 sm:grid-cols-5">
            {Array.from({ length: contract.slots }).map((_, idx) => {
              const merc = partyMembers[idx];
              if (!merc) {
                return (
                  <div
                    key={`slot_${idx}`}
                    className={`flex min-h-36 flex-col items-center justify-center rounded-xl border-2 border-dashed border-[#8a6d45] bg-[#e4d2ad]/50 text-xs font-bold text-[#7d623e] transition-all duration-150 ${
                      hasAnyHover ? 'opacity-45' : 'opacity-100'
                    }`}
                  >
                    <span className="text-2xl opacity-50">+</span>
                    <span>{idx + 1}번</span>
                  </div>
                );
              }

              const cls = CLASSES[merc.classId];
              const weapon = WEAPONS[merc.weaponId] ?? WEAPONS[cls.defaultWeaponId];
              const { isHoveredSelf, isRelatedToHovered, isUnrelatedDimmed, relatedInfo } =
                getCardTierState(merc.id);

              const tierClasses = isHoveredSelf
                ? 'z-20 -translate-y-[5px] scale-[1.04] border-[#160d07] ring-2 ring-white shadow-[0_0_0_4px_rgba(251,191,36,0.9),0_8px_16px_rgba(0,0,0,0.45)]'
                : isRelatedToHovered && relatedInfo
                ? `z-10 opacity-100 ${RELATION_STYLE[relatedInfo.type].ring}`
                : isUnrelatedDimmed
                ? 'opacity-45 brightness-[0.6] saturate-[0.75] border-[#160d07]'
                : 'opacity-100 border-[#160d07] hover:border-amber-600';

              return (
                <div
                  key={merc.id}
                  onMouseEnter={() => {
                    setHoveredRelationId(null);
                    setHoveredMercId(merc.id);
                  }}
                  onMouseLeave={() => setHoveredMercId(null)}
                  className={`relative flex flex-col items-center rounded-xl border-[2.5px] bg-[#efe0bf] p-1.5 transition-all duration-150 ${tierClasses}`}
                >
                  {/* 1단계 — 호버된 본인 카드 상단 황금 역삼각형 포인터(▼) */}
                  {isHoveredSelf && (
                    <div className="pointer-events-none absolute -top-4 left-1/2 z-30 -translate-x-1/2">
                      <span className="inline-flex items-center justify-center rounded-full border-2 border-[#160d07] bg-amber-400 px-2 py-0.5 text-[11px] font-black leading-none text-[#160d07] shadow-md">
                        ▼
                      </span>
                    </div>
                  )}

                  {/* 2단계 — 관계 동료 좌상단 관계 뱃지 */}
                  {isRelatedToHovered && relatedInfo && (
                    <span
                      className={`absolute -left-2 -top-2 z-20 flex h-7 w-7 items-center justify-center rounded-lg border-2 border-[#160d07] text-xs font-black shadow ${RELATION_STYLE[relatedInfo.type].badge}`}
                      title={`${relatedInfo.label} (${relatedInfo.pct > 0 ? `+${relatedInfo.pct}%` : `${relatedInfo.pct}%`})`}
                    >
                      {RELATION_STYLE[relatedInfo.type].icon}
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={() => handleToggleMerc(merc.id)}
                    className="flex flex-col items-center"
                    title="클릭하여 출격 파티에서 제외"
                  >
                    <CharacterAvatar
                      merc={merc}
                      size="sm"
                    />
                    <div className="mt-1 text-xs font-black text-[#23150b]">
                      {merc.name}{' '}
                      <span className="text-[10px] font-bold text-stone-600">Lv.{merc.level}</span>
                    </div>
                  </button>

                  <div className="mt-1 flex w-full flex-col items-center gap-1">
                    <StanceBadge merc={merc} />
                    <ConditionBars merc={merc} />
                    {perksOf(merc).map((id) => (
                      <PerkChip key={id} id={id} />
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setEditingWeaponMercId((cur) => (cur === merc.id ? null : merc.id))
                    }
                    title={`${weapon.name} — 스킬: ${weapon.weaponSkill.name} (${weapon.weaponSkill.cooldown}s · ${weapon.weaponSkill.statusTagLabel})`}
                    className="mt-1.5 w-full truncate rounded border border-[#8c6b3d] bg-[#e2cda3] px-1.5 py-0.5 text-[10px] font-bold text-[#3a2513] hover:bg-[#d8be8a]"
                  >
                    ✦ {weapon.weaponSkill.name}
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
                      {[...new Set([merc.weaponId, ...armory])].map((id) => WEAPONS[id]).map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name}{w.perk ? ` (${PERKS[w.perk].name})` : ''}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              );
            })}
          </div>

          {/* 하단: 미편성 대기 로스터 (파티에 선택된 용병은 목록에서 제외!) */}
          <div className="border-t-2 border-[#b79867] pt-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-black text-[#4d351d]">
              <div className="flex flex-wrap items-center gap-2">
                <span>대기 로스터 (클릭하여 출격 파티에 편성)</span>
                <div className="flex items-center gap-1 rounded-lg border border-[#a98a5b] bg-[#e9d8b4] p-0.5 text-[10px]">
                  {(
                    [
                      { id: 'default', label: '기본' },
                      { id: 'power', label: '전투력 높은 순' },
                      { id: 'level', label: '레벨 높은 순' },
                      { id: 'fatigue', label: '피로 낮은 순' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setBenchSort(opt.id)}
                      className={`rounded px-1.5 py-0.5 font-black transition ${
                        benchSort === opt.id
                          ? 'bg-[#2a1c12] text-amber-200'
                          : 'text-[#4d351d] hover:bg-[#dec79b]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
              <span>
                편성 {partyMembers.length}/{contract.slots} · 미편성 {standbyBench.filter((m) => !m.expeditionId).length}명
              </span>
            </div>

            {standbyBench.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#a98a5b] py-3 text-center text-xs font-bold text-stone-600">
                대기 중인 용병이 모두 출격 파티에 편성되었습니다.
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2 pt-1 xl:grid-cols-3">
                {standbyBench.map((m) => {
                  const onExp = Boolean(m.expeditionId);
                  const { isHoveredSelf, isRelatedToHovered, isUnrelatedDimmed, relatedInfo } =
                    getCardTierState(m.id);

                  const dockTierClass = onExp
                    ? 'cursor-not-allowed border-stone-500 bg-[#d4c3a3]'
                    : isHoveredSelf
                    ? 'z-20 -translate-y-[5px] scale-[1.04] border-[#160d07] bg-[#fff3d4] ring-2 ring-white shadow-[0_0_0_4px_rgba(251,191,36,0.9),0_8px_16px_rgba(0,0,0,0.45)]'
                    : isRelatedToHovered && relatedInfo
                    ? `z-10 opacity-100 bg-[#f5e3be] ${RELATION_STYLE[relatedInfo.type].ring}`
                    : isUnrelatedDimmed
                    ? 'opacity-45 brightness-[0.6] saturate-[0.75] border-[#160d07] bg-[#e9d8b4]'
                    : 'opacity-100 border-[#160d07] bg-[#f4e5c4] hover:border-amber-600 hover:bg-[#fff2d6]';

                  return (
                    <button
                      key={m.id}
                      type="button"
                      disabled={onExp}
                      onMouseEnter={() => {
                        if (onExp) return;
                        setHoveredRelationId(null);
                        setHoveredMercId(m.id);
                      }}
                      onMouseLeave={() => setHoveredMercId(null)}
                      onClick={() => handleToggleMerc(m.id)}
                      className={`relative cursor-pointer rounded-xl border-2 p-2 shadow-sm transition-all duration-150 ${dockTierClass}`}
                    >
                      {isHoveredSelf && (
                        <span className="pointer-events-none absolute -top-3.5 left-1/2 z-30 -translate-x-1/2 rounded-full border border-[#160d07] bg-amber-400 px-1.5 py-0.5 text-[9px] font-black leading-none text-[#160d07] shadow">
                          ▼
                        </span>
                      )}
                      {isRelatedToHovered && relatedInfo && (
                        <span
                          className={`absolute -left-1.5 -top-1.5 z-20 flex h-5 w-5 items-center justify-center rounded-full border border-[#160d07] text-[9px] font-black ${RELATION_STYLE[relatedInfo.type].badge}`}
                        >
                          {RELATION_STYLE[relatedInfo.type].icon}
                        </span>
                      )}
                      <MercStatusCard merc={m} power={powerOf(m)} />
                      {onExp && (
                        <span className="absolute inset-0 flex items-center justify-center rounded-xl bg-[#f4e5c4]/75 text-sm font-black text-[#4d351d]">
                          이번 턴 출격 완료
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
