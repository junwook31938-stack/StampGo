import type {
  ClassId,
  MercAppearance,
  MercenaryPersonality,
  RaceId,
} from '../types/game';
import { SdAvatar } from './SdAvatar';

interface CharacterAvatarProps {
  raceId: RaceId;
  classId: ClassId;
  name: string;
  id?: string;
  personality?: MercenaryPersonality;
  fatigue?: number;
  injury?: number;
  facility?: 'idle' | 'training' | 'clinic' | 'lounge';
  appearance?: MercAppearance;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  shape?: 'square' | 'circle';
  grayscale?: boolean;
  chemiMode?: boolean;
}

/**
 * 전역 공용 아바타 래퍼 — 1차 에셋(20종) 연동으로 현실 비율/임시 SVG 대신
 * 6단 모듈형 B급 SD 아바타(<SdAvatar/>)로 일괄 통일.
 */
export function CharacterAvatar(props: CharacterAvatarProps) {
  return <SdAvatar {...props} />;
}
