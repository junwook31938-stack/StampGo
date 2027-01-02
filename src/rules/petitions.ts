import type { GuildPetition, Mercenary, PetitionKind } from '../types/game';
import { createRng } from '../utils/rng';

/** 결재 서류의 비용과 효과. 설명 문구와 스토어가 같은 값을 쓴다 */
export const PETITION_EFFECTS = {
  medical_claim: { cost: 50, injuryHeal: 22, fatigueHeal: 10, rejectFatigue: 8, minInjury: 12 },
  leave_request: { cost: 45, fatigueHeal: 38, rejectFatigue: 7, minFatigue: 35 },
  scout_referral: { cost: 150 },
  guild_banquet: { cost: 75, fatigueHeal: 16, minMercs: 2 },
  patron_errand: { gain: 85, fatigueCost: 22, maxFatigue: 60 },
  gear_budget: { cost: 55, expGain: 28, fatigueHeal: 6 },
  intel_tip: { cost: 60, clueGain: 14 },
} as const;

const E = PETITION_EFFECTS;

/**
 * 턴마다 길드장 책상에 올라오는 결재 서류. 서로 다른 종류로 많아야 두 건이며,
 * 턴과 길드원 수로 정해져 새로 고쳐도 바뀌지 않는다. 원정 중인 용병은 서류를 올리지 않는다.
 */
export function generateTurnPetitions(input: {
  turn: number;
  roster: Mercenary[];
  scoutCandidates: Mercenary[];
  gold: number;
  maxRosterCap: number;
  /** 산적왕 추적도. 100 이면 밀고서가 오지 않는다 */
  bossClues?: number;
}): GuildPetition[] {
  const { turn, roster, scoutCandidates, maxRosterCap } = input;
  const rng = createRng((turn * 2654435761) ^ (roster.length * 97) ^ 0x45d9f3b);
  const pick = <T,>(list: T[]): T => list[Math.floor(rng() * list.length)];
  const home = roster.filter((m) => !m.expeditionId && !m.unavailableReason);

  const base = (kind: PetitionKind) => ({
    id: `pt_${turn}_${kind}`,
    turn,
    kind,
    status: 'pending' as const,
  });
  const candidates: GuildPetition[] = [];

  const hurt = [...home].filter((m) => m.injury >= E.medical_claim.minInjury).sort((a, b) => b.injury - a.injury)[0];
  if (hurt) {
    const e = E.medical_claim;
    candidates.push({
      ...base('medical_claim'),
      title: '치료비 청구서',
      requesterName: hurt.name,
      mercId: hurt.id,
      summary: `${hurt.name}의 상처(부상 ${hurt.injury})를 치료할 약값을 청구합니다.`,
      approveLabel: '승인',
      approveEffect: `-${e.cost}G · 부상 -${e.injuryHeal}, 피로 -${e.fatigueHeal} (이번 턴 요양)`,
      rejectLabel: '반려',
      rejectEffect: `피로 +${e.rejectFatigue}`,
      goldCost: e.cost,
    });
  }

  const weary = [...home].filter((m) => m.fatigue >= E.leave_request.minFatigue).sort((a, b) => b.fatigue - a.fatigue)[0];
  if (weary) {
    const e = E.leave_request;
    candidates.push({
      ...base('leave_request'),
      title: '휴가·특식 신청서',
      requesterName: weary.name,
      mercId: weary.id,
      summary: `${weary.name}이(가) 지쳤다며(피로 ${weary.fatigue}) 휴가와 특식을 신청했습니다.`,
      approveLabel: '승인',
      approveEffect: `-${e.cost}G · 피로 -${e.fatigueHeal} (이번 턴 휴가)`,
      rejectLabel: '반려',
      rejectEffect: `피로 +${e.rejectFatigue}`,
      goldCost: e.cost,
    });
  }

  if (scoutCandidates.length > 0 && roster.length < maxRosterCap) {
    const scout = pick(scoutCandidates);
    candidates.push({
      ...base('scout_referral'),
      title: '길드 특채 추천서',
      requesterName: scout.name,
      scoutId: scout.id,
      summary: `${scout.epithet} ${scout.name}의 특채를 추천하는 편지가 도착했습니다.`,
      approveLabel: '특채',
      approveEffect: `-${E.scout_referral.cost}G · 즉시 영입`,
      rejectLabel: '반려',
      rejectEffect: '추천서 폐기',
      goldCost: E.scout_referral.cost,
    });
  }

  if (home.length >= E.guild_banquet.minMercs) {
    const e = E.guild_banquet;
    const host = pick(home);
    candidates.push({
      ...base('guild_banquet'),
      title: '길드 회식 건의',
      requesterName: host.name,
      mercId: host.id,
      summary: `${host.name}이(가) 다 같이 한잔하자고 건의했습니다.`,
      approveLabel: '승인',
      approveEffect: `-${e.cost}G · 대기 전원 피로 -${e.fatigueHeal}`,
      rejectLabel: '반려',
      rejectEffect: '변화 없음',
      goldCost: e.cost,
    });
  }

  const idle = home.filter((m) => m.fatigue <= E.patron_errand.maxFatigue);
  if (idle.length > 0) {
    const e = E.patron_errand;
    const escort = pick(idle);
    candidates.push({
      ...base('patron_errand'),
      title: '귀족 외주 호위 요청',
      requesterName: '이웃 영지의 귀족',
      mercId: escort.id,
      summary: `귀족이 ${escort.name}을(를) 지명해 짧은 호위를 맡기고 싶어 합니다.`,
      approveLabel: '수락',
      approveEffect: `+${e.gain}G · ${escort.name} 피로 +${e.fatigueCost} (이번 턴 외주)`,
      rejectLabel: '거절',
      rejectEffect: '변화 없음',
      goldCost: 0,
      goldGain: e.gain,
    });
  }

  if (home.length > 0) {
    const e = E.gear_budget;
    const trainee = pick(home);
    candidates.push({
      ...base('gear_budget'),
      title: '장비 정비·훈련 예산안',
      requesterName: trainee.name,
      mercId: trainee.id,
      summary: `${trainee.name}이(가) 장비를 손보고 훈련할 예산을 요청했습니다.`,
      approveLabel: '승인',
      approveEffect: `-${e.cost}G · EXP +${e.expGain}, 피로 -${e.fatigueHeal} (즉시 정비)`,
      rejectLabel: '반려',
      rejectEffect: '변화 없음',
      goldCost: e.cost,
    });
  }

  if ((input.bossClues ?? 0) < 100) {
    const e = E.intel_tip;
    candidates.push({
      ...base('intel_tip'),
      title: '첩보원의 산적단 밀고서',
      requesterName: '변경 첩보원',
      summary: '검은 송곳니 산적단의 보급로와 본거지 단서를 사들이겠습니까?',
      approveLabel: '매입',
      approveEffect: `-${e.cost}G · 산적왕 추적도 +${e.clueGain}%`,
      rejectLabel: '반려',
      rejectEffect: '변화 없음',
      goldCost: e.cost,
    });
  }

  const count = Math.min(candidates.length, rng() < 0.5 ? 1 : 2);
  const out: GuildPetition[] = [];
  let pool = candidates;
  while (out.length < count && pool.length > 0) {
    const [chosen] = pool.splice(Math.floor(rng() * pool.length), 1);
    out.push(chosen);
    // 한 용병이 같은 턴에 두 서류에 지명되지 않는다 (휴가와 외주를 동시에 올리는 모순 방지)
    if (chosen.mercId) pool = pool.filter((p) => p.mercId !== chosen.mercId);
  }
  return out;
}
