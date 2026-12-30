import { Beer, Crown, Flame, Shield, Skull, Star, Sword, Swords, Zap } from 'lucide-react';
import { CLASSES } from '../data/classes';
import { RACES } from '../data/races';
import { WEAPONS } from '../data/weapons';
import { computeMercenaryStats } from '../engine/readinessSeal';
import { TRAIT_LABELS, useGameStore } from '../store/useGameStore';
import { CharacterAvatar } from './CharacterAvatar';

/**
 * 시안 7 기반 레이아웃 (ROSTER):
 * - 좌측: 왕관·별 리본 영웅 양피지 카드 (대형 초상화 + 4스탯 바 + 성격 뱃지 + 황금 유품 배너)
 * - 우측 상단: 아군 관계 2x2 원형 초상화 + 어두운 적대 세력/네임드 원한 패널
 * - 우측 하단: 두루마리 턴별 연대기 타임라인 (점선 + 턴 원형 배지 + 이벤트 요약)
 * - 하단: 전체 로스터 전환 스트립
 */
export function MercenaryChronicle() {
  const { roster, relationships, selectedRosterMercId, selectRosterMerc } = useGameStore();

  const merc = roster.find((m) => m.id === selectedRosterMercId) ?? roster[0];
  const race = RACES[merc.raceId];
  const cls = CLASSES[merc.classId];
  const weapon = WEAPONS[merc.weaponId] ?? WEAPONS[cls.defaultWeaponId];
  const stats = computeMercenaryStats(merc, 'forest');

  const mercRelations = relationships.filter(
    (r) => r.sourceId === merc.id || r.targetId === merc.id
  );

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-3">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* 좌측 4컬럼: 영웅 대형 양피지 카드 (시안 7 좌측) */}
        <section className="wood-frame rounded-2xl p-2.5 lg:col-span-4">
          <div className="parchment-board relative flex h-full flex-col items-center justify-between gap-3 rounded-xl p-4">
            {/* 상단 왕관 + 별 리본 */}
            <div className="flex flex-col items-center">
              <Crown className="h-6 w-6 fill-amber-400 text-[#160d07]" />
              <div className="ribbon-banner -mt-1 flex items-center gap-0.5 rounded-lg px-4 py-0.5">
                {Array.from({ length: Math.min(5, merc.level + 2) }).map((_, i) => (
                  <Star key={i} className="h-4 w-4 fill-amber-400 text-[#160d07]" />
                ))}
              </div>
            </div>

            {/* 대형 초상화 */}
            <div className="flex flex-col items-center">
              <CharacterAvatar
                raceId={merc.raceId}
                classId={merc.classId}
                name={merc.name}
                size="xl"
              />
              <h1 className="mt-2 text-lg font-black">{merc.name}</h1>
              <p className="text-xs font-bold text-stone-700">
                Lv.{merc.level} {race.name} {cls.name} · “{merc.epithet}”
              </p>
            </div>

            {/* 4대 스탯 바 (방어/공격/속도/투지) */}
            <div className="grid w-full grid-cols-2 gap-2 text-[11px] font-black">
              <div className="flex items-center gap-1.5">
                <Shield className="h-4 w-4 shrink-0 text-sky-700" />
                <div className="h-2.5 flex-1 overflow-hidden rounded-full border-2 border-[#160d07] bg-stone-800">
                  <div className="h-full bg-sky-500" style={{ width: `${Math.min(100, stats.def * 4)}%` }} />
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <Swords className="h-4 w-4 shrink-0 text-rose-700" />
                <div className="h-2.5 flex-1 overflow-hidden rounded-full border-2 border-[#160d07] bg-stone-800">
                  <div className="h-full bg-rose-500" style={{ width: `${Math.min(100, stats.atk * 1.4)}%` }} />
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <Zap className="h-4 w-4 shrink-0 text-amber-600" />
                <div className="h-2.5 flex-1 overflow-hidden rounded-full border-2 border-[#160d07] bg-stone-800">
                  <div className="h-full bg-orange-500" style={{ width: `${Math.min(100, stats.spd * 0.6)}%` }} />
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <Flame className="h-4 w-4 shrink-0 text-orange-600" />
                <div className="h-2.5 flex-1 overflow-hidden rounded-full border-2 border-[#160d07] bg-stone-800">
                  <div className="h-full bg-amber-400" style={{ width: `${Math.max(12, 100 - merc.fatigue)}%` }} />
                </div>
              </div>
            </div>

            {/* 성격 & 전적 원형 배지 */}
            <div className="flex items-center gap-3 text-xs font-black">
              <span className="inline-flex items-center gap-1 rounded-full border-2 border-[#160d07] bg-[#dec699] px-3 py-1">
                <Beer className="h-3.5 w-3.5 text-amber-800" />
                {TRAIT_LABELS[merc.trait].name}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border-2 border-[#160d07] bg-[#dec699] px-3 py-1">
                참전 {merc.battles} · {merc.kills}처치
              </span>
            </div>

            {/* 하단 황금 테두리 장착 유품 배너 (1G/2G/3G+) */}
            <div className="relative w-full rounded-xl border-[3px] border-[#160d07] bg-gradient-to-r from-[#5a3b18] via-[#7c5323] to-[#5a3b18] p-3 text-amber-100 shadow-inner">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-black text-amber-200">
                  <Sword className="h-4 w-4 text-amber-300" />
                  {weapon.name}
                </span>
                {weapon.isHeirloom && (
                  <span className="rounded-md border border-[#160d07] bg-amber-300 px-2 py-0.5 text-[10px] font-black text-[#1c1108]">
                    {weapon.generation >= 3 ? '3G+' : `${weapon.generation}G`}
                  </span>
                )}
              </div>
              <p className="mt-1 text-[10px] text-amber-100/85">
                {weapon.lineageNote ?? weapon.description}
              </p>
            </div>
          </div>
        </section>

        {/* 우측 8컬럼: 상단(관계 + 적대 원한) / 하단(두루마리 연대기 타임라인) */}
        <section className="wood-frame flex flex-col gap-3 rounded-2xl p-2.5 lg:col-span-8">
          {/* 상단: 아군 관계 2x2 원형 초상화 + 적대 원한 다크 양피지 */}
          <div className="parchment-board grid grid-cols-1 gap-4 rounded-xl p-4 sm:grid-cols-2">
            {/* 아군 관계 2x2 */}
            <div>
              <h3 className="mb-2 text-xs font-black text-[#5c3e1e]">아군 관계도 ({mercRelations.length})</h3>
              {mercRelations.length === 0 ? (
                <div className="rounded-lg border border-dashed border-[#9b7d51] py-8 text-center text-xs font-bold text-stone-600">
                  아직 깊은 관계가 없습니다
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  {mercRelations.map((rel) => {
                    const otherId = rel.sourceId === merc.id ? rel.targetId : rel.sourceId;
                    const other = roster.find((m) => m.id === otherId);
                    if (!other) return null;
                    const icon =
                      rel.type === 'lover'
                        ? '♥'
                        : rel.type === 'best_friend'
                        ? '★'
                        : rel.type === 'rival'
                        ? '⚡'
                        : '⚔';
                    const badgeBg =
                      rel.type === 'lover'
                        ? 'bg-rose-500 text-white'
                        : rel.type === 'best_friend'
                        ? 'bg-emerald-500 text-white'
                        : rel.type === 'rival'
                        ? 'bg-amber-400 text-[#160d07]'
                        : 'bg-red-600 text-white';

                    return (
                      <div key={rel.id} className="flex items-center gap-2">
                        <div className="relative">
                          <CharacterAvatar
                            raceId={other.raceId}
                            classId={other.classId}
                            name={other.name}
                            size="sm"
                            shape="circle"
                          />
                          <span
                            className={`absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full border-2 border-[#160d07] text-[10px] font-black ${badgeBg}`}
                          >
                            {icon}
                          </span>
                        </div>
                        <div className="min-w-0">
                          <div className="truncate text-xs font-black">{other.name}</div>
                          <div className="text-[10px] font-bold text-stone-700">
                            {rel.label} ({rel.affinity >= 0 ? `+${rel.affinity}` : rel.affinity})
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 적대 세력 / 네임드 원한 다크 박스 */}
            <div className="rounded-xl border-2 border-[#2a1c12] bg-[#5a4b3c] p-3 text-amber-100 shadow-inner">
              <h3 className="mb-2 flex items-center gap-1.5 text-xs font-black text-rose-200">
                <Skull className="h-4 w-4 text-rose-300" />
                적대 세력 · 네임드 원한 ({merc.grudges.length})
              </h3>
              {merc.grudges.length === 0 ? (
                <div className="py-6 text-center text-xs text-stone-300">
                  새겨진 적대 원한이 없습니다
                </div>
              ) : (
                <div className="space-y-2">
                  {merc.grudges.map((g) => (
                    <div
                      key={g.id}
                      className="flex items-center justify-between gap-2 rounded-lg border-2 border-[#160d07] bg-[#36281f] px-3 py-2"
                    >
                      <div>
                        <div className="text-xs font-black text-rose-200">
                          {g.factionName} · {g.nemesisName}
                        </div>
                        <div className="text-[10px] text-stone-300">{g.reason}</div>
                      </div>
                      <span className="flex shrink-0 items-center gap-0.5 rounded-full border border-[#160d07] bg-rose-600 px-2 py-0.5 text-[10px] font-black text-white">
                        <Flame className="h-3 w-3" /> {g.intensity}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* 하단: 두루마리 턴별 연대기 타임라인 (시안 7 우하단) */}
          <div className="parchment-board flex-1 rounded-xl p-4">
            <h3 className="mb-3 text-xs font-black text-[#5c3e1e]">개인 연대기 두루마리</h3>
            <div className="max-h-[240px] space-y-2.5 overflow-y-auto pr-1">
              {merc.chronicle.length === 0 ? (
                <div className="py-8 text-center text-xs text-stone-600">기록된 서사가 없습니다.</div>
              ) : (
                merc.chronicle.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex items-center gap-3 border-b border-dashed border-[#a98a5b] pb-2"
                  >
                    <span className="flex h-8 w-12 shrink-0 items-center justify-center rounded-full border-2 border-[#160d07] bg-[#f8edd7] font-mono text-[11px] font-black text-[#24160b]">
                      {entry.turn}T
                    </span>
                    <span className="text-xs font-bold text-[#2b1c10]">{entry.summary}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </section>
      </div>

      {/* 하단 로스터 전환 스트립 */}
      <div className="wood-frame flex gap-2 overflow-x-auto rounded-2xl p-2.5">
        {roster.map((m) => {
          const active = m.id === merc.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => selectRosterMerc(m.id)}
              className={`flex min-h-[52px] shrink-0 items-center gap-2 rounded-xl border-2 px-3 py-1.5 transition ${
                active
                  ? 'border-amber-300 bg-[#f4e4c1] text-[#23150b]'
                  : 'border-[#160d07] bg-[#2a1d14] text-stone-300 hover:bg-[#3a281c]'
              }`}
            >
              <CharacterAvatar raceId={m.raceId} classId={m.classId} name={m.name} size="xs" />
              <div className="text-left">
                <div className="text-xs font-black">{m.name}</div>
                <div className="text-[10px] opacity-75">Lv.{m.level}</div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
