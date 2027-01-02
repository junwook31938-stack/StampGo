import { useEffect, useState } from 'react';
import { Lock, Sparkles, UserPlus, X } from 'lucide-react';
import { CLASSES } from '../data/classes';
import { computeGuildRoomBuffs } from '../data/guildRooms';
import { RACES } from '../data/races';
import { COMBAT_TEMPERAMENTS, LOUNGE_HABITS, QUIRKS } from '../data/traits';
import { WEAPONS } from '../data/weapons';
import { hireCostOf } from '../rules/guests';
import { wageOf } from '../rules/stage';
import { useGameStore } from '../store/useGameStore';
import { getItemIconUrl, getNpcSpriteUrl, getWeaponSpriteUrl } from '../utils/assetUrls';
import { CharacterAvatar } from './CharacterAvatar';
import { WaxSealStamp } from './WaxSealStamp';

const RIVAL_GUILDS = [
  { id: 'npc_rival_silver', label: '은빛 창단' },
  { id: 'npc_rival_scales', label: '황금 저울' },
  { id: 'npc_rival_crow', label: '검은 까마귀' },
  { id: 'npc_rival_fang', label: '붉은 송곳니' },
];

const EVENT_NPCS = [
  { id: 'npc_event_peddler', label: '암상인' },
  { id: 'npc_event_innkeeper', label: '주점 주인' },
  { id: 'npc_event_courier', label: '급행 파발' },
  { id: 'npc_event_noble', label: '귀족 사자' },
];

const SHOP_PREVIEW_ITEMS = [
  { id: 'item_heal_salve', label: '치료 연고' },
  { id: 'item_fire_oil', label: '화염유' },
  { id: 'item_smoke_bomb', label: '연막탄' },
  { id: 'item_frost_potion', label: '서리 물약' },
  { id: 'item_express_carriage', label: '급행 마차' },
  { id: 'item_camp_rations', label: '야영 식량' },
  { id: 'item_scout_compass', label: '정찰 나침반' },
  { id: 'item_antidote_vial', label: '해독제' },
  { id: 'gift_dwarf_ale', label: '드워프 에일' },
  { id: 'gift_elf_poetry', label: '엘프 시집' },
  { id: 'gift_whetstone', label: '숫돌' },
  { id: 'gift_ruby_brooch', label: '루비 브로치' },
  { id: 'item_reconcile_tea', label: '화해의 차' },
  { id: 'item_indulgence_scroll', label: '면죄부' },
  { id: 'item_treasure_map', label: '보물지도' },
  { id: 'item_blackmarket_chest', label: '암시장 상자' },
];

export function ScoutMarketModal() {
  const { modal, scoutCandidates, gold, roster, guildRooms, setModal, hireScout } = useGameStore();
  const [subTab, setSubTab] = useState<'scout' | 'blackmarket'>('scout');
  const [hiredStampId, setHiredStampId] = useState<string | null>(null);
  const roomBuffs = computeGuildRoomBuffs(guildRooms);
  const rosterFull = roster.length >= roomBuffs.maxRosterCap;

  useEffect(() => {
    if (modal !== 'scout') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModal('none');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modal, setModal]);

  if (modal !== 'scout') return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      onClick={() => setModal('none')}
    >
      <div
        className="wood-frame flex max-h-[88dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b-2 border-[#0b0806] bg-[#2a1d15] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <UserPlus className="h-5 w-5 text-amber-400" />
            <h2 className="text-base font-black text-amber-100">SCOUT / BLACK MARKET</h2>
            <span
              className={`rounded-md px-2 py-0.5 text-xs font-black ${
                rosterFull ? 'bg-rose-800 text-rose-100' : 'bg-[#140e0b] text-amber-300'
              }`}
            >
              길드 정원 {roster.length} / {roomBuffs.maxRosterCap}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setModal('none')}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border-2 border-[#0b0806] bg-[#140e0b] text-stone-300 hover:text-white"
            aria-label="닫기"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex gap-2 border-b border-stone-800 bg-[#1a130e] px-5 py-2.5">
          <button
            type="button"
            onClick={() => setSubTab('scout')}
            className={`min-h-[40px] rounded-xl px-4 text-xs font-black ${
              subTab === 'scout'
                ? 'bg-amber-500 text-stone-950'
                : 'bg-[#261c15] text-stone-300'
            }`}
          >
            정식 스카우트 (HIRE)
          </button>
          <button
            type="button"
            onClick={() => setSubTab('blackmarket')}
            className={`flex min-h-[40px] items-center gap-1.5 rounded-xl px-4 text-xs font-black ${
              subTab === 'blackmarket'
                ? 'bg-purple-600 text-white'
                : 'bg-[#261c15] text-stone-300'
            }`}
          >
            <Lock className="h-3.5 w-3.5" /> 암시장 · 라이벌 입찰 (Phase 2)
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {subTab === 'scout' ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {scoutCandidates.length === 0 ? (
                <div className="col-span-full py-10 text-center text-sm text-stone-400">
                  이번 시즌 영입 가능한 스카우트 후보를 모두 고용했습니다.
                </div>
              ) : (
                scoutCandidates.map((cand) => {
                  const race = RACES[cand.raceId];
                  const cls = CLASSES[cand.classId];
                  const weapon = WEAPONS[cand.weaponId] ?? WEAPONS[cls.defaultWeaponId];

                  return (
                    <div
                      key={cand.id}
                      className="parchment-card flex flex-col justify-between gap-3 rounded-2xl p-4"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center gap-2.5">
                          <CharacterAvatar
                            merc={cand}
                            size="sm"
                            shape="circle"
                          />
                          <div>
                            <div className="text-sm font-black">{cand.name}</div>
                            <div className="text-[11px] font-bold text-stone-700">
                              Lv.{cand.level} {race.name} {cls.name}
                            </div>
                          </div>
                        </div>

                        <p className="text-xs italic text-stone-700">“{cand.epithet}”</p>

                        {/* 핵심 전투 4스탯 미니 배지 */}
                        <div className="grid grid-cols-4 gap-1 text-center font-mono text-[10px] font-black">
                          <div className="rounded border border-[#bfa170] bg-[#f7ecd5] py-0.5 text-rose-800">
                            STR {cand.stats.str}
                          </div>
                          <div className="rounded border border-[#bfa170] bg-[#f7ecd5] py-0.5 text-emerald-800">
                            AGI {cand.stats.agi}
                          </div>
                          <div className="rounded border border-[#bfa170] bg-[#f7ecd5] py-0.5 text-sky-800">
                            INT {cand.stats.int}
                          </div>
                          <div className="rounded border border-[#bfa170] bg-[#f7ecd5] py-0.5 text-amber-900">
                            VIT {cand.stats.vit}
                          </div>
                        </div>

                        {/* 3~4슬롯 성격 태그 */}
                        <div className="flex flex-wrap gap-1 text-[10px] font-black">
                          <span className="rounded bg-rose-600 px-1.5 py-0.5 text-white">
                            {COMBAT_TEMPERAMENTS[cand.personality.combatTemperament].name}
                          </span>
                          <span className="rounded bg-sky-600 px-1.5 py-0.5 text-white">
                            {LOUNGE_HABITS[cand.personality.loungeHabit].name}
                          </span>
                          {cand.personality.quirks.map((q) => (
                            <span key={q} className="rounded bg-emerald-700 px-1.5 py-0.5 text-white">
                              {QUIRKS[q].name}
                            </span>
                          ))}
                        </div>

                        {/* 무기 & 스킬 요약 */}
                        <div className="flex items-center gap-2 rounded-lg border border-[#a98a5b] bg-[#f7ecd5] px-2 py-1.5 text-[10px]">
                          {weapon.spriteKey && (
                            <img
                              src={getWeaponSpriteUrl(weapon.spriteKey)}
                              alt={weapon.name}
                              className="h-8 w-8 shrink-0 object-contain"
                            />
                          )}
                          <div className="min-w-0">
                            <div className="truncate font-black text-[#2a1a0e]">{weapon.name}</div>
                            <div className="flex items-center gap-1 font-bold text-amber-900">
                              <Sparkles className="h-3 w-3 shrink-0" />
                              <span className="truncate">
                                {weapon.weaponSkill.name} ({weapon.weaponSkill.cooldown}s)
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="relative flex gap-1.5">
                        {hiredStampId === cand.id && (
                          <div className="pointer-events-none absolute -top-16 right-0 z-20">
                            <WaxSealStamp stampId="hire" size={96} />
                          </div>
                        )}
                        <button
                          type="button"
                          disabled={rosterFull || gold < hireCostOf(cand.id)}
                          onClick={() => {
                            setHiredStampId(cand.id);
                            window.setTimeout(() => {
                              hireScout(cand.id);
                              setHiredStampId(null);
                            }, 200);
                          }}
                          className="brass-btn min-h-[44px] flex-1 rounded-xl text-xs font-black disabled:opacity-40"
                        >
                          {rosterFull
                            ? '정원 가득 (합숙소 증축/해고 필요)'
                            : `고용 (${hireCostOf(cand.id)}G · 급여 ${wageOf(cand)}G)`}
                        </button>
                        <button
                          type="button"
                          disabled
                          className="min-h-[44px] rounded-xl border border-stone-500 bg-stone-300 px-2.5 text-[11px] font-bold text-stone-600 opacity-60"
                          title="Phase 2에서 AI 라이벌 길드 입찰 경쟁 활성화"
                        >
                          BID
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
                {SHOP_PREVIEW_ITEMS.map((item) => (
                  <div
                    key={item.id}
                    className="parchment-card flex flex-col items-center rounded-xl p-2 text-center"
                  >
                    <img
                      src={getItemIconUrl(item.id)}
                      alt={item.label}
                      className="h-10 w-10 object-contain"
                    />
                    <span className="mt-1 line-clamp-1 text-[9px] font-black text-[#2a1c11]">
                      {item.label}
                    </span>
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-4 gap-2">
                {[...RIVAL_GUILDS, ...EVENT_NPCS].map((npc) => (
                  <div
                    key={npc.id}
                    className="flex flex-col items-center rounded-xl border border-purple-700/50 bg-[#231929] p-2 text-center"
                  >
                    <img
                      src={getNpcSpriteUrl(npc.id)}
                      alt={npc.label}
                      className="h-12 w-12 object-contain"
                    />
                    <span className="mt-1 text-[10px] font-black text-purple-200">{npc.label}</span>
                  </div>
                ))}
              </div>
              <div className="rounded-2xl border-2 border-dashed border-purple-700/60 bg-purple-950/20 p-5 text-center">
                <Lock className="mx-auto h-7 w-7 text-purple-400" />
                <h3 className="mt-2 text-sm font-black text-purple-200">
                  암시장 & AI 라이벌 길드 입찰 경매 (Phase 2 예정)
                </h3>
                <p className="mt-1 text-xs text-stone-400">
                  위장 고용, 보급품·선물 구매 및 S급 용병 입찰 경쟁은 Phase 2에서 개방됩니다.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
