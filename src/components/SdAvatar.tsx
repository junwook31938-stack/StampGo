import { useMemo, type CSSProperties } from 'react';
import { allyActionSpriteId, allyHitSpriteId, resolveAllySpriteId } from '../data/allySprites';
import {
  AVATAR_CANVAS_SIZE,
  AVATAR_PORTRAIT,
  AVATAR_STAGE,
  type AvatarSlotKey,
  type SlotAnchorConfig,
} from '../data/avatarAnchors';
import { WEAPONS } from '../data/weapons';
import { useAvatarStudioStore } from '../store/useAvatarStudioStore';
import type {
  ClassId,
  MercAppearance,
  MercenaryPersonality,
  RaceId,
} from '../types/game';
import { getAllySpriteUrl, getAvatarPartUrl, getWeaponSpriteUrl } from '../utils/assetUrls';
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
  weaponId?: string;
  /** 'action'은 기합 공격 컷, 'hit'은 피격/방어 스냅 컷 사용 */
  pose?: 'idle' | 'action' | 'hit';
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
  cleric: '#8a7a3f',
  bannerman: '#3d5a8a',
};

/** 얼굴 소품은 케미 컷신의 흑백 처리에서도 원색을 유지한다. */
const ACCENT_SLOTS: AvatarSlotKey[] = ['traitProp'];

/** 성격·컨디션에 따라 종이 인형 카드 우상단에 찰싹 붙는 미니 종이 스티커 */
function pickCardSticker(
  personality?: MercenaryPersonality,
  fatigue?: number,
  injury?: number
): string | undefined {
  if ((injury ?? 0) >= 40) return 'prop_cheek_bandage';
  if ((fatigue ?? 0) >= 75) return 'fx_gloom_cloud';
  if (!personality) return undefined;
  if (personality.combatTemperament === 'berserker') return 'fx_anger_vein';
  if (personality.combatTemperament === 'cowardly') return 'fx_sweat_drops';
  if (personality.loungeHabit === 'drunkard') return 'fx2_beer_mug';
  if (personality.loungeHabit === 'gambler') return 'fx_floating_coins';
  if (personality.quirks.includes('greedy')) return 'fx2_gold_pouch';
  if (personality.quirks.includes('nocturnal')) return 'fx2_chuuni_flame';
  return undefined;
}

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
  weaponId,
  pose = 'idle',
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
        },
        mergedAnchorOverrides
      ),
    [recipe, headOverride, faceOverride, mergedAnchorOverrides]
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

  // 일반 게임 화면은 페이퍼 스탠디(다이컷 종이 인형) + 장착 무기 컷아웃 + 성격 스티커로 표시
  const useCompletedSprite =
    !anchorOverrides && !appearanceProp && !headOverride && !faceOverride && !mercOverride;
  if (useCompletedSprite) {
    const baseSpriteId = resolveAllySpriteId({ id, raceId, classId });
    const spriteUrl = getAllySpriteUrl(
      pose === 'action'
        ? allyActionSpriteId(baseSpriteId)
        : pose === 'hit'
        ? allyHitSpriteId(baseSpriteId)
        : baseSpriteId
    );
    const spriteFilter = chemiMode
      ? 'grayscale(100%) contrast(155%) drop-shadow(0 3px 3px rgba(22,13,7,0.5))'
      : grayscale
      ? 'grayscale(100%) drop-shadow(0 2px 3px rgba(22,13,7,0.4))'
      : 'drop-shadow(0 3px 3px rgba(22,13,7,0.45))';
    const weaponSpriteKey = weaponId ? WEAPONS[weaponId]?.spriteKey : undefined;
    const showWeaponOverlay = !isPortrait && px >= 56 && Boolean(weaponSpriteKey);
    const stickerId = !isPortrait && px >= 56 ? pickCardSticker(personality, fatigue, injury) : undefined;
    return (
      <div
        className={`relative flex shrink-0 items-center justify-center overflow-hidden select-none ${frameClass} ${className}`}
        style={{
          width: px,
          height: px,
          backgroundColor: shape === 'none' ? 'transparent' : bgColor,
        }}
        title={name}
      >
        <img
          src={spriteUrl}
          alt={name}
          draggable={false}
          style={{
            width: '94%',
            height: '94%',
            objectFit: 'contain',
            transformOrigin: '50% 24%',
            transform: isPortrait ? 'scale(1.52) translateY(7%)' : undefined,
            filter: spriteFilter,
            pointerEvents: 'none',
          }}
        />
        {showWeaponOverlay && weaponSpriteKey && (
          <img
            src={getWeaponSpriteUrl(weaponSpriteKey)}
            alt=""
            draggable={false}
            style={{
              position: 'absolute',
              right: '2%',
              bottom: '2%',
              width: '40%',
              height: '40%',
              objectFit: 'contain',
              transform: 'rotate(-8deg)',
              filter: grayscale
                ? 'grayscale(100%) drop-shadow(0 2px 2px rgba(22,13,7,0.5))'
                : 'drop-shadow(0 2px 3px rgba(22,13,7,0.55))',
              pointerEvents: 'none',
            }}
          />
        )}
        {stickerId && (
          <img
            src={getAvatarPartUrl(stickerId)}
            alt=""
            draggable={false}
            style={{
              position: 'absolute',
              right: '3%',
              top: '3%',
              width: '28%',
              height: '28%',
              objectFit: 'contain',
              transform: 'rotate(8deg)',
              filter: grayscale
                ? 'grayscale(100%)'
                : 'drop-shadow(0 1px 2px rgba(22,13,7,0.55))',
              pointerEvents: 'none',
            }}
          />
        )}
      </div>
    );
  }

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
