import { useMemo } from 'react';
import {
  AVATAR_CANVAS_SIZE,
  AVATAR_FOOT_ORIGIN,
  headIncludesRaceFeatures,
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

/**
 * 256×256 마스터 캔버스 기반 모듈형 B급 SD 아바타 공용 컴포넌트 (2차 확장):
 * - head 레이어(z=3) 추가: 종족별 두상으로 회색 마네킹 머리를 완전히 교체
 * - 귀/뿔 포함 두상(head_elf_*, head_tiefling_*, head_beast_*) 장착 시 1차 raceHead 자동 숨김
 * - chemiMode: head·body·outfit·hair·hat·face에만 grayscale(100%) contrast(155%),
 *              traitProp·comicFx(1/2차)만 원색 포인트 컬러 유지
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
  headOverride,
  faceOverride,
  comicFxOverride,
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

  const activeHeadId = headOverride ?? recipe.headId;
  const activeFaceId = faceOverride ?? recipe.faceId;
  const activeComicFxId = comicFxOverride !== undefined ? comicFxOverride || undefined : recipe.comicFxId;
  const showRaceHead = !headIncludesRaceFeatures(activeHeadId) ? recipe.raceHeadId : undefined;
  // 투구(기사/드워프) 착용 시 눈을 가리는 안경/안대 소품 자동 숨김
  const hidesGlasses =
    recipe.hatId === 'hat_dwarf_helm' ||
    recipe.hatId === 'hat_knight_helm' ||
    recipe.hatId === 'hatf_dwarf_horned' ||
    recipe.hatId === 'hatf_knight_open';
  const activeTraitPropId =
    hidesGlasses && recipe.traitPropId?.startsWith('prop_eye_') ? undefined : recipe.traitPropId;
  const hideHair =
    recipe.hatId === 'hat_assassin_hood' ||
    recipe.hatId === 'hatf_assassin_hood' ||
    recipe.hatId === 'hatf_cleric_coif';

  const slots: { key: AvatarSlotKey; partId?: string; isAccent?: boolean }[] = [
    { key: 'back', partId: recipe.backId },
    { key: 'body', partId: recipe.bodyId },
    { key: 'boots', partId: recipe.bootsId },
    { key: 'outfit', partId: recipe.outfitId },
    { key: 'arms', partId: recipe.armsId },
    { key: 'head', partId: activeHeadId },
    { key: 'raceHead', partId: showRaceHead },
    { key: 'hair', partId: hideHair ? undefined : recipe.hairId },
    { key: 'face', partId: activeFaceId },
    { key: 'traitProp', partId: activeTraitPropId, isAccent: true },
    { key: 'hat', partId: recipe.hatId },
    { key: 'comicFx', partId: activeComicFxId, isAccent: true },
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

    const needsSkinTint =
      slot === 'body' ||
      (slot === 'arms' && partId.startsWith('arm_base_')) ||
      (slot === 'boots' && partId === 'leg_base_bare');

    if (needsSkinTint) {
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
            // head_* 종족 두상이 별도로 얹히므로 마네킹 머리(상단 54%)를 잘라 뒤통수 삐져나옴 방지
            clipPath: slot === 'body' && activeHeadId ? 'inset(54% 0 0 0)' : undefined,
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
