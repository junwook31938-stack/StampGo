import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { CLASSES } from '../data/classes';
import { WEAPONS } from '../data/weapons';
import { skillPatternFor } from '../rules/tacticalGrid';
import { useGameStore } from '../store/useGameStore';
import { getWeaponSpriteUrl } from '../utils/assetUrls';
import { CharacterAvatar } from './CharacterAvatar';
import { PatternMiniGrid } from './PatternMiniGrid';
import { PerkChip } from './PerkChip';

/** 무기고: 길드가 가진 무기를 살펴보고 누구에게 쥐여 줄지 정한다 */
export function HeirloomForgeModal() {
  const { modal, armory, roster, setModal, equipWeapon } = useGameStore();
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    if (modal !== 'forge') return;
    const onKeyDown = (e: KeyboardEvent) => e.key === 'Escape' && setModal('none');
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modal, setModal]);

  if (modal !== 'forge') return null;

  const owned = [...new Set([...armory, ...roster.map((m) => m.weaponId)])]
    .map((id) => WEAPONS[id])
    .filter(Boolean)
    .sort((a, b) => Number(Boolean(b.perk)) - Number(Boolean(a.perk)) || b.atkBonus - a.atkBonus);
  const weapon = owned.find((w) => w.id === selectedId) ?? owned[0];
  const stored = armory.includes(weapon.id);
  const reachable = stored || roster.some((m) => m.weaponId === weapon.id && !m.expeditionId);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#ecd9b0]/85 p-4"
      onClick={() => setModal('none')}
    >
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="parchment-board flex max-h-[90dvh] w-full max-w-4xl flex-col rounded-2xl border-[3px] border-[#8c6b3d] p-5 text-[#22140a] shadow-2xl"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-black">무기고</h2>
          <button type="button" onClick={() => setModal('none')} aria-label="닫기" className="steel-btn rounded-lg p-1.5">
            <X className="h-5 w-5" />
          </button>
        </div>
        <p className="text-xs font-bold text-stone-700">
          의뢰 보상으로 얻은 무기와 떠난 용병이 남긴 무기가 모입니다. 다른 용병이 쓰는 무기를 건네면 서로 바꿉니다.
        </p>

        <div className="mt-3 grid min-h-0 flex-1 gap-4 overflow-y-auto md:grid-cols-[1.3fr_1fr]">
          <div className="grid grid-cols-2 gap-2 self-start">
            {owned.map((w) => {
              const users = roster.filter((m) => m.weaponId === w.id);
              return (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => setSelectedId(w.id)}
                  className={`parchment-card flex items-center gap-2 rounded-xl border-2 p-2 text-left ${
                    w.id === weapon.id ? 'border-amber-500 ring-2 ring-amber-400' : 'border-[#8c6b3d]'
                  }`}
                >
                  <img src={getWeaponSpriteUrl(w.spriteKey ?? '')} alt="" className="h-12 w-12 shrink-0 object-contain" />
                  <span className="min-w-0 flex-1 text-xs font-bold">
                    <span className="block font-black">{w.name}</span>
                    <span className="block text-stone-700">
                      공격 +{w.atkBonus} · {users.length > 0 ? users.map((m) => m.name).join(', ') : '보관 중'}
                    </span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-1">
                      {w.perk && <PerkChip id={w.perk} />}
                      <PatternMiniGrid pattern={skillPatternFor(w.weaponSkill.motion)} size="xs" showLabel />
                    </span>
                  </span>
                </button>
              );
            })}
          </div>

          <div>
            <h3 className="text-base font-black">{weapon.name}</h3>
            <p className="text-xs font-bold text-stone-700">{weapon.description}</p>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 rounded-lg border border-[#bfa170] bg-[#fbf1da] px-2.5 py-1.5 text-xs font-bold">
              <span className="flex-1">
                무기 스킬 [{weapon.weaponSkill.name}]: {weapon.weaponSkill.description}
              </span>
              <PatternMiniGrid pattern={skillPatternFor(weapon.weaponSkill.motion)} size="xs" showLabel />
            </div>
            <h4 className="mb-1 mt-3 text-sm font-black">누구에게 건넬까요?</h4>
            <div className="space-y-1.5">
              {roster.map((m) => {
                const using = m.weaponId === weapon.id;
                const away = Boolean(m.expeditionId);
                return (
                  <button
                    key={m.id}
                    type="button"
                    disabled={using || away || !reachable}
                    onClick={() => equipWeapon(m.id, weapon.id)}
                    className="parchment-card flex w-full items-center gap-2 rounded-xl p-1.5 text-left text-xs font-bold hover:ring-2 hover:ring-amber-500 disabled:opacity-60 disabled:hover:ring-0"
                  >
                    <CharacterAvatar merc={m} size="xs" shape="circle" />
                    <span className="flex-1">
                      <span className="font-black">{m.name}</span> {CLASSES[m.classId].name} Lv.{m.level}
                    </span>
                    <span className="text-stone-700">
                      {using ? '사용 중' : away ? '이번 턴 출격' : !reachable ? '주인이 출격 중' : stored ? '쥐여 주기' : '서로 바꾸기'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
