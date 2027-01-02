import { STAGE_1 } from '../rules/stage';
import type { FallenMercenary } from '../types/game';
import { CharacterAvatar } from './CharacterAvatar';

/** 길드를 떠난 용병 한 명: 누가, 사망인지 은퇴인지, 왜 떠났는지 */
export function LeaverCard({ leaver }: { leaver: FallenMercenary }) {
  const { merc, fate, turn, cause } = leaver;
  const dead = fate === 'dead';
  return (
    <div
      className={`flex items-center gap-3 rounded-xl border-[3px] bg-[#fbf1da] p-3 text-[#22140a] ${
        dead ? 'border-rose-800' : 'border-amber-700'
      }`}
    >
      <CharacterAvatar merc={merc} size={76} grayscale={dead} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`rounded-md px-2 py-0.5 text-sm font-black text-white ${
              dead ? 'bg-rose-800' : 'bg-amber-700'
            }`}
          >
            {dead ? '사망' : '은퇴'}
          </span>
          <span className="text-base font-black">{merc.name}</span>
          <span className="text-xs font-bold text-stone-600">
            Lv.{merc.level} {merc.epithet}
          </span>
        </div>
        <div className="mt-1 text-sm font-black">
          {turn}턴, {cause}
        </div>
        <div className="mt-0.5 text-xs font-bold text-stone-600">
          출격 {merc.missionsCompleted ?? merc.battles}회, 처치 {merc.kills}
          {!dead && merc.injury >= STAGE_1.retireInjury ? `, 부상 한계 ${STAGE_1.retireInjury}` : ''}
        </div>
      </div>
    </div>
  );
}
