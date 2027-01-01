import { useEffect, useState } from 'react';
import { ArrowRight, Hammer, Lock, Sparkles, Sword, X } from 'lucide-react';
import { WEAPONS } from '../data/weapons';
import { useGameStore } from '../store/useGameStore';
import { CharacterAvatar } from './CharacterAvatar';
import { WaxSealStamp } from './WaxSealStamp';

/**
 * VAULT & INHERIT / ENGRAVE 모달 (고도화):
 * - 무기 카드 및 중앙 상세에 [무기 스킬명 · 쿨타임 · 상태 태그] 표시
 */
export function HeirloomForgeModal() {
  const { modal, heirloomVault, roster, setModal, inheritHeirloom } = useGameStore();
  const [subTab, setSubTab] = useState<'vault' | 'engrave'>('vault');
  const [selectedWeaponId, setSelectedWeaponId] = useState<string>(
    heirloomVault[0] ?? 'heirloom_dawnbreaker'
  );
  const [selectedTargetId, setSelectedTargetId] = useState<string>(roster[0]?.id ?? '');
  const [inheritStamp, setInheritStamp] = useState<'inherit' | 'reject' | null>(null);

  useEffect(() => {
    if (modal !== 'forge') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModal('none');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modal, setModal]);

  if (modal !== 'forge') return null;

  const idleMercs = roster.filter((m) => !m.expeditionId);
  const selectedWeapon = WEAPONS[selectedWeaponId] ?? WEAPONS[heirloomVault[0]];
  const currentOwner = roster.find((m) => m.weaponId === selectedWeapon.id);
  const targetMerc = idleMercs.find((m) => m.id === selectedTargetId) ?? idleMercs[0];
  const targetCurWeapon = targetMerc ? WEAPONS[targetMerc.weaponId] : undefined;
  const atkDelta = targetCurWeapon ? selectedWeapon.atkBonus - targetCurWeapon.atkBonus : selectedWeapon.atkBonus;
  const critDelta = targetCurWeapon
    ? Math.round((selectedWeapon.critBonus - targetCurWeapon.critBonus) * 100)
    : Math.round(selectedWeapon.critBonus * 100);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      onClick={() => setModal('none')}
    >
      <div
        className="wood-frame relative flex max-h-[90dvh] w-full max-w-4xl flex-col rounded-2xl p-3 pt-4"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={() => setModal('none')}
          className="absolute -right-3 -top-3 flex h-11 w-11 items-center justify-center rounded-full border-[3px] border-[#160d07] bg-gradient-to-b from-rose-500 to-red-700 text-white shadow-lg"
          aria-label="닫기"
        >
          <X className="h-5 w-5 stroke-[3]" />
        </button>

        <div className="mb-2 flex gap-2 px-1">
          <button
            type="button"
            onClick={() => setSubTab('vault')}
            className={`min-h-[42px] rounded-t-xl border-[2.5px] border-[#160d07] px-5 text-xs font-black tracking-wider ${
              subTab === 'vault'
                ? 'bg-[#f4e5c4] text-[#23150b]'
                : 'bg-[#4f3620] text-amber-200/80'
            }`}
          >
            VAULT & INHERIT
          </button>
          <button
            type="button"
            onClick={() => setSubTab('engrave')}
            className={`flex min-h-[42px] items-center gap-1.5 rounded-t-xl border-[2.5px] border-[#160d07] px-5 text-xs font-black tracking-wider ${
              subTab === 'engrave'
                ? 'bg-[#f4e5c4] text-[#23150b]'
                : 'bg-[#4f3620] text-amber-200/80'
            }`}
          >
            <Hammer className="h-3.5 w-3.5" /> ENGRAVE (Phase 2)
          </button>
        </div>

        <div className="parchment-board flex-1 overflow-y-auto rounded-xl p-4">
          {subTab === 'vault' ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
              {/* 좌측 3컬럼: 2열 유품 그리드 */}
              <div className="grid grid-cols-2 gap-2 self-start md:col-span-3">
                {heirloomVault.map((wId) => {
                  const w = WEAPONS[wId];
                  if (!w) return null;
                  const active = wId === selectedWeapon.id;
                  return (
                    <button
                      key={wId}
                      type="button"
                      onClick={() => setSelectedWeaponId(wId)}
                      title={`[${w.weaponSkill.name} · ${w.weaponSkill.cooldown}s · ${w.weaponSkill.statusTagLabel}]`}
                      className={`relative flex h-28 flex-col items-center justify-center rounded-xl border-[2.5px] p-2 text-center transition ${
                        active
                          ? 'border-amber-500 bg-amber-100 ring-2 ring-amber-400'
                          : 'border-[#160d07] bg-[#dfca9f] hover:brightness-105'
                      }`}
                    >
                      <Sword className="h-7 w-7" style={{ color: w.bladeHex }} />
                      <span className="mt-1 line-clamp-1 text-[10px] font-black text-[#24160b]">
                        {w.name.replace(/\[유품.*?\]\s*/, '')}
                      </span>
                      <span className="mt-0.5 line-clamp-1 rounded bg-[#2a1c12]/80 px-1 py-0.5 text-[8px] font-bold text-amber-200">
                        {w.weaponSkill.name}
                      </span>
                      <span className="absolute right-1 top-1 rounded bg-[#23150b] px-1.5 py-0.5 text-[9px] font-black text-amber-300">
                        {w.generation >= 3 ? '3G+' : `${w.generation}G`}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* 중앙 5컬럼: 대형 황금 유품 디스플레이 + 무기 스킬 뱃지 + 계보 체인 */}
              <div className="parchment-card flex flex-col items-center justify-between gap-3 rounded-xl p-4 text-center md:col-span-5">
                <div className="flex h-32 w-32 flex-col items-center justify-center rounded-full border-4 border-amber-600 bg-gradient-to-br from-[#6d3b14] via-[#b87122] to-[#4a260c] shadow-[0_0_28px_rgba(245,175,40,0.55)]">
                  <Sparkles className="h-11 w-11 text-amber-200 drop-shadow" />
                  <span className="mt-1 rounded bg-black/50 px-2 py-0.5 text-xs font-black text-amber-200">
                    {selectedWeapon.generation >= 3 ? '3G+' : `${selectedWeapon.generation}G`}
                  </span>
                </div>

                <div>
                  <h3 className="text-base font-black">{selectedWeapon.name}</h3>
                  <div className="mt-1.5 inline-flex items-center gap-1 rounded-lg border-2 border-[#160d07] bg-[#24160d] px-2.5 py-1 text-[11px] font-black text-amber-300">
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>
                      [{selectedWeapon.weaponSkill.name} · {selectedWeapon.weaponSkill.cooldown}s ·{' '}
                      {selectedWeapon.weaponSkill.statusTagLabel}]
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs font-semibold text-stone-700">
                    {selectedWeapon.weaponSkill.description}
                  </p>
                </div>

                <div className="flex items-center justify-center gap-2">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full border-2 border-[#160d07] bg-stone-700 text-[10px] font-black text-amber-200">
                    선대
                  </div>
                  <ArrowRight className="h-4 w-4 text-[#5a3b18]" />
                  {currentOwner ? (
                    <CharacterAvatar
                      merc={currentOwner}
                      size="sm"
                      shape="circle"
                    />
                  ) : (
                    <div className="flex h-10 w-10 items-center justify-center rounded-full border-2 border-dashed border-[#6d4e2a] text-xs font-black">
                      보관
                    </div>
                  )}
                  <ArrowRight className="h-4 w-4 text-[#5a3b18]" />
                  <div className="flex h-10 w-10 items-center justify-center rounded-full border-2 border-dashed border-[#6d4e2a] text-lg font-black text-[#6d4e2a]">
                    +
                  </div>
                </div>

                <div className="text-[11px] font-bold text-amber-900">
                  ATK +{selectedWeapon.atkBonus} · 치명 +{Math.round(selectedWeapon.critBonus * 100)}% ·
                  넉백 +{selectedWeapon.knockbackBonus}
                </div>
              </div>

              {/* 우측 4컬럼: 인계 대상 용병 선택 + INHERIT */}
              <div className="flex flex-col justify-between gap-3 md:col-span-4">
                <div className="max-h-[260px] space-y-2 overflow-y-auto pr-1">
                  {idleMercs.map((m) => {
                    const active = targetMerc?.id === m.id;
                    const refuses = m.personality.quirks.includes('heirloom_refusal');
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setSelectedTargetId(m.id)}
                        className={`parchment-card flex w-full items-center gap-2.5 rounded-xl p-2.5 text-left transition ${
                          active ? 'ring-3 ring-amber-500 brightness-105' : 'opacity-85 hover:opacity-100'
                        }`}
                      >
                        <CharacterAvatar
                          merc={m}
                          size="sm"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1 text-xs font-black">
                            <span>{m.name}</span>
                            {refuses && (
                              <span className="rounded bg-rose-700 px-1 text-[9px] text-white">
                                유품 거부
                              </span>
                            )}
                          </div>
                          <div className="truncate text-[10px] font-bold text-stone-700">
                            Lv.{m.level} · {WEAPONS[m.weaponId]?.name}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="relative space-y-2">
                  {targetMerc && (
                    <div className="flex items-center justify-center gap-2 rounded-lg border border-[#a98a5b] bg-[#f7ecd5] px-2.5 py-1.5 text-[11px] font-black">
                      <span className="text-stone-600">장착 변화:</span>
                      <span className={atkDelta >= 0 ? 'text-emerald-700' : 'text-rose-700'}>
                        ATK {atkDelta >= 0 ? `+${atkDelta}` : atkDelta}
                      </span>
                      <span className="text-stone-400">·</span>
                      <span className={critDelta >= 0 ? 'text-emerald-700' : 'text-rose-700'}>
                        치명타 {critDelta >= 0 ? `+${critDelta}%` : `${critDelta}%`}
                      </span>
                    </div>
                  )}
                  {inheritStamp && (
                    <div className="pointer-events-none absolute -top-16 right-2 z-20">
                      <WaxSealStamp stampId={inheritStamp} size={104} />
                    </div>
                  )}
                  <button
                    type="button"
                    disabled={!targetMerc}
                    onClick={() => {
                      if (!targetMerc) return;
                      const refuses = targetMerc.personality.quirks.includes('heirloom_refusal');
                      setInheritStamp(refuses ? 'reject' : 'inherit');
                      window.setTimeout(() => {
                        inheritHeirloom(selectedWeapon.id, targetMerc.id);
                        setInheritStamp(null);
                      }, 220);
                    }}
                    className="brass-btn flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl text-base font-black tracking-wider disabled:opacity-40"
                  >
                    <Hammer className="h-5 w-5" />
                    <span>INHERIT</span>
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="py-12 text-center">
              <Lock className="mx-auto h-10 w-10 text-amber-800" />
              <h3 className="mt-2 text-base font-black">유품 세대 승급 및 각인 (ENGRAVE · Phase 2)</h3>
              <p className="mt-1 text-xs font-bold text-stone-700">
                전사한 영웅의 무기를 2G/3G+로 각인하고 다회차 계승하는 기능 자리입니다.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
