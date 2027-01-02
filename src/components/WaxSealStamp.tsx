import type { CSSProperties } from 'react';
import { getStampUrl, type StampId } from '../utils/assetUrls';

interface WaxSealStampProps {
  stampId: StampId;
  active?: boolean;
  size?: number;
  rotateDeg?: number;
  className?: string;
}

const DEFAULT_ROTATE: Record<StampId, number> = {
  dispatch: -8,
  hire: -6,
  approve: -4,
  mediate: 4,
  inherit: -5,
  reject: -2.5,
  expired: 2.5,
  claimed: -2.2,
  victory: -8,
  defeat: -7,
  invasion: -5,
  veteran: -6,
};

/**
 * 전용 결재용 스탬프 8종 컴포넌트:
 * - 고무 인주 도장 3종(reject, expired, claimed)은 내부 닫힌 흰 배경이 투명 처리되어 아래 양피지가 비침 (±2~3° 회전)
 * - 0.18s 축소 탄성 (scale 2.2 -> 1.0) 연출 적용
 */
export function WaxSealStamp({
  stampId,
  active = true,
  size = 112,
  rotateDeg,
  className = '',
}: WaxSealStampProps) {
  if (!active) return null;

  const deg = rotateDeg ?? DEFAULT_ROTATE[stampId];
  const style: CSSProperties = {
    width: size,
    height: size,
    ['--stamp-rot' as string]: `${deg}deg`,
  };

  return (
    <img
      src={getStampUrl(stampId)}
      alt={stampId}
      draggable={false}
      style={style}
      className={`stamp-slam pointer-events-none select-none object-contain drop-shadow-[0_4px_10px_rgba(0,0,0,0.45)] ${className}`}
    />
  );
}
