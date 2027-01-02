import { Coins, Crown } from 'lucide-react';
import { guestById, hireCostOf } from '../rules/guests';
import { STAGE_1 } from '../rules/stage';
import { useGameStore } from '../store/useGameStore';
import type { LootItem, Mercenary } from '../types/game';
import { getItemIconUrl } from '../utils/assetUrls';
import { CharacterAvatar } from './CharacterAvatar';
import { LeaverCard } from './LeaverCard';
import { RewardPicker } from './RewardPicker';

const LOOT_RARITY_STYLE: Record<LootItem['rarity'], { label: string; badge: string }> = {
  common: { label: '일반', badge: 'bg-stone-200 text-stone-800 border-stone-400' },
  rare: { label: '희귀', badge: 'bg-amber-200 text-amber-950 border-amber-600' },
  contraband: { label: '밀수품', badge: 'bg-purple-200 text-purple-950 border-purple-600' },
};

/**
 * 확인하기 전까지 떠 있는 소식창.
 * - 전투 뒤: 의뢰인의 답장, 보수, 돌아온 용병과 떠난 용병
 * - 급여일 뒤: 급여를 받지 못해 떠난 용병
 */
export function GuildReportModal() {
  const settled = useGameStore((s) => s.lastSettled);
  const leavers = useGameStore((s) => s.leaverNotice);
  const roster = useGameStore((s) => s.roster);
  const picking = useGameStore((s) => s.pendingRewards.length > 0);
  const dismissSettled = useGameStore((s) => s.dismissLastSettled);
  const dismissLeavers = useGameStore((s) => s.dismissLeaverNotice);

  if (!settled && leavers.length === 0 && !picking) return null;

  const won = settled?.result.victory ?? false;
  const survivors = (settled?.survivorIds ?? [])
    .map((id) => roster.find((m) => m.id === id))
    .filter((m): m is Mercenary => Boolean(m));
  const joiners = (settled?.joiners ?? []).map(guestById).filter((g) => g !== undefined);
  const nameOf = (id: string) => guestById(id)?.name ?? id;
  const others = settled
    ? [
        ...settled.result.guestsSurvived.map((id) => `${nameOf(id)} 생존`),
        ...settled.result.guestsFallen.map((id) => `${nameOf(id)} 전사`),
        ...settled.result.rivals.map((r) => `적이 된 ${nameOf(r.id)} ${r.defeated ? '처치' : '도주'}`),
      ]
    : [];
  const gone = settled ? settled.casualties : picking ? [] : leavers;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#ecd9b0]/85 p-4">
      <div
        role="dialog"
        aria-modal="true"
        className="parchment-board max-h-[92dvh] w-full max-w-4xl overflow-y-auto rounded-2xl border-[3px] border-[#8c6b3d] p-6 text-[#22140a] shadow-2xl"
      >
        {settled ? (
          <>
            <div className="text-sm font-black text-[#6b4d2a]">{settled.contract.client}에서 온 답장</div>
            <h2 className={`text-2xl font-black ${won ? '' : 'text-rose-800'}`}>
              {settled.expeditionTitle} {won ? '완료' : '실패'}
            </h2>
            <p className="mt-2 border-l-4 border-[#a67c45] pl-3 text-sm font-bold text-stone-800">
              {won
                ? settled.contract.thanksNote ?? '의뢰를 해결해 주어 고맙습니다.'
                : '의뢰를 끝내지 못했다는 소식을 들었습니다. 보수는 드릴 수 없습니다.'}
            </p>
            <div className="mt-3 flex flex-wrap gap-4 text-base font-black">
              <span className="inline-flex items-center gap-1.5">
                <Coins className="h-5 w-5 text-amber-700" /> +{settled.rewardGold}G
              </span>
              {won && (
                <span className="inline-flex items-center gap-1.5">
                  <Crown className="h-5 w-5 text-amber-700" /> 명성 +{settled.contract.rewardRenown}
                </span>
              )}
              <span className="text-sm text-stone-700">
                최고 활약 {settled.result.mvpName} ({settled.result.mvpKills}처치)
              </span>
            </div>
            {won && (
              <p className="mt-1 text-sm font-bold text-stone-700">
                병사 {settled.result.soldiersTotal}명 중 {settled.result.soldiersAlive}명 생존 (+{settled.soldierGold}G)
                {settled.bountyGold > 0 && `, 현상금 +${settled.bountyGold}G`}
              </p>
            )}
            {others.length > 0 && (
              <p className="mt-1 text-sm font-bold text-stone-700">다른 용병: {others.join(', ')}</p>
            )}
            {joiners.length > 0 && (
              <p className="mt-2 rounded-lg border-2 border-emerald-700 bg-emerald-50 px-3 py-2 text-sm font-black text-emerald-900">
                함께 싸운 {joiners.map((g) => `${g.epithet} ${g.name}`).join(', ')}, 우리 길드에 관심을 보입니다. 영입 시장에서
                {` ${hireCostOf(joiners[0].id)}G`}에 데려올 수 있습니다.
              </p>
            )}
            {won && settled.droppedLoot && settled.droppedLoot.length > 0 && (
              <section className="mt-4">
                <h3 className="mb-2 text-sm font-black text-[#4d351d]">
                  🎒 획득한 전리품 · 장물 (상점에서 매각 가능)
                </h3>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {settled.droppedLoot.map((item) => {
                    const rarity = LOOT_RARITY_STYLE[item.rarity];
                    return (
                      <div
                        key={item.id}
                        className="parchment-card flex items-center gap-2.5 rounded-xl border border-[#8c6b3d] p-2.5 text-sm"
                      >
                        <img
                          src={getItemIconUrl(item.iconId)}
                          alt={item.name}
                          className="h-10 w-10 shrink-0 rounded-lg border border-[#a98a5b] bg-[#f7ecd5] object-contain p-1"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-black text-[#22140a]">{item.name}</div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs font-bold">
                            <span className={`rounded border px-1.5 py-0.5 font-black ${rarity.badge}`}>
                              {rarity.label}
                            </span>
                            <span className="font-mono text-amber-900">시세 {item.baseValue}G</span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </>
        ) : (
          <h2 className={`text-2xl font-black ${picking ? '' : 'text-rose-800'}`}>
            {picking ? '받지 않은 보상이 있습니다' : '급여를 주지 못했습니다'}
          </h2>
        )}

        {picking && <RewardPicker />}

        {gone.length > 0 && (
          <section className="mt-4">
            <h3 className="mb-2 text-sm font-black text-rose-900">길드를 떠난 용병 {gone.length}명</h3>
            <div className={gone.length > 1 ? 'grid gap-2 sm:grid-cols-2' : ''}>
              {gone.map((f) => (
                <LeaverCard key={f.merc.id} leaver={f} />
              ))}
            </div>
          </section>
        )}

        {settled && survivors.length > 0 && (
          <section className="mt-4">
            <h3 className="mb-2 text-sm font-black text-[#4d351d]">돌아온 용병 {survivors.length}명</h3>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {survivors.map((m) => (
                <div key={m.id} className="parchment-card flex items-center gap-2.5 rounded-xl p-2.5 text-sm">
                  <CharacterAvatar merc={m} size="sm" shape="circle" />
                  <div className="font-bold">
                    <div className="font-black">
                      {m.name} Lv.{m.level}
                    </div>
                    <div className="text-xs">피로 {m.fatigue}</div>
                    <div className={`text-xs ${m.injury >= 40 ? 'font-black text-rose-700' : ''}`}>
                      부상 {m.injury}/{STAGE_1.retireInjury}
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-2 text-sm font-bold text-stone-700">
              이번 턴은 쉬고, 다음 턴부터 다시 출격할 수 있습니다.
            </p>
          </section>
        )}

        {!settled && !picking && (
          <p className="mt-3 text-sm font-bold text-stone-800">다음 급여일에도 밀리면 길드가 파산합니다.</p>
        )}

        {!picking && <button
          type="button"
          onClick={settled ? dismissSettled : dismissLeavers}
          className="brass-btn mt-5 min-h-[48px] w-full rounded-xl text-base font-black"
        >
          확인
        </button>}
      </div>
    </div>
  );
}
