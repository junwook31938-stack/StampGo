import { getRoomCapacity } from '../data/guildRooms';
import type {
  FacilitySlot,
  GuildCareActionId,
  GuildRoomState,
  Mercenary,
  MercUnavailableReason,
} from '../types/game';

/** 이번 턴 출격할 수 없는 사유의 표시 문구. leavesGuild 는 길드를 비우는 사유 */
export const MERC_UNAVAILABLE_LABELS: Record<
  MercUnavailableReason,
  { label: string; badgeClass: string; leavesGuild?: boolean }
> = {
  leave: { label: '휴가 중', badgeClass: 'bg-sky-700 text-white' },
  errand: { label: '외주 호위 중', badgeClass: 'bg-amber-700 text-white', leavesGuild: true },
  medical: { label: '집중 치료 중', badgeClass: 'bg-emerald-700 text-white' },
  rest: { label: '특별 휴양 중', badgeClass: 'bg-sky-700 text-white' },
  drill: { label: '집중 특훈 중', badgeClass: 'bg-orange-700 text-white' },
};

export function isMercAvailableForSortie(m: Mercenary): boolean {
  return !m.expeditionId && !m.unavailableReason;
}

/** 방 정보가 없을 때(Lv.1)의 정원 */
export const FACILITY_CAPACITIES: Record<Exclude<FacilitySlot, 'idle'>, number> = {
  training: 2,
  clinic: 2,
  lounge: 4,
};

/** 실제로 지어진 방의 레벨에 따른 정원 */
export function getFacilityCapacities(
  rooms?: GuildRoomState[]
): Record<Exclude<FacilitySlot, 'idle'>, number> {
  const capacities = { ...FACILITY_CAPACITIES };
  for (const type of ['training', 'clinic', 'lounge'] as const) {
    const room = rooms?.find((r) => r.type === type);
    if (room) capacities[type] = getRoomCapacity(type, room.level);
  }
  return capacities;
}

export interface GuildCareAction {
  id: GuildCareActionId;
  name: string;
  cost: number;
  injuryHeal: number;
  fatigueHeal: number;
  expGain: number;
  fatigueCost: number;
  desc: string;
  /** 결재하면 이번 턴에는 출격할 수 없다 */
  locksSortie: boolean;
  unavailableReason?: MercUnavailableReason;
  targetFacility?: 'clinic' | 'lounge' | 'training';
}

/** 길드장이 돈을 들여 결재하는 용병 관리. 한 턴에 용병마다 한 번 */
export const GUILD_CARE_ACTIONS: Record<GuildCareActionId, GuildCareAction> = {
  emergency_heal: {
    id: 'emergency_heal',
    name: '응급 처치 결재',
    cost: 70,
    injuryHeal: 15,
    fatigueHeal: 6,
    expGain: 0,
    fatigueCost: 0,
    desc: '응급 약재를 투입해 즉시 처치합니다. [출격 가능]',
    locksSortie: false,
  },
  banquet_rest: {
    id: 'banquet_rest',
    name: '특식·휴양 승인',
    cost: 55,
    injuryHeal: 0,
    fatigueHeal: 35,
    expGain: 0,
    fatigueCost: 0,
    desc: '특식과 하루 휴양을 승인합니다. [이번 턴 출격 불가]',
    locksSortie: true,
    unavailableReason: 'rest',
    targetFacility: 'lounge',
  },
  intensive_drill: {
    id: 'intensive_drill',
    name: '집중 특훈 결재',
    cost: 65,
    injuryHeal: 0,
    fatigueHeal: 0,
    expGain: 40,
    fatigueCost: 12,
    desc: '교관 일대일 특훈에 전념합니다. (피로 +12) [이번 턴 출격 불가]',
    locksSortie: true,
    unavailableReason: 'drill',
    targetFacility: 'training',
  },
};

/** 용병이 스스로 방을 고르는 기준 */
export const ROOM_CHOICE = { clinicInjury: 10, clinicFatigue: 60, loungeFatigue: 30 } as const;

const careNeed = (m: Mercenary) => m.injury * 2 + m.fatigue;

/**
 * 길드에 남은 용병이 상태에 맞는 방을 스스로 찾아간다.
 * 많이 다쳤거나 지친 순서로 의무실, 조금 지쳤으면 라운지, 멀쩡하면 훈련장. 자리가 없으면 라운지, 그다음 대기석.
 * 플레이어가 직접 옮긴 용병(facilityPinned)은 그 턴 동안 그대로 둔다. 바뀐 것이 없으면 같은 배열을 돌려준다.
 */
export function settleRooms(roster: Mercenary[], rooms?: GuildRoomState[]): Mercenary[] {
  // 외주 파견 중인 용병은 길드에 없다
  const atHome = roster.filter((m) => !m.expeditionId && !m.staffRole && m.unavailableReason !== 'errand');
  const free = getFacilityCapacities(rooms);
  for (const m of atHome) {
    if (m.facilityPinned && m.facility !== 'idle') free[m.facility] -= 1;
  }

  const choice = new Map<string, FacilitySlot>();
  const movers = atHome.filter((m) => !m.facilityPinned).sort((a, b) => careNeed(b) - careNeed(a));
  for (const m of movers) {
    const wanted =
      m.injury >= ROOM_CHOICE.clinicInjury || m.fatigue >= ROOM_CHOICE.clinicFatigue
        ? 'clinic'
        : m.injury > 0 || m.fatigue >= ROOM_CHOICE.loungeFatigue
        ? 'lounge'
        : 'training';
    const room = free[wanted] > 0 ? wanted : free.lounge > 0 ? 'lounge' : 'idle';
    if (room !== 'idle') free[room] -= 1;
    choice.set(m.id, room);
  }

  if (movers.every((m) => m.facility === choice.get(m.id))) return roster;
  return roster.map((m) => {
    const room = choice.get(m.id);
    return room && room !== m.facility ? { ...m, facility: room } : m;
  });
}
