import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Coins,
  Crown,
  HelpCircle,
  RotateCcw,
  Scale,
  Send,
  Shield,
  ShieldAlert,
  Star,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { CLASSES } from '../data/classes';
import { TERRAINS } from '../data/terrains';
import { WEAPONS } from '../data/weapons';
import { computeMercenaryPower, computeStaffBuffs, evaluateReadinessSeal } from '../engine/readinessSeal';
import {
  effectiveStaffSlotsForParty,
  forecastBattleDetailed,
  sealFromWinRate,
  type BattleForecast,
} from '../engine/battleSetup';
import { getFatigueTier, hasForcedMarchMembers } from '../rules/fatigue';
import { FORCE_TUNING, HUNT_TEXT, groupName, specOf } from '../rules/forces';
import { MERC_UNAVAILABLE_LABELS, isMercAvailableForSortie } from '../rules/guildRooms';
import { computeIntelLevel, isHiddenRevealed } from '../rules/intel';
import { OBJECTIVE_META, computeGrudgeBonusPct } from '../rules/objectives';
import { PERKS, perkEntriesOf } from '../rules/perks';
import { clueGainForContract, isStageBossUnlocked } from '../rules/raid';
import { REWARD_THEMES } from '../rules/rewards';
import {
  ALLY_DEPLOY_MAX_COL,
  ENEMY_DEPLOY_MIN_COL,
  FODDER_ENEMY_SPRITES,
  PATTERN_META,
  SIDE_COLS,
  SIDE_ROWS,
  TACTICAL_TUNING,
  TERRAIN_BOARD_RULES,
  autoPlacePartyOnGrid,
  basicPatternFor,
  boardPreviewSeed,
  expandPatternCells,
  generateTacticalBoard,
  skillPatternFor,
} from '../rules/tacticalGrid';
import { computeWorldEventModifiers } from '../rules/worldEvents';
import { useDevModeStore } from '../store/useDevModeStore';
import { useGameStore } from '../store/useGameStore';
import type { ForceGroup, Mercenary, ReadinessSealKind, RelationType } from '../types/game';
import { getEnemySpriteUrl, getNpcSpriteUrl, getSealUrl, getTerrainIconUrl } from '../utils/assetUrls';
import { playPaperFlip, playStampThud, playWoodClack } from '../utils/soundFx';
import { CharacterAvatar } from './CharacterAvatar';
import { EnemyIntelPanel } from './EnemyIntelPanel';
import { ConditionBars, MercStatusCard, StanceBadge } from './MercStatusCard';
import { PatternMiniGrid } from './PatternMiniGrid';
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

const ALLY_COL_LABELS = ['후열', '중열', '전열'] as const;
const ENEMY_COL_LABELS = ['적 전열', '적 중열', '적 후열'] as const;
const BOARD_ROW_LABELS = ['상', '중', '하'] as const;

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
    contracts,
    turn,
    bossClues,
    openRaidSetup,
    setActiveTab,
  } = useGameStore();

  const raidUnlocked = isStageBossUnlocked(turn, bossClues);
  const raidBanner = raidUnlocked ? (
    <div className="mx-auto mb-3 flex w-full max-w-[1880px] flex-wrap items-center justify-between gap-2 rounded-2xl border-[2.5px] border-amber-300 bg-gradient-to-r from-rose-800 via-red-700 to-amber-700 px-4 py-2.5 text-amber-50 shadow-lg">
      <div className="flex items-center gap-2 text-sm font-black xl:text-base">
        <Crown className="h-5 w-5 shrink-0 text-amber-300" />
        <span>
          산적왕의 요새 위치 포착! — 3전선 [총력 출격] 명령서를 결재할 수 있습니다
        </span>
      </div>
      <button
        type="button"
        onClick={() => openRaidSetup()}
        className="whitespace-nowrap rounded-xl border-2 border-[#160d07] bg-gradient-to-b from-[#f7ebd0] to-[#e4cb99] px-4 py-1.5 text-xs font-black text-[#23150b] shadow hover:brightness-105 xl:text-sm"
      >
        👑 총력 출격 편성 열기
      </button>
    </div>
  ) : null;

  if (contracts.length === 0) {
    return (
      <>
        {raidBanner}
        <div className="mx-auto max-w-2xl py-8">
          <div className="wood-frame rounded-2xl p-3">
            <div className="parchment-board flex flex-col items-center gap-4 rounded-xl p-8 text-center text-[#23150b]">
              <Crown className="h-10 w-10 text-amber-700" />
              <p className="text-base font-black leading-relaxed">
                이번 턴의 의뢰를 모두 출격시켰습니다.
                <br />
                길드 본부에서 용병 컨디션을 정비하고 [턴 종료]를 눌러 새 의뢰를 받으세요.
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('guild')}
                className="brass-btn min-h-[44px] rounded-xl px-6 text-sm font-black"
              >
                길드 본부로 이동
              </button>
            </div>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      {raidBanner}
      <PartyBuilderBoard />
    </>
  );
}

function PartyBuilderBoard() {
  const {
    roster,
    relationships,
    contracts,
    selectedContractId,
    partyIds,
    partyFormation,
    staffSlots,
    guildRooms,
    upcomingEvents,
    selectContract,
    togglePartyMember,
    setPartyFormationCell,
    setPartyFormation,
    resetPartyFormation,
    equipWeapon,
    armory,
    dispatchExpedition,
    turn,
  } = useGameStore();

  const [hoveredMercId, setHoveredMercId] = useState<string | null>(null);
  const [hoveredBoardMercId, setHoveredBoardMercId] = useState<string | null>(null);
  const [hoveredRelationId, setHoveredRelationId] = useState<string | null>(null);
  const [editingWeaponMercId, setEditingWeaponMercId] = useState<string | null>(null);
  const [selectedFormationMercId, setSelectedFormationMercId] = useState<string | null>(null);
  const [selectedEnemyPreview, setSelectedEnemyPreview] = useState<{
    key: string;
    col: number;
    row: number;
    group: ForceGroup;
  } | null>(null);
  const [dragFormationMercId, setDragFormationMercId] = useState<string | null>(null);
  const [dragOverCellKey, setDragOverCellKey] = useState<string | null>(null);
  const [forecast, setForecast] = useState<BattleForecast | null>(null);
  const [dispatchStamped, setDispatchStamped] = useState(false);
  const [dispatchOverlay, setDispatchOverlay] = useState<{
    title: string;
    subtitle: string;
    forced?: boolean;
  } | null>(null);
  const [recentlyAddedId, setRecentlyAddedId] = useState<string | null>(null);
  const [forcedConfirmed, setForcedConfirmed] = useState(false);
  const [benchSort, setBenchSort] = useState<'default' | 'power' | 'level' | 'fatigue'>('default');

  const recentlyAddedTimerRef = useRef<number | null>(null);
  const dispatchFlipTimerRef = useRef<number | null>(null);
  const dispatchDoneTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (recentlyAddedTimerRef.current !== null) window.clearTimeout(recentlyAddedTimerRef.current);
      if (dispatchFlipTimerRef.current !== null) window.clearTimeout(dispatchFlipTimerRef.current);
      if (dispatchDoneTimerRef.current !== null) window.clearTimeout(dispatchDoneTimerRef.current);
    };
  }, []);

  const showExactWinRate = useDevModeStore((s) => s.showExactWinRate);

  const contract = contracts.find((c) => c.id === selectedContractId) ?? contracts[0];
  const terrain = TERRAINS[contract.terrainId];

  const effectiveSlots = useMemo(
    () => effectiveStaffSlotsForParty(staffSlots, partyIds),
    [staffSlots, partyIds]
  );
  const staffBuffs = useMemo(
    () => computeStaffBuffs(effectiveSlots, roster, guildRooms),
    [effectiveSlots, roster, guildRooms]
  );
  const worldMods = useMemo(() => computeWorldEventModifiers(upcomingEvents), [upcomingEvents]);
  const intelLevel = useMemo(
    () => computeIntelLevel(effectiveSlots, roster, guildRooms),
    [effectiveSlots, roster, guildRooms]
  );
  const hasWorldMod =
    worldMods.goldRewardMult !== 1 ||
    worldMods.renownMult !== 1 ||
    worldMods.fatigueMult !== 1 ||
    worldMods.enemyPowerMult !== 1;
  const availableRoster = useMemo(() => roster.filter((m) => isMercAvailableForSortie(m)), [roster]);

  const partyMembers = useMemo(
    () =>
      partyIds
        .map((id) => availableRoster.find((m) => m.id === id))
        .filter((m): m is Mercenary => Boolean(m)),
    [partyIds, availableRoster]
  );
  const staffPartyMembers = useMemo(
    () => partyMembers.filter((m) => Boolean(m.staffRole)),
    [partyMembers]
  );
  const forcedMercs = useMemo(() => hasForcedMarchMembers(partyMembers), [partyMembers]);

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

  // 파티 편성이나 선택 의뢰가 변경될 때 호버 잔상 및 강행 승인 상태 리셋
  useEffect(() => {
    setHoveredMercId(null);
    setHoveredRelationId(null);
    setSelectedFormationMercId(null);
    setSelectedEnemyPreview(null);
    setForcedConfirmed(false);
  }, [partyIds, contract?.id]);

  const previewTiles = useMemo(
    () =>
      generateTacticalBoard(
        contract.terrainId,
        contract.objective ?? 'annihilate',
        boardPreviewSeed(contract)
      ),
    [contract.id, contract.terrainId, contract.objective]
  );

  const reservedObjectiveKeys = useMemo(() => {
    const set = new Set<string>();
    if (contract.objective === 'escort') {
      set.add('0,1');
    } else if (contract.objective === 'defend_gate') {
      set.add('2,1');
    }
    return set;
  }, [contract.objective]);

  const effectiveFormation = useMemo(
    () => autoPlacePartyOnGrid(partyMembers, previewTiles, partyFormation, reservedObjectiveKeys),
    [partyMembers, previewTiles, partyFormation, reservedObjectiveKeys]
  );

  const formationKey = useMemo(
    () =>
      partyMembers
        .map((m) => {
          const pos = effectiveFormation[m.id];
          return pos ? `${m.id}:${pos.col},${pos.row}` : `${m.id}:-`;
        })
        .join('|'),
    [partyMembers, effectiveFormation]
  );

  const allyByCell = useMemo(() => {
    const map = new Map<string, Mercenary>();
    for (const m of partyMembers) {
      const pos = effectiveFormation[m.id];
      if (pos) map.set(`${pos.col},${pos.row}`, m);
    }
    return map;
  }, [partyMembers, effectiveFormation]);

  const activeAllyRelBadges = useMemo(() => {
    const partySet = new Set(partyMembers.map((m) => m.id));
    const map = new Map<string, Array<{ icon: string; title: string }>>();
    const push = (id: string, badge: { icon: string; title: string }) => {
      const arr = map.get(id) ?? [];
      if (!arr.some((b) => b.icon === badge.icon && b.title === badge.title)) {
        arr.push(badge);
        map.set(id, arr);
      }
    };
    for (const rel of relationships) {
      if (!partySet.has(rel.sourceId) || !partySet.has(rel.targetId)) continue;
      if (rel.type === 'lover') {
        const b = { icon: '💖', title: '연인 · 필사엄호/협공' };
        push(rel.sourceId, b);
        push(rel.targetId, b);
      } else if (rel.type === 'best_friend') {
        const b = { icon: '⚡', title: '절친 · 협공' };
        push(rel.sourceId, b);
        push(rel.targetId, b);
      } else if (rel.type === 'rival') {
        const b = { icon: '😤', title: '앙숙 · 경쟁' };
        push(rel.sourceId, b);
        push(rel.targetId, b);
      }
    }
    return map;
  }, [partyMembers, relationships]);

  const { guestPreviewByCell, allyReserveCount } = useMemo(() => {
    const map = new Map<string, ForceGroup>();
    const expanded: ForceGroup[] = [];
    for (const g of contract.allies ?? []) {
      if (!g.guest) continue;
      const cnt = Math.max(1, Math.round(g.count));
      for (let i = 0; i < cnt; i++) {
        expanded.push({ ...g, count: 1 });
      }
    }
    const rowOrder = [1, 0, 2];
    const colOrder = [2, 1, 0];
    let gi = 0;
    for (const c of colOrder) {
      for (const r of rowOrder) {
        if (gi >= expanded.length) break;
        const key = `${c},${r}`;
        if (reservedObjectiveKeys.has(key) || allyByCell.has(key)) continue;
        map.set(key, expanded[gi++]);
      }
    }
    return {
      guestPreviewByCell: map,
      allyReserveCount: Math.max(0, expanded.length - gi),
    };
  }, [contract.allies, reservedObjectiveKeys, allyByCell]);

  const { enemyPreviewByCell, enemyReserveCount } = useMemo(() => {
    const map = new Map<string, { group: ForceGroup; hidden: boolean }>();
    const used = new Set<string>();
    const revealHidden = isHiddenRevealed(intelLevel);
    const rowOrder = [1, 0, 2];

    const place = (g: ForceGroup, hidden: boolean, colOrder: number[]): boolean => {
      for (const c of colOrder) {
        for (const r of rowOrder) {
          const key = `${c},${r}`;
          if (!used.has(key)) {
            used.add(key);
            map.set(key, { group: g, hidden });
            return true;
          }
        }
      }
      return false;
    };

    const hiddenGroups: ForceGroup[] = [];
    const revealedIndividuals: Array<{ group: ForceGroup; isBoss: boolean; colOrder: number[] }> = [];

    for (const g of contract.enemies) {
      const hidden = Boolean(g.hidden) && !revealHidden;
      if (hidden) {
        hiddenGroups.push(g);
        continue;
      }
      const spec = specOf(g, 'enemy');
      const isBoss = Boolean(spec?.boss);
      const colOrder = isBoss
        ? [4, 3, 5]
        : spec?.healer || (spec?.range ?? 0) > 100 || spec?.flying
        ? [5, 4, 3]
        : [3, 4, 5];
      const cnt = Math.max(1, Math.round(g.count));
      for (let i = 0; i < cnt; i++) {
        revealedIndividuals.push({ group: { ...g, count: 1 }, isBoss, colOrder });
      }
    }

    // 보스 우선 배치
    revealedIndividuals.sort((a, b) => Number(b.isBoss) - Number(a.isBoss));

    const maxBoard = TACTICAL_TUNING.maxEnemyBoardUnits;
    let placedVisible = 0;
    for (const item of revealedIndividuals) {
      if (placedVisible >= maxBoard) break;
      if (place(item.group, false, item.colOrder)) {
        placedVisible++;
      }
    }

    for (const hg of hiddenGroups) {
      place(hg, true, [5, 4, 3]);
    }

    return {
      enemyPreviewByCell: map,
      enemyReserveCount: Math.max(0, revealedIndividuals.length - placedVisible),
    };
  }, [contract.enemies, intelLevel]);

  const baseReadiness = useMemo(
    () => evaluateReadinessSeal(partyMembers, contract, relationships, staffBuffs),
    [partyMembers, contract, relationships, staffBuffs]
  );

  // 편성 좌표(effectiveFormation)까지 반영해 실제 전투를 나눠 미리 돌린다
  useEffect(() => {
    setForecast(null);
    if (partyMembers.length === 0) return;
    const TOTAL_RUNS = 24;
    const RUNS_PER_CHUNK = 2;
    const revealHidden = isHiddenRevealed(intelLevel);
    let runs = 0;
    let wins = 0;
    let deaths = 0;
    let cancelled = false;
    let timer = window.setTimeout(function chunk() {
      if (cancelled) return;
      const part = forecastBattleDetailed(
        partyMembers,
        contract,
        relationships,
        staffBuffs,
        RUNS_PER_CHUNK,
        revealHidden,
        worldMods.enemyPowerMult,
        effectiveFormation
      );
      runs += part.runs;
      wins += part.wins;
      deaths += part.avgDeaths * part.runs;
      if (runs < TOTAL_RUNS) {
        timer = window.setTimeout(chunk, 0);
        return;
      }
      if (!cancelled) {
        setForecast({ runs, winRate: Math.round((wins / runs) * 100), avgDeaths: deaths / runs });
      }
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [partyMembers, contract, relationships, staffBuffs, intelLevel, worldMods.enemyPowerMult, formationKey]);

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
    const isRemoving = partyIds.includes(mercId);
    const canAdd = !isRemoving && partyIds.length < contract.slots;
    playWoodClack();
    togglePartyMember(mercId);
    if (canAdd) {
      setRecentlyAddedId(mercId);
      if (recentlyAddedTimerRef.current !== null) {
        window.clearTimeout(recentlyAddedTimerRef.current);
      }
      recentlyAddedTimerRef.current = window.setTimeout(() => {
        setRecentlyAddedId(null);
        recentlyAddedTimerRef.current = null;
      }, 280);
    }
  };

  const executeDispatch = (allowExhausted: boolean) => {
    if (dispatchOverlay) return;
    setPartyFormation(effectiveFormation);
    setDispatchStamped(true);
    playStampThud();
    setDispatchOverlay({
      title: allowExhausted ? '강행 출격 결재 완료!' : '출격 명령 결재 완료!',
      subtitle: contract.title,
      forced: allowExhausted,
    });
    dispatchFlipTimerRef.current = window.setTimeout(() => {
      playPaperFlip();
      dispatchFlipTimerRef.current = null;
    }, 220);
    dispatchDoneTimerRef.current = window.setTimeout(() => {
      dispatchExpedition(forecast?.winRate, allowExhausted);
      setDispatchOverlay(null);
      setDispatchStamped(false);
      dispatchDoneTimerRef.current = null;
    }, 420);
  };

  const powerOf = (m: Mercenary) =>
    computeMercenaryPower(m, contract.terrainId, staffBuffs.weaponAtkBonusPct);
  const grudgeFor = (m: Mercenary) =>
    m.grudges?.find((g) => g.factionName === contract.factionName);
  const sortieFatigue = Math.round(
    contract.fatigueCost * (1 - staffBuffs.sortieFatigueReductionPct / 100)
  );
  const adjustedGold = Math.round(contract.rewardGold * worldMods.goldRewardMult);
  const adjustedRenown = Math.round(contract.rewardRenown * worldMods.renownMult);
  const adjustedFatigue = Math.round(sortieFatigue * worldMods.fatigueMult);

  const patternTargetCells = (
    pattern: ReturnType<typeof basicPatternFor>,
    sourceIsAlly: boolean,
    sourcePos: { col: number; row: number }
  ): Set<string> => {
    if (pattern === 'ally_heal') {
      return new Set(expandPatternCells('cross_aoe', sourceIsAlly, sourcePos).map((p) => `${p.col},${p.row}`));
    }
    if (pattern === 'ally_row_buff') {
      return new Set(expandPatternCells('row_pierce', sourceIsAlly, sourcePos).map((p) => `${p.col},${p.row}`));
    }
    const targetIsAlly = !sourceIsAlly;
    const frontCol = targetIsAlly ? ALLY_DEPLOY_MAX_COL : ENEMY_DEPLOY_MIN_COL;
    const midCol = targetIsAlly ? 1 : 4;
    const backCol = targetIsAlly ? 0 : 5;
    const anchor =
      pattern === 'back_snipe'
        ? { col: backCol, row: sourcePos.row }
        : pattern === 'cross_aoe'
        ? { col: midCol, row: sourcePos.row }
        : pattern === 'all_enemies'
        ? { col: midCol, row: 1 }
        : { col: frontCol, row: sourcePos.row };
    return new Set(expandPatternCells(pattern, targetIsAlly, anchor).map((p) => `${p.col},${p.row}`));
  };

  // 좌측 보드에서 호버/선택 중인 용병의 기본 공격 & 무기 스킬 범위 하이라이트
  const activePreviewMercId = hoveredBoardMercId ?? selectedFormationMercId ?? hoveredMercId;
  const activeMercHighlights = useMemo(() => {
    const enemyHit = new Set<string>();
    const allySupport = new Set<string>();
    if (!activePreviewMercId) return { enemyHit, allySupport };
    const merc = partyMembers.find((m) => m.id === activePreviewMercId);
    const pos = merc ? effectiveFormation[merc.id] : undefined;
    if (!merc || !pos) return { enemyHit, allySupport };
    const cls = CLASSES[merc.classId];
    const weapon = WEAPONS[merc.weaponId] ?? WEAPONS[cls.defaultWeaponId];
    const patterns = [
      basicPatternFor(merc.classId, weapon.style),
      skillPatternFor(weapon.weaponSkill.motion),
    ];
    for (const pat of patterns) {
      const cells = patternTargetCells(pat, true, pos);
      const isSupport = pat === 'ally_heal' || pat === 'ally_row_buff';
      for (const k of cells) {
        if (isSupport) allySupport.add(k);
        else enemyHit.add(k);
      }
    }
    return { enemyHit, allySupport };
  }, [activePreviewMercId, partyMembers, effectiveFormation]);

  // 우측 적 타일 클릭 시 위협받는 좌측 아군 3×3 칸 하이라이트
  const enemyThreatCells = useMemo(() => {
    const set = new Set<string>();
    if (!selectedEnemyPreview) return set;
    const eSpec = specOf(selectedEnemyPreview.group, 'enemy');
    if (!eSpec || eSpec.healer) return set;
    const pat =
      eSpec.hunt === 'backline' || eSpec.flying || eSpec.range > 100
        ? 'back_snipe'
        : basicPatternFor(eSpec.classId, eSpec.weapon, Boolean(eSpec.flying));
    return patternTargetCells(pat, false, {
      col: selectedEnemyPreview.col,
      row: selectedEnemyPreview.row,
    });
  }, [selectedEnemyPreview]);

  const fatiguePreviewOf = (m: Mercenary) => {
    const cur = Math.round(m.fatigue);
    const next = Math.min(100, Math.round(m.fatigue + adjustedFatigue));
    const tier = getFatigueTier(cur);
    const penaltyLabel =
      tier.id === 'critical'
        ? '한계! 강행 필요'
        : tier.id === 'exhausted'
        ? '탈진 -22%'
        : tier.id === 'tired'
        ? '지침 -10%'
        : m.injury >= 60
        ? '부상 -25%'
        : m.injury >= 30
        ? '부상 -12%'
        : null;
    const badgeCls =
      tier.id === 'critical'
        ? 'border-rose-800 bg-rose-700 text-white'
        : tier.id === 'exhausted'
        ? 'border-orange-800 bg-orange-200 text-orange-950'
        : tier.id === 'tired'
        ? 'border-amber-700 bg-amber-200 text-amber-950'
        : m.injury >= 30
        ? 'border-rose-700 bg-rose-100 text-rose-900'
        : 'border-[#9a805b] bg-[#efe0bf] text-[#4d351d]';
    return { cur, next, tier, penaltyLabel, badgeCls };
  };

  return (
    <div className="mx-auto grid w-full max-w-[1880px] grid-cols-1 items-start gap-4 lg:grid-cols-[310px_minmax(380px,1fr)_minmax(0,1.55fr)] 2xl:grid-cols-[370px_minmax(430px,1.02fr)_minmax(0,1.68fr)]">
      {/* 1열: 원피스 수배서(WANTED) 포스터 게시판 */}
      <aside className="wood-frame flex flex-col gap-2.5 rounded-2xl p-3">
        <div className="flex items-center justify-between px-1">
          <h2 className="flex items-center gap-1.5 text-sm font-black tracking-wider text-amber-200">
            <Crown className="h-4 w-4 text-amber-400" />
            WANTED 게시판 ({contracts.length})
          </h2>
          <span className="text-xs text-stone-300">수배서 선택</span>
        </div>

        <div className="grid grid-cols-1 gap-3 overflow-y-auto px-1 pb-1 pt-2.5 pr-1 2xl:grid-cols-2">
          {contracts.map((c) => {
            const active = c.id === contract.id;
            const cTerrain = TERRAINS[c.terrainId];
            const isMidboss = c.kind === 'midboss';
            const isInvasion = c.kind === 'invasion';
            const isRedPin = isMidboss || isInvasion;
            const visibleEnemies = c.enemies.filter((g) => !g.hidden);
            const hasHidden = c.enemies.some((g) => g.hidden);
            const totalVisible = visibleEnemies.reduce((sum, g) => sum + g.count, 0);
            const featuredEnemy = [...visibleEnemies].sort((a, b) => {
              const sa = specOf(a, 'enemy');
              const sb = specOf(b, 'enemy');
              const bossDiff = (sb?.boss ? 1 : 0) - (sa?.boss ? 1 : 0);
              if (bossDiff !== 0) return bossDiff;
              return (sb?.cost ?? 0) - (sa?.cost ?? 0);
            })[0];
            const featuredSpec = featuredEnemy ? specOf(featuredEnemy, 'enemy') : undefined;
            const clueGain = clueGainForContract(c);
            const posterGold = Math.round(c.rewardGold * worldMods.goldRewardMult);

            return (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  if (c.id !== contract.id) playPaperFlip();
                  selectContract(c.id);
                }}
                className={`group relative overflow-visible flex w-full flex-col gap-1.5 rounded-xl border-[2.5px] p-2.5 pt-3.5 text-left transition ${
                  isMidboss || isInvasion ? '2xl:col-span-2' : ''
                } ${
                  active
                    ? isInvasion
                      ? '-translate-y-0.5 border-rose-700 bg-[#fff0ef] text-[#23150b] ring-4 ring-rose-500/75 shadow-lg'
                      : '-translate-y-0.5 border-amber-500 bg-[#fff5db] text-[#23150b] ring-4 ring-amber-400/75 shadow-lg'
                    : isInvasion
                    ? 'border-rose-700 bg-[#f9e1de] text-[#23150b] hover:bg-[#fde8e6]'
                    : 'border-[#6b4d2a] bg-[#ead7b0] text-[#23150b] hover:bg-[#f4e4c2]'
                }`}
              >
                {/* 대각선 마스킹 테이프 조각 */}
                <span
                  aria-hidden
                  className="paper-tape pointer-events-none absolute -left-2 -top-1.5 z-10 h-2.5 w-9 -rotate-12"
                />
                {/* 상단 중앙 금속 압정 */}
                <span
                  aria-hidden
                  className="pointer-events-none absolute -top-2 left-1/2 z-20 h-3.5 w-3.5 -translate-x-1/2 rounded-full border border-[#2a1c12]/70"
                  style={{
                    background: isRedPin
                      ? 'radial-gradient(circle at 35% 30%, #ff8a8a 0%, #c22d2d 55%, #6e1414 100%)'
                      : 'radial-gradient(circle at 35% 30%, #ffe699 0%, #d49a2a 55%, #7a520e 100%)',
                    boxShadow: '0 2px 3px rgba(0,0,0,0.45)',
                  }}
                />
                {/* 상단 WANTED 헤더 */}
                <div
                  className={`rounded px-2 py-0.5 text-center font-serif text-xs font-black tracking-[0.2em] ${
                    isInvasion
                      ? 'bg-gradient-to-r from-rose-900 via-red-700 to-rose-900 text-amber-100'
                      : isMidboss
                      ? 'bg-rose-800 text-amber-100'
                      : 'bg-[#5c3d1e] text-[#f7ecd5]'
                  }`}
                >
                  {isInvasion
                    ? '🚨 INVASION · 침공 경보'
                    : isMidboss
                    ? 'SPECIAL WANTED'
                    : 'WANTED'}
                </div>

                {/* 중앙 초상화 액자 */}
                <div className="relative flex h-24 w-full items-center justify-center overflow-hidden rounded-lg border-2 border-[#7c5a32] bg-gradient-to-b from-[#f7ecd5] via-[#efe0bf] to-[#d9be8e]">
                  {featuredSpec ? (
                    <img
                      src={getEnemySpriteUrl(featuredSpec.sprite)}
                      alt={featuredSpec.name}
                      className="h-20 w-20 object-contain drop-shadow-[0_4px_6px_rgba(60,35,15,0.35)] transition-transform group-hover:scale-105"
                    />
                  ) : (
                    <HelpCircle className="h-10 w-10 text-amber-800" />
                  )}
                  {totalVisible > 0 && (
                    <span className="absolute bottom-1 right-1 rounded border border-[#5c3d1e] bg-[#2a1c12]/90 px-1.5 py-0.5 font-mono text-xs font-black text-amber-200">
                      ×{totalVisible}
                    </span>
                  )}
                  {hasHidden && (
                    <span
                      className={`absolute right-1 top-1 rounded border px-1.5 py-0.5 text-[11px] font-black ${
                        isHiddenRevealed(intelLevel)
                          ? 'border-emerald-700 bg-emerald-100 text-emerald-900'
                          : 'border-amber-700 bg-amber-300 text-[#22140a]'
                      }`}
                    >
                      {isHiddenRevealed(intelLevel) ? '해독' : '?'}
                    </span>
                  )}
                </div>

                {/* 구분 라인 */}
                <div className="border-y border-[#8c6b3d]/60 py-0.5 text-center font-serif text-[11px] font-bold tracking-wider text-[#5c3d1e]">
                  DEAD OR ALIVE · {cTerrain.name}
                </div>

                {/* 의뢰 제목 + 현상금 */}
                <div className="truncate text-center text-sm font-black leading-snug text-[#22140a]">
                  {c.kind === 'stageboss' ? '👑 ' : isMidboss ? '⚔️ ' : ''}
                  {c.title}
                </div>
                <div className="text-center font-mono text-base font-black text-amber-900">
                  💰 {posterGold}G
                </div>

                {/* 하단 핵심 배지 줄 */}
                <div className="flex flex-wrap items-center justify-center gap-1 text-[11px] font-black">
                  <span className="inline-flex items-center gap-0.5 rounded bg-[#2a1c12] px-1.5 py-0.5 text-amber-200">
                    <Users className="h-3 w-3" /> {c.slots}명
                  </span>
                  <span className="inline-flex items-center gap-0.5">
                    {Array.from({ length: c.difficulty }).map((_, i) => (
                      <Star
                        key={i}
                        className="h-3 w-3 fill-amber-500 text-[#5c3d1e]"
                      />
                    ))}
                  </span>
                  {clueGain > 0 && (
                    <span className="rounded bg-rose-200 px-1.5 py-0.5 text-rose-950">
                      🔍 +{clueGain}%
                    </span>
                  )}
                  {c.objective && c.objective !== 'annihilate' && (
                    <span className={`rounded px-1.5 py-0.5 ${OBJECTIVE_META[c.objective].badgeClass}`}>
                      {OBJECTIVE_META[c.objective].icon} {OBJECTIVE_META[c.objective].shortBadge}
                    </span>
                  )}
                  {c.expiresTurn !== undefined && (
                    <span
                      className={`rounded px-1.5 py-0.5 ${
                        c.expiresTurn - turn <= 1
                          ? 'bg-rose-700 text-white'
                          : 'bg-[#d9be8e] text-[#3a2513]'
                      }`}
                    >
                      {c.expiresTurn <= turn ? '이번 턴 마감' : `${c.expiresTurn - turn}턴`}
                    </span>
                  )}
                </div>
                {c.invasionPenalty && (
                  <div className="mt-0.5 rounded border border-rose-700/70 bg-rose-100/95 px-2 py-1 text-center text-[11px] font-black text-rose-900">
                    ⚠️ 방치 시: {c.invasionPenalty.summary}
                  </div>
                )}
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
          {!dispatchStamped && contract.kind === 'invasion' && (
            <div className="pointer-events-none absolute right-2.5 top-2 z-20">
              <WaxSealStamp stampId="invasion" size={92} className="mix-blend-multiply opacity-95" />
            </div>
          )}

          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-xs font-black ${terrain.badgeColor}`}
              >
                <img src={getTerrainIconUrl(contract.terrainId)} alt="" className="h-3.5 w-3.5 object-contain" />
                {terrain.name}
              </span>
              <span className="inline-flex items-center gap-0.5" aria-label={`난이도 ${contract.difficulty}`}>
                {Array.from({ length: 5 }).map((_, i) => (
                  <Star
                    key={i}
                    className={`h-4 w-4 ${
                      i < contract.difficulty ? 'fill-amber-400 text-[#160d07]' : 'text-stone-400'
                    }`}
                  />
                ))}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-lg border-2 border-[#160d07] bg-amber-300 px-2.5 py-1 text-sm font-black text-[#160d07] shadow-sm">
                <Users className="h-4 w-4" />
                출격 가능 인원: 최대 {contract.slots}명
              </span>
            </div>
            <h1 className="mt-1.5 text-xl font-black leading-tight text-[#22140a]">{contract.title}</h1>
            <p className="mt-1 border-l-4 border-[#a67c45] pl-2.5 text-sm font-bold leading-snug text-stone-800">
              <span className="text-[#6b4d2a]">{contract.client}: </span>
              {contract.requestNote ?? contract.description}
            </p>
            {contract.kind === 'invasion' && contract.invasionPenalty && (
              <div className="mt-1.5 rounded-lg border-2 border-rose-700 bg-gradient-to-r from-rose-900 via-red-800 to-rose-900 px-3 py-2 text-xs font-black text-amber-100 shadow">
                🚨 적 침공 경보 —{' '}
                {contract.expiresTurn !== undefined ? `${contract.expiresTurn}턴 마감` : '기한 내'} 미저지
                시 피해: {contract.invasionPenalty.summary}
              </div>
            )}
            {contract.objective && contract.objective !== 'annihilate' && (
              <div className="mt-1.5 rounded-lg border border-amber-700/60 bg-amber-100/80 px-2.5 py-1.5 text-xs font-bold text-[#2a1c12]">
                <span className="font-black">
                  {OBJECTIVE_META[contract.objective].icon} {OBJECTIVE_META[contract.objective].label}
                </span>
                {' — '}
                <span>승리: {OBJECTIVE_META[contract.objective].winHint}</span>
                {' / '}
                <span>패배: {OBJECTIVE_META[contract.objective].loseHint}</span>
              </div>
            )}
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs font-black text-[#3a2513]">
              <span className="inline-flex items-center gap-1">
                <Coins className="h-4 w-4 text-amber-700" /> 보수 {adjustedGold}G
              </span>
              <span>명성 +{adjustedRenown}</span>
              <span>출격 피로 +{adjustedFatigue}</span>
              {hasWorldMod && (
                <span
                  title={worldMods.activeLabels.join('\n')}
                  className="rounded border border-amber-700 bg-amber-200 px-1.5 py-0.5 text-[11px] font-black text-amber-950"
                >
                  사건 보정
                </span>
              )}
            </div>
            {contract.rewardTheme && (
              <p className="mt-1 text-xs font-bold text-[#3a2513]">
                {REWARD_THEMES[contract.rewardTheme].icon} {REWARD_THEMES[contract.rewardTheme].desc}
              </p>
            )}
          </div>

          <EnemyIntelPanel contract={contract} party={partyMembers} intelLevel={intelLevel} />

          <div className="border-t-2 border-[#b79867] pt-2">
            <div className="flex items-center gap-3">
              <img
                src={getSealUrl(readiness.seal)}
                alt={readiness.sealTitle}
                className="h-20 w-20 shrink-0 object-contain drop-shadow-[0_6px_10px_rgba(0,0,0,0.35)]"
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline gap-x-2">
                  {showExactWinRate ? (
                    <>
                      <span className="font-mono text-2xl font-black text-[#22140a]">
                        {forecasting
                          ? '계산 중'
                          : readiness.winRateEstimate !== null
                          ? `승률 ${readiness.winRateEstimate}%`
                          : '승률 ???'}
                      </span>
                      <span className={`text-sm font-black ${sealInfo.text}`}>{readiness.sealTitle}</span>
                    </>
                  ) : (
                    <span className={`text-2xl font-black ${sealInfo.text}`}>
                      {forecasting ? '판독 중...' : readiness.sealTitle}
                    </span>
                  )}
                </div>
                <p className="text-xs font-bold text-stone-700">
                  {forecast
                    ? showExactWinRate
                      ? `예상 사망 ${forecast.avgDeaths.toFixed(1)}명. `
                      : `${
                          forecast.avgDeaths < 0.15
                            ? '피해 거의 없음'
                            : forecast.avgDeaths < 0.7
                            ? '부상·사망 주의'
                            : '사망 위험 높음'
                        }. `
                    : ''}
                  {readiness.blindHint ?? readiness.sealSubtitle}
                </p>
                <div className="mt-1 flex flex-wrap gap-1 text-xs font-black">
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

          {staffPartyMembers.length > 0 && (
            <p className="flex items-start gap-1.5 rounded-lg border border-amber-700 bg-amber-100 px-2 py-1 text-xs font-bold text-amber-950">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              스태프 직책 해제: {staffPartyMembers.map((m) => m.name).join(', ')} 출격 시 이번 전투에서 해당 직책 버프가 빠집니다.
            </p>
          )}
          {readiness.warnings.length > 0 && (
            <p className="flex items-start gap-1.5 rounded-lg border border-rose-700 bg-rose-100 px-2 py-1 text-xs font-bold text-rose-900">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              {readiness.warnings[0]}
            </p>
          )}
          <p className="text-xs font-bold text-stone-700">
            쓰러진 용병은 사망합니다. 부대가 4분의 1만 남거나 내 용병이 모두 쓰러지면 집니다.
            {contract.enemies.some((g) => g.hidden) && (
              <span className={`font-black ${isHiddenRevealed(intelLevel) ? 'text-emerald-900' : 'text-purple-900'}`}>
                {' '}
                {isHiddenRevealed(intelLevel)
                  ? `🔍 첩보 Lv.${intelLevel} 해독으로 숨은 적까지 예측에 반영되었습니다.`
                  : '? 미확인 적이 숨어 있어 실제 전황은 훨씬 불리할 수 있습니다.'}
              </span>
            )}
          </p>
        </div>

        {forcedMercs.length > 0 && (
          <div className="rounded-xl border-2 border-rose-700 bg-rose-100 p-2.5 text-xs text-rose-950">
            <p className="flex items-start gap-1.5 font-black">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" />
              <span>
                한계 상태(피로 90+): {forcedMercs.map((m) => m.name).join(', ')} — 강행 출격 시 부상 2배·과로 부상 +22·번아웃 은퇴 위험
              </span>
            </p>
            <label className="mt-2 flex cursor-pointer items-center gap-2 rounded-lg border border-rose-400 bg-rose-50 px-2 py-1.5 font-bold">
              <input
                type="checkbox"
                checked={forcedConfirmed}
                onChange={(e) => setForcedConfirmed(e.target.checked)}
                className="h-4 w-4 accent-rose-700"
              />
              <span>[강행 출격 승인] 위험을 감수하고 출격 도장을 찍겠습니다</span>
            </label>
          </div>
        )}

        <button
          type="button"
          onClick={() => executeDispatch(forcedMercs.length > 0 && forcedConfirmed)}
          disabled={
            partyMembers.length === 0 ||
            forecasting ||
            Boolean(dispatchOverlay) ||
            (forcedMercs.length > 0 && !forcedConfirmed)
          }
          className="brass-btn sticky bottom-3 z-20 flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl text-lg font-black tracking-wider disabled:opacity-40"
        >
          <Send className="h-5 w-5" />
          <span>{forcedMercs.length > 0 ? '강행 출격 도장 찍기!' : '도장 찍고 출격!'}</span>
          {partyMembers.length > 0 && !forecasting && readiness.winRateEstimate !== null && (
            <span className="font-mono text-sm">
              {showExactWinRate
                ? `승률 ${readiness.winRateEstimate}%`
                : readiness.seal === 'favored'
                ? '우세'
                : readiness.seal === 'contested'
                ? '접전'
                : '위험'}
            </span>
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
                className={`inline-flex min-h-[32px] items-center gap-1 rounded-lg border-2 border-[#160d07] px-2.5 py-1 text-xs font-black shadow-sm ${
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

          {/* 출격 인원 현황 바 */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-[#8c6b3d] bg-[#f7ecd5] px-3 py-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 text-base font-black text-[#22140a]">
                <Users className="h-5 w-5 text-amber-800" />
                출격 편성: {partyMembers.length} / {contract.slots}명
              </span>
              <div className="flex items-center gap-1.5" aria-hidden>
                {Array.from({ length: contract.slots }).map((_, i) => (
                  <span
                    key={`dot_${i}`}
                    className={`h-3.5 w-3.5 rounded-full border-2 ${
                      i < partyMembers.length
                        ? 'border-emerald-900 bg-emerald-600'
                        : 'border-[#8a6d45] bg-amber-200'
                    }`}
                  />
                ))}
              </div>
              <span
                className={`rounded-lg px-2 py-0.5 text-xs font-black ${
                  contract.slots - partyMembers.length > 0
                    ? 'bg-amber-300 text-[#160d07]'
                    : 'bg-emerald-700 text-white'
                }`}
              >
                {contract.slots - partyMembers.length > 0
                  ? `${contract.slots - partyMembers.length}명 더 편성 가능`
                  : '정원 채움 완료!'}
              </span>
            </div>
            <span className="rounded-lg border-2 border-[#8c6b3d] bg-[#fbf1da] px-2.5 py-1 text-xs font-black text-[#3a2513]">
              출격 가능 대기: {standbyBench.filter((m) => isMercAvailableForSortie(m)).length}명
            </span>
          </div>

          {/* 출격 파티 슬롯 (한 줄로 낮게 두어 아래 용병 목록이 바로 보이게 한다) */}
          <div className="grid grid-cols-3 gap-2 pt-1 sm:grid-cols-5">
            {Array.from({ length: contract.slots }).map((_, idx) => {
              const merc = partyMembers[idx];
              if (!merc) {
                return (
                  <div
                    key={`slot_${idx}`}
                    className={`relative flex min-h-40 flex-col items-center justify-between rounded-xl border-2 border-dashed border-[#8a6d45] bg-[#e4d2ad]/50 p-1.5 text-sm font-black text-[#7d623e] transition-all duration-150 ${
                      hasAnyHover ? 'opacity-45' : 'opacity-100'
                    }`}
                  >
                    <div className="flex flex-1 flex-col items-center justify-center">
                      <span className="text-3xl opacity-50">+</span>
                      <span>{idx + 1}번 자리</span>
                    </div>
                    <div aria-hidden className="wood-standee-socket mt-1 h-2.5 w-full rounded-sm opacity-70" />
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
                      <span className="inline-flex items-center justify-center rounded-full border-2 border-[#160d07] bg-amber-400 px-2 py-0.5 text-xs font-black leading-none text-[#160d07] shadow-md">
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
                    <div className={recentlyAddedId === merc.id ? 'animate-standee-drop' : ''}>
                      <CharacterAvatar
                        merc={merc}
                        size="md"
                        pose={recentlyAddedId === merc.id ? 'action' : 'idle'}
                      />
                    </div>
                    <div className="mt-1 text-sm font-black text-[#23150b]">
                      {merc.name}{' '}
                      <span className="text-xs font-bold text-stone-600">Lv.{merc.level}</span>
                    </div>
                  </button>

                  <div className="mt-1 flex w-full flex-col items-center gap-1">
                    <StanceBadge merc={merc} />
                    {(() => {
                      const g = grudgeFor(merc);
                      return g ? (
                        <span className="rounded border border-rose-700 bg-rose-100 px-1.5 py-0.5 text-[11px] font-black text-rose-900">
                          💢 원한 +{computeGrudgeBonusPct(g.intensity)}%
                        </span>
                      ) : null;
                    })()}
                    <ConditionBars merc={merc} />
                    {(() => {
                      const fp = fatiguePreviewOf(merc);
                      return (
                        <div className="flex flex-wrap items-center justify-center gap-1 text-[10px] font-black">
                          <span className={`rounded border px-1.5 py-0.5 ${fp.badgeCls}`}>
                            피로 {fp.cur}% → {fp.next}%
                          </span>
                          {fp.penaltyLabel && (
                            <span className={`rounded border px-1.5 py-0.5 ${fp.badgeCls}`}>
                              {fp.penaltyLabel}
                            </span>
                          )}
                        </div>
                      );
                    })()}
                    {perkEntriesOf(merc).map((e) => (
                      <PerkChip key={e.id} id={e.id} level={e.level} fromWeapon={e.fromWeapon} />
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setEditingWeaponMercId((cur) => (cur === merc.id ? null : merc.id))
                    }
                    title={`${weapon.name} — 스킬: ${weapon.weaponSkill.name} (${weapon.weaponSkill.cooldown}s · ${weapon.weaponSkill.statusTagLabel})`}
                    className="mt-1.5 flex w-full flex-col items-center gap-0.5 rounded border border-[#8c6b3d] bg-[#e2cda3] px-1.5 py-1 text-xs font-bold text-[#3a2513] hover:bg-[#d8be8a]"
                  >
                    <span className="max-w-full truncate">✦ {weapon.weaponSkill.name}</span>
                    <PatternMiniGrid pattern={skillPatternFor(weapon.weaponSkill.motion)} size="xs" showLabel />
                  </button>
                  {editingWeaponMercId === merc.id && (
                    <select
                      value={merc.weaponId}
                      onChange={(e) => {
                        equipWeapon(merc.id, e.target.value);
                        setEditingWeaponMercId(null);
                      }}
                      className="mt-1 w-full rounded border-2 border-[#160d07] bg-[#24170f] px-1 py-1 text-xs text-amber-100"
                    >
                      {[...new Set([merc.weaponId, ...armory])].map((id) => WEAPONS[id]).map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name}{w.perk ? ` (${PERKS[w.perk].name})` : ''}
                        </option>
                      ))}
                    </select>
                  )}
                  {/* 원목 스탠디 받침대 홈 */}
                  <div aria-hidden className="wood-standee-socket mt-1.5 h-2.5 w-full rounded-sm" />
                </div>
              );
            })}
          </div>

          {/* 유니콘 오버로드식 3×3 아군 진영 vs 3×3 적 진영 전술 배치판 */}
          {(() => {
            const terrainRule = TERRAIN_BOARD_RULES[contract.terrainId];
            return (
              <div className="rounded-xl border-2 border-[#8c6b3d] bg-[#f7ecd5] p-3 shadow-inner">
                {/* 1줄 전장 지형 전술 규칙 배너 + 자동 추천 배치 */}
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#b79867] bg-[#efe0bf] px-2.5 py-1.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="inline-flex items-center gap-1 rounded bg-[#2a1c12] px-2 py-0.5 font-black text-amber-200">
                      <span aria-hidden>{terrainRule.icon}</span>
                      {terrainRule.title}
                    </span>
                    <span className="font-bold text-[#3a2513]">{terrainRule.summary}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      resetPartyFormation();
                      setSelectedFormationMercId(null);
                      playWoodClack();
                    }}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#7c5a32] bg-[#fff5db] px-2.5 py-1 text-xs font-black text-[#2a1c12] shadow-sm hover:bg-[#f2dfb3]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    자동 추천 배치
                  </button>
                </div>

                {/* 좌측 3×3 아군 진영 — VS — 우측 3×3 적 진영 */}
                <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 sm:gap-3">
                  {/* 아군 3×3 진영 */}
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2 px-0.5 text-[11px] font-black text-emerald-950">
                      <span>아군 진영 (3×3)</span>
                      {allyReserveCount > 0 && (
                        <span className="rounded-full border border-emerald-700 bg-emerald-700 px-2 py-0.5 text-[10px] font-black text-emerald-50 shadow-sm">
                          +{allyReserveCount}기 대기
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-3 gap-1.5 text-center text-[11px] font-black">
                      {ALLY_COL_LABELS.map((label, c) => (
                        <div
                          key={`ally_col_${c}`}
                          className="rounded-md border border-emerald-700/40 bg-emerald-100/90 py-1 text-emerald-950"
                        >
                          {label}
                        </div>
                      ))}
                    </div>

                    <div className="grid grid-cols-3 gap-1.5">
                      {Array.from({ length: SIDE_ROWS }).map((_, r) =>
                        Array.from({ length: SIDE_COLS }).map((__, c) => {
                          const key = `${c},${r}`;
                          const isEscortObjective = contract.objective === 'escort' && c === 0 && r === 1;
                          const isGateObjective = contract.objective === 'defend_gate' && c === 2 && r === 1;
                          const isObjectiveCell = isEscortObjective || isGateObjective;
                          const allyMerc = allyByCell.get(key);
                          const guestGroup = !allyMerc ? guestPreviewByCell.get(key) : undefined;
                          const canDropHere = !isObjectiveCell;
                          const isSelected = Boolean(allyMerc && selectedFormationMercId === allyMerc.id);
                          const isDragOver = dragOverCellKey === key && canDropHere;
                          const isEnemyThreat = enemyThreatCells.has(key);
                          const isAllySupport = activeMercHighlights.allySupport.has(key);

                          const handleCellClick = () => {
                            if (!canDropHere) return;
                            if (selectedFormationMercId) {
                              if (allyMerc && allyMerc.id === selectedFormationMercId) {
                                setSelectedFormationMercId(null);
                                return;
                              }
                              setPartyFormationCell(selectedFormationMercId, { col: c, row: r });
                              setSelectedFormationMercId(null);
                              playWoodClack();
                              return;
                            }
                            if (allyMerc) {
                              setSelectedFormationMercId(allyMerc.id);
                              playWoodClack();
                            }
                          };

                          return (
                            <div
                              key={key}
                              title={`${ALLY_COL_LABELS[c]}·${BOARD_ROW_LABELS[r]}`}
                              onClick={handleCellClick}
                              onMouseEnter={() => {
                                if (allyMerc) setHoveredBoardMercId(allyMerc.id);
                              }}
                              onMouseLeave={() => {
                                if (allyMerc) {
                                  setHoveredBoardMercId((cur) => (cur === allyMerc.id ? null : cur));
                                }
                              }}
                              onDragOver={(e) => {
                                if (!canDropHere || !dragFormationMercId) return;
                                e.preventDefault();
                                if (dragOverCellKey !== key) setDragOverCellKey(key);
                              }}
                              onDragLeave={() => {
                                if (dragOverCellKey === key) setDragOverCellKey(null);
                              }}
                              onDrop={(e) => {
                                if (!canDropHere) return;
                                e.preventDefault();
                                const mercId = e.dataTransfer.getData('text/plain') || dragFormationMercId;
                                setDragOverCellKey(null);
                                setDragFormationMercId(null);
                                if (!mercId) return;
                                setPartyFormationCell(mercId, { col: c, row: r });
                                setSelectedFormationMercId(null);
                                playWoodClack();
                              }}
                              className={`relative flex min-h-[78px] flex-col items-center justify-center rounded-lg border-2 p-1 text-xs font-black transition ${
                                isSelected
                                  ? 'z-10 border-amber-500 bg-[#fff5db] ring-2 ring-amber-400 shadow-md'
                                  : isDragOver
                                  ? 'border-emerald-600 bg-emerald-50 ring-2 ring-emerald-400'
                                  : isEnemyThreat
                                  ? 'border-rose-500 bg-rose-200/60 ring-2 ring-rose-500'
                                  : isAllySupport
                                  ? 'border-emerald-500 bg-emerald-200/60 ring-2 ring-emerald-500'
                                  : canDropHere
                                  ? 'cursor-pointer border-emerald-700/40 bg-[#f1e5c8] hover:border-amber-600 hover:bg-[#faf0d7]'
                                  : 'border-[#8a7658] bg-[#e2d2ae]'
                              }`}
                            >
                              {isEscortObjective && (
                                <div className="flex flex-col items-center leading-tight text-[#4d351d]">
                                  <span className="text-xl">🐎</span>
                                  <span className="text-[11px] font-black">마차</span>
                                </div>
                              )}
                              {isGateObjective && (
                                <div className="flex flex-col items-center leading-tight text-[#4d351d]">
                                  <span className="text-xl">🏰</span>
                                  <span className="text-[11px] font-black">성문</span>
                                </div>
                              )}

                              {allyMerc && (() => {
                                const cls = CLASSES[allyMerc.classId];
                                const weapon = WEAPONS[allyMerc.weaponId] ?? WEAPONS[cls.defaultWeaponId];
                                const basicPattern = PATTERN_META[basicPatternFor(allyMerc.classId, weapon.style)];
                                const skillPattern = PATTERN_META[skillPatternFor(weapon.weaponSkill.motion)];
                                const relBadges = activeAllyRelBadges.get(allyMerc.id) ?? [];

                                return (
                                  <div
                                    draggable
                                    onDragStart={(e) => {
                                      e.dataTransfer.setData('text/plain', allyMerc.id);
                                      setDragFormationMercId(allyMerc.id);
                                      setSelectedFormationMercId(allyMerc.id);
                                    }}
                                    onDragEnd={() => {
                                      setDragFormationMercId(null);
                                      setDragOverCellKey(null);
                                    }}
                                    title={`${allyMerc.name} · 기본: ${basicPattern.label} (${basicPattern.desc})\n무기 스킬 [${weapon.weaponSkill.name}]: ${skillPattern.icon} ${skillPattern.label} (${skillPattern.desc})`}
                                    className="flex w-full cursor-grab flex-col items-center gap-0.5 leading-none active:cursor-grabbing"
                                  >
                                    {relBadges.length > 0 && (
                                      <div className="absolute right-0.5 top-0.5 flex items-center gap-0.5">
                                        {relBadges.slice(0, 2).map((b, bi) => (
                                          <span
                                            key={bi}
                                            title={b.title}
                                            className="rounded-full bg-[#fff5db]/95 px-0.5 text-[10px] leading-tight shadow-sm"
                                          >
                                            {b.icon}
                                          </span>
                                        ))}
                                      </div>
                                    )}
                                    <div className="h-9 w-9 overflow-hidden rounded-full border border-[#5c3d1e] bg-[#fff5db] shadow-sm">
                                      <CharacterAvatar merc={allyMerc} size="xs" />
                                    </div>
                                    <span className="max-w-full truncate rounded bg-[#2a1c12]/90 px-1.5 py-0.5 text-[10px] font-black text-amber-100">
                                      {allyMerc.name}
                                    </span>
                                    <span
                                      className={`max-w-full truncate rounded px-1 py-0.5 text-[9px] font-black ${basicPattern.badgeClass}`}
                                    >
                                      {basicPattern.icon}
                                      {basicPattern.shortTag}
                                    </span>
                                  </div>
                                );
                              })()}

                              {guestGroup && (() => {
                                const gSpec = specOf(guestGroup, 'ally');
                                if (!gSpec) return null;
                                const spriteUrl = gSpec.sprite.startsWith('minion_')
                                  ? getNpcSpriteUrl(gSpec.sprite)
                                  : getEnemySpriteUrl(gSpec.sprite);
                                return (
                                  <div
                                    className="relative flex flex-col items-center gap-0.5 leading-none"
                                    title={`${groupName(guestGroup, 'ally') || gSpec.name}`}
                                  >
                                    <img
                                      src={spriteUrl}
                                      alt={gSpec.name}
                                      className="h-9 w-9 object-contain opacity-95"
                                    />
                                    <span className="max-w-full truncate rounded bg-emerald-800/95 px-1.5 py-0.5 text-[9px] font-black text-white">
                                      {groupName(guestGroup, 'ally') || gSpec.name}
                                    </span>
                                  </div>
                                );
                              })()}

                              {!allyMerc && !guestGroup && !isObjectiveCell && (
                                <span className="text-[10px] font-bold text-[#9a805b]">
                                  {BOARD_ROW_LABELS[r]}
                                </span>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>

                  {/* 중앙 VS 구분선 */}
                  <div className="flex flex-col items-center justify-center gap-1 self-stretch py-2">
                    <div className="w-px flex-1 bg-[#b79867]" />
                    <span className="rounded-full border-2 border-[#5c3d1e] bg-[#2a1c12] px-2 py-1 font-serif text-xs font-black tracking-wider text-amber-300 shadow">
                      VS
                    </span>
                    <div className="w-px flex-1 bg-[#b79867]" />
                  </div>

                  {/* 우측 3×3 적 진영 미리보기 */}
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2 px-0.5 text-[11px] font-black text-rose-950">
                      <span>적 진영 (3×3)</span>
                      {enemyReserveCount > 0 && (
                        <span className="rounded-full border border-rose-700 bg-rose-700 px-2 py-0.5 text-[10px] font-black text-amber-50 shadow-sm">
                          +{enemyReserveCount}기 증원 대기
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-3 gap-1.5 text-center text-[11px] font-black">
                      {ENEMY_COL_LABELS.map((label, ec) => (
                        <div
                          key={`enemy_col_${ec}`}
                          className="rounded-md border border-rose-700/40 bg-rose-100/90 py-1 text-rose-950"
                        >
                          {label}
                        </div>
                      ))}
                    </div>

                    <div className="grid grid-cols-3 gap-1.5">
                      {Array.from({ length: SIDE_ROWS }).map((_, r) =>
                        Array.from({ length: SIDE_COLS }).map((__, ec) => {
                          const c = ec + SIDE_COLS;
                          const key = `${c},${r}`;
                          const enemyPreview = enemyPreviewByCell.get(key);
                          const isSelectedEnemy =
                            Boolean(enemyPreview && !enemyPreview.hidden && selectedEnemyPreview?.key === key);
                          const isTargetHighlight = activeMercHighlights.enemyHit.has(key);

                          return (
                            <div
                              key={key}
                              title={`${ENEMY_COL_LABELS[ec]}·${BOARD_ROW_LABELS[r]}`}
                              className={`relative flex min-h-[78px] flex-col items-center justify-center rounded-lg border-2 p-1 text-xs font-black transition ${
                                isSelectedEnemy
                                  ? 'z-10 border-amber-500 bg-[#fff5db] ring-2 ring-rose-500 shadow-md'
                                  : isTargetHighlight
                                  ? 'border-orange-500 bg-orange-200/75 ring-2 ring-orange-500 shadow-sm'
                                  : 'border-rose-700/35 bg-[#efe0cd]'
                              }`}
                            >
                              {enemyPreview ? (() => {
                                if (enemyPreview.hidden) {
                                  return (
                                    <div className="flex flex-col items-center gap-1">
                                      <span
                                        title="미확인 적"
                                        className="flex h-9 w-9 items-center justify-center rounded-full border-2 border-purple-700 bg-purple-200 text-base font-black text-purple-950"
                                      >
                                        ?
                                      </span>
                                      <span className="rounded bg-purple-800/90 px-1.5 py-0.5 text-[9px] font-black text-purple-50">
                                        미확인
                                      </span>
                                    </div>
                                  );
                                }
                                const eSpec = specOf(enemyPreview.group, 'enemy');
                                if (!eSpec) return null;
                                const ePattern = eSpec.healer
                                  ? PATTERN_META.ally_heal
                                  : eSpec.hunt === 'backline' || eSpec.flying || eSpec.range > 100
                                  ? PATTERN_META.back_snipe
                                  : PATTERN_META[basicPatternFor(eSpec.classId, eSpec.weapon, Boolean(eSpec.flying))];
                                const isFodder = FODDER_ENEMY_SPRITES.has(eSpec.sprite) && !eSpec.boss;
                                return (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedEnemyPreview((prev) =>
                                        prev?.key === key
                                          ? null
                                          : { key, col: c, row: r, group: enemyPreview.group }
                                      );
                                      playPaperFlip();
                                    }}
                                    className="flex w-full cursor-pointer flex-col items-center gap-0.5 leading-none transition hover:scale-[1.03]"
                                    title={`${groupName(enemyPreview.group, 'enemy') || eSpec.name} — 클릭하여 상세 정찰`}
                                  >
                                    <div className="relative">
                                      <img
                                        src={getEnemySpriteUrl(eSpec.sprite)}
                                        alt={eSpec.name}
                                        className="h-9 w-9 object-contain"
                                      />
                                      {eSpec.boss && (
                                        <span className="absolute -right-1.5 -top-1 rounded bg-rose-700 px-1 text-[8px] font-black text-amber-200 shadow">
                                          BOSS
                                        </span>
                                      )}
                                      {isFodder && (
                                        <span className="absolute -right-1.5 -top-1 rounded bg-orange-600 px-1 text-[8px] font-black text-white shadow">
                                          잡졸
                                        </span>
                                      )}
                                    </div>
                                    <span
                                      className={`mt-1 max-w-full truncate rounded px-1 py-0.5 text-[9px] font-black ${ePattern.badgeClass}`}
                                    >
                                      {ePattern.icon}
                                      {ePattern.shortTag}
                                    </span>
                                  </button>
                                );
                              })() : (
                                <span className="text-[10px] font-bold text-[#a68a73]">
                                  {BOARD_ROW_LABELS[r]}
                                </span>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                </div>

                {/* 우측 적 타일 클릭 시 펼쳐지는 컴팩트 양피지 적 정찰 상세 카드 */}
                {selectedEnemyPreview ? (() => {
                  const eGroup = selectedEnemyPreview.group;
                  const eSpec = specOf(eGroup, 'enemy');
                  if (!eSpec) return null;
                  const isRival = Boolean(eGroup.guest);
                  const isBoss = Boolean(eSpec.boss);
                  const isFodder = FODDER_ENEMY_SPRITES.has(eSpec.sprite) && !isBoss && !isRival;
                  const enemyPower =
                    contract.enemyPowerPerUnit *
                    (contract.enemyPowerMult ?? 1) *
                    worldMods.enemyPowerMult;
                  const hpScale = isBoss ? 1.15 : isFodder ? 0.56 : 0.92;
                  const estHp = Math.max(
                    1,
                    Math.round((isRival ? FORCE_TUNING.rivalHp : FORCE_TUNING.enemyHp * eSpec.hp) * enemyPower * hpScale)
                  );
                  const estAtk = Math.max(
                    1,
                    Math.round((isRival ? FORCE_TUNING.rivalAtk : FORCE_TUNING.enemyAtk * eSpec.atk) * enemyPower)
                  );
                  const estSpd = eSpec.spd;
                  const ePattern = eSpec.healer
                    ? PATTERN_META.ally_heal
                    : eSpec.hunt === 'backline' || eSpec.flying || eSpec.range > 100
                    ? PATTERN_META.back_snipe
                    : PATTERN_META[basicPatternFor(eSpec.classId, eSpec.weapon, Boolean(eSpec.flying))];
                  const posLabel = `${ENEMY_COL_LABELS[Math.max(0, Math.min(2, selectedEnemyPreview.col - SIDE_COLS))]}·${BOARD_ROW_LABELS[selectedEnemyPreview.row]}`;
                  const rankBadge = isBoss
                    ? { text: '우두머리 보스', cls: 'bg-rose-800 text-amber-200 border-rose-950' }
                    : isRival
                    ? { text: '라이벌 용병', cls: 'bg-purple-800 text-purple-100 border-purple-950' }
                    : isFodder
                    ? { text: '잡졸 · 광역 1방 컷', cls: 'bg-orange-600 text-white border-orange-800' }
                    : { text: '정예', cls: 'bg-amber-700 text-amber-50 border-amber-900' };

                  return (
                    <div className="mt-2.5 rounded-xl border-2 border-[#7c5a32] bg-[#fbf1da] p-3 text-[#23150b] shadow-md">
                      <div className="flex items-start gap-3">
                        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border-2 border-[#7c5a32] bg-[#efe0cd] p-1 shadow-inner">
                          <img
                            src={getEnemySpriteUrl(eSpec.sprite)}
                            alt={eSpec.name}
                            className="h-12 w-12 object-contain"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-sm font-black text-[#22140a]">
                              {groupName(eGroup, 'enemy') || eSpec.name}
                            </span>
                            <span className={`rounded border px-1.5 py-0.5 text-[10px] font-black ${rankBadge.cls}`}>
                              {rankBadge.text}
                            </span>
                            <span className="rounded border border-[#8c6b3d] bg-[#efe0bf] px-1.5 py-0.5 text-[10px] font-black text-[#4d351d]">
                              {posLabel}
                            </span>
                          </div>

                          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] font-black">
                            <span className="rounded border border-rose-700/40 bg-rose-100 px-2 py-0.5 text-rose-950">
                              HP {estHp}
                            </span>
                            <span className="rounded border border-amber-700/40 bg-amber-100 px-2 py-0.5 text-amber-950">
                              ATK {estAtk}
                            </span>
                            <span className="rounded border border-sky-700/40 bg-sky-100 px-2 py-0.5 text-sky-950">
                              SPD {estSpd}
                            </span>
                            <span className={`rounded px-2 py-0.5 text-[10px] font-black ${ePattern.badgeClass}`}>
                              {ePattern.icon} {ePattern.label}
                            </span>
                            <span className="rounded border border-[#a98a5b] bg-[#efe0bf] px-2 py-0.5 text-[10px] font-bold text-[#3a2513]">
                              표적: {HUNT_TEXT[eSpec.hunt]}
                            </span>
                            <PatternMiniGrid pattern={ePattern.id} size="sm" showLabel />
                          </div>

                          <p className="mt-1.5 text-[11px] font-bold leading-snug text-[#4d351d]">
                            {eSpec.desc}
                          </p>

                          {(eSpec.armored || eSpec.flying || eSpec.healer || isFodder) && (
                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px] font-black">
                              {eSpec.armored && (
                                <span className="rounded border border-slate-700/40 bg-slate-200 px-1.5 py-0.5 text-slate-900">
                                  🛡️ 철갑: 무기 스킬·방관 특효
                                </span>
                              )}
                              {eSpec.flying && (
                                <span className="rounded border border-sky-700/40 bg-sky-200 px-1.5 py-0.5 text-sky-950">
                                  🪽 비행: 궁수 대공 사격 특효
                                </span>
                              )}
                              {eSpec.healer && (
                                <span className="rounded border border-emerald-700/40 bg-emerald-200 px-1.5 py-0.5 text-emerald-950">
                                  ✨ 치유: 도적 후열 저격으로 봉인
                                </span>
                              )}
                              {isFodder && (
                                <span className="rounded border border-orange-700/40 bg-orange-200 px-1.5 py-0.5 text-orange-950">
                                  🌪️ 잡졸: 전열쓸기·십자폭격 1방 싹쓸이
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => setSelectedEnemyPreview(null)}
                          aria-label="적 정찰 카드 닫기"
                          className="shrink-0 rounded-lg border border-[#8c6b3d] bg-[#efe0bf] p-1 text-[#3a2513] hover:bg-[#e2cda3]"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })() : (
                  <p className="mt-2 text-center text-[11px] font-bold text-[#6b4d2a]">
                    💡 우측 적 타일을 클릭하면 능력치·약점·공격 패턴을 자세히 볼 수 있습니다.
                  </p>
                )}
              </div>
            );
          })()}

          {/* 하단: 미편성 대기 로스터 (파티에 선택된 용병은 목록에서 제외!) */}
          <div className="border-t-2 border-[#b79867] pt-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs font-black text-[#4d351d]">
              <div className="flex flex-wrap items-center gap-2">
                <span>대기 로스터 (클릭하여 출격 파티에 편성)</span>
                <div className="flex items-center gap-1 rounded-lg border border-[#a98a5b] bg-[#e9d8b4] p-0.5 text-xs">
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
                편성 {partyMembers.length}/{contract.slots} · 미편성{' '}
                {standbyBench.filter((m) => isMercAvailableForSortie(m)).length}명
              </span>
            </div>

            {standbyBench.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#a98a5b] py-3 text-center text-xs font-bold text-stone-600">
                대기 중인 용병이 모두 출격 파티에 편성되었습니다.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2.5 pt-1 sm:grid-cols-2 2xl:grid-cols-3">
                {standbyBench.map((m) => {
                  const onExp = Boolean(m.expeditionId);
                  const unavailable = m.unavailableReason ?? null;
                  const locked = onExp || Boolean(unavailable);
                  const { isHoveredSelf, isRelatedToHovered, isUnrelatedDimmed, relatedInfo } =
                    getCardTierState(m.id);

                  const dockTierClass = locked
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
                      disabled={locked}
                      onMouseEnter={() => {
                        if (locked) return;
                        setHoveredRelationId(null);
                        setHoveredMercId(m.id);
                      }}
                      onMouseLeave={() => setHoveredMercId(null)}
                      onClick={() => handleToggleMerc(m.id)}
                      className={`relative cursor-pointer rounded-xl border-2 p-2 shadow-sm transition-all duration-150 ${dockTierClass}`}
                    >
                      {isHoveredSelf && (
                        <span className="pointer-events-none absolute -top-3.5 left-1/2 z-30 -translate-x-1/2 rounded-full border border-[#160d07] bg-amber-400 px-1.5 py-0.5 text-xs font-black leading-none text-[#160d07] shadow">
                          ▼
                        </span>
                      )}
                      {isRelatedToHovered && relatedInfo && (
                        <span
                          className={`absolute -left-1.5 -top-1.5 z-20 flex h-6 w-6 items-center justify-center rounded-full border border-[#160d07] text-xs font-black ${RELATION_STYLE[relatedInfo.type].badge}`}
                        >
                          {RELATION_STYLE[relatedInfo.type].icon}
                        </span>
                      )}
                      <MercStatusCard merc={m} power={powerOf(m)} />
                      {(() => {
                        const fp = fatiguePreviewOf(m);
                        return (
                          <div className="mt-1 flex flex-wrap items-center gap-1 text-[10px] font-black">
                            <span className={`rounded border px-1.5 py-0.5 ${fp.badgeCls}`}>
                              피로 {fp.cur}% → {fp.next}%
                            </span>
                            {fp.penaltyLabel && (
                              <span className={`rounded border px-1.5 py-0.5 ${fp.badgeCls}`}>
                                {fp.penaltyLabel}
                              </span>
                            )}
                          </div>
                        );
                      })()}
                      {(() => {
                        const g = grudgeFor(m);
                        return g ? (
                          <span className="mt-1 inline-flex rounded border border-rose-700 bg-rose-100 px-1.5 py-0.5 text-[11px] font-black text-rose-900">
                            💢 원한 +{computeGrudgeBonusPct(g.intensity)}%
                          </span>
                        ) : null;
                      })()}
                      {onExp && (
                        <span className="absolute inset-0 flex items-center justify-center rounded-xl bg-[#f4e5c4]/75 text-sm font-black text-[#4d351d]">
                          이번 턴 출격 완료
                        </span>
                      )}
                      {!onExp && unavailable && (
                        <span className="absolute inset-0 flex flex-col items-center justify-center gap-0.5 rounded-xl bg-[#f4e5c4]/80 text-center text-[#4d351d]">
                          <span className="text-xs font-black">
                            {MERC_UNAVAILABLE_LABELS[unavailable].label}
                          </span>
                          <span className="text-xs font-bold opacity-80">다음 턴 출격 가능</span>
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

      {/* 도장 쾅! + 양피지 출격 결재 오버레이 (TOP 3) */}
      {dispatchOverlay && (
        <div
          role="status"
          aria-live="polite"
          className="animate-dispatch-overlay pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-[#2b1a0e]/45 backdrop-blur-[2px]"
        >
          <div className="parchment-board relative flex flex-col items-center gap-3 rounded-2xl border-[3px] border-[#5c3d1e] px-10 py-7 text-center shadow-2xl">
            <div className="animate-stamp-slam-big">
              <WaxSealStamp stampId="dispatch" size={148} />
            </div>
            <div
              className={`text-2xl font-black tracking-wider ${
                dispatchOverlay.forced ? 'text-rose-800' : 'text-[#23150b]'
              }`}
            >
              {dispatchOverlay.title}
            </div>
            <div className="text-sm font-bold text-[#5c3d1e]">{dispatchOverlay.subtitle}</div>
          </div>
        </div>
      )}
    </div>
  );
}
