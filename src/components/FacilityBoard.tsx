import { useEffect, useMemo, useState } from 'react';
import {
  Beer,
  BookOpen,
  Compass,
  Dumbbell,
  GripVertical,
  Hammer,
  HeartHandshake,
  MessageSquareHeart,
  ScrollText,
  Stethoscope,
  Users,
} from 'lucide-react';
import { LOUNGE_HABITS } from '../data/traits';
import { computeStaffBuffs } from '../engine/readinessSeal';
import { FACILITY_CAPACITIES, useGameStore } from '../store/useGameStore';
import type { FacilityTarget, Mercenary, StaffRole } from '../types/game';
import { CharacterAvatar } from './CharacterAvatar';

interface ContextMenuState {
  mercId: string;
  x: number;
  y: number;
}

const STAFF_ICON: Record<StaffRole, typeof Dumbbell> = {
  instructor: Dumbbell,
  healer: Stethoscope,
  blacksmith: Hammer,
  scout: Compass,
  counselor: HeartHandshake,
};

/**
 * GUILD 화면 — 3중 캐릭터 배정 UX (드래그 앤 드롭 + 우클릭 컨텍스트 메뉴 + 클릭-투-클릭):
 * - 좌측: 대기석(IDLE) + 전체 대기 용병 리스트 (드래그/우클릭/좌클릭 선택)
 * - 중앙: 3층 단면 시설 보드 (TRAINING / CLINIC / LOUNGE)
 * - 우측: 갈등 상담 중재 + 8대 스탯 연동 스태프 5직책 슬롯
 */
export function FacilityBoard() {
  const {
    roster,
    relationships,
    staffSlots,
    gold,
    assignMercenaryFacility,
    adviseMercenary,
    openRosterForMercenary,
    mediateConflict,
  } = useGameStore();

  const [selectedMercId, setSelectedMercId] = useState<string | null>(null);
  const [draggingMercId, setDraggingMercId] = useState<string | null>(null);
  const [dragOverZone, setDragOverZone] = useState<FacilityTarget | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);

  const staffBuffs = useMemo(
    () => computeStaffBuffs(staffSlots, roster),
    [staffSlots, roster]
  );

  // 우클릭 컨텍스트 메뉴 바깥 클릭 & ESC 키 닫기
  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setContextMenu(null);
    };
    window.addEventListener('click', close);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [contextMenu]);

  const homeRoster = roster.filter((m) => !m.expeditionId);
  const idleMercs = homeRoster.filter((m) => m.staffRole === null && m.facility === 'idle');
  const trainingMercs = homeRoster.filter((m) => m.staffRole === null && m.facility === 'training');
  const clinicMercs = homeRoster.filter((m) => m.staffRole === null && m.facility === 'clinic');
  const loungeMercs = homeRoster.filter((m) => m.staffRole === null && m.facility === 'lounge');
  const expeditionMercs = roster.filter((m) => Boolean(m.expeditionId));

  const conflicts = relationships.filter((r) => r.type === 'nemesis' || r.affinity < 0);
  const selectedMerc = roster.find((m) => m.id === selectedMercId) ?? null;

  const isDragging = draggingMercId !== null;

  // 드래그 시작/종료/드롭 공통 핸들러
  const handleDragStart = (e: React.DragEvent, merc: Mercenary) => {
    if (merc.expeditionId) {
      e.preventDefault();
      return;
    }
    e.dataTransfer.setData('text/plain', merc.id);
    e.dataTransfer.effectAllowed = 'move';
    setDraggingMercId(merc.id);
    setSelectedMercId(merc.id);
    setContextMenu(null);
  };

  const handleDragEnd = () => {
    setDraggingMercId(null);
    setDragOverZone(null);
  };

  const handleZoneDragOver = (e: React.DragEvent, target: FacilityTarget) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverZone !== target) setDragOverZone(target);
  };

  const handleZoneDrop = (e: React.DragEvent, target: FacilityTarget) => {
    e.preventDefault();
    const mercId = e.dataTransfer.getData('text/plain') || draggingMercId;
    if (mercId) {
      assignMercenaryFacility(mercId, target);
    }
    setDraggingMercId(null);
    setDragOverZone(null);
  };

  // 클릭-투-클릭 배정: 선택된 용병이 있을 때 드롭 존 클릭 시 즉시 이동
  const handleZoneClick = (target: FacilityTarget) => {
    if (!selectedMercId) return;
    assignMercenaryFacility(selectedMercId, target);
    setSelectedMercId(null);
  };

  // 우클릭 컨텍스트 메뉴 열기 (화면 밖 넘침 방지)
  const handleMercContextMenu = (e: React.MouseEvent, merc: Mercenary) => {
    e.preventDefault();
    e.stopPropagation();
    const menuW = 200;
    const menuH = 260;
    const x = Math.min(window.innerWidth - menuW - 12, Math.max(12, e.clientX));
    const y = Math.min(window.innerHeight - menuH - 12, Math.max(12, e.clientY));
    setContextMenu({ mercId: merc.id, x, y });
  };

  const dropZoneHighlight = (target: FacilityTarget) => {
    if (!isDragging && !selectedMercId) return '';
    if (dragOverZone === target) {
      return 'ring-4 ring-amber-300 border-dashed border-amber-300 bg-amber-400/20';
    }
    if (isDragging) {
      return 'ring-2 ring-amber-400 border-dashed bg-amber-500/10';
    }
    return 'ring-2 ring-amber-400/60';
  };

  const getStaffLiveBonus = (roleId: StaffRole): string => {
    if (roleId === 'instructor') return `훈련 EXP +${staffBuffs.trainingExpBonusPct}%`;
    if (roleId === 'healer') return `치료 회복 +${staffBuffs.clinicHealBonusPct}%`;
    if (roleId === 'blacksmith') return `무기 ATK +${staffBuffs.weaponAtkBonusPct}%`;
    if (roleId === 'scout')
      return `행군 -${staffBuffs.travelTurnReduction}T · ?해독 ${staffBuffs.blindDecodeLevel}`;
    return `케미 +${staffBuffs.chemiGainBonusPct}% · 중재 +${staffBuffs.mediationBonusAffinity}`;
  };

  const renderDraggableToken = (m: Mercenary, badgeText: string, badgeClass = 'bg-white text-[#160d07]') => {
    const isSelected = selectedMercId === m.id;
    return (
      <div
        key={m.id}
        draggable={!m.expeditionId}
        onDragStart={(e) => handleDragStart(e, m)}
        onDragEnd={handleDragEnd}
        onContextMenu={(e) => handleMercContextMenu(e, m)}
        onClick={(e) => {
          e.stopPropagation();
          setSelectedMercId((cur) => (cur === m.id ? null : m.id));
        }}
        className={`group flex cursor-grab flex-col items-center rounded-xl p-1 transition active:cursor-grabbing ${
          isSelected ? 'scale-105 bg-amber-400/30 ring-2 ring-white' : 'hover:scale-105'
        }`}
        title="드래그·클릭으로 배정, 우클릭으로 빠른 메뉴"
      >
        <span
          className={`mb-1 rounded-full border-2 border-[#160d07] px-2 py-0.5 text-[10px] font-black shadow ${badgeClass}`}
        >
          {badgeText}
        </span>
        <CharacterAvatar raceId={m.raceId} classId={m.classId} name={m.name} size="sm" shape="circle" />
        <span className="mt-0.5 rounded bg-[#160d07]/90 px-1.5 py-0.5 text-[10px] font-black text-amber-100">
          {m.name} Lv.{m.level}
        </span>
      </div>
    );
  };

  const contextMerc = contextMenu ? roster.find((m) => m.id === contextMenu.mercId) ?? null : null;

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-3">
      {/* 상단 3중 조작 안내 & 클릭 선택 배너 */}
      <div className="wood-frame flex flex-wrap items-center justify-between gap-2 rounded-xl px-4 py-2 text-xs">
        <div className="flex items-center gap-2 font-bold text-amber-100">
          <GripVertical className="h-4 w-4 text-amber-400" />
          <span>
            <strong>3중 배정:</strong> 용병 카드를 <strong>드래그 앤 드롭</strong>, <strong>우클릭 메뉴</strong>, 또는{' '}
            <strong>클릭 선택 → 시설/스태프 클릭</strong>으로 이동할 수 있습니다.
          </span>
        </div>
        {selectedMerc && (
          <div className="flex items-center gap-2 rounded-lg border-2 border-amber-300 bg-amber-500/20 px-3 py-1 font-black text-amber-200">
            <span>선택됨: {selectedMerc.name} — 이동할 구역을 클릭하세요</span>
            <button
              type="button"
              onClick={() => setSelectedMercId(null)}
              className="rounded bg-[#160d07] px-1.5 py-0.5 text-[10px] text-white"
            >
              취소
            </button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* 좌측 3컬럼: 대기석(IDLE) 드롭존 + 전체 로스터 현황 */}
        <aside
          onDragOver={(e) => handleZoneDragOver(e, 'IDLE')}
          onDragLeave={() => setDragOverZone(null)}
          onDrop={(e) => handleZoneDrop(e, 'IDLE')}
          onClick={() => handleZoneClick('IDLE')}
          className={`wood-frame flex flex-col gap-2.5 rounded-2xl p-2.5 transition lg:col-span-3 ${dropZoneHighlight('IDLE')}`}
        >
          <div className="flex items-center justify-between px-1">
            <span className="text-xs font-black text-amber-200">
              대기석 IDLE ({idleMercs.length}명)
            </span>
            <span className="text-[10px] text-stone-400">여기로 드롭해 복귀</span>
          </div>

          <div className="max-h-[530px] space-y-2 overflow-y-auto pr-1">
            {homeRoster.map((merc) => {
              const active = merc.id === selectedMercId;
              const hpPct = Math.max(15, 100 - merc.injury);
              const stamPct = Math.max(5, 100 - merc.fatigue);
              const locLabel = merc.staffRole
                ? staffSlots.find((s) => s.roleId === merc.staffRole)?.roleTitle ?? '스태프'
                : merc.facility === 'training'
                ? '훈련장'
                : merc.facility === 'clinic'
                ? '치료소'
                : merc.facility === 'lounge'
                ? '라운지'
                : '대기석';

              return (
                <div
                  key={merc.id}
                  draggable
                  onDragStart={(e) => handleDragStart(e, merc)}
                  onDragEnd={handleDragEnd}
                  onContextMenu={(e) => handleMercContextMenu(e, merc)}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedMercId((cur) => (cur === merc.id ? null : merc.id));
                  }}
                  className={`parchment-card flex cursor-grab items-center gap-2.5 rounded-xl p-2 text-left transition active:cursor-grabbing ${
                    active ? 'ring-3 ring-white shadow-[0_0_0_4px_rgba(251,191,36,0.9)]' : 'hover:brightness-105'
                  }`}
                >
                  <CharacterAvatar
                    raceId={merc.raceId}
                    classId={merc.classId}
                    name={merc.name}
                    size="sm"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className="truncate text-xs font-black">{merc.name}</span>
                      <span
                        className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-black ${
                          merc.staffRole
                            ? 'bg-emerald-800 text-emerald-100'
                            : merc.facility === 'idle'
                            ? 'bg-stone-700 text-stone-200'
                            : 'bg-[#2a1d14] text-amber-200'
                        }`}
                      >
                        {locLabel}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full border border-[#160d07] bg-stone-800">
                      <div className="h-full bg-emerald-500" style={{ width: `${hpPct}%` }} />
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full border border-[#160d07] bg-stone-800">
                      <div className="h-full bg-amber-400" style={{ width: `${stamPct}%` }} />
                    </div>
                  </div>
                </div>
              );
            })}

            {expeditionMercs.map((merc) => (
              <div
                key={merc.id}
                onContextMenu={(e) => handleMercContextMenu(e, merc)}
                className="flex items-center justify-between rounded-xl border-2 border-[#160d07] bg-[#1a110b] px-2.5 py-2 opacity-60"
              >
                <div className="flex items-center gap-2">
                  <CharacterAvatar raceId={merc.raceId} classId={merc.classId} name={merc.name} size="xs" />
                  <span className="text-xs font-bold text-stone-300">{merc.name}</span>
                </div>
                <span className="rounded bg-sky-900 px-1.5 py-0.5 text-[10px] font-black text-sky-200">
                  원정 중
                </span>
              </div>
            ))}
          </div>
        </aside>

        {/* 중앙 5컬럼: 3층 단면 시설 드롭 보드 (TRAINING / CLINIC / LOUNGE) */}
        <section className="wood-frame flex flex-col gap-3 rounded-2xl p-3 lg:col-span-5">
          {/* 1층: TRAINING */}
          <div
            onDragOver={(e) => handleZoneDragOver(e, 'TRAINING')}
            onDragLeave={() => setDragOverZone(null)}
            onDrop={(e) => handleZoneDrop(e, 'TRAINING')}
            onClick={() => handleZoneClick('TRAINING')}
            className={`relative flex min-h-[164px] cursor-pointer flex-col justify-between overflow-hidden rounded-xl border-[3px] border-[#160d07] p-3 transition ${dropZoneHighlight('TRAINING')}`}
            style={{
              background: 'linear-gradient(180deg, #8db7c8 0%, #c8d7c5 38%, #8d9c69 39%, #6d7b4d 100%)',
            }}
          >
            <div className="flex items-center justify-between">
              <span className="ribbon-banner flex items-center gap-1.5 rounded-lg px-3 py-0.5 text-xs font-black tracking-wider">
                <Dumbbell className="h-3.5 w-3.5" /> TRAINING ({trainingMercs.length}/{FACILITY_CAPACITIES.training})
              </span>
              {staffBuffs.trainingExpBonusPct > 0 && (
                <span className="rounded-md border border-[#160d07] bg-amber-300 px-2 py-0.5 text-[10px] font-black text-[#1c1006]">
                  교관 EXP +{staffBuffs.trainingExpBonusPct}%
                </span>
              )}
            </div>

            <div className="my-2 flex flex-wrap items-end justify-center gap-3">
              {trainingMercs.length === 0 ? (
                <span className="rounded-lg bg-black/50 px-3 py-1.5 text-xs font-bold text-amber-100">
                  여기로 드래그하거나 선택 후 클릭하여 훈련장 배정
                </span>
              ) : (
                trainingMercs.map((m) => renderDraggableToken(m, `⚔️ EXP ${m.exp}%`))
              )}
            </div>
          </div>

          {/* 2층: CLINIC */}
          <div
            onDragOver={(e) => handleZoneDragOver(e, 'CLINIC')}
            onDragLeave={() => setDragOverZone(null)}
            onDrop={(e) => handleZoneDrop(e, 'CLINIC')}
            onClick={() => handleZoneClick('CLINIC')}
            className={`relative flex min-h-[164px] cursor-pointer flex-col justify-between overflow-hidden rounded-xl border-[3px] border-[#160d07] p-3 transition ${dropZoneHighlight('CLINIC')}`}
            style={{
              background: 'linear-gradient(180deg, #d7c3a0 0%, #c1a37b 52%, #8e6742 53%, #6f4d2e 100%)',
            }}
          >
            <div className="flex items-center justify-between">
              <span className="ribbon-banner flex items-center gap-1.5 rounded-lg px-3 py-0.5 text-xs font-black tracking-wider">
                <Stethoscope className="h-3.5 w-3.5 text-emerald-700" /> CLINIC ({clinicMercs.length}/{FACILITY_CAPACITIES.clinic})
              </span>
              {staffBuffs.clinicHealBonusPct > 0 && (
                <span className="rounded-md border border-[#160d07] bg-emerald-300 px-2 py-0.5 text-[10px] font-black text-emerald-950">
                  치유사 회복 +{staffBuffs.clinicHealBonusPct}%
                </span>
              )}
            </div>

            <div className="my-2 flex flex-wrap items-end justify-center gap-3">
              {clinicMercs.length === 0 ? (
                <span className="rounded-lg bg-black/50 px-3 py-1.5 text-xs font-bold text-emerald-100">
                  여기로 드래그하거나 클릭하여 치료소 배정
                </span>
              ) : (
                clinicMercs.map((m) =>
                  renderDraggableToken(
                    m,
                    `💚 부상 ${m.injury}% / 피로 ${m.fatigue}%`,
                    'bg-emerald-100 text-emerald-950'
                  )
                )
              )}
            </div>
          </div>

          {/* 3층: LOUNGE */}
          <div
            onDragOver={(e) => handleZoneDragOver(e, 'LOUNGE')}
            onDragLeave={() => setDragOverZone(null)}
            onDrop={(e) => handleZoneDrop(e, 'LOUNGE')}
            onClick={() => handleZoneClick('LOUNGE')}
            className={`relative flex min-h-[164px] cursor-pointer flex-col justify-between overflow-hidden rounded-xl border-[3px] border-[#160d07] p-3 transition ${dropZoneHighlight('LOUNGE')}`}
            style={{
              background: 'linear-gradient(180deg, #6f492a 0%, #52331b 55%, #3d2412 56%, #2b180c 100%)',
            }}
          >
            <div className="flex items-center justify-between">
              <span className="ribbon-banner flex items-center gap-1.5 rounded-lg px-3 py-0.5 text-xs font-black tracking-wider">
                <Beer className="h-3.5 w-3.5 text-amber-700" /> LOUNGE ({loungeMercs.length}/{FACILITY_CAPACITIES.lounge})
              </span>
              {staffBuffs.chemiGainBonusPct > 0 && (
                <span className="rounded-md border border-[#160d07] bg-pink-300 px-2 py-0.5 text-[10px] font-black text-pink-950">
                  상담가 케미 +{staffBuffs.chemiGainBonusPct}%
                </span>
              )}
            </div>

            <div className="my-2 flex flex-wrap items-end justify-center gap-3">
              {loungeMercs.length === 0 ? (
                <span className="rounded-lg bg-black/50 px-3 py-1.5 text-xs font-bold text-amber-100">
                  라운지에 용병을 배정하면 습관별 자율 행동을 합니다
                </span>
              ) : (
                loungeMercs.map((m) =>
                  renderDraggableToken(
                    m,
                    LOUNGE_HABITS[m.personality.loungeHabit].bubble ?? '💬 휴식'
                  )
                )
              )}
            </div>
          </div>
        </section>

        {/* 우측 4컬럼: 갈등 상담 중재 + 8대 스탯 연동 스태프 5슬롯 (드래그/클릭 드롭 가능!) */}
        <aside className="flex flex-col gap-3 lg:col-span-4">
          {/* 상단 갈등 상담 중재 */}
          <div className="wood-frame rounded-2xl p-2.5">
            <div className="parchment-board rounded-xl p-3">
              <div className="mb-2 flex items-center justify-between text-xs font-black text-[#4d341b]">
                <span className="flex items-center gap-1">
                  <HeartHandshake className="h-4 w-4 text-rose-700" />
                  갈등 상담 중재
                </span>
                <span className="text-[10px] text-stone-600">
                  효율 +{30 + staffBuffs.mediationBonusAffinity}
                </span>
              </div>

              {conflicts.length === 0 ? (
                <div className="py-3 text-center text-xs font-bold text-stone-600">
                  갈등 중인 용병이 없습니다
                </div>
              ) : (
                conflicts.slice(0, 1).map((rel) => {
                  const a = roster.find((m) => m.id === rel.sourceId);
                  const b = roster.find((m) => m.id === rel.targetId);
                  if (!a || !b) return null;
                  return (
                    <div key={rel.id} className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <CharacterAvatar raceId={a.raceId} classId={a.classId} name={a.name} size="xs" shape="circle" />
                        <ScrollText className="h-4 w-4 text-emerald-700" />
                        <CharacterAvatar raceId={b.raceId} classId={b.classId} name={b.name} size="xs" shape="circle" />
                        <div className="text-[11px] font-black text-rose-900">
                          {a.name}↔{b.name} ({rel.affinity})
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={gold < 50}
                        onClick={() => mediateConflict(rel.id)}
                        className="brass-btn min-h-[38px] shrink-0 rounded-lg px-2.5 text-[11px] font-black disabled:opacity-40"
                      >
                        중재 -50G
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* 하단 스태프 5직책 드롭 슬롯 (8대 스탯 실시간 버프 연동) */}
          <div className="wood-frame flex-1 rounded-2xl p-2.5">
            <div className="mb-2 flex items-center justify-between px-1">
              <span className="flex items-center gap-1.5 text-xs font-black text-amber-200">
                <Users className="h-4 w-4 text-amber-400" />
                스태프 5직책 (드래그·클릭 배치)
              </span>
              <span className="text-[10px] text-stone-400">8대 스탯 비례 버프</span>
            </div>

            <div className="space-y-2">
              {staffSlots.map((slot) => {
                const Icon = STAFF_ICON[slot.roleId];
                const assigned = slot.assignedMercId
                  ? roster.find((m) => m.id === slot.assignedMercId) ?? null
                  : null;
                const liveBonus = getStaffLiveBonus(slot.roleId);

                return (
                  <div
                    key={slot.roleId}
                    onDragOver={(e) => handleZoneDragOver(e, slot.roleId)}
                    onDragLeave={() => setDragOverZone(null)}
                    onDrop={(e) => handleZoneDrop(e, slot.roleId)}
                    onClick={() => handleZoneClick(slot.roleId)}
                    className={`parchment-card flex min-h-[68px] cursor-pointer items-center justify-between gap-2 rounded-xl px-3 py-2 transition ${dropZoneHighlight(
                      slot.roleId
                    )}`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <Icon className="h-4 w-4 shrink-0 text-amber-800" />
                        <span className="text-xs font-black">{slot.roleTitle}</span>
                        <span className="rounded bg-[#2a1c12] px-1.5 py-0.5 font-mono text-[9px] font-black text-amber-200">
                          {slot.statKeys.map((k) => k.toUpperCase()).join('+')}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[10px] font-bold text-stone-700">
                        {assigned ? (
                          <span className="text-emerald-800">{liveBonus}</span>
                        ) : (
                          <span>{slot.description}</span>
                        )}
                      </div>
                    </div>

                    {assigned ? (
                      <div
                        draggable
                        onDragStart={(e) => handleDragStart(e, assigned)}
                        onDragEnd={handleDragEnd}
                        onContextMenu={(e) => handleMercContextMenu(e, assigned)}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedMercId((cur) => (cur === assigned.id ? null : assigned.id));
                        }}
                        className={`flex shrink-0 cursor-grab items-center gap-1.5 rounded-lg border-2 border-[#160d07] bg-[#f8edd7] px-2 py-1 ${
                          selectedMercId === assigned.id ? 'ring-2 ring-amber-500' : ''
                        }`}
                      >
                        <CharacterAvatar
                          raceId={assigned.raceId}
                          classId={assigned.classId}
                          name={assigned.name}
                          size="xs"
                          shape="circle"
                        />
                        <div className="text-left">
                          <div className="text-[11px] font-black">{assigned.name}</div>
                          <div className="font-mono text-[9px] font-bold text-amber-900">
                            {slot.statKeys.map((k) => `${k.toUpperCase()} ${assigned.stats[k]}`).join(' ')}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="flex h-10 w-24 shrink-0 items-center justify-center rounded-lg border-2 border-dashed border-[#8a6d45] text-[10px] font-black text-[#7d623e]">
                        + 용병 배치
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </aside>
      </div>

      {/* 우클릭 커스텀 컨텍스트 메뉴 */}
      {contextMenu && contextMerc && (
        <div
          onClick={(e) => e.stopPropagation()}
          style={{ left: contextMenu.x, top: contextMenu.y }}
          className="wood-frame fixed z-50 w-52 overflow-hidden rounded-xl p-1.5 text-xs shadow-2xl"
        >
          <div className="border-b border-amber-900/50 px-2.5 py-1.5 font-black text-amber-200">
            {contextMerc.name} 빠른 명령
          </div>
          <div className="mt-1 flex flex-col gap-0.5">
            <button
              type="button"
              onClick={() => {
                assignMercenaryFacility(contextMerc.id, 'TRAINING');
                setContextMenu(null);
              }}
              className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-left font-bold text-amber-100 hover:bg-amber-500/20"
            >
              <Dumbbell className="h-3.5 w-3.5 text-amber-400" /> 훈련장 배정
            </button>
            <button
              type="button"
              onClick={() => {
                assignMercenaryFacility(contextMerc.id, 'CLINIC');
                setContextMenu(null);
              }}
              className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-left font-bold text-amber-100 hover:bg-amber-500/20"
            >
              <Stethoscope className="h-3.5 w-3.5 text-emerald-400" /> 치료소 배정
            </button>
            <button
              type="button"
              onClick={() => {
                assignMercenaryFacility(contextMerc.id, 'LOUNGE');
                setContextMenu(null);
              }}
              className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-left font-bold text-amber-100 hover:bg-amber-500/20"
            >
              <Beer className="h-3.5 w-3.5 text-sky-400" /> 라운지 휴식
            </button>
            <button
              type="button"
              onClick={() => {
                assignMercenaryFacility(contextMerc.id, 'IDLE');
                setContextMenu(null);
              }}
              className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-left font-bold text-amber-100 hover:bg-amber-500/20"
            >
              <Users className="h-3.5 w-3.5 text-stone-300" /> 대기석으로 복귀
            </button>
            <div className="my-0.5 border-t border-amber-900/40" />
            <button
              type="button"
              onClick={() => {
                adviseMercenary(contextMerc.id);
                setContextMenu(null);
              }}
              className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-left font-bold text-pink-200 hover:bg-pink-500/20"
            >
              <MessageSquareHeart className="h-3.5 w-3.5 text-pink-400" /> 면담 · 조언
            </button>
            <button
              type="button"
              onClick={() => {
                openRosterForMercenary(contextMerc.id);
                setContextMenu(null);
              }}
              className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-left font-bold text-amber-200 hover:bg-amber-500/20"
            >
              <BookOpen className="h-3.5 w-3.5 text-amber-300" /> 상세 보기 (ROSTER 이동)
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
