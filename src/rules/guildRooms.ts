import type { FacilitySlot, Mercenary } from '../types/game';

/** 방마다 한 번에 쓸 수 있는 인원 */
export const FACILITY_CAPACITIES: Record<Exclude<FacilitySlot, 'idle'>, number> = {
  training: 4,
  clinic: 4,
  lounge: 6,
};

/** 용병이 스스로 방을 고르는 기준 */
export const ROOM_CHOICE = { clinicInjury: 10, clinicFatigue: 60, loungeFatigue: 30 } as const;

const careNeed = (m: Mercenary) => m.injury * 2 + m.fatigue;

/**
 * 길드에 남은 용병이 상태에 맞는 방을 스스로 찾아간다.
 * 많이 다쳤거나 지친 순서로 의무실, 조금 지쳤으면 라운지, 멀쩡하면 훈련장. 자리가 없으면 라운지, 그다음 대기석.
 * 플레이어가 직접 옮긴 용병(facilityPinned)은 그 턴 동안 그대로 둔다. 바뀐 것이 없으면 같은 배열을 돌려준다.
 */
export function settleRooms(roster: Mercenary[]): Mercenary[] {
  const atHome = roster.filter((m) => !m.expeditionId && !m.staffRole);
  const free = { ...FACILITY_CAPACITIES };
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
