import { CheckCircle2, FileText, Inbox, ScrollText } from 'lucide-react';
import { computeGuildRoomBuffs } from '../data/guildRooms';
import { computeWorldEventModifiers } from '../rules/worldEvents';
import { useGameStore } from '../store/useGameStore';
import type { GuildPetition, Mercenary } from '../types/game';
import { CharacterAvatar } from './CharacterAvatar';
import { WaxSealStamp } from './WaxSealStamp';
import { playStampThud } from '../utils/soundFx';

/**
 * 현황 탭 중앙 상단에 배치되는 '오늘의 길드 결재함' 패널.
 * 치료비·휴가·특채·회식·외주·정비 요청을 승인/반려 도장으로 결재한다.
 */
export function PetitionDesk() {
  const { petitions, roster, scoutCandidates, gold, guildRooms, upcomingEvents, resolvePetition } = useGameStore();
  const { maxRosterCap } = computeGuildRoomBuffs(guildRooms);
  const { careCostMult } = computeWorldEventModifiers(upcomingEvents);
  const pendingCount = petitions.filter((p) => p.status === 'pending').length;

  const findRequester = (p: GuildPetition): Mercenary | undefined => {
    if (p.mercId) {
      const m = roster.find((r) => r.id === p.mercId);
      if (m) return m;
    }
    if (p.scoutId) {
      return scoutCandidates.find((s) => s.id === p.scoutId);
    }
    return undefined;
  };

  return (
    <div className="flex flex-col gap-2">
      {/* 상단 헤더 */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#c9ab7a] bg-[#efe0be] px-3 py-2">
        <div className="flex items-center gap-1.5 text-base font-black text-[#2a1a0c]">
          <ScrollText className="h-4 w-4 shrink-0 text-amber-800" />
          <span>오늘의 길드 결재함</span>
        </div>
        {pendingCount > 0 ? (
          <span className="rounded-full border border-[#8a2e1f] bg-rose-700 px-2.5 py-0.5 text-xs font-black text-amber-50 shadow-sm">
            대기 {pendingCount}건
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-800 bg-emerald-700 px-2.5 py-0.5 text-xs font-black text-emerald-50 shadow-sm">
            <CheckCircle2 className="h-3.5 w-3.5" />
            모두 결재 완료
          </span>
        )}
      </div>

      {/* 미처리 안내 문구 */}
      {pendingCount > 0 && (
        <p className="px-1 text-xs font-bold text-[#7c3f1c]">
          치료비·휴가 요청을 결재하지 않고 턴을 끝내면 자동 반려됩니다.
        </p>
      )}

      {/* 서류 카드 목록 */}
      {petitions.length === 0 ? (
        <div className="parchment-card flex items-center justify-center gap-2 rounded-xl px-4 py-5 text-xs font-bold text-stone-600">
          <Inbox className="h-4 w-4 shrink-0 opacity-70" />
          <span>오늘 올라온 결재 서류가 없습니다.</span>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {petitions.map((p) => {
            const requester = findRequester(p);
            const effectiveCost = p.goldCost > 0 ? Math.round(p.goldCost * careCostMult) : 0;
            const lackGold = effectiveCost > 0 && gold < effectiveCost;
            const rosterFull = p.kind === 'scout_referral' && roster.length >= maxRosterCap;
            const approveDisabled = lackGold || rosterFull;
            const disableReason = lackGold ? '골드 부족' : rosterFull ? '정원 가득' : null;

            return (
              <div
                key={p.id}
                className="parchment-card relative flex flex-col justify-between gap-2.5 overflow-hidden rounded-xl p-3"
              >
                {/* 결재 완료 도장 */}
                {p.status !== 'pending' && (
                  <div className="pointer-events-none absolute -right-1 -top-1 z-10 opacity-95">
                    <WaxSealStamp
                      stampId={p.status === 'approved' ? 'approve' : 'reject'}
                      size={68}
                    />
                  </div>
                )}

                {/* 요청자 + 제목 + 내용 */}
                <div className={`flex items-start gap-2.5 ${p.status !== 'pending' ? 'pr-12' : ''}`}>
                  {requester ? (
                    <CharacterAvatar merc={requester} size="sm" shape="circle" />
                  ) : (
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 border-[#8c6b3d] bg-[#f4e4c1] text-amber-800">
                      <FileText className="h-4 w-4" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-black text-[#22140a]">{p.title}</div>
                    <div className="truncate text-xs font-bold text-[#7c5a32]">
                      요청: {p.requesterName}
                    </div>
                    <p className="mt-1 text-sm font-bold leading-snug text-[#3d2916]">
                      {p.summary}
                    </p>
                  </div>
                </div>

                {/* 하단 버튼 또는 결과 배지 */}
                {p.status === 'pending' ? (
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={approveDisabled}
                        onClick={() => {
                          playStampThud();
                          resolvePetition(p.id, 'approve');
                        }}
                        className={`brass-btn min-h-[38px] flex-1 rounded-lg px-2 py-1.5 text-xs font-black leading-tight ${
                          approveDisabled ? 'cursor-not-allowed opacity-55 grayscale-[0.4]' : ''
                        }`}
                      >
                        {p.approveLabel} ({p.approveEffect})
                        {careCostMult > 1 && p.goldCost > 0 && ` · 실제 -${effectiveCost}G`}
                      </button>
                      {disableReason && (
                        <span className="shrink-0 rounded border border-rose-800 bg-rose-700 px-1.5 py-0.5 text-xs font-black text-amber-50">
                          {disableReason}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        playStampThud();
                        resolvePetition(p.id, 'reject');
                      }}
                      className="steel-btn min-h-[38px] w-full rounded-lg px-2 py-1.5 text-xs font-black leading-tight"
                    >
                      {p.rejectLabel} ({p.rejectEffect})
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center justify-between pt-0.5">
                    <span
                      className={`inline-block rounded px-2 py-0.5 text-xs font-black text-white ${
                        p.status === 'approved' ? 'bg-emerald-700' : 'bg-stone-600'
                      }`}
                    >
                      {p.status === 'approved' ? '결재 승인됨' : '반려 처리됨'}
                    </span>
                    <span className="truncate pl-2 text-xs font-bold text-[#6b4f32]">
                      {p.status === 'approved' ? p.approveEffect : p.rejectEffect}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
