import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpCircle,
  Beer,
  BookOpen,
  Compass,
  Dumbbell,
  Hammer,
  HeartHandshake,
  MessageSquareHeart,
  PlusCircle,
  ScrollText,
  Stethoscope,
  Users,
  X,
} from 'lucide-react';
import {
  BASEMENT_BUILD_OPTIONS,
  GUILD_ROOM_META,
  SURFACE_BUILD_OPTIONS,
  computeGuildRoomBuffs,
} from '../data/guildRooms';
import { GuildSceneRenderer } from '../engine/GuildSceneRenderer';
import { computeStaffBuffs } from '../engine/readinessSeal';
import { useAvatarStudioStore } from '../store/useAvatarStudioStore';
import { useGameStore } from '../store/useGameStore';
import type { FacilityTarget, GuildRoomState, Mercenary, StaffRole } from '../types/game';
import { getNpcSpriteUrl } from '../utils/assetUrls';
import { CharacterAvatar } from './CharacterAvatar';
import { WaxSealStamp } from './WaxSealStamp';

interface PopoverState {
  roomId: string;
  x: number;
  y: number;
}

interface ContextMenuState {
  mercId: string;
  x: number;
  y: number;
}

const STAFF_NPC_KEY: Record<StaffRole, string> = {
  instructor: 'npc_staff_instructor',
  healer: 'npc_staff_healer',
  blacksmith: 'npc_staff_blacksmith',
  scout: 'npc_event_courier',
  counselor: 'npc_staff_counselor',
};

const STAFF_ICON: Record<StaffRole, typeof Dumbbell> = {
  instructor: Dumbbell,
  healer: Stethoscope,
  blacksmith: Hammer,
  scout: Compass,
  counselor: HeartHandshake,
};

function roomToFacilityTarget(room: GuildRoomState): FacilityTarget | null {
  if (room.type === 'lounge') return 'LOUNGE';
  if (room.type === 'training') return 'TRAINING';
  if (room.type === 'clinic') return 'CLINIC';
  return null;
}

/**
 * GUILD 탭 — 풀뷰 개미굴 길드 하우스 (PixiJS v8) + 하단 슬림 독 + 스태프/상담 드로어.
 * - 기존 3중 배정 UX(드래그 앤 드롭 · 우클릭 컨텍스트 메뉴 · 클릭-투-클릭) 100% 유지
 * - 방 클릭 팝오버에서 증축 / 업그레이드 / FORGE 열기
 */
export function FacilityBoard() {
  const {
    roster,
    relationships,
    staffSlots,
    guildRooms,
    lastRoomFx,
    gold,
    modal,
    assignMercenaryFacility,
    assignInjuredToClinicBulk,
    buildGuildRoom,
    upgradeGuildRoom,
    adviseMercenary,
    openRosterForMercenary,
    mediateConflict,
    setModal,
  } = useGameStore();

  const hostRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<GuildSceneRenderer | null>(null);

  const [selectedMercId, setSelectedMercId] = useState<string | null>(null);
  const [draggingMercId, setDraggingMercId] = useState<string | null>(null);
  const [popover, setPopover] = useState<PopoverState | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [stampVisible, setStampVisible] = useState(false);

  const staffBuffs = useMemo(() => computeStaffBuffs(staffSlots, roster), [staffSlots, roster]);
  const roomBuffs = useMemo(() => computeGuildRoomBuffs(guildRooms), [guildRooms]);

  // PixiJS 개미굴 캔버스 초기화
  useEffect(() => {
    const hostEl = hostRef.current;
    if (!hostEl) return;

    const renderer = new GuildSceneRenderer({
      onRoomClick: (roomId, clientX, clientY) => {
        if (selectedMercIdRef.current) {
          const targetRoom = roomsRef.current.find((r) => r.id === roomId);
          const fTarget = targetRoom ? roomToFacilityTarget(targetRoom) : null;
          if (fTarget) {
            assignRef.current(selectedMercIdRef.current, fTarget);
            setSelectedMercId(null);
            return;
          }
        }
        const rect = hostEl.getBoundingClientRect();
        const popW = 288;
        const popH = 290;
        const relX = clientX - rect.left;
        const relY = clientY - rect.top;
        const x = Math.min(Math.max(12, rect.width - popW - 12), Math.max(12, relX - popW * 0.4));
        const y = Math.min(Math.max(12, rect.height - popH - 12), Math.max(12, relY - 24));
        setPopover({ roomId, x, y });
        setContextMenu(null);
      },
      onMercClick: (mercId) => {
        setSelectedMercId((cur) => (cur === mercId ? null : mercId));
      },
      onMercDropToRoom: (mercId, roomId) => {
        const targetRoom = roomsRef.current.find((r) => r.id === roomId);
        const fTarget = targetRoom ? roomToFacilityTarget(targetRoom) : null;
        if (fTarget) assignRef.current(mercId, fTarget);
        else if (targetRoom?.type === 'forge') setModal('forge');
      },
    });
    rendererRef.current = renderer;

    void renderer.init(hostEl, guildRooms, roster, relationships);

    return () => {
      renderer.destroy();
      rendererRef.current = null;
    };
  }, []);

  // ref로 최신 선택 상태/방 목록 참조 (캔버스 클릭 핸들러용)
  const selectedMercIdRef = useRef<string | null>(null);
  selectedMercIdRef.current = selectedMercId;
  const roomsRef = useRef<GuildRoomState[]>(guildRooms);
  roomsRef.current = guildRooms;
  const assignRef = useRef(assignMercenaryFacility);
  assignRef.current = assignMercenaryFacility;

  // 상태 변경 시 캔버스 동기화 (외형 스튜디오 변경 시 액터 즉시 재조립)
  const avatarStudioVer = useAvatarStudioStore((s) => s.globalAnchors);
  const avatarMercVer = useAvatarStudioStore((s) => s.mercOverrides);
  useEffect(() => {
    rendererRef.current?.updateState(guildRooms, roster, relationships, false);
  }, [guildRooms, roster, relationships]);

  useEffect(() => {
    rendererRef.current?.updateState(guildRooms, roster, relationships, true);
  }, [avatarStudioVer, avatarMercVer]);

  // 대형 모달 열림 시 캔버스 틱 일시정지
  useEffect(() => {
    rendererRef.current?.setPaused(modal !== 'none');
  }, [modal]);

  // 증축/업그레이드 먼지 폭발 + 도장 연출
  useEffect(() => {
    if (!lastRoomFx) return;
    rendererRef.current?.spawnBuildDust(lastRoomFx.roomId);
    setStampVisible(true);
    const t = window.setTimeout(() => setStampVisible(false), 650);
    return () => window.clearTimeout(t);
  }, [lastRoomFx]);

  // ESC / 외부 클릭으로 팝오버 및 메뉴 닫기
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setContextMenu(null);
        setPopover(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const homeRoster = roster.filter((m) => !m.expeditionId);
  const conflicts = relationships.filter((r) => r.type === 'nemesis' || r.affinity < 0);
  const activeRoom = popover ? guildRooms.find((r) => r.id === popover.roomId) ?? null : null;
  const contextMerc = contextMenu ? roster.find((m) => m.id === contextMenu.mercId) ?? null : null;

  const handleCanvasDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    const roomId = rendererRef.current?.getRoomIdAtClientPoint(e.clientX, e.clientY) ?? null;
    rendererRef.current?.setHighlightRoom(roomId);
  };

  const handleCanvasDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const roomId = rendererRef.current?.getRoomIdAtClientPoint(e.clientX, e.clientY) ?? null;
    rendererRef.current?.setHighlightRoom(null);
    const mercId = e.dataTransfer.getData('text/plain') || draggingMercId;
    if (mercId && roomId) {
      const targetRoom = guildRooms.find((r) => r.id === roomId);
      const fTarget = targetRoom ? roomToFacilityTarget(targetRoom) : null;
      if (fTarget) assignMercenaryFacility(mercId, fTarget);
      else if (targetRoom?.type === 'forge') setModal('forge');
    }
    setDraggingMercId(null);
  };

  const handleMercContextMenu = (e: React.MouseEvent, merc: Mercenary) => {
    e.preventDefault();
    e.stopPropagation();
    const x = Math.min(window.innerWidth - 210, Math.max(12, e.clientX));
    const y = Math.min(window.innerHeight - 280, Math.max(12, e.clientY));
    setContextMenu({ mercId: merc.id, x, y });
  };

  return (
    <div className="relative flex h-full min-h-[520px] w-full flex-col gap-2 overflow-hidden">
      {/* 상단 미니 상태 바 */}
      <div className="wood-frame flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-xl px-3.5 py-1.5 text-[11px]">
        <div className="flex flex-wrap items-center gap-2 font-bold text-amber-100">
          <span>🏰 <strong>개미굴 길드 하우스</strong> (빈 곳 드래그: 화면 이동 · 캐릭터 드래그: 방 이동 · 휠: 줌)</span>
          <span className="rounded bg-[#24160d] px-2 py-0.5 text-amber-300">
            정원 {roster.length}/{roomBuffs.maxRosterCap}
          </span>
          <span className="rounded bg-[#24160d] px-2 py-0.5 text-emerald-300">
            보급 파우치 {roomBuffs.supplySlots}칸
          </span>
          {roomBuffs.blackmarketUnlocked && (
            <span className="rounded bg-purple-900 px-2 py-0.5 text-purple-200">
              암시장 개방
            </span>
          )}
        </div>
        {selectedMercId && (
          <div className="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-500/25 px-2.5 py-0.5 font-black text-amber-200">
            <span>선택됨: {roster.find((m) => m.id === selectedMercId)?.name} — 방을 클릭해 배치</span>
            <button type="button" onClick={() => setSelectedMercId(null)} className="rounded bg-[#160d07] px-1.5">
              취소
            </button>
          </div>
        )}
      </div>

      {/* 중앙 85~90% 풀뷰 PixiJS 캔버스 */}
      <div
        onDragOver={handleCanvasDragOver}
        onDragLeave={() => rendererRef.current?.setHighlightRoom(null)}
        onDrop={handleCanvasDrop}
        className="wood-frame relative min-h-0 flex-1 overflow-hidden rounded-2xl"
      >
        <div ref={hostRef} className="h-full w-full" />

        {stampVisible && (
          <div className="pointer-events-none absolute left-1/2 top-1/2 z-30 -translate-x-1/2 -translate-y-1/2">
            <WaxSealStamp stampId="approve" size={140} />
          </div>
        )}

        {/* 방 클릭 팝오버 (캔버스 컨테이너 상대 좌표 + 경계 클램핑) */}
        {activeRoom && popover && (
          <div
            style={{ left: popover.x, top: popover.y }}
            className="wood-frame absolute z-30 w-72 rounded-2xl p-3 text-xs shadow-2xl"
          >
            <div className="flex items-start justify-between gap-2 border-b border-amber-900/60 pb-2">
              <div>
                <div className="text-sm font-black text-amber-200">
                  {GUILD_ROOM_META[activeRoom.type].name}
                  {activeRoom.type !== 'excavation' && ` Lv.${activeRoom.level}`}
                </div>
                <div className="mt-0.5 text-[10px] text-stone-300">
                  {GUILD_ROOM_META[activeRoom.type].description}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPopover(null)}
                className="rounded-lg bg-[#160d07] p-1 text-stone-300 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {activeRoom.type === 'excavation' ? (
              <div className="mt-2.5 space-y-1.5">
                <div className="text-[10px] font-black text-amber-300">
                  {activeRoom.floor < 0 ? '지하 증축 빌드 트리 (택1)' : '지상 증축 시설 선택'}
                </div>
                {(activeRoom.floor < 0 ? BASEMENT_BUILD_OPTIONS : SURFACE_BUILD_OPTIONS).map((rt) => {
                  const m = GUILD_ROOM_META[rt];
                  return (
                    <button
                      key={rt}
                      type="button"
                      disabled={gold < m.buildCost}
                      onClick={() => {
                        if (buildGuildRoom(activeRoom.id, rt)) setPopover(null);
                      }}
                      className="flex w-full items-center justify-between rounded-xl border-2 border-[#160d07] bg-[#f4e5c4] px-2.5 py-2 text-left text-[#23150b] transition hover:brightness-105 disabled:opacity-45"
                    >
                      <div>
                        <div className="flex items-center gap-1 font-black">
                          <PlusCircle className="h-3.5 w-3.5 text-emerald-700" /> {m.name}
                        </div>
                        <div className="text-[9px] text-stone-700">{m.description}</div>
                      </div>
                      <span className="shrink-0 font-mono font-black text-amber-900">
                        {m.buildCost}G
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="mt-2.5 space-y-2">
                <div className="flex items-center justify-between rounded-lg bg-[#24160d] px-2.5 py-1.5 text-[11px] font-bold">
                  <span>수용 인원</span>
                  <span className="font-mono text-amber-300">Lv.{activeRoom.level} · {activeRoom.capacity}명</span>
                </div>

                {activeRoom.level < 3 ? (
                  <button
                    type="button"
                    disabled={gold < GUILD_ROOM_META[activeRoom.type].upgradeCosts[activeRoom.level - 1]}
                    onClick={() => {
                      if (upgradeGuildRoom(activeRoom.id)) setPopover(null);
                    }}
                    className="brass-btn flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl font-black disabled:opacity-40"
                  >
                    <ArrowUpCircle className="h-4 w-4" />
                    업그레이드 Lv.{activeRoom.level + 1} (
                    {GUILD_ROOM_META[activeRoom.type].upgradeCosts[activeRoom.level - 1]}G)
                  </button>
                ) : (
                  <div className="rounded-lg bg-emerald-950/70 py-1.5 text-center font-black text-emerald-300">
                    최대 레벨 (Lv.3) 달성!
                  </div>
                )}

                {activeRoom.type === 'forge' && (
                  <button
                    type="button"
                    onClick={() => {
                      setPopover(null);
                      setModal('forge');
                    }}
                    className="steel-btn flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl font-black"
                  >
                    <Hammer className="h-4 w-4" /> 유품 대장간 열기
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* 우측 슬라이드 스태프 / 상담 드로어 */}
        {drawerOpen && (
          <aside className="wood-frame absolute bottom-2 right-2 top-2 z-30 flex w-80 flex-col gap-2 overflow-y-auto rounded-2xl p-3 shadow-2xl">
            <div className="flex items-center justify-between border-b border-amber-900/50 pb-1.5">
              <span className="flex items-center gap-1.5 text-xs font-black text-amber-200">
                <Users className="h-4 w-4 text-amber-400" /> 스태프 5직책 & 갈등 상담
              </span>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="rounded bg-[#160d07] p-1 text-stone-300 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* 갈등 상담 중재 */}
            <div className="parchment-board rounded-xl p-2.5 text-xs">
              <div className="mb-1 flex items-center justify-between font-black text-[#4d341b]">
                <span className="flex items-center gap-1">
                  <HeartHandshake className="h-3.5 w-3.5 text-rose-700" /> 갈등 중재
                </span>
                <span className="text-[10px]">
                  효율 +{30 + staffBuffs.mediationBonusAffinity + Math.round(roomBuffs.counselingBonusPct * 0.5)}
                </span>
              </div>
              {conflicts.length === 0 ? (
                <div className="py-2 text-center text-[11px] font-bold text-stone-600">
                  갈등 중인 용병이 없습니다
                </div>
              ) : (
                conflicts.slice(0, 1).map((rel) => {
                  const a = roster.find((m) => m.id === rel.sourceId);
                  const b = roster.find((m) => m.id === rel.targetId);
                  if (!a || !b) return null;
                  return (
                    <div key={rel.id} className="flex items-center justify-between gap-2">
                      <span className="font-black text-rose-900">
                        {a.name}↔{b.name} ({rel.affinity})
                      </span>
                      <button
                        type="button"
                        disabled={gold < 50}
                        onClick={() => mediateConflict(rel.id)}
                        className="brass-btn rounded-lg px-2 py-1 text-[10px] font-black disabled:opacity-40"
                      >
                        중재 -50G
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            {/* 스태프 5직책 */}
            <div className="space-y-1.5">
              {staffSlots.map((slot) => {
                const Icon = STAFF_ICON[slot.roleId];
                const assigned = slot.assignedMercId
                  ? roster.find((m) => m.id === slot.assignedMercId) ?? null
                  : null;
                return (
                  <div
                    key={slot.roleId}
                    onClick={() => {
                      if (selectedMercId) {
                        assignMercenaryFacility(selectedMercId, slot.roleId);
                        setSelectedMercId(null);
                      }
                    }}
                    className="parchment-card flex cursor-pointer items-center justify-between gap-2 rounded-xl px-2.5 py-1.5"
                  >
                    <div className="flex min-w-0 items-center gap-1.5">
                      <img
                        src={getNpcSpriteUrl(STAFF_NPC_KEY[slot.roleId])}
                        alt=""
                        className="h-7 w-7 shrink-0 rounded-full border border-[#160d07] bg-[#24160d] object-contain"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1 text-[11px] font-black">
                          <Icon className="h-3 w-3 text-amber-800" />
                          {slot.roleTitle}
                        </div>
                        <div className="truncate text-[9px] text-stone-700">{slot.description}</div>
                      </div>
                    </div>
                    {assigned ? (
                      <span className="shrink-0 rounded bg-emerald-800 px-1.5 py-0.5 text-[10px] font-black text-white">
                        {assigned.name}
                      </span>
                    ) : (
                      <span className="shrink-0 rounded border border-dashed border-[#8a6d45] px-1.5 py-0.5 text-[9px] font-black text-[#7d623e]">
                        + 배치
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </aside>
        )}
      </div>

      {/* 하단 슬림 독 (대기 용병 스트립 + 부상자 일괄 의무실 + 스태프/상담 드로어 토글) */}
      <div className="wood-frame flex shrink-0 items-center justify-between gap-2 rounded-2xl px-3 py-1.5">
        <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto pb-0.5">
          {homeRoster.map((m) => {
            const active = selectedMercId === m.id;
            const locBadge = m.staffRole
              ? '스태프'
              : m.facility === 'training'
              ? '훈련'
              : m.facility === 'clinic'
              ? '의무'
              : m.facility === 'lounge'
              ? '라운지'
              : '대기';
            return (
              <div
                key={m.id}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData('text/plain', m.id);
                  setDraggingMercId(m.id);
                  setSelectedMercId(m.id);
                }}
                onDragEnd={() => {
                  setDraggingMercId(null);
                  rendererRef.current?.setHighlightRoom(null);
                }}
                onContextMenu={(e) => handleMercContextMenu(e, m)}
                onClick={() => setSelectedMercId((cur) => (cur === m.id ? null : m.id))}
                className={`flex shrink-0 cursor-grab items-center gap-1.5 rounded-xl border-2 px-2 py-1 transition active:cursor-grabbing ${
                  active
                    ? 'border-amber-300 bg-amber-100 text-[#160d07]'
                    : 'border-[#160d07] bg-[#f4e5c4] text-[#23150b] hover:brightness-105'
                }`}
              >
                <CharacterAvatar
                  merc={m}
                  size="xs"
                  shape="circle"
                />
                <div className="text-left">
                  <div className="text-[10px] font-black leading-tight">{m.name}</div>
                  <div className="flex items-center gap-1 text-[9px] font-bold text-stone-700">
                    <span>{locBadge}</span>
                    {m.injury > 0 && <span className="text-rose-700">부상{m.injury}</span>}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={assignInjuredToClinicBulk}
            className="flex min-h-[40px] items-center gap-1 rounded-xl border-2 border-[#160d07] bg-emerald-700 px-3 text-[11px] font-black text-white shadow hover:brightness-110"
          >
            <Stethoscope className="h-3.5 w-3.5" /> 부상자 일괄 의무실
          </button>
          <button
            type="button"
            onClick={() => setDrawerOpen((o) => !o)}
            className="brass-btn flex min-h-[40px] items-center gap-1 rounded-xl px-3 text-[11px] font-black"
          >
            <ScrollText className="h-3.5 w-3.5" /> 스태프/상담
          </button>
        </div>
      </div>

      {/* 우클릭 컨텍스트 메뉴 */}
      {contextMenu && contextMerc && (
        <div
          onClick={(e) => e.stopPropagation()}
          style={{ left: contextMenu.x, top: contextMenu.y }}
          className="wood-frame fixed z-50 w-48 overflow-hidden rounded-xl p-1.5 text-xs shadow-2xl"
        >
          <div className="border-b border-amber-900/50 px-2.5 py-1 font-black text-amber-200">
            {contextMerc.name} 빠른 명령
          </div>
          <div className="mt-1 flex flex-col gap-0.5">
            <button
              type="button"
              onClick={() => {
                assignMercenaryFacility(contextMerc.id, 'TRAINING');
                setContextMenu(null);
              }}
              className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left font-bold text-amber-100 hover:bg-amber-500/20"
            >
              <Dumbbell className="h-3.5 w-3.5 text-amber-400" /> 훈련장 배정
            </button>
            <button
              type="button"
              onClick={() => {
                assignMercenaryFacility(contextMerc.id, 'CLINIC');
                setContextMenu(null);
              }}
              className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left font-bold text-amber-100 hover:bg-amber-500/20"
            >
              <Stethoscope className="h-3.5 w-3.5 text-emerald-400" /> 의무실 배정
            </button>
            <button
              type="button"
              onClick={() => {
                assignMercenaryFacility(contextMerc.id, 'LOUNGE');
                setContextMenu(null);
              }}
              className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left font-bold text-amber-100 hover:bg-amber-500/20"
            >
              <Beer className="h-3.5 w-3.5 text-sky-400" /> 라운지 휴식
            </button>
            <button
              type="button"
              onClick={() => {
                adviseMercenary(contextMerc.id);
                setContextMenu(null);
              }}
              className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left font-bold text-pink-200 hover:bg-pink-500/20"
            >
              <MessageSquareHeart className="h-3.5 w-3.5 text-pink-400" /> 면담 · 조언
            </button>
            <button
              type="button"
              onClick={() => {
                openRosterForMercenary(contextMerc.id);
                setContextMenu(null);
              }}
              className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left font-bold text-amber-200 hover:bg-amber-500/20"
            >
              <BookOpen className="h-3.5 w-3.5 text-amber-300" /> ROSTER 상세
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
