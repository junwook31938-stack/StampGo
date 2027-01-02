import { useEffect, useState } from 'react';
import { Coins, Package, ShieldAlert, ShoppingBag, Store, Sword, Users, X } from 'lucide-react';
import { WEAPONS } from '../data/weapons';
import { MERC_UNAVAILABLE_LABELS } from '../rules/guildRooms';
import {
  lootSellPrice,
  mercSalePrice,
  RIVAL_BUYER_GUILDS,
  weaponSellPrice,
} from '../rules/shop';
import { computeWorldEventModifiers } from '../rules/worldEvents';
import { skillPatternFor } from '../rules/tacticalGrid';
import { useGameStore } from '../store/useGameStore';
import type { LootItem, Mercenary, ShopOffer } from '../types/game';
import { getItemIconUrl, getNpcSpriteUrl, getWeaponSpriteUrl } from '../utils/assetUrls';
import { CharacterAvatar } from './CharacterAvatar';
import { PatternMiniGrid } from './PatternMiniGrid';
import { PerkChip } from './PerkChip';
import { WaxSealStamp } from './WaxSealStamp';
import { playPaperFlip, playStampThud } from '../utils/soundFx';

type ShopTab = 'buy' | 'sell' | 'merc';

const RIVAL_GUILD_NPC: Record<(typeof RIVAL_BUYER_GUILDS)[number], string> = {
  '은빛 창단': 'npc_rival_silver',
  '황금 저울': 'npc_rival_scales',
  '검은 까마귀': 'npc_rival_crow',
  '붉은 송곳니': 'npc_rival_fang',
};

const RARITY_META: Record<LootItem['rarity'], { label: string; badgeClass: string }> = {
  common: { label: '일반', badgeClass: 'bg-stone-600 text-white' },
  rare: { label: '희귀', badgeClass: 'bg-sky-700 text-white' },
  contraband: { label: '밀수품', badgeClass: 'bg-rose-800 text-amber-100' },
};

export function ShopModal() {
  const modal = useGameStore((s) => s.modal);
  const setModal = useGameStore((s) => s.setModal);
  const setActiveTab = useGameStore((s) => s.setActiveTab);
  const gold = useGameStore((s) => s.gold);
  const guildRooms = useGameStore((s) => s.guildRooms);
  const upcomingEvents = useGameStore((s) => s.upcomingEvents);
  const shopOffers = useGameStore((s) => s.shopOffers);
  const lootBag = useGameStore((s) => s.lootBag);
  const consumableBag = useGameStore((s) => s.consumableBag);
  const armory = useGameStore((s) => s.armory);
  const roster = useGameStore((s) => s.roster);
  const relationships = useGameStore((s) => s.relationships);
  const buyShopOffer = useGameStore((s) => s.buyShopOffer);
  const sellLootItem = useGameStore((s) => s.sellLootItem);
  const sellAllLoot = useGameStore((s) => s.sellAllLoot);
  const sellArmoryWeapon = useGameStore((s) => s.sellArmoryWeapon);
  const sellMercenary = useGameStore((s) => s.sellMercenary);

  const [tab, setTab] = useState<ShopTab>('buy');
  const [buyerGuild, setBuyerGuild] = useState<(typeof RIVAL_BUYER_GUILDS)[number]>(
    RIVAL_BUYER_GUILDS[0]
  );
  const [confirmMercId, setConfirmMercId] = useState<string | null>(null);

  useEffect(() => {
    if (modal !== 'shop') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModal('none');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modal, setModal]);

  if (modal !== 'shop') return null;

  const blackmarketLevel = guildRooms.find((r) => r.type === 'blackmarket')?.level ?? 0;
  const worldMods = computeWorldEventModifiers(upcomingEvents);
  const totalLootGold = lootBag.reduce(
    (sum, item) => sum + lootSellPrice(item, blackmarketLevel, worldMods),
    0
  );

  const renderOfferIcon = (offer: ShopOffer) => {
    if (offer.kind === 'weapon' && offer.weaponId) {
      const w = WEAPONS[offer.weaponId];
      if (w?.spriteKey) {
        return (
          <img
            src={getWeaponSpriteUrl(w.spriteKey)}
            alt={w.name}
            className="h-12 w-12 shrink-0 object-contain drop-shadow"
          />
        );
      }
      if (w) {
        return <Sword className="h-10 w-10 shrink-0 text-amber-800" />;
      }
    }
    if (offer.iconId) {
      return (
        <img
          src={getItemIconUrl(offer.iconId)}
          alt={offer.name}
          className="h-12 w-12 shrink-0 object-contain drop-shadow"
        />
      );
    }
    return <Package className="h-10 w-10 shrink-0 text-amber-800" />;
  };

  const getCloseBonds = (merc: Mercenary) =>
    relationships
      .filter(
        (r) =>
          (r.sourceId === merc.id || r.targetId === merc.id) &&
          (r.type === 'lover' || r.type === 'best_friend')
      )
      .map((r) => {
        const otherId = r.sourceId === merc.id ? r.targetId : r.sourceId;
        return roster.find((m) => m.id === otherId)?.name;
      })
      .filter((name): name is string => Boolean(name));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1c120b]/55 p-3 backdrop-blur-[2px] sm:p-5"
      onClick={() => setModal('none')}
    >
      <div
        className="wood-frame flex max-h-[90dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl p-2.5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="parchment-board flex max-h-[calc(90dvh-20px)] flex-col overflow-hidden rounded-xl p-4 text-[#22140a]">
          {/* 헤더 */}
          <div className="flex flex-wrap items-start justify-between gap-3 border-b-2 border-[#bfa170] pb-3">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <Store className="h-6 w-6 text-[#5c3e1e]" />
                <h2 className="text-xl font-black text-[#22140a]">길드 상점 · 암시장 교역소</h2>
                <span className="flex items-center gap-1 rounded-lg border-2 border-[#160d07] bg-[#24160d] px-2.5 py-0.5 font-mono text-sm font-black text-amber-200">
                  <Coins className="h-4 w-4 text-amber-400" />
                  {gold.toLocaleString()}G
                </span>
                <span className="flex items-center gap-1 rounded-lg border-2 border-[#9e7d4f] bg-[#efe0be] px-2.5 py-0.5 text-xs font-black text-[#5c3e1e]">
                  <Package className="h-3.5 w-3.5" />
                  보급 가방 {consumableBag.length}개
                </span>
                {consumableBag.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setModal('none');
                      setActiveTab('guild');
                    }}
                    className="rounded-lg border-2 border-[#160d07] bg-[#5c3e1e] px-2.5 py-0.5 text-xs font-black text-amber-100 transition hover:brightness-110"
                  >
                    길드 본부에서 사용 →
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-xs font-black">
                <span
                  className={`rounded-md border px-2 py-0.5 ${
                    blackmarketLevel > 0
                      ? 'border-indigo-700 bg-indigo-700 text-white'
                      : 'border-[#9e7d4f] bg-[#efe0be] text-[#5c3e1e]'
                  }`}
                >
                  {blackmarketLevel > 0
                    ? `암시장 Lv.${blackmarketLevel} 매각가 보너스 적용 중`
                    : '지하 암시장 증축 시 매각가 상승 & 유물 입하'}
                </span>
                {worldMods.activeLabels.map((label) => (
                  <span
                    key={label}
                    className="rounded-md border border-amber-700 bg-amber-100 px-2 py-0.5 text-amber-900"
                  >
                    {label}
                  </span>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setModal('none')}
              aria-label="상점 닫기"
              className="flex h-10 w-10 items-center justify-center rounded-xl border-2 border-[#160d07] bg-[#efe0be] text-[#22140a] transition hover:bg-[#e2cca0]"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* 3개 탭 */}
          <div className="mt-3 flex flex-wrap gap-2">
            {(
              [
                { id: 'buy', label: '보급 · 무기 구매', icon: ShoppingBag },
                {
                  id: 'sell',
                  label: `장물 · 무기 매각 (${lootBag.length + armory.length})`,
                  icon: Coins,
                },
                { id: 'merc', label: '용병 이적 매각', icon: Users },
              ] as const
            ).map(({ id, label, icon: Icon }) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    if (!active) playPaperFlip();
                    setTab(id);
                  }}
                  className={`flex min-h-[42px] items-center gap-1.5 rounded-xl border-2 px-4 py-1.5 text-sm font-black transition ${
                    active
                      ? 'border-[#160d07] bg-[#4d351d] text-amber-100 shadow-[0_2px_0_#160d07]'
                      : 'border-[#bfa170] bg-[#fbf1da] text-[#5c3e1e] hover:bg-[#f2e2bf]'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {label}
                </button>
              );
            })}
          </div>

          {/* 탭 콘텐츠 */}
          <div className="mt-3 flex-1 overflow-y-auto pr-1">
            {tab === 'buy' && (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {shopOffers.map((offer) => {
                  const isConsumable =
                    offer.kind === 'consumable_heal' || offer.kind === 'consumable_rest';
                  const canAfford = gold >= offer.price;
                  const canBuy = !offer.sold && canAfford;

                  return (
                    <div
                      key={offer.id}
                      className="parchment-card relative flex flex-col justify-between gap-3 rounded-xl border-2 border-[#bfa170] p-3.5"
                    >
                      {offer.sold && (
                        <div className="pointer-events-none absolute right-3 top-2 z-10 flex flex-col items-center">
                          <WaxSealStamp stampId="approve" size={58} />
                          <span className="-mt-1 rounded bg-emerald-800 px-1.5 py-0.5 text-[11px] font-black text-white">
                            구매 완료
                          </span>
                        </div>
                      )}

                      <div className="flex items-start gap-3">
                        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border-2 border-[#bfa170] bg-[#f7ecd5]">
                          {renderOfferIcon(offer)}
                        </div>
                        <div className="min-w-0 flex-1 pr-14">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-base font-black text-[#22140a]">
                              {offer.name}
                            </span>
                            {offer.blackmarketOnly && (
                              <span className="rounded bg-indigo-700 px-1.5 py-0.5 text-xs font-black text-white">
                                암시장 유물
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-xs font-bold leading-snug text-stone-700">
                            {offer.desc}
                          </p>
                          {offer.kind === 'weapon' && offer.weaponId && WEAPONS[offer.weaponId] && (() => {
                            const w = WEAPONS[offer.weaponId!];
                            return (
                              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs font-black text-[#5c3e1e]">
                                <span className="rounded bg-[#efe0be] px-1.5 py-0.5">
                                  ATK +{w.atkBonus}
                                </span>
                                {w.perk && <PerkChip id={w.perk} />}
                                <span className="inline-flex flex-wrap items-center gap-1 rounded border border-[#bfa170] bg-[#fbf1da] px-1.5 py-0.5">
                                  <span className="text-[11px] font-black text-[#4d351d]">
                                    {w.weaponSkill.name}
                                  </span>
                                  <PatternMiniGrid
                                    pattern={skillPatternFor(w.weaponSkill.motion)}
                                    size="xs"
                                    showLabel
                                  />
                                </span>
                              </div>
                            );
                          })()}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-dashed border-[#bfa170] pt-2.5">
                        <span className="text-xs font-bold text-stone-600">
                          {isConsumable
                            ? '구매 후 길드 본부에서 용병에게 드래그·선택 사용'
                            : offer.kind === 'weapon'
                            ? '구매 즉시 무기고 보관'
                            : '구매 즉시 효과 적용'}
                        </span>

                        <button
                          type="button"
                          disabled={!canBuy}
                          onClick={() => {
                            playStampThud();
                            buyShopOffer(offer.id);
                          }}
                          className="brass-btn shrink-0 rounded-xl px-3.5 py-2 text-xs font-black disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          {offer.sold
                            ? '구매 완료'
                            : `구매 결재 (-${offer.price}G)`}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {tab === 'sell' && (
              <div className="space-y-5">
                {/* 장물 보관함 */}
                <section className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-[#bfa170] bg-[#f7ecd5] px-3.5 py-2.5">
                    <div className="flex flex-wrap items-center gap-2 text-sm font-black">
                      <span>장물 보관함 ({lootBag.length}개)</span>
                      <span className="rounded bg-amber-200 px-2 py-0.5 text-xs text-amber-950">
                        일괄 예상가 +{totalLootGold}G
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={lootBag.length === 0}
                      onClick={() => {
                        playStampThud();
                        sellAllLoot();
                      }}
                      className="brass-btn rounded-xl px-3.5 py-1.5 text-xs font-black disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      💰 장물 일괄 매각
                    </button>
                  </div>

                  {lootBag.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-[#bfa170] bg-[#fbf1da] py-8 text-center text-sm font-bold text-stone-600">
                      보유 중인 전리품 장물이 없습니다.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                      {lootBag.map((item) => {
                        const price = lootSellPrice(item, blackmarketLevel, worldMods);
                        const rarity = RARITY_META[item.rarity];
                        return (
                          <div
                            key={item.id}
                            className="parchment-card flex items-center gap-3 rounded-xl border-2 border-[#bfa170] p-3"
                          >
                            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-[#bfa170] bg-[#f7ecd5]">
                              <img
                                src={getItemIconUrl(item.iconId)}
                                alt={item.name}
                                className="h-10 w-10 object-contain"
                              />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <span className={`rounded px-1.5 py-0.5 text-[11px] font-black ${rarity.badgeClass}`}>
                                  {rarity.label}
                                </span>
                                <span className="truncate text-sm font-black">{item.name}</span>
                              </div>
                              <div className="mt-0.5 truncate text-xs font-bold text-stone-600">
                                {item.sourceTitle}
                              </div>
                              <div className="mt-1 flex items-center justify-between gap-2">
                                <span className="font-mono text-sm font-black text-amber-900">
                                  +{price}G
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    playStampThud();
                                    sellLootItem(item.id);
                                  }}
                                  className="rounded-lg border-2 border-[#160d07] bg-[#5c3e1e] px-2.5 py-1 text-xs font-black text-amber-100 hover:brightness-110"
                                >
                                  매각
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>

                {/* 무기고 여유 무기 매각 */}
                <section className="space-y-2.5">
                  <div className="flex items-center gap-2 text-sm font-black text-[#4d351d]">
                    <Sword className="h-4 w-4" />
                    <span>무기고 여유 무기 매각 ({armory.length}점)</span>
                  </div>

                  {armory.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-[#bfa170] bg-[#fbf1da] py-8 text-center text-sm font-bold text-stone-600">
                      무기고에 매각 가능한 여유 무기가 없습니다.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                      {armory.map((weaponId, idx) => {
                        const w = WEAPONS[weaponId];
                        if (!w) return null;
                        const price = weaponSellPrice(weaponId, blackmarketLevel, worldMods);
                        return (
                          <div
                            key={`${weaponId}_${idx}`}
                            className="parchment-card flex items-center gap-3 rounded-xl border-2 border-[#bfa170] p-3"
                          >
                            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-[#bfa170] bg-[#f7ecd5]">
                              {w.spriteKey ? (
                                <img
                                  src={getWeaponSpriteUrl(w.spriteKey)}
                                  alt={w.name}
                                  className="h-10 w-10 object-contain"
                                />
                              ) : (
                                <Sword className="h-7 w-7 text-amber-800" />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-sm font-black">{w.name}</div>
                              <div className="mt-0.5 flex flex-wrap items-center gap-1 text-xs font-bold text-stone-600">
                                <span>ATK +{w.atkBonus}</span>
                                {w.perk && <PerkChip id={w.perk} />}
                              </div>
                              <div className="mt-1 flex items-center justify-between gap-2">
                                <span className="font-mono text-sm font-black text-amber-900">
                                  +{price}G
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    playStampThud();
                                    sellArmoryWeapon(weaponId);
                                  }}
                                  className="rounded-lg border-2 border-[#160d07] bg-[#5c3e1e] px-2.5 py-1 text-xs font-black text-amber-100 hover:brightness-110"
                                >
                                  매각
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              </div>
            )}

            {tab === 'merc' && (
              <div className="space-y-3">
                {/* 구매 라이벌 길드 4곳 */}
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {RIVAL_BUYER_GUILDS.map((guild) => {
                    const active = buyerGuild === guild;
                    return (
                      <button
                        key={guild}
                        type="button"
                        onClick={() => setBuyerGuild(guild)}
                        className={`flex items-center gap-2 rounded-xl border-2 px-3 py-2 text-left transition ${
                          active
                            ? 'border-indigo-700 bg-indigo-50 text-indigo-950 shadow-sm'
                            : 'border-[#bfa170] bg-[#fbf1da] text-[#5c3e1e] hover:bg-[#f2e2bf]'
                        }`}
                      >
                        <img
                          src={getNpcSpriteUrl(RIVAL_GUILD_NPC[guild])}
                          alt={guild}
                          className="h-9 w-9 shrink-0 rounded-full border border-[#160d07] bg-[#efe0be] object-contain"
                        />
                        <div className="min-w-0">
                          <div className="truncate text-sm font-black">{guild}</div>
                          <div className="text-[11px] font-bold opacity-80">
                            {active ? '선택됨' : '이적 대상'}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* 경고 안내 */}
                <div className="flex items-start gap-2 rounded-xl border-2 border-amber-700 bg-amber-100 px-3.5 py-2.5 text-xs font-black text-amber-950">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-800" />
                  <span>
                    타 길드에 이적료를 받고 용병을 넘깁니다. 장착 무기는 무기고로 반환되며 명성 -5,
                    연인·절친 동료는 피로 +16이 쌓입니다.
                  </span>
                </div>

                {/* 로스터 용병 목록 */}
                <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                  {roster.map((m) => {
                    const price = mercSalePrice(m, blackmarketLevel, worldMods);
                    const isErrand = m.unavailableReason === 'errand';
                    const isExpedition = Boolean(m.expeditionId);
                    const canSell = !isExpedition && !isErrand && roster.length > 1;
                    const confirming = confirmMercId === m.id;
                    const closeBonds = getCloseBonds(m);
                    const weaponName = WEAPONS[m.weaponId]?.name ?? '없음';

                    return (
                      <div
                        key={m.id}
                        className="parchment-card flex flex-col gap-2.5 rounded-xl border-2 border-[#bfa170] p-3"
                      >
                        <div className="flex items-center gap-3">
                          <CharacterAvatar merc={m} size={60} />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-base font-black">{m.name}</span>
                              <span className="rounded bg-[#2a1c12] px-1.5 py-0.5 font-mono text-xs font-black text-amber-200">
                                Lv.{m.level}
                              </span>
                              {m.unavailableReason && (
                                <span
                                  className={`rounded px-1.5 py-0.5 text-[11px] font-black ${
                                    MERC_UNAVAILABLE_LABELS[m.unavailableReason].badgeClass
                                  }`}
                                >
                                  {MERC_UNAVAILABLE_LABELS[m.unavailableReason].label}
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1">
                              {(m.perks ?? []).map((id) => (
                                <PerkChip key={id} id={id} />
                              ))}
                            </div>
                            <div className="mt-1 flex items-center justify-between gap-2">
                              <span className="font-mono text-sm font-black text-indigo-900">
                                예상 이적료 +{price}G
                              </span>
                              <button
                                type="button"
                                disabled={!canSell}
                                onClick={() => setConfirmMercId(confirming ? null : m.id)}
                                className="rounded-lg border-2 border-indigo-900 bg-indigo-700 px-3 py-1 text-xs font-black text-white hover:bg-indigo-800 disabled:cursor-not-allowed disabled:opacity-40"
                              >
                                {confirming ? '접기' : '이적 제안'}
                              </button>
                            </div>
                          </div>
                        </div>

                        {confirming && (
                          <div className="space-y-1.5 rounded-lg border-2 border-indigo-700 bg-indigo-50 p-2.5 text-xs text-indigo-950">
                            <div className="font-black">
                              {buyerGuild}에 {m.name}을(를) 이적하시겠습니까?
                            </div>
                            <div className="font-bold">
                              예상 이적료: <strong className="font-mono">+{price}G</strong> · 반환 무기:{' '}
                              <strong>{weaponName}</strong>
                            </div>
                            {closeBonds.length > 0 && (
                              <div className="font-bold text-rose-800">
                                영향받는 연인·절친 ({closeBonds.join(', ')}): 피로 +16
                              </div>
                            )}
                            <div className="flex justify-end gap-1.5 pt-1">
                              <button
                                type="button"
                                onClick={() => setConfirmMercId(null)}
                                className="rounded-lg border border-stone-500 bg-stone-200 px-2.5 py-1 text-xs font-black text-stone-800"
                              >
                                취소
                              </button>
                              <button
                                type="button"
                                disabled={!canSell}
                                onClick={() => {
                                  playStampThud();
                                  sellMercenary(m.id, buyerGuild);
                                  setConfirmMercId(null);
                                }}
                                className="rounded-lg border-2 border-indigo-950 bg-indigo-700 px-2.5 py-1 text-xs font-black text-white hover:bg-indigo-800 disabled:opacity-40"
                              >
                                이적 도장 찍기
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
