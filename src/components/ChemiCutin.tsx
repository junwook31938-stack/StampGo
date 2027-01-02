import type { ChemiCutinEvent } from '../types/battle';
import { useGameStore } from '../store/useGameStore';
import { getAvatarPartUrl } from '../utils/assetUrls';
import { SdAvatar } from './SdAvatar';

interface ChemiCutinProps {
  event: ChemiCutinEvent | null;
}

const RELATION_LABEL: Record<ChemiCutinEvent['relationType'], string> = {
  lover: '연인 합동 연계기',
  best_friend: '절친 합동 연계기',
  rival: '라이벌 합동 연계기',
};

const RELATION_FX: Record<ChemiCutinEvent['relationType'], string> = {
  lover: 'fx_hearts',
  best_friend: 'fx2_star_burst',
  rival: 'fx2_clang_spark',
};

/**
 * docs/ui_refs/ref_chemi_cutin.png 참고 케미 컷신:
 * - 우측 사선 흑백 만화 집중선 + 스크린톤 오버레이
 * - <SdAvatar chemiMode /> 확대 렌더링: 몸통·복장·머리만 grayscale(100%) contrast(155%),
 *   traitProp 레이어와 머리 위 만화 효과만 원색 포인트 컬러 유지!
 */
export function ChemiCutin({ event }: ChemiCutinProps) {
  const roster = useGameStore((s) => s.roster);
  if (!event) return null;

  const pairMeta = event.pairMeta ?? [
    { raceId: 'human' as const, classId: 'warrior' as const, name: event.pairNames[0] },
    { raceId: 'elf' as const, classId: 'archer' as const, name: event.pairNames[1] },
  ];

  return (
    <div
      key={event.id}
      className="pointer-events-none fixed inset-0 z-50 flex items-center justify-end overflow-hidden"
    >
      {/* 순간 황금/포인트 섬광 */}
      <div
        className="animate-cutin-flash absolute inset-0"
        style={{ backgroundColor: event.accentHex }}
      />

      {/* 우측 사선 만화 집중선 + 스크린톤 */}
      <div
        className="animate-cutin-right manga-speedlines relative -mr-14 flex h-[56dvh] w-[44vw] min-w-[340px] max-w-[500px] flex-col justify-center overflow-hidden border-l-[8px] border-[#111111] px-10 sm:w-[36vw]"
        style={{
          boxShadow: `-12px 0 0 ${event.accentHex}, -20px 0 32px rgba(0,0,0,0.3)`,
        }}
      >
        <div className="screentone-overlay pointer-events-none absolute inset-0 opacity-60" />
        <img
          src={getAvatarPartUrl('fx2_speed_lines')}
          alt=""
          draggable={false}
          className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-55 mix-blend-multiply"
        />

        {/* 사선 포인트 컬러 광채 줄기 */}
        <div
          className="absolute -left-2 top-1/2 h-5 w-full -translate-y-1/2 -rotate-12 opacity-90"
          style={{
            background: `linear-gradient(90deg, ${event.accentHex}, #fde047, transparent)`,
            boxShadow: `0 0 28px ${event.accentHex}`,
          }}
        />

        <div className="relative z-10 skew-x-[16deg] space-y-3 pr-8 text-zinc-950">
          <div className="flex items-center gap-2">
            <span
              className="inline-block border-2 border-zinc-950 px-3 py-1 text-xs font-black tracking-widest text-zinc-950 shadow-[3px_3px_0_#111]"
              style={{ backgroundColor: event.accentHex }}
            >
              {RELATION_LABEL[event.relationType]}
            </span>
          </div>

          {/* 흑백 고대비 SD 아바타 2인 + 원색 소품/만화 FX */}
          <div className="flex items-end gap-3">
            <div className="flex -space-x-6">
              {pairMeta.slice(0, 2).map((p) => (
                <div key={p.name} className="relative flex flex-col items-center">
                  <img
                    src={getAvatarPartUrl(RELATION_FX[event.relationType])}
                    alt=""
                    className="absolute -top-12 left-1/2 z-10 h-16 w-16 -translate-x-1/2 object-contain"
                  />
                  <div className="overflow-hidden rounded-2xl border-[4px] border-zinc-950 bg-white shadow-[6px_6px_0_#111]">
                    <SdAvatar
                      id={p.id}
                      raceId={p.raceId}
                      classId={p.classId}
                      name={p.name}
                      personality={roster.find((m) => m.id === p.id)?.personality}
                      weaponId={roster.find((m) => m.id === p.id)?.weaponId}
                      pose="action"
                      size={108}
                      shape="none"
                      chemiMode
                    />
                  </div>
                  <span className="-mt-3 rounded border-2 border-zinc-950 bg-zinc-950 px-2 py-0.5 text-xs font-black text-white">
                    {p.name}
                  </span>
                </div>
              ))}
            </div>
            <div
              className="pb-6 text-4xl font-black italic tracking-tighter drop-shadow-[3px_3px_0_#111] sm:text-5xl"
              style={{ color: event.accentHex }}
            >
              합동!
            </div>
          </div>

          <h2 className="text-2xl font-black leading-tight tracking-tight text-zinc-950 drop-shadow-[2px_2px_0_#ffffff] sm:text-3xl">
            {event.skillName}
          </h2>

          <p className="border-l-[5px] border-zinc-950 bg-white/90 px-3 py-2 text-sm font-black italic text-zinc-900 shadow-[4px_4px_0_#111]">
            {event.quote}
          </p>

        </div>
      </div>
    </div>
  );
}
