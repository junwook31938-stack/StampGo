import { useMemo, type CSSProperties } from 'react';
import {
  AVATAR_CANVAS_SIZE,
  AVATAR_PORTRAIT,
  AVATAR_STAGE,
  type AvatarSlotKey,
  type SlotAnchorConfig,
} from '../data/avatarAnchors';
import { useAvatarStudioStore } from '../store/useAvatarStudioStore';
import type {
  ClassId,
  MercAppearance,
  MercenaryPersonality,
  RaceId,
} from '../types/game';
import { getAvatarPartUrl } from '../utils/assetUrls';
import { buildMercAppearance } from '../utils/avatarBuilder';
import { layoutAvatar, type AvatarLayer } from '../utils/avatarLayout';

export interface SdAvatarProps {
  raceId: RaceId;
  classId: ClassId;
  name: string;
  id?: string;
  personality?: MercenaryPersonality;
  fatigue?: number;
  injury?: number;
  facility?: 'idle' | 'training' | 'clinic' | 'lounge';
  appearance?: MercAppearance;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | number;
  shape?: 'square' | 'circle' | 'none';
  /** 기본: 원형이거나 52px 이하이면 얼굴 위주(portrait), 아니면 전신(full) */
  framing?: 'full' | 'portrait';
  chemiMode?: boolean;
  grayscale?: boolean;
  className?: string;
  anchorOverrides?: Partial<Record<AvatarSlotKey, Partial<SlotAnchorConfig>>>;
  headOverride?: string;
  faceOverride?: string;
  comicFxOverride?: string;
}

const SIZE_PX: Record<'xs' | 'sm' | 'md' | 'lg' | 'xl', number> = {
  xs: 36,
  sm: 44,
  md: 64,
  lg: 96,
  xl: 144,
};

const BG_BY_CLASS: Record<ClassId, string> = {
  warrior: '#4a6b8c',
  rogue: '#4b5563',
  archer: '#3f6e49',
  mage: '#5c3c72',
  barbarian: '#7f3c2d',
};

/** 얼굴 소품과 만화 FX는 케미 컷신의 흑백 처리에서도 원색을 유지한다. */
const ACCENT_SLOTS: AvatarSlotKey[] = ['traitProp', 'comicFx'];

/**
 * 모듈형 B급 SD 아바타 공용 컴포넌트. 파츠 좌표는 전부 layoutAvatar()가 계산하고,
 * 여기서는 256×256 프레임에 앉혀 그리기만 한다.
 */
export function SdAvatar({
  raceId,
  classId,
  name,
  id,
  personality,
  fatigue,
  injury,
  facility,
  appearance: appearanceProp,
  size = 'md',
  shape = 'square',
  framing,
  chemiMode = false,
  grayscale = false,
  className = '',
  anchorOverrides,
  headOverride,
  faceOverride,
  comicFxOverride,
}: SdAvatarProps) {
  const px = typeof size === 'number' ? size : SIZE_PX[size];
  const scaleFactor = px / AVATAR_CANVAS_SIZE;
  const isPortrait = (framing ?? (shape === 'circle' || px <= 52 ? 'portrait' : 'full')) === 'portrait';

  // 사용자가 아바타 스튜디오에서 저장한 전역 오프셋 & 개별 파츠 커스텀 실시간 구독
  const globalAnchors = useAvatarStudioStore((s) => s.globalAnchors);
  const mercOverride = useAvatarStudioStore((s) => (id ? s.mercOverrides[id] : undefined));

  const mergedAnchorOverrides = useMemo(
    () => (anchorOverrides ? { ...globalAnchors, ...anchorOverrides } : globalAnchors),
    [globalAnchors, anchorOverrides]
  );

  const recipe = useMemo(
    () =>
      buildMercAppearance({
        id,
        name,
        raceId,
        classId,
        personality,
        fatigue,
        injury,
        facility,
        appearance: appearanceProp,
      }),
    [id, name, raceId, classId, personality, fatigue, injury, facility, appearanceProp, mercOverride]
  );

  const layers = useMemo(
    () =>
      layoutAvatar(
        {
          ...recipe,
          headId: headOverride ?? recipe.headId,
          faceId: faceOverride ?? recipe.faceId,
          comicFxId: comicFxOverride !== undefined ? comicFxOverride || undefined : recipe.comicFxId,
        },
        mergedAnchorOverrides
      ),
    [recipe, headOverride, faceOverride, comicFxOverride, mergedAnchorOverrides]
  );

  const renderLayer = (layer: AvatarLayer) => {
    const url = getAvatarPartUrl(layer.partId);
    const { frame } = layer;
    const isAccent = ACCENT_SLOTS.includes(layer.slot);
    const style: CSSProperties = {
      position: 'absolute',
      left: AVATAR_STAGE.footX + layer.x - layer.pivotX,
      top: AVATAR_STAGE.footY + layer.y - layer.pivotY,
      width: AVATAR_CANVAS_SIZE,
      height: AVATAR_CANVAS_SIZE,
      maxWidth: 'none',
      transformOrigin: `${layer.pivotX}px ${layer.pivotY}px`,
      transform: `rotate(${layer.rotation}rad) scale(${layer.scaleX}, ${layer.scaleY})`,
      clipPath: `inset(${frame.y0}px ${AVATAR_CANVAS_SIZE - frame.x1}px ${AVATAR_CANVAS_SIZE - frame.y1}px ${frame.x0}px)`,
      filter: isAccent
        ? undefined
        : chemiMode
        ? 'grayscale(100%) contrast(155%)'
        : grayscale
        ? 'grayscale(100%)'
        : undefined,
      pointerEvents: 'none',
    };

    if (!layer.tint) {
      return <img key={layer.key} src={url} alt="" draggable={false} style={style} />;
    }
    return (
      <div key={layer.key} style={style}>
        <div
          style={{
            position: 'absolute',
            inset: 0,
            backgroundColor: layer.tint,
            WebkitMaskImage: `url("${url}")`,
            maskImage: `url("${url}")`,
            WebkitMaskSize: '100% 100%',
            maskSize: '100% 100%',
          }}
        />
        <img
          src={url}
          alt=""
          draggable={false}
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', mixBlendMode: 'multiply' }}
        />
      </div>
    );
  };

  const bgColor = chemiMode || grayscale ? '#f4f4f5' : BG_BY_CLASS[classId];
  const frameClass =
    shape === 'none'
      ? ''
      : shape === 'circle'
      ? 'rounded-full border-[2.5px] border-[#160d07] shadow-inner'
      : 'rounded-lg border-[2.5px] border-[#160d07] shadow-inner';

  return (
    <div
      className={`relative shrink-0 overflow-hidden select-none ${frameClass} ${className}`}
      style={{
        width: px,
        height: px,
        backgroundColor: shape === 'none' ? 'transparent' : bgColor,
      }}
      title={name}
    >
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          width: AVATAR_CANVAS_SIZE,
          height: AVATAR_CANVAS_SIZE,
          transformOrigin: 'top left',
          transform: `scale(${scaleFactor})`,
        }}
      >
        <div
          style={{
            position: 'absolute',
            inset: 0,
            transformOrigin: `${AVATAR_PORTRAIT.originX}px ${AVATAR_PORTRAIT.originY}px`,
            transform: isPortrait
              ? `translateY(${AVATAR_PORTRAIT.shiftY}px) scale(${AVATAR_PORTRAIT.scale})`
              : undefined,
          }}
        >
        <div
          style={{
            position: 'absolute',
            inset: 0,
            transformOrigin: `${AVATAR_STAGE.footX}px ${AVATAR_STAGE.footY}px`,
            transform: `scale(${AVATAR_STAGE.scale})`,
          }}
        >
          {layers.map(renderLayer)}
        </div>
        </div>
      </div>
    </div>
  );
}
