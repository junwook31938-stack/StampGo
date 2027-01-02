import type { ForceGroup, GuildRoomState, Mercenary, StaffSlotState } from '../types/game';
import { ENEMY_KINDS, type EnemyKindId, type UnitSpec } from './forces';

/** 스카우트의 통찰이 이 이상이면 해독력이 한 단계 더 오른다 */
const SHARP_SCOUT_PER = 50;

/**
 * 첩보실 레벨(0~3)과 스카우트 직책(+1, 통찰 50 이상이면 +1)을 더한 해독력 0~5.
 * 스카우트가 출격하면 직책이 풀리므로, 편성 화면에서는 effectiveStaffSlotsForParty 를 거친 직책을 넘긴다.
 */
export function computeIntelLevel(
  staffSlots: StaffSlotState[],
  roster: Mercenary[],
  guildRooms: GuildRoomState[]
): number {
  const intelRoomLevel = guildRooms.find((r) => r.type === 'intel')?.level ?? 0;
  const scoutId = staffSlots.find((s) => s.roleId === 'scout')?.assignedMercId;
  const scout = roster.find((m) => m.id === scoutId);
  const scoutLevel = scout ? 1 + (scout.stats.per >= SHARP_SCOUT_PER ? 1 : 0) : 0;
  return intelRoomLevel + scoutLevel;
}

export function isHiddenRevealed(intelLevel: number): boolean {
  return intelLevel >= 2;
}

export interface DecodedHiddenIntel {
  level: number;
  fullyRevealed: boolean;
  summaryText: string;
}

export function decodeHiddenGroup(group: ForceGroup, intelLevel: number): DecodedHiddenIntel {
  const decoded = (summaryText: string): DecodedHiddenIntel => ({
    level: intelLevel,
    fullyRevealed: isHiddenRevealed(intelLevel),
    summaryText,
  });

  if (isHiddenRevealed(intelLevel)) return decoded('첩보 해독 완료');
  if (intelLevel < 1) return decoded(group.hint ?? '정체 불명의 적이 숨어 있습니다.');
  if (group.guest) return decoded('이름난 타 길드 용병 1명 잠복 추정');

  const spec: UnitSpec | undefined = ENEMY_KINDS[group.kind as EnemyKindId];
  const trait = spec?.flying
    ? '비행'
    : spec?.boss
    ? '대형 괴수'
    : spec?.hunt === 'backline'
    ? '후열 기습'
    : '증원';
  return decoded(`${trait} ${group.count}체 규모 추정`);
}
