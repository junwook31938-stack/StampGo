import type { ChemiCutinEvent } from '../types/battle';

interface ChemiCutinProps {
  event: ChemiCutinEvent | null;
}

const RELATION_LABEL: Record<ChemiCutinEvent['relationType'], string> = {
  lover: '연인 합동 연계기',
  best_friend: '절친 합동 연계기',
  rival: '라이벌 합동 연계기',
};

/**
 * 시안 2 기반 던파식 우측 사선 흑백 고대비 만화 집중선(스피드라인) + 황금/포인트 컬러 컷신 (1.2초 팝업).
 */
export function ChemiCutin({ event }: ChemiCutinProps) {
  if (!event) return null;

  return (
    <div
      key={event.id}
      className="pointer-events-none fixed inset-0 z-50 flex items-center justify-end overflow-hidden"
    >
      {/* 순간 황금 섬광 */}
      <div
        className="animate-cutin-flash absolute inset-0"
        style={{ backgroundColor: event.accentHex }}
      />

      {/* 우측 약 44% 대각선(사선) 흰 배경 + 검은 만화 집중선 + 굵은 검은 프레임 & 황금 테두리 */}
      <div
        className="animate-cutin-right manga-speedlines relative -mr-14 flex h-[96dvh] w-[58vw] min-w-[330px] max-w-[580px] flex-col justify-center overflow-hidden border-l-[8px] border-[#111111] px-12 sm:w-[46vw]"
        style={{
          boxShadow: `-12px 0 0 ${event.accentHex}, -26px 0 60px rgba(0,0,0,0.85)`,
        }}
      >
        {/* 사선 포인트 컬러 광채 줄기 */}
        <div
          className="absolute -left-2 top-1/2 h-4 w-full -translate-y-1/2 -rotate-12 opacity-85"
          style={{
            background: `linear-gradient(90deg, ${event.accentHex}, #fde047, transparent)`,
            boxShadow: `0 0 24px ${event.accentHex}`,
          }}
        />

        <div className="relative z-10 skew-x-[16deg] space-y-5 pr-8 text-zinc-950">
          <div className="flex items-center gap-2">
            <span
              className="inline-block border-2 border-zinc-950 px-3 py-1 text-xs font-black tracking-widest text-zinc-950 shadow-[3px_3px_0_#111]"
              style={{ backgroundColor: event.accentHex }}
            >
              {RELATION_LABEL[event.relationType]}
            </span>
            <span className="rounded border-2 border-zinc-950 bg-zinc-950 px-2 py-0.5 text-[10px] font-black text-amber-300">
              0.2x SLOW-MO
            </span>
          </div>

          {/* 흑백 잉크 초상화 엠블럼 + 황금 무기 광채 */}
          <div className="flex items-center gap-4">
            <div className="flex -space-x-4">
              {event.pairNames.map((name) => (
                <div
                  key={name}
                  className="flex h-24 w-24 flex-col items-center justify-center rounded-full border-[4px] border-zinc-950 bg-white shadow-[5px_5px_0_#111]"
                >
                  <div className="h-8 w-8 rounded-full border-[3px] border-zinc-950 bg-zinc-200" />
                  <span className="mt-1 text-xs font-black text-zinc-950">{name}</span>
                </div>
              ))}
            </div>
            <div
              className="text-5xl font-black italic tracking-tighter drop-shadow-[3px_3px_0_#111]"
              style={{ color: event.accentHex }}
            >
              CHEMI!
            </div>
          </div>

          <h2 className="text-3xl font-black leading-tight tracking-tight text-zinc-950 drop-shadow-[2px_2px_0_#ffffff] sm:text-4xl">
            {event.skillName}
          </h2>

          <p className="border-l-[5px] border-zinc-950 bg-white/85 px-3 py-2 text-sm font-black italic text-zinc-900 shadow-[4px_4px_0_#111]">
            {event.quote}
          </p>

          <div className="text-xs font-black tracking-[0.28em] text-zinc-700">
            SCREEN WIPE · {event.pairNames[0]} × {event.pairNames[1]}
          </div>
        </div>
      </div>
    </div>
  );
}
