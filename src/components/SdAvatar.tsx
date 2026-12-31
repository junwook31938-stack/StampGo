import { useMemo } from 'react';
import {
  AVATAR_CANVAS_SIZE,
  AVATAR_FOOT_ORIGIN,
  resolveSlotAnchor,
  type AvatarSlotKey,
  type SlotAnchorConfig,
} from '../data/avatarAnchors';
import type {
  ClassId,
  MercAppearance,
  MercenaryPersonality,
  RaceId,
} from '../types/game';
import { getAvatarPartUrl } from '../utils/assetUrls';
import { buildMercAppearance } from '../utils/avatarBuilder';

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
  chemiMode?: boolean;
  grayscale?: boolean;
  className?: string;
  anchorOverrides?: Partial<Record<AvatarSlotKey, Partial<SlotAnchorConfig>>>;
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

/**
 * 256×256 마스터 캔버스 기반 모듈형 B급 SD 아바타 공용 컴포넌트.
 * - 발바닥 원점 (128, 230) = 로컬 (0, 0) 기준으로 각 파츠를 Z순서대로 조합
 * - body_* 레이어에 CSS mask-image + multiply 블렌드로 skinTint 착색
 * - chemiMode: 몸통·복장·머리 레이어에만 흑백 고대비(grayscale + contrast) 적용,
 *              traitProp / comicFx 레이어만 원색 포인트 컬러 유지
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
  chemiMode = false,
  grayscale = false,
  className = '',
  anchorOverrides,
}: SdAvatarProps) {
  const px = typeof size === 'number' ? size : SIZE_PX[size];
  const scaleFactor = px / AVATAR_CANVAS_SIZE;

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
    [id, name, raceId, classId, personality, fatigue, injury, facility, appearanceProp]
  );

  const slots: { key: AvatarSlotKey; partId?: string; isAccent?: boolean }[] = [
    { key: 'back', partId: recipe.backId },
    { key: 'body', partId: recipe.bodyId },
    { key: 'outfit', partId: recipe.outfitId },
    { key: 'raceHead', partId: recipe.raceHeadId },
    { key: 'hair', partId: recipe.hatId === 'hat_assassin_hood' ? undefined : recipe.hairId },
    { key: 'face', partId: recipe.faceId },
    { key: 'traitProp', partId: recipe.traitPropId, isAccent: true },
    { key: 'hat', partId: recipe.hatId },
    { key: 'comicFx', partId: recipe.comicFxId, isAccent: true },
  ];

  const renderSlotLayer = (slot: AvatarSlotKey, partId?: string, isAccent?: boolean) => {
    if (!partId) return null;
    const cfg = resolveSlotAnchor(slot, partId, recipe.bodyId, anchorOverrides);
    const url = getAvatarPartUrl(partId);
    const left = AVATAR_FOOT_ORIGIN.x + cfg.dx;
    const top = AVATAR_FOOT_ORIGIN.y + cfg.dy;
    const sx = (cfg.scaleX ?? 1) * cfg.scale;
    const sy = cfg.scale;
    const layerFilter =
      chemiMode && !isAccent
        ? 'grayscale(100%) contrast(155%)'
        : grayscale && !isAccent
        ? 'grayscale(100%)'
        : undefined;

    if (slot === 'body') {
      // CSS mask-image로 피부색을 깔끔하게 입히고 원본 명암/외곽선을 multiply로 합성
      return (
        <div
          key={slot}
          style={{
            position: 'absolute',
            left,
            top,
            width: AVATAR_CANVAS_SIZE,
            height: AVATAR_CANVAS_SIZE,
            zIndex: cfg.zIndex,
            transformOrigin: `${cfg.anchorX * 100}% ${cfg.anchorY * 100}%`,
            transform: `translate(${-cfg.anchorX * 100}%, ${-cfg.anchorY * 100}%) scale(${sx}, ${sy})`,
            filter: layerFilter,
          }}
        >
          <div
            style={{
              position: 'absolute',
              inset: 0,
              backgroundColor: recipe.skinTint,
              WebkitMaskImage: `url("${url}")`,
              maskImage: `url("${url}")`,
              WebkitMaskSize: 'contain',
              maskSize: 'contain',
              WebkitMaskRepeat: 'no-repeat',
              maskRepeat: 'no-repeat',
              WebkitMaskPosition: 'center',
              maskPosition: 'center',
            }}
          />
          <img
            src={url}
            alt=""
            draggable={false}
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              objectFit: 'contain',
              mixBlendMode: 'multiply',
            }}
          />
        </div>
      );
    }

    return (
      <img
        key={slot}
        src={url}
        alt=""
        draggable={false}
        style={{
          position: 'absolute',
          left,
          top,
          width: AVATAR_CANVAS_SIZE,
          height: AVATAR_CANVAS_SIZE,
          objectFit: 'contain',
          zIndex: cfg.zIndex,
          transformOrigin: `${cfg.anchorX * 100}% ${cfg.anchorY * 100}%`,
          transform: `translate(${-cfg.anchorX * 100}%, ${-cfg.anchorY * 100}%) scale(${sx}, ${sy})`,
          filter: layerFilter,
          pointerEvents: 'none',
        }}
      />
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
        {slots.map((s) => renderSlotLayer(s.key, s.partId, s.isAccent))}
      </div>
    </div>
  );
}
