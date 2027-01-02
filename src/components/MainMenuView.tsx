import { useState } from 'react';
import {
  BookOpen,
  Coins,
  Compass,
  Package,
  Play,
  RotateCcw,
  Shield,
  Swords,
  Users,
} from 'lucide-react';
import { STAGE_1 } from '../rules/stage';
import { useGameStore } from '../store/useGameStore';
import { CharacterAvatar } from './CharacterAvatar';
import { WaxSealStamp } from './WaxSealStamp';

const GUIDE_CARDS = [
  {
    step: '①',
    title: '수배서 확인 & 편성 출격',
    desc: '빈 역할을 내 용병으로 채워 출격 도장을 찍으면 전장(X·Y·높이)에서 자동 전투가 펼쳐집니다.',
    icon: Swords,
  },
  {
    step: '②',
    title: '길드 본부 관리',
    desc: '용병의 피로·부상을 돌보고, 상점에서 산 보급품을 가방에서 꺼내 드래그·선택 사용해 컨디션을 회복하세요.',
    icon: Shield,
  },
  {
    step: '③',
    title: '대륙 사건 & 첩보실 해독',
    desc: '축제·한파·기근·마물·전쟁 시세를 읽고, 첩보실·스카우트로 미확인 적(?)의 정체를 해독하세요.',
    icon: Compass,
  },
  {
    step: '④',
    title: '산적왕 추적 & 총력 출격',
    desc: '추적도 100% 또는 35턴에 해금되는 3전선 보스전에서 양익을 제압해 본진을 약화시키세요.',
    icon: Users,
  },
] as const;

export function MainMenuView() {
  const turn = useGameStore((s) => s.turn);
  const gold = useGameStore((s) => s.gold);
  const roster = useGameStore((s) => s.roster);
  const bossClues = useGameStore((s) => s.bossClues);
  const stageStats = useGameStore((s) => s.stageStats);
  const lootBag = useGameStore((s) => s.lootBag);
  const consumableBag = useGameStore((s) => s.consumableBag);
  const expeditions = useGameStore((s) => s.expeditions);
  const setShowMainMenu = useGameStore((s) => s.setShowMainMenu);
  const newGame = useGameStore((s) => s.newGame);

  const [confirmNewGame, setConfirmNewGame] = useState(false);
  const [showGuide, setShowGuide] = useState(false);

  const hasActiveBattle = expeditions.some((e) => e.phase === 'arrived');
  const hasProgress =
    turn > 1 ||
    stageStats.sorties > 0 ||
    gold !== STAGE_1.startGold ||
    lootBag.length > 0 ||
    consumableBag.length > 0;

  const summaryItems = [
    { icon: Compass, label: '진행', value: `스테이지 ${STAGE_1.number} · ${turn}/${STAGE_1.endTurn}턴` },
    { icon: Coins, label: '골드', value: `${gold.toLocaleString()}G` },
    { icon: Users, label: '용병', value: `${roster.length}명` },
    { icon: Swords, label: '산적왕 추적', value: `${bossClues}%` },
    { icon: Package, label: '보급 가방', value: `${consumableBag.length}개` },
  ];

  const handleNewGameClick = () => {
    if (!hasProgress) {
      newGame();
      return;
    }
    setConfirmNewGame(true);
  };

  return (
    <div className="tavern-bg relative flex h-[100dvh] w-full flex-col items-center justify-center overflow-y-auto px-4 py-6 text-[#22140a]">
      <div className="wood-frame my-auto w-full max-w-4xl rounded-2xl p-3 shadow-2xl">
        <div className="parchment-board relative overflow-hidden rounded-xl border-[2.5px] border-[#8c6b3d] px-6 py-7 sm:px-10 sm:py-8">
          {/* 상단 타이틀 + 왁스 실 도장 */}
          <div className="flex flex-col items-center gap-2 text-center sm:flex-row sm:justify-between sm:text-left">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-2 rounded-full border border-[#9e7d4f] bg-[#efe0be] px-3 py-0.5 text-xs font-black tracking-wide text-[#5c3e1e]">
                STAMP &amp; GO · 용병 길드 매니징 오토 배틀러
              </div>
              <h1 className="text-4xl font-black tracking-tight text-[#22140a] sm:text-5xl">
                도장 찍고 출격!
              </h1>
            </div>

            <div className="shrink-0">
              <WaxSealStamp stampId="dispatch" size={76} />
            </div>
          </div>

          {/* 길드 용병 행렬 미리보기 */}
          <section className="parchment-card mt-6 rounded-xl border-2 border-[#bfa170] p-3.5">
            <div className="mb-2 flex items-center justify-between text-xs font-black text-[#5c3e1e]">
              <span>길드 주점 대기 중</span>
              <span>총 {roster.length}명 소속</span>
            </div>
            {roster.length === 0 ? (
              <div className="py-4 text-center text-sm font-bold text-stone-600">
                아직 고용된 용병이 없습니다.
              </div>
            ) : (
              <div className="flex items-center gap-3 overflow-x-auto pb-1">
                {roster.slice(0, 6).map((m) => (
                  <div
                    key={m.id}
                    className="flex shrink-0 flex-col items-center gap-1 rounded-xl border border-[#c9ac7c] bg-[#fbf1da] px-2.5 py-2"
                  >
                    <CharacterAvatar merc={m} size="md" />
                    <span className="max-w-[76px] truncate rounded bg-[#efe0be] px-2 py-0.5 text-xs font-black text-[#22140a]">
                      {m.name}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* 저장 상태 요약 카드 */}
          <section className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
            {summaryItems.map(({ icon: Icon, label, value }) => (
              <div
                key={label}
                className="parchment-card flex flex-col items-center justify-center rounded-xl border border-[#bfa170] px-2.5 py-2.5 text-center"
              >
                <Icon className="h-4 w-4 text-[#7a5429]" />
                <span className="mt-1 text-[11px] font-bold text-stone-600">{label}</span>
                <span className="text-xs font-black text-[#22140a] sm:text-sm">{value}</span>
              </div>
            ))}
          </section>

          {/* 핵심 버튼 영역 */}
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            {hasActiveBattle ? (
              <button
                type="button"
                onClick={() => setShowMainMenu(false)}
                className="brass-btn flex min-h-[52px] items-center gap-2 rounded-xl px-7 text-base font-black shadow-lg"
              >
                <Swords className="h-5 w-5" />
                ⚔️ 진행 중인 전투 이어서 하기
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowMainMenu(false)}
                className="brass-btn flex min-h-[52px] items-center gap-2 rounded-xl px-7 text-base font-black shadow-lg"
              >
                <Play className="h-5 w-5" />
                {hasProgress ? '이어서 하기' : '길드 출근하기'}
              </button>
            )}

            <button
              type="button"
              onClick={handleNewGameClick}
              className="steel-btn flex min-h-[52px] items-center gap-2 rounded-xl px-6 text-sm font-black"
            >
              <RotateCcw className="h-4 w-4" />
              새로 시작
            </button>

            <button
              type="button"
              onClick={() => setShowGuide((prev) => !prev)}
              className="flex min-h-[52px] items-center gap-2 rounded-xl border-[2.5px] border-[#160d07] bg-[#efe0be] px-5 text-sm font-black text-[#22140a] shadow-[0_3px_0_#160d07] transition hover:bg-[#e5d1a3]"
            >
              <BookOpen className="h-4 w-4" />
              게임 규칙 · 가이드
            </button>
          </div>

          {/* 새로 시작 2단계 인라인 확인 */}
          {confirmNewGame && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-amber-700 bg-amber-100 px-4 py-3 text-sm font-black text-amber-950">
              <span>현재 진행({turn}턴)을 초기화하고 1턴부터 새로 시작할까요?</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmNewGame(false)}
                  className="rounded-lg border border-stone-500 bg-stone-200 px-3 py-1.5 text-xs font-black text-stone-800 hover:bg-stone-300"
                >
                  취소
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmNewGame(false);
                    newGame();
                  }}
                  className="rounded-lg border-2 border-rose-900 bg-rose-700 px-3 py-1.5 text-xs font-black text-white hover:bg-rose-800"
                >
                  초기화 후 시작
                </button>
              </div>
            </div>
          )}

          {/* 게임 규칙 · 가이드 토글 카드 */}
          {showGuide && (
            <section className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {GUIDE_CARDS.map(({ step, title, desc, icon: Icon }) => (
                <div
                  key={step}
                  className="parchment-card flex items-start gap-3 rounded-xl border-2 border-[#bfa170] p-3"
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#9e7d4f] bg-[#efe0be] text-[#5c3e1e]">
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-black text-[#22140a]">
                      {step} {title}
                    </div>
                    <p className="mt-0.5 text-xs font-bold leading-snug text-stone-700">
                      {desc}
                    </p>
                  </div>
                </div>
              ))}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
