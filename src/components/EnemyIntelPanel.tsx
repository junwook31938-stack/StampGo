import { CLASSES } from '../data/classes';
import { GUEST_PERSONALITY, HUNT_TEXT, canHeal, coveredByAllies, groupName, specOf, threatsOf } from '../rules/forces';
import { bondText } from '../rules/guests';
import { decodeHiddenGroup, isHiddenRevealed } from '../rules/intel';
import { useGameStore } from '../store/useGameStore';
import type { ClassId, Contract, ForceGroup, Mercenary } from '../types/game';
import { getEnemySpriteUrl, getNpcSpriteUrl } from '../utils/assetUrls';
import { CharacterAvatar } from './CharacterAvatar';

const spriteUrl = (id: string) => (id.startsWith('minion_') ? getNpcSpriteUrl(id) : getEnemySpriteUrl(id));

/** 의뢰 목록에 적는 짧은 적 구성: 고블린 ×3, 오크 ×4, ? (첩보 Lv.2+ 해독 시 표시) */
export function EnemyChips({ contract, intelLevel = 0 }: { contract: Contract; intelLevel?: number }) {
  const revealed = isHiddenRevealed(intelLevel);
  return (
    <>
      {contract.enemies.map((g, i) => (
        <span
          key={i}
          className={`rounded px-1.5 py-0.5 ${
            g.hidden
              ? revealed
                ? 'bg-emerald-700 text-white'
                : 'bg-amber-400 text-[#22140a]'
              : 'bg-rose-800 text-white'
          }`}
        >
          {g.hidden && !revealed
            ? '?'
            : `${g.hidden ? '🔍 ' : ''}${groupName(g, 'enemy')}${g.count > 1 ? ` ×${g.count}` : ''}`}
        </span>
      ))}
    </>
  );
}

function GroupRow({
  group,
  side,
  intelLevel = 0,
}: {
  group: ForceGroup;
  side: 'ally' | 'enemy';
  intelLevel?: number;
}) {
  const guests = useGameStore((s) => s.guests);
  const decoded = group.hidden ? decodeHiddenGroup(group, intelLevel) : null;

  if (group.hidden && decoded && !decoded.fullyRevealed) {
    return (
      <li className="flex items-center gap-2 border-t border-[#c9ae7c] py-1.5">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border-2 border-dashed border-amber-700 bg-amber-100 text-2xl font-black text-amber-800">
          ?
        </span>
        <div className="min-w-0 text-xs font-bold leading-snug">
          <div className="flex flex-wrap items-center gap-1.5 text-sm font-black">
            <span>{intelLevel >= 1 ? '정체 추정 중' : '정체를 모르는 적'}</span>
            {intelLevel >= 1 && (
              <span className="rounded bg-amber-200 px-1.5 py-0.5 text-[11px] font-black text-amber-950">
                첩보 Lv.{intelLevel}
              </span>
            )}
          </div>
          {intelLevel >= 1 ? (
            <div className="text-amber-900">추정: {decoded.summaryText}</div>
          ) : (
            <>
              {group.hint && <div className="text-stone-700">소문: {group.hint}</div>}
              <div className="text-purple-900">첩보실·스카우트 배치 시 정체 해독</div>
            </>
          )}
        </div>
      </li>
    );
  }

  const spec = specOf(group, side);
  const guest = group.guest;
  const bond = guest && bondText(guests[guest.id]);
  const wasRevealed = Boolean(group.hidden && decoded?.fullyRevealed);
  return (
    <li className="flex items-center gap-2 border-t border-[#c9ae7c] py-1.5">
      {guest ? (
        <CharacterAvatar merc={{ ...guest, personality: GUEST_PERSONALITY }} size="sm" shape="circle" />
      ) : (
        spec && <img src={spriteUrl(spec.sprite)} alt="" className="h-12 w-12 shrink-0 object-contain" />
      )}
      <div className="min-w-0 text-xs font-bold leading-snug">
        <div className="flex flex-wrap items-center gap-1.5 text-sm font-black">
          <span>
            {groupName(group, side)}
            {group.count > 1 && <span className={side === 'ally' ? 'text-sky-800' : 'text-rose-800'}> ×{group.count}</span>}
          </span>
          {wasRevealed && (
            <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[11px] font-black text-emerald-900 border border-emerald-700/40">
              🔍 첩보 해독됨
            </span>
          )}
          {guest && (
            <span className="text-xs text-stone-600">
              {guest.epithet}, {CLASSES[guest.classId].name}
            </span>
          )}
        </div>
        {spec && (
          <div className="text-stone-700">
            {side === 'enemy' && <span className="text-rose-800">{HUNT_TEXT[spec.hunt]}. </span>}
            {spec.desc}
          </div>
        )}
        {bond && <div className="text-emerald-900">{bond}</div>}
      </div>
    </li>
  );
}

/** 이 의뢰에서 내 용병이 채워야 할 빈자리 */
function MissingRoles({
  contract,
  party,
  intelLevel = 0,
}: {
  contract: Contract;
  party: Mercenary[];
  intelLevel?: number;
}) {
  const enemies = isHiddenRevealed(intelLevel)
    ? contract.enemies.map((g) => (g.hidden ? { ...g, hidden: false } : g))
    : contract.enemies;
  const needs: { text: string; classes: ClassId[]; covered: boolean }[] = threatsOf(enemies).map((t) => ({
    text: t.text,
    classes: t.classes,
    covered: coveredByAllies(t, contract.allies),
  }));
  if (contract.objective === 'escort' || contract.objective === 'defend_gate') {
    needs.unshift({
      text: contract.objective === 'escort' ? '마차를 지킬 전위·치유사' : '성문을 지킬 전위·치유사',
      classes: ['warrior', 'cleric', 'bannerman'],
      covered: canHeal(contract.allies),
    });
  }
  if (contract.allies.some((g) => !g.guest)) {
    needs.push({ text: '병사들을 살릴 사람', classes: ['cleric', 'bannerman'], covered: canHeal(contract.allies) });
  }

  return (
    <div className="rounded-lg border-2 border-[#8c6b3d] bg-[#f7ecd5] px-2.5 py-2">
      <h3 className="text-base font-black">누가 필요할까</h3>
      <ul className="mt-1 space-y-1 text-xs font-bold">
        {needs.map((n) => {
          const mine = party.filter((m) => n.classes.includes(m.classId));
          return (
            <li key={n.text} className="flex flex-wrap items-baseline gap-x-1.5 leading-snug">
              <span className="font-black">{n.text}</span>
              {mine.length > 0 ? (
                <span className="text-emerald-900">✓ {mine.map((m) => m.name).join(', ')}</span>
              ) : n.covered ? (
                <span className="text-sky-900">와 있는 부대가 맡음</span>
              ) : (
                <span className="text-rose-800">비어 있음: {n.classes.map((c) => CLASSES[c].name).join('나 ')}</span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** 고른 의뢰의 전장: 먼저 와 있는 부대, 만날 적, 그리고 비어 있는 역할 */
export function EnemyIntelPanel({
  contract,
  party,
  intelLevel = 0,
}: {
  contract: Contract;
  party: Mercenary[];
  intelLevel?: number;
}) {
  return (
    <div className="space-y-2 border-t-2 border-[#b79867] pt-2 text-[#22140a]">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-base font-black text-rose-900">만날 적</h2>
          {intelLevel > 0 && (
            <span
              className={`rounded border px-1.5 py-0.5 text-xs font-black ${
                intelLevel >= 2
                  ? 'border-emerald-700 bg-emerald-100 text-emerald-900'
                  : 'border-amber-700 bg-amber-100 text-amber-950'
              }`}
            >
              🔍 첩보 Lv.{intelLevel}
              {intelLevel >= 2 ? ' · 완전 해독' : ''}
            </span>
          )}
        </div>
        <ul>
          {contract.enemies.map((g, i) => (
            <GroupRow key={i} group={g} side="enemy" intelLevel={intelLevel} />
          ))}
        </ul>
      </div>
      <div>
        <h2 className="text-base font-black text-sky-900">먼저 와 있는 아군</h2>
        <ul>
          {contract.allies.map((g, i) => (
            <GroupRow key={i} group={g} side="ally" intelLevel={intelLevel} />
          ))}
        </ul>
      </div>
      <MissingRoles contract={contract} party={party} intelLevel={intelLevel} />
    </div>
  );
}
