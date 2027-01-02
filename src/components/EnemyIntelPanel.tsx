import { CLASSES } from '../data/classes';
import { GUEST_PERSONALITY, HUNT_TEXT, canHeal, coveredByAllies, groupName, specOf, threatsOf } from '../rules/forces';
import { bondText } from '../rules/guests';
import { useGameStore } from '../store/useGameStore';
import type { ClassId, Contract, ForceGroup, Mercenary } from '../types/game';
import { getEnemySpriteUrl, getNpcSpriteUrl } from '../utils/assetUrls';
import { CharacterAvatar } from './CharacterAvatar';

const spriteUrl = (id: string) => (id.startsWith('minion_') ? getNpcSpriteUrl(id) : getEnemySpriteUrl(id));

/** 의뢰 목록에 적는 짧은 적 구성: 고블린 ×3, 오크 ×4, ? */
export function EnemyChips({ contract }: { contract: Contract }) {
  return (
    <>
      {contract.enemies.map((g, i) => (
        <span
          key={i}
          className={`rounded px-1.5 py-0.5 ${g.hidden ? 'bg-amber-400 text-[#22140a]' : 'bg-rose-800 text-white'}`}
        >
          {g.hidden ? '?' : `${groupName(g, 'enemy')}${g.count > 1 ? ` ×${g.count}` : ''}`}
        </span>
      ))}
    </>
  );
}

function GroupRow({ group, side }: { group: ForceGroup; side: 'ally' | 'enemy' }) {
  const guests = useGameStore((s) => s.guests);
  if (group.hidden) {
    return (
      <li className="flex items-center gap-2 border-t border-[#c9ae7c] py-1">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border-2 border-dashed border-amber-700 bg-amber-100 text-2xl font-black text-amber-800">
          ?
        </span>
        <div className="min-w-0 text-[11px] font-bold leading-snug">
          <div className="text-sm font-black">정체를 모르는 적</div>
          {group.hint && <div className="text-stone-700">소문: {group.hint}</div>}
        </div>
      </li>
    );
  }

  const spec = specOf(group, side);
  const guest = group.guest;
  const bond = guest && bondText(guests[guest.id]);
  return (
    <li className="flex items-center gap-2 border-t border-[#c9ae7c] py-1">
      {guest ? (
        <CharacterAvatar merc={{ ...guest, personality: GUEST_PERSONALITY }} size="sm" shape="circle" />
      ) : (
        spec && <img src={spriteUrl(spec.sprite)} alt="" className="h-11 w-11 shrink-0 object-contain" />
      )}
      <div className="min-w-0 text-[11px] font-bold leading-snug">
        <div className="text-sm font-black">
          {groupName(group, side)}
          {group.count > 1 && <span className={side === 'ally' ? 'text-sky-800' : 'text-rose-800'}> ×{group.count}</span>}
          {guest && (
            <span className="ml-1 text-[11px] text-stone-600">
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
function MissingRoles({ contract, party }: { contract: Contract; party: Mercenary[] }) {
  const needs: { text: string; classes: ClassId[]; covered: boolean }[] = threatsOf(contract.enemies).map((t) => ({
    text: t.text,
    classes: t.classes,
    covered: coveredByAllies(t, contract.allies),
  }));
  if (contract.allies.some((g) => !g.guest)) {
    needs.push({ text: '병사들을 살릴 사람', classes: ['cleric', 'bannerman'], covered: canHeal(contract.allies) });
  }

  return (
    <div className="rounded-lg border-2 border-[#8c6b3d] bg-[#f7ecd5] px-2 py-1.5">
      <h3 className="text-sm font-black">누가 필요할까</h3>
      <ul className="mt-0.5 space-y-0.5 text-[11px] font-bold">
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
export function EnemyIntelPanel({ contract, party }: { contract: Contract; party: Mercenary[] }) {
  return (
    <div className="space-y-2 border-t-2 border-[#b79867] pt-2 text-[#22140a]">
      <div>
        <h2 className="text-sm font-black text-rose-900">만날 적</h2>
        <ul>
          {contract.enemies.map((g, i) => (
            <GroupRow key={i} group={g} side="enemy" />
          ))}
        </ul>
      </div>
      <div>
        <h2 className="text-sm font-black text-sky-900">먼저 와 있는 아군</h2>
        <ul>
          {contract.allies.map((g, i) => (
            <GroupRow key={i} group={g} side="ally" />
          ))}
        </ul>
      </div>
      <MissingRoles contract={contract} party={party} />
    </div>
  );
}
