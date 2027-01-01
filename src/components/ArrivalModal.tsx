import { useEffect, useState } from 'react';
import { Coins, Eye, FastForward, Heart, Swords, X, Zap } from 'lucide-react';
import { TERRAINS } from '../data/terrains';
import { useGameStore } from '../store/useGameStore';
import type { Mercenary } from '../types/game';
import { CharacterAvatar } from './CharacterAvatar';

/**
 * 시안 4 기반 ARRIVED! 도착 전투 선택 모달:
 * - 상단 황금 리본 ARRIVED! 배너 + 우상단 붉은 원형 X 닫기 버튼
 * - 전장 대치 미리보기 + 겹쳐진 대형 WATCH(황금) / SKIP(강철) 버튼
 * - 하단 3분할 요약 박스 (보상 / 대원 상태 / 케미 예고)
 */
export function ArrivalModal() {
  const { modal, expeditions, roster, lastSettled, setModal, watchArrivedBattle, skipArrivedBattle } =
    useGameStore();
  const [selectedExpIdx, setSelectedExpIdx] = useState(0);

  useEffect(() => {
    if (modal !== 'arrival') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModal('none');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modal, setModal]);

  if (modal !== 'arrival') return null;

  const arrived = expeditions.filter((e) => e.phase === 'arrived');
  const activeExp = arrived[selectedExpIdx] ?? arrived[0];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      onClick={() => setModal('none')}
    >
      <div
        className="wood-frame relative flex max-h-[90dvh] w-full max-w-3xl flex-col rounded-2xl p-3 pt-8"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 상단 돌출 황금 ARRIVED! 리본 */}
        <div className="absolute -top-5 left-1/2 -translate-x-1/2">
          <div className="brass-btn flex items-center gap-2 rounded-xl px-8 py-1.5 text-lg font-black tracking-widest">
            <Swords className="h-5 w-5" />
            <span>ARRIVED!</span>
          </div>
        </div>

        {/* 우상단 붉은 원형 X 닫기 버튼 (44x44px 이상) */}
        <button
          type="button"
          onClick={() => setModal('none')}
          className="absolute -right-3 -top-3 flex h-11 w-11 items-center justify-center rounded-full border-[3px] border-[#160d07] bg-gradient-to-b from-rose-500 to-red-700 text-white shadow-lg hover:brightness-110"
          aria-label="닫기"
        >
          <X className="h-5 w-5 stroke-[3]" />
        </button>

        <div className="parchment-board flex-1 space-y-5 overflow-y-auto rounded-xl p-4 sm:p-5">
          {arrived.length === 0 ? (
            <div className="space-y-4 py-6">
              <div className="text-center">
                <div className="text-base font-black text-[#3a2513]">
                  도착해 전투를 기다리는 원정대가 없습니다.
                </div>
                <p className="mt-1 text-xs font-bold text-stone-600">
                  [CONTRACTS]에서 부대를 파견한 뒤 우하단 END TURN을 눌러 전장에 도착시키세요.
                </p>
              </div>
              {lastSettled && lastSettled.result.breakdown.length > 0 && (
                <div className="parchment-card rounded-xl p-4">
                  <div className="mb-2.5 text-xs font-black text-[#4d341b]">
                    최근 전투 상세 분석표 — {lastSettled.expeditionTitle}
                  </div>
                  <div className="space-y-2">
                    {(() => {
                      const maxDmg = Math.max(
                        1,
                        ...lastSettled.result.breakdown.map((b) => b.damageDealt)
                      );
                      return lastSettled.result.breakdown.map((entry) => (
                        <div key={entry.mercId} className="flex items-center gap-2.5">
                          <CharacterAvatar
                            merc={roster.find((m) => m.id === entry.mercId) ?? { ...entry, id: entry.mercId }}
                            size="xs"
                            shape="circle"
                          />
                          <div className="min-w-0 flex-1 space-y-0.5 text-[11px]">
                            <div className="flex items-center justify-between font-black">
                              <span>{entry.name}</span>
                              <span className="font-mono text-[10px] text-amber-900">
                                딜 {entry.damageDealt} · 피격 {entry.damageTaken} · 스킬 {entry.skillCasts} · 콤보 {entry.comboTriggers} · 처치 {entry.kills}
                              </span>
                            </div>
                            <div className="h-2 w-full overflow-hidden rounded-full bg-stone-300">
                              <div
                                className="h-full bg-gradient-to-r from-amber-500 to-rose-600"
                                style={{ width: `${Math.min(100, (entry.damageDealt / maxDmg) * 100)}%` }}
                              />
                            </div>
                          </div>
                        </div>
                      ));
                    })()}
                  </div>
                </div>
              )}
            </div>
          ) : (
            (() => {
              const exp = activeExp;
              const terrain = TERRAINS[exp.contract.terrainId];
              const party = exp.partyIds
                .map((id) => roster.find((m) => m.id === id))
                .filter((m): m is Mercenary => Boolean(m));

              return (
                <div key={exp.id} className="space-y-4">
                  {/* 도착 원정대 2팀 이상일 때 상단 선택 탭 */}
                  {arrived.length > 1 && (
                    <div className="flex flex-wrap gap-1.5 border-b border-[#bfa170] pb-2">
                      {arrived.map((a, idx) => (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() => setSelectedExpIdx(idx)}
                          className={`rounded-lg border-2 px-3 py-1 text-xs font-black transition ${
                            activeExp?.id === a.id
                              ? 'border-[#160d07] bg-amber-400 text-[#160d07]'
                              : 'border-[#bfa170] bg-[#e9d8b4] text-[#4d351d] hover:brightness-105'
                          }`}
                        >
                          {idx + 1}. {a.contract.title}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* 전장 대치 미리보기 배너 */}
                  <div
                    className="relative overflow-hidden rounded-xl border-[3px] border-[#160d07] p-4 shadow-inner"
                    style={{
                      background: `linear-gradient(180deg, #${terrain.floorAccentColor
                        .toString(16)
                        .padStart(6, '0')} 0%, #${terrain.floorBaseColor
                        .toString(16)
                        .padStart(6, '0')} 100%)`,
                    }}
                  >
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <span className="ribbon-banner rounded-lg px-3 py-0.5 text-xs font-black">
                        {terrain.name} · {exp.contract.title}
                      </span>
                      <span className="rounded-lg border-2 border-[#160d07] bg-[#1c120b]/90 px-2.5 py-0.5 text-xs font-black text-amber-200">
                        적 {exp.contract.enemyCount}마리 ({exp.contract.factionName})
                      </span>
                    </div>

                    {/* 아군 vs 적군 대치 미리보기 */}
                    <div className="flex items-center justify-around py-3">
                      <div className="flex -space-x-2">
                        {party.map((m) => (
                          <CharacterAvatar
                            merc={m}
                            key={m.id}
                            size="sm"
                            shape="circle"
                          />
                        ))}
                      </div>
                      <span className="font-mono text-2xl font-black italic text-amber-300 drop-shadow-[0_3px_0_#160d07]">
                        VS
                      </span>
                      <div className="flex items-center gap-1.5 rounded-xl border-2 border-[#160d07] bg-black/50 px-3 py-2 text-xs font-black text-rose-200">
                        <Swords className="h-4 w-4 text-rose-400" />
                        <span>{exp.contract.namedBoss ?? exp.contract.factionName}</span>
                      </div>
                    </div>
                  </div>

                  {/* 깔끔하게 분리된 WATCH / SKIP 대형 버튼 */}
                  <div className="mt-1 flex justify-center gap-3 px-4">
                    <button
                      type="button"
                      onClick={() => watchArrivedBattle(exp.id)}
                      className="brass-btn flex min-h-[52px] min-w-[160px] flex-1 max-w-[230px] items-center justify-center gap-2 rounded-xl text-base font-black tracking-wider"
                    >
                      <Eye className="h-5 w-5" />
                      <span>WATCH</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => skipArrivedBattle(exp.id)}
                      className="steel-btn flex min-h-[52px] min-w-[160px] flex-1 max-w-[230px] items-center justify-center gap-2 rounded-xl text-base font-black tracking-wider"
                    >
                      <FastForward className="h-5 w-5" />
                      <span>SKIP</span>
                    </button>
                  </div>

                  {/* 하단 3분할 요약 박스 (시안 4 하단 3카드) */}
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    <div className="parchment-card flex items-center justify-center gap-2.5 rounded-xl p-3">
                      <Coins className="h-7 w-7 text-amber-600" />
                      <div>
                        <div className="text-[10px] font-bold text-stone-600">승리 예상 보상</div>
                        <div className="font-mono text-sm font-black text-amber-900">
                          +{exp.contract.rewardGold}G / 명성 +{exp.contract.rewardRenown}
                        </div>
                      </div>
                    </div>

                    <div className="parchment-card flex flex-col items-center justify-center gap-1 rounded-xl p-3">
                      <div className="text-[10px] font-bold text-stone-600">
                        참전 대원 ({party.length}명)
                      </div>
                      <div className="flex gap-1">
                        {party.slice(0, 5).map((m) => (
                          <CharacterAvatar
                            merc={m}
                            key={m.id}
                            size="xs"
                            shape="circle"
                          />
                        ))}
                      </div>
                    </div>

                    <div className="parchment-card flex items-center justify-center gap-3 rounded-xl p-3 text-xs font-black">
                      <span className="flex items-center gap-1 text-rose-700">
                        <Heart className="h-4 w-4 fill-rose-500" /> 관계 변동
                      </span>
                      <span className="flex items-center gap-1 text-sky-700">
                        <Zap className="h-4 w-4" /> 복귀 {exp.contract.returnTurns}T
                      </span>
                    </div>
                  </div>
                </div>
              );
            })()
          )}
        </div>
      </div>
    </div>
  );
}
