import { useState } from 'react';
import {
  Beer,
  Dumbbell,
  HeartHandshake,
  Moon,
  ScrollText,
  Star,
  Stethoscope,
  Swords,
} from 'lucide-react';
import { CLASSES } from '../data/classes';
import { TRAIT_LABELS, useGameStore } from '../store/useGameStore';
import type { FacilitySlot } from '../types/game';
import { CharacterAvatar } from './CharacterAvatar';

/**
 * 시안 6 기반 3단 가로 레이아웃 (GUILD):
 * - 좌측: 대기 용병 초상화 + 체력/피로/기분 3단 미니 바 리스트 (선택 후 중앙 층 클릭 배정)
 * - 중앙: 3층 단면 원목 보드 (TRAINING / CLINIC / LOUNGE + 자율 행동 말풍선)
 * - 우측: 갈등 상담 중재 카드 + 스태프 5직책 리스트
 */
export function FacilityBoard() {
  const {
    roster,
    relationships,
    staff,
    gold,
    assignFacility,
    mediateConflict,
    hireStaff,
  } = useGameStore();

  const idleRoster = roster.filter((m) => !m.expeditionId);
  const [selectedMercId, setSelectedMercId] = useState<string>(idleRoster[0]?.id ?? '');

  const conflicts = relationships.filter((r) => r.type === 'nemesis' || r.affinity < 0);

  const trainingMercs = idleRoster.filter((m) => m.facility === 'training');
  const clinicMercs = idleRoster.filter((m) => m.facility === 'clinic');
  const loungeMercs = idleRoster.filter((m) => m.facility === 'lounge' || m.facility === 'idle');

  const handleAssignToFloor = (slot: FacilitySlot) => {
    if (!selectedMercId) return;
    assignFacility(selectedMercId, slot);
  };

  return (
    <div className="mx-auto grid max-w-7xl grid-cols-1 gap-4 lg:grid-cols-12">
      {/* 좌측 3컬럼: 대기 용병 리스트 (시안 6 좌측 원목 프레임 + 양피지 카드) */}
      <aside className="wood-frame flex flex-col gap-2.5 rounded-2xl p-2.5 lg:col-span-3">
        <div className="flex items-center justify-between gap-1 px-1">
          <span className="text-xs font-black text-amber-200">대기 용병 ({idleRoster.length})</span>
          <div className="flex gap-1">
            {(['training', 'clinic', 'lounge'] as FacilitySlot[]).map((slot) => (
              <button
                key={slot}
                type="button"
                disabled={!selectedMercId}
                onClick={() => handleAssignToFloor(slot)}
                className="flex h-8 w-8 items-center justify-center rounded-lg border-2 border-[#160d07] bg-[#d8be8f] text-[#24160b] hover:brightness-105 disabled:opacity-40"
                title={slot === 'training' ? '훈련장 배정' : slot === 'clinic' ? '의무실 배정' : '주점 배정'}
              >
                {slot === 'training' ? (
                  <Swords className="h-4 w-4" />
                ) : slot === 'clinic' ? (
                  <Stethoscope className="h-4 w-4" />
                ) : (
                  <Moon className="h-4 w-4" />
                )}
              </button>
            ))}
          </div>
        </div>

        <div className="max-h-[540px] space-y-2 overflow-y-auto pr-1">
          {idleRoster.map((merc) => {
            const active = merc.id === selectedMercId;
            const hpPct = Math.max(15, 100 - merc.injury);
            const stamPct = Math.max(5, 100 - merc.fatigue);
            const moodPct = Math.max(20, 95 - Math.round(merc.fatigue * 0.5));

            return (
              <button
                key={merc.id}
                type="button"
                onClick={() => setSelectedMercId(merc.id)}
                className={`parchment-card flex w-full items-center gap-2.5 rounded-xl p-2 text-left transition ${
                  active ? 'ring-3 ring-amber-400 brightness-105' : 'opacity-90 hover:opacity-100'
                }`}
              >
                <CharacterAvatar
                  raceId={merc.raceId}
                  classId={merc.classId}
                  name={merc.name}
                  size="sm"
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="truncate text-xs font-black">{merc.name}</span>
                    <span className="rounded bg-[#2a1d14] px-1.5 py-0.5 text-[9px] font-bold text-amber-200">
                      {merc.facility === 'training' ? '훈련' : merc.facility === 'clinic' ? '치료' : '주점'}
                    </span>
                  </div>
                  {/* 3단 미니 바 (체력 / 피로 / 기분) */}
                  <div className="h-1.5 w-full overflow-hidden rounded-full border border-[#160d07] bg-stone-800">
                    <div className="h-full bg-emerald-500" style={{ width: `${hpPct}%` }} />
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full border border-[#160d07] bg-stone-800">
                    <div className="h-full bg-amber-400" style={{ width: `${stamPct}%` }} />
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full border border-[#160d07] bg-stone-800">
                    <div className="h-full bg-sky-500" style={{ width: `${moodPct}%` }} />
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </aside>

      {/* 중앙 6컬럼: 3층 단면 시설 보드 (TRAINING / CLINIC / LOUNGE) */}
      <section className="wood-frame flex flex-col gap-3 rounded-2xl p-3 lg:col-span-6">
        {/* 1층: TRAINING */}
        <div
          onClick={() => handleAssignToFloor('training')}
          className="relative flex min-h-[168px] cursor-pointer flex-col justify-between overflow-hidden rounded-xl border-[3px] border-[#160d07] p-3 transition hover:brightness-105"
          style={{
            background: 'linear-gradient(180deg, #8db7c8 0%, #c8d7c5 38%, #8d9c69 39%, #6d7b4d 100%)',
          }}
        >
          <div className="flex justify-center">
            <span className="ribbon-banner flex items-center gap-1.5 rounded-lg px-4 py-0.5 text-xs font-black tracking-widest">
              <Dumbbell className="h-3.5 w-3.5" /> TRAINING
            </span>
          </div>

          <div className="my-2 flex flex-wrap items-end justify-center gap-4">
            {trainingMercs.length === 0 ? (
              <span className="rounded-lg bg-black/45 px-3 py-1.5 text-xs font-bold text-amber-100">
                클릭하여 선택한 용병을 훈련장에 배정 (경험치 대폭 획득)
              </span>
            ) : (
              trainingMercs.map((m) => (
                <div key={m.id} className="flex flex-col items-center">
                  <span className="mb-1 rounded-full border-2 border-[#160d07] bg-white px-2 py-0.5 text-[10px] font-black text-[#160d07]">
                    ⚔️ 대련 중!
                  </span>
                  <CharacterAvatar raceId={m.raceId} classId={m.classId} name={m.name} size="sm" shape="circle" />
                  <span className="mt-0.5 rounded bg-[#160d07]/85 px-1.5 py-0.5 text-[10px] font-black text-amber-100">
                    {m.name} Lv.{m.level}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* 2층: CLINIC */}
        <div
          onClick={() => handleAssignToFloor('clinic')}
          className="relative flex min-h-[168px] cursor-pointer flex-col justify-between overflow-hidden rounded-xl border-[3px] border-[#160d07] p-3 transition hover:brightness-105"
          style={{
            background: 'linear-gradient(180deg, #d7c3a0 0%, #c1a37b 52%, #8e6742 53%, #6f4d2e 100%)',
          }}
        >
          <div className="flex justify-center">
            <span className="ribbon-banner flex items-center gap-1.5 rounded-lg px-4 py-0.5 text-xs font-black tracking-widest">
              <Stethoscope className="h-3.5 w-3.5 text-emerald-700" /> CLINIC
            </span>
          </div>

          <div className="my-2 flex flex-wrap items-end justify-center gap-4">
            {clinicMercs.length === 0 ? (
              <span className="rounded-lg bg-black/45 px-3 py-1.5 text-xs font-bold text-emerald-100">
                클릭하여 선택한 용병을 의무실에 배정 (부상·피로 집중 치료)
              </span>
            ) : (
              clinicMercs.map((m) => (
                <div key={m.id} className="flex flex-col items-center">
                  <span className="mb-1 rounded-full border-2 border-[#160d07] bg-emerald-100 px-2 py-0.5 text-[10px] font-black text-emerald-900">
                    💚 치료 중 (부상 {m.injury}%)
                  </span>
                  <CharacterAvatar raceId={m.raceId} classId={m.classId} name={m.name} size="sm" shape="circle" />
                  <span className="mt-0.5 rounded bg-[#160d07]/85 px-1.5 py-0.5 text-[10px] font-black text-emerald-200">
                    {m.name}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* 3층: LOUNGE (자율 행동 말풍선 연출) */}
        <div
          onClick={() => handleAssignToFloor('lounge')}
          className="relative flex min-h-[168px] cursor-pointer flex-col justify-between overflow-hidden rounded-xl border-[3px] border-[#160d07] p-3 transition hover:brightness-105"
          style={{
            background: 'linear-gradient(180deg, #6f492a 0%, #52331b 55%, #3d2412 56%, #2b180c 100%)',
          }}
        >
          <div className="flex justify-center">
            <span className="ribbon-banner flex items-center gap-1.5 rounded-lg px-4 py-0.5 text-xs font-black tracking-widest">
              <Beer className="h-3.5 w-3.5 text-amber-700" /> LOUNGE
            </span>
          </div>

          <div className="my-2 flex flex-wrap items-end justify-center gap-3.5">
            {loungeMercs.map((m) => {
              const bubble =
                m.trait === 'drunkard'
                  ? '🍺 건배!'
                  : m.trait === 'hot_blooded'
                  ? '⚔️ 한 판 붙자!'
                  : m.trait === 'loner'
                  ? '💤 zzz'
                  : m.trait === 'greedy'
                  ? '🎲 주사위!'
                  : '💬 휴식';
              return (
                <div key={m.id} className="flex flex-col items-center">
                  <span className="mb-1 rounded-full border-2 border-[#160d07] bg-white px-2 py-0.5 text-[10px] font-black text-[#160d07] shadow">
                    {bubble}
                  </span>
                  <CharacterAvatar raceId={m.raceId} classId={m.classId} name={m.name} size="sm" shape="circle" />
                  <span className="mt-0.5 rounded bg-[#160d07]/85 px-1.5 py-0.5 text-[10px] font-black text-amber-100">
                    {m.name} ({TRAIT_LABELS[m.trait].name})
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 우측 3컬럼: 갈등 상담 중재 카드 + 스태프 5직책 리스트 */}
      <aside className="flex flex-col gap-3 lg:col-span-3">
        {/* 상단 갈등 상담 중재 카드 (시안 6 우상단) */}
        <div className="wood-frame rounded-2xl p-2.5">
          <div className="parchment-board rounded-xl p-3">
            <div className="mb-2 flex items-center justify-center gap-1 text-xs font-black text-[#4d341b]">
              <HeartHandshake className="h-4 w-4 text-rose-700" />
              <span>갈등 상담 중재</span>
            </div>

            {conflicts.length === 0 ? (
              <div className="py-4 text-center text-xs font-bold text-stone-600">
                갈등 중인 용병이 없습니다
              </div>
            ) : (
              conflicts.slice(0, 1).map((rel) => {
                const a = roster.find((m) => m.id === rel.sourceId);
                const b = roster.find((m) => m.id === rel.targetId);
                if (!a || !b) return null;
                return (
                  <div key={rel.id} className="space-y-2.5 text-center">
                    <div className="flex items-center justify-center gap-2">
                      <CharacterAvatar raceId={a.raceId} classId={a.classId} name={a.name} size="sm" shape="circle" />
                      <ScrollText className="h-6 w-6 text-emerald-700" />
                      <CharacterAvatar raceId={b.raceId} classId={b.classId} name={b.name} size="sm" shape="circle" />
                    </div>
                    <div className="text-xs font-black text-rose-800">
                      {a.name} ↔ {b.name} ({rel.label} {rel.affinity})
                    </div>
                    <button
                      type="button"
                      disabled={gold < 50}
                      onClick={() => mediateConflict(rel.id)}
                      className="brass-btn min-h-[40px] w-full rounded-xl text-xs font-black disabled:opacity-40"
                    >
                      화해 주선 (-50G)
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* 하단 스태프 5직책 리스트 (시안 6 우하단) */}
        <div className="wood-frame flex-1 rounded-2xl p-2.5">
          <div className="mb-2 text-center text-xs font-black text-amber-200">
            길드 스태프 (5직책)
          </div>
          <div className="space-y-2">
            {staff.map((st) => (
              <div
                key={st.roleId}
                className="parchment-card flex items-center justify-between gap-2 rounded-xl px-2.5 py-2"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1">
                    <span className="text-xs font-black">{st.roleTitle}</span>
                    {st.hired && (
                      <div className="flex text-amber-500">
                        <Star className="h-3 w-3 fill-amber-400" />
                        <Star className="h-3 w-3 fill-amber-400" />
                      </div>
                    )}
                  </div>
                  <div className="truncate text-[10px] font-bold text-stone-700">
                    {st.hired ? `${st.name} · ${st.bonusText}` : st.bonusText}
                  </div>
                </div>

                {st.hired ? (
                  <span className="shrink-0 rounded-lg bg-emerald-700 px-2 py-1 text-[10px] font-black text-white">
                    배치됨
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={gold < st.hireCost}
                    onClick={() => hireStaff(st.roleId)}
                    className="brass-btn min-h-[36px] shrink-0 rounded-lg px-2.5 text-[10px] font-black disabled:opacity-40"
                  >
                    {st.hireCost}G
                  </button>
                )}
              </div>
            ))}
          </div>
          <div className="mt-2 text-center text-[10px] text-amber-200/70">
            {CLASSES[roster[0].classId].name} 외 {roster.length}명 지원 중
          </div>
        </div>
      </aside>
    </div>
  );
}
