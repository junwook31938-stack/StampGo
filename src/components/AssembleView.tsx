import { ArrowLeft, Coins, Crown, Flame, Mountain, Moon, Shield } from 'lucide-react';
import { useGameStore } from '../store/useGameStore';
import { getSealUrl } from '../utils/assetUrls';
import { CharacterAvatar } from './CharacterAvatar';

interface AssembleViewProps {
  onBack: () => void;
}

/**
 * 시안 3 기반 200턴 피날레 ASSEMBLE 화면:
 * WALL / MOUNTAIN / NIGHT 3전선 동시 배치 + 하단 로스터 + 우하단 PLAY FINALE
 */
export function AssembleView({ onBack }: AssembleViewProps) {
  const { turn, maxTurns, gold, renown, roster } = useGameStore();

  const fronts = [
    {
      id: 'wall',
      title: 'WALL',
      sub: '철벽 성문 사수전',
      sealKind: 'favored' as const,
      bg: 'from-slate-700 to-amber-950',
      icon: Shield,
      members: roster.slice(0, 3),
    },
    {
      id: 'mountain',
      title: 'MOUNTAIN',
      sub: '거인 협곡 저지선',
      sealKind: 'contested' as const,
      bg: 'from-stone-600 to-stone-900',
      icon: Mountain,
      members: roster.slice(3, 6),
    },
    {
      id: 'night',
      title: 'NIGHT',
      sub: '칠흑의 심연 기습',
      sealKind: 'perilous' as const,
      bg: 'from-indigo-900 to-slate-950',
      icon: Moon,
      members: roster.slice(6, 8),
    },
  ];

  return (
    <div className="safe-shell tavern-bg flex h-[100dvh] w-full flex-col overflow-hidden text-[#f3e6cc]">
      {/* 상단 ASSEMBLE 헤더 */}
      <header className="wood-frame flex items-center justify-between gap-3 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            className="steel-btn flex min-h-[44px] items-center gap-1.5 rounded-xl px-3 text-xs font-black"
          >
            <ArrowLeft className="h-4 w-4" /> 돌아가기
          </button>
          <div className="ribbon-banner rounded-lg px-4 py-1.5 font-mono text-sm font-black">
            TURN {turn} / {maxTurns}
          </div>
        </div>

        <div className="ribbon-banner rounded-xl px-8 py-1.5 text-lg font-black tracking-[0.2em]">
          ASSEMBLE
        </div>

        <div className="flex items-center gap-2 rounded-xl border-2 border-[#160d07] bg-[#24160d] px-3 py-2 text-xs font-black">
          <Coins className="h-4 w-4 text-amber-400" /> {gold}
          <span className="text-stone-600">|</span>
          <Crown className="h-4 w-4 text-amber-300" /> {renown}
        </div>
      </header>

      {/* 중앙 3전선 카드 (WALL / MOUNTAIN / NIGHT) */}
      <main className="mx-auto grid w-full max-w-7xl flex-1 grid-cols-1 gap-4 overflow-y-auto p-4 md:grid-cols-3">
        {fronts.map((f) => {
          const Icon = f.icon;
          return (
            <div key={f.id} className="wood-frame flex flex-col rounded-2xl p-3">
              <div className="flex justify-center">
                <span className="ribbon-banner -mt-1 flex items-center gap-1.5 rounded-lg px-5 py-0.5 text-sm font-black tracking-widest">
                  <Icon className="h-4 w-4" /> {f.title}
                </span>
              </div>

              <div
                className={`mt-2 flex h-32 items-center justify-center rounded-xl border-[2.5px] border-[#160d07] bg-gradient-to-b ${f.bg}`}
              >
                <span className="rounded-lg bg-black/50 px-3 py-1 text-xs font-black text-amber-100">
                  {f.sub}
                </span>
              </div>

              {/* 전선 밀랍 인장 포인트 */}
              <div className="relative z-10 -my-6 flex justify-center">
                <img
                  src={getSealUrl(f.sealKind)}
                  alt={f.sealKind}
                  className="h-14 w-14 object-contain drop-shadow-[0_4px_8px_rgba(0,0,0,0.5)]"
                />
              </div>

              <div className="parchment-board flex-1 rounded-xl p-4 pt-6">
                <div className="grid grid-cols-3 gap-2.5">
                  {Array.from({ length: 6 }).map((_, i) => {
                    const m = f.members[i];
                    return m ? (
                      <div key={m.id} className="flex flex-col items-center">
                        <CharacterAvatar raceId={m.raceId} classId={m.classId} name={m.name} size="sm" />
                        <span className="mt-1 text-[10px] font-black">{m.name}</span>
                      </div>
                    ) : (
                      <div
                        key={`e_${i}`}
                        className="flex h-12 items-center justify-center rounded-lg border-2 border-dashed border-[#9b7d51] text-sm font-black text-[#9b7d51]"
                      >
                        +
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          );
        })}
      </main>

      {/* 하단 바: 대기 로스터 + PLAY FINALE */}
      <footer className="wood-frame flex flex-wrap items-center justify-between gap-3 px-5 py-3">
        <div className="parchment-card flex items-center gap-2 rounded-xl px-3 py-1.5">
          {roster.slice(0, 6).map((m) => (
            <CharacterAvatar key={m.id} raceId={m.raceId} classId={m.classId} name={m.name} size="xs" />
          ))}
        </div>

        <button
          type="button"
          onClick={onBack}
          className="flex min-h-[52px] items-center gap-2 rounded-2xl border-[3px] border-[#160d07] bg-gradient-to-b from-rose-500 via-red-600 to-red-800 px-8 text-base font-black tracking-wider text-white shadow-[0_4px_0_#160d07] hover:brightness-110"
        >
          <Flame className="h-5 w-5 text-amber-300" />
          <span>PLAY FINALE</span>
        </button>
      </footer>
    </div>
  );
}
