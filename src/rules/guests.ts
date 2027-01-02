import type { ClassId, GuestMerc, GuestRecord, Mercenary, MercenaryStats } from '../types/game';
import { GUEST_MERCS, GUEST_PERSONALITY } from './forces';
import { STAGE_1 } from './stage';

/** 함께 이긴 다른 용병이 길드에 들어오고 싶어 할 확률과 영입 비용 */
export const JOIN_CHANCE = 0.45;
export const FRIEND_HIRE_COST = 150;

const CLASS_STATS: Record<ClassId, MercenaryStats> = {
  warrior: { str: 48, agi: 32, int: 22, vit: 54, per: 32, wil: 50, cha: 40, tec: 42 },
  rogue: { str: 40, agi: 64, int: 30, vit: 30, per: 52, wil: 34, cha: 42, tec: 56 },
  archer: { str: 38, agi: 54, int: 32, vit: 32, per: 62, wil: 40, cha: 40, tec: 52 },
  mage: { str: 20, agi: 36, int: 66, vit: 28, per: 44, wil: 48, cha: 46, tec: 54 },
  barbarian: { str: 62, agi: 38, int: 18, vit: 54, per: 30, wil: 44, cha: 34, tec: 36 },
  cleric: { str: 26, agi: 36, int: 58, vit: 38, per: 40, wil: 62, cha: 58, tec: 48 },
  bannerman: { str: 42, agi: 34, int: 28, vit: 54, per: 34, wil: 58, cha: 66, tec: 38 },
};

const freshRecord = (): GuestRecord => ({ together: 0, against: 0, fate: 'free' });

/** 다른 길드의 용병을 영입 후보로 바꾼다. 이름과 생김새는 그대로다 */
export function toCandidate(guest: GuestMerc, turn: number, level: number): Mercenary {
  return {
    id: guest.id,
    name: guest.name,
    epithet: guest.epithet,
    raceId: guest.raceId,
    classId: guest.classId,
    level,
    exp: 0,
    weaponId: guest.weaponId,
    fatigue: 0,
    injury: 0,
    personality: GUEST_PERSONALITY,
    stats: CLASS_STATS[guest.classId],
    facility: 'idle',
    staffRole: null,
    expeditionId: null,
    kills: 0,
    battles: 0,
    grudges: [],
    chronicle: [
      { id: `ch_meet_${guest.id}`, turn, category: 'battle', summary: '같은 전장에서 함께 싸운 인연으로 길드에 관심을 보임.' },
    ],
  };
}

/** 전투가 끝난 뒤 인연을 적는다 */
export function recordGuests(
  guests: Record<string, GuestRecord>,
  result: { guestsSurvived: string[]; guestsFallen: string[]; rivals: { id: string; defeated: boolean }[] }
): Record<string, GuestRecord> {
  const next = { ...guests };
  const edit = (id: string, change: (r: GuestRecord) => Partial<GuestRecord>) => {
    const cur = next[id] ?? freshRecord();
    next[id] = { ...cur, ...change(cur) };
  };
  for (const id of result.guestsSurvived) edit(id, (r) => ({ together: r.together + 1 }));
  for (const id of result.guestsFallen) edit(id, (r) => ({ together: r.together + 1, fate: 'dead' }));
  for (const { id, defeated } of result.rivals) {
    edit(id, (r) => ({ against: r.against + 1, fate: defeated ? 'dead' : r.fate }));
  }
  return next;
}

export const guestById = (id: string): GuestMerc | undefined => GUEST_MERCS.find((g) => g.id === id);

/** 의뢰서에서 용병 이름 옆에 적는 인연 */
export function bondText(rec?: GuestRecord): string | null {
  if (!rec) return null;
  if (rec.together > 0 && rec.against > 0) return '한편이기도, 적이기도 했던 사이';
  if (rec.together > 0) return `${rec.together}번 함께 싸운 사이`;
  if (rec.against > 0) return `${rec.against}번 적으로 맞선 사이`;
  return null;
}

/** 함께 싸운 인연이 있으면 더 싸게 들어온다 */
export const hireCostOf = (candidateId: string): number => (guestById(candidateId) ? FRIEND_HIRE_COST : STAGE_1.hireCost);
