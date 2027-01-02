import { useState } from 'react';
import { Coins, Home, RotateCcw, Skull, Swords, Trophy, Users } from 'lucide-react';
import { STAGE_1 } from '../rules/stage';
import { useGameStore } from '../store/useGameStore';
import type { StageFailReason } from '../types/game';
import { CharacterAvatar } from './CharacterAvatar';

const FAIL_TEXT: Record<StageFailReason, { title: string; desc: string }> = {
  bankrupt: { title: '길드 파산', desc: '급여를 두 번 연속 지급하지 못해 길드가 문을 닫았습니다.' },
  no_mercs: { title: '길드 해산', desc: '남은 용병도, 새로 고용할 돈도 없습니다.' },
  timeout: {
    title: '기한 초과',
    desc: `${STAGE_1.endTurn}턴 안에 ${STAGE_1.boss.name}를 쓰러뜨리지 못했습니다.`,
  },
};

/** 스테이지가 끝났을 때의 결과 화면 (승리·패배 공용) */
export function StageResultView() {
  const turn = useGameStore((s) => s.turn);
  const gold = useGameStore((s) => s.gold);
  const roster = useGameStore((s) => s.roster);
  const fallen = useGameStore((s) => s.fallen);
  const stats = useGameStore((s) => s.stageStats);
  const status = useGameStore((s) => s.stageStatus);
  const failReason = useGameStore((s) => s.stageFailReason);
  const newGame = useGameStore((s) => s.newGame);
  const setShowMainMenu = useGameStore((s) => s.setShowMainMenu);
  const [confirming, setConfirming] = useState(false);

  const cleared = status === 'cleared';
  const fail = FAIL_TEXT[failReason ?? 'timeout'];
  const cells = [
    { icon: Swords, label: '출격', value: `${stats.sorties}회 (${stats.wins}승 ${stats.losses}패)` },
    { icon: Coins, label: '의뢰 수입 / 급여', value: `${stats.goldEarned}G / ${stats.wagesPaid}G` },
    { icon: Users, label: '남은 용병', value: `${roster.length}명` },
    { icon: Skull, label: '떠난 용병', value: `${fallen.length}명` },
  ];

  return (
    <div className="flex h-[100dvh] w-full items-center justify-center overflow-y-auto bg-[#ecd9b0] p-4">
      <div className="parchment-board w-full max-w-3xl rounded-2xl border-[3px] border-[#8c6b3d] p-6">
        <div className="flex flex-col items-center gap-2 text-center">
          {cleared ? (
            <Trophy className="h-12 w-12 text-amber-600" />
          ) : (
            <Skull className="h-12 w-12 text-rose-800" />
          )}
          <div className="text-xs font-black text-[#6b4d2a]">
            스테이지 {STAGE_1.number} · {STAGE_1.title} · {turn}턴
          </div>
          <h1 className="text-3xl font-black text-[#22140a]">
            {cleared ? '스테이지 클리어!' : fail.title}
          </h1>
          <p className="text-sm font-bold text-stone-700">
            {cleared
              ? `${STAGE_1.boss.name}를 쓰러뜨렸습니다. 다음 스테이지는 아직 준비 중입니다.`
              : fail.desc}
          </p>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {cells.map(({ icon: Icon, label, value }) => (
            <div key={label} className="parchment-card flex flex-col items-center rounded-xl p-3 text-center">
              <Icon className="h-5 w-5 text-amber-800" />
              <span className="mt-1 text-[11px] font-bold text-stone-600">{label}</span>
              <span className="text-sm font-black text-[#22140a]">{value}</span>
            </div>
          ))}
        </div>
        <div className="mt-2 text-center text-xs font-bold text-stone-700">남은 골드 {gold}G</div>

        {fallen.length > 0 && (
          <div className="mt-4">
            <h2 className="mb-2 text-sm font-black text-[#4d351d]">길드를 떠난 용병</h2>
            <div className="grid max-h-56 grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2">
              {fallen.map((f) => (
                <div key={f.merc.id} className="parchment-card flex items-center gap-2.5 rounded-xl p-2">
                  <CharacterAvatar merc={f.merc} size="xs" shape="circle" />
                  <div className="min-w-0 text-xs">
                    <div className="font-black text-[#22140a]">
                      {f.merc.name} Lv.{f.merc.level} (
                      {f.fate === 'dead'
                        ? '사망'
                        : f.fate === 'dismissed'
                        ? '해고'
                        : f.fate === 'sold'
                        ? '이적'
                        : '은퇴'}
                      )
                    </div>
                    <div className="truncate font-bold text-stone-600" title={f.cause}>
                      {f.turn}턴 {f.cause}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => (confirming ? newGame() : setConfirming(true))}
            className="brass-btn flex min-h-[50px] items-center gap-2 rounded-xl px-8 text-base font-black"
          >
            <RotateCcw className="h-5 w-5" />
            {confirming ? '한 번 더 누르면 처음부터 시작합니다' : '새 게임'}
          </button>
          <button
            type="button"
            onClick={() => setShowMainMenu(true)}
            className="steel-btn flex min-h-[50px] items-center gap-2 rounded-xl px-6 text-base font-black"
          >
            <Home className="h-5 w-5" />
            메인 메뉴로
          </button>
        </div>
      </div>
    </div>
  );
}
