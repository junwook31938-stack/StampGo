import type { Mercenary } from '../types/game';
import { SdAvatar, type SdAvatarProps } from './SdAvatar';

/** 외형 레시피에 영향을 주는 용병 필드 전체 */
type MercLook = Pick<Mercenary, 'id' | 'name' | 'raceId' | 'classId'> &
  Partial<Pick<Mercenary, 'personality' | 'fatigue' | 'injury' | 'facility' | 'weaponId'>>;

type CharacterAvatarProps = Pick<
  SdAvatarProps,
  'size' | 'shape' | 'framing' | 'grayscale' | 'chemiMode' | 'pose'
> & {
  merc: MercLook;
};

/**
 * 용병 아바타 공용 래퍼. 필드를 하나씩 넘기면 빠뜨린 id·성격 때문에 화면마다 얼굴이 달라지므로
 * 용병 객체를 통째로 받는다.
 */
export function CharacterAvatar({ merc, ...view }: CharacterAvatarProps) {
  return (
    <SdAvatar
      id={merc.id}
      name={merc.name}
      raceId={merc.raceId}
      classId={merc.classId}
      personality={merc.personality}
      fatigue={merc.fatigue}
      injury={merc.injury}
      facility={merc.facility}
      weaponId={merc.weaponId}
      {...view}
    />
  );
}
