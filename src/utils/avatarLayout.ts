import {
  ARM_MARKS,
  AVATAR_CANVAS_SIZE,
  AVATAR_STAGE,
  BODY_SETS,
  BODY_SET_MARKS,
  BOOT_SOLE_Y,
  DEFAULT_FACE_MARKS,
  DEFAULT_FX_POS,
  DEFAULT_HAIR_MARKS,
  DEFAULT_HAT_MARKS,
  DEFAULT_HEAD_MARKS,
  FACE_MARKS,
  FX_FRAME_POS,
  HAIR_MARKS,
  HAT_MARKS,
  HEAD_MARKS,
  MUZZLE_PIVOT,
  PROP_OFFSETS,
  RIG,
  SLOT_Z,
  headAllowsHair,
  headIncludesRaceFeatures,
  muzzleForFace,
  type AvatarSlotKey,
  type SlotAnchorConfig,
} from '../data/avatarAnchors';
import type { MercAppearance } from '../types/game';
import { resolveHairUnderHat, resolveTraitPropUnderHat } from './avatarBuilder';

export type SlotAdjustments = Partial<Record<AvatarSlotKey, Partial<SlotAnchorConfig>>>;

/** 이미지의 일부만 쓰는 영역 (256 좌표) */
export interface LayerFrame {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** 렌더러에 독립적인 파츠 한 장의 배치. pivot(PNG 좌표)이 리그 좌표 (x, y)에 놓인다. */
export interface AvatarLayer {
  key: string;
  slot: AvatarSlotKey;
  partId: string;
  x: number;
  y: number;
  pivotX: number;
  pivotY: number;
  scaleX: number;
  scaleY: number;
  rotation: number;
  z: number;
  frame: LayerFrame;
  /** 회색조 원본에 곱할 피부색 */
  tint?: string;
  arm?: 'near' | 'far';
}

const FULL: LayerFrame = { x0: 0, y0: 0, x1: AVATAR_CANVAS_SIZE, y1: AVATAR_CANVAS_SIZE };
const HALF = AVATAR_CANVAS_SIZE / 2;

/** 사람 피부가 함께 그려져 있어 종족색 레이어(*_skin.png)를 덧씌우는 파츠 */
const SKIN_LAYER_PARTS = new Set(['outfit_barbarian', 'set_barbarian']);

const TORSO_WIDTH: Record<MercAppearance['bodyId'], number> = {
  body_standard: 1,
  body_stocky: 1.1,
  body_slim: 0.92,
};

function headFrame(headId?: string) {
  const m = (headId && HEAD_MARKS[headId]) || DEFAULT_HEAD_MARKS;
  const scale = RIG.skullWidth / m.w;
  return {
    marks: m,
    scale,
    eyeX: (m.eyeX - m.cx) * scale,
    eyeY: RIG.chinY - (m.chin - m.eyeY) * scale,
  };
}

/** 표정 한 장의 배치. 전투 중 표정 교체에도 같은 계산을 쓴다. */
export function layoutFace(recipe: MercAppearance, faceId: string): AvatarLayer {
  const head = headFrame(recipe.headId);
  const m: { eyeY: number; eyesEnd?: number } = FACE_MARKS[faceId] ?? DEFAULT_FACE_MARKS;
  const eyesOnly = head.marks.muzzle || head.marks.beard || recipe.hairId === 'hair_dwarf_beard';
  return {
    key: 'face',
    slot: 'face',
    partId: faceId,
    x: head.eyeX,
    y: head.eyeY,
    pivotX: HALF,
    pivotY: m.eyeY,
    scaleX: RIG.faceScale,
    scaleY: RIG.faceScale,
    rotation: 0,
    z: SLOT_Z.face,
    frame: eyesOnly ? { ...FULL, y1: m.eyesEnd ?? m.eyeY + 27 } : FULL,
  };
}

/** 수인 두상이면 표정에 맞는 코·입 한 장의 배치 */
export function layoutMuzzle(recipe: MercAppearance, faceId: string): AvatarLayer | undefined {
  const { marks, scale } = headFrame(recipe.headId);
  if (!marks.muzzle) return undefined;
  const s = scale * marks.muzzle.scale;
  return {
    key: 'muzzle',
    slot: 'face',
    partId: muzzleForFace(faceId),
    x: (marks.muzzle.x - marks.cx) * scale,
    y: RIG.chinY - (marks.chin - marks.muzzle.y) * scale,
    pivotX: MUZZLE_PIVOT.x,
    pivotY: MUZZLE_PIVOT.y,
    scaleX: s,
    scaleY: s,
    rotation: 0,
    z: SLOT_Z.face - 0.1,
    frame: FULL,
  };
}

/** 코믹 FX 한 장의 배치 (얼굴에 붙는 것은 눈 기준, 나머지는 프레임 모서리) */
export function layoutFx(recipe: MercAppearance, fxId: string): AvatarLayer {
  const attached = PROP_OFFSETS[fxId];
  const head = headFrame(recipe.headId);
  const pos = FX_FRAME_POS[fxId] ?? DEFAULT_FX_POS;
  const scale = attached ? attached.scale : pos.scale / AVATAR_STAGE.scale;
  return {
    key: 'comicFx',
    slot: 'comicFx',
    partId: fxId,
    x: attached ? head.eyeX + attached.dx : (pos.x - AVATAR_STAGE.footX) / AVATAR_STAGE.scale,
    y: attached ? head.eyeY + attached.dy : (pos.y - AVATAR_STAGE.footY) / AVATAR_STAGE.scale,
    pivotX: HALF,
    pivotY: HALF,
    scaleX: scale,
    scaleY: scale,
    rotation: 0,
    z: SLOT_Z.comicFx,
    frame: FULL,
  };
}

/** 스튜디오 보정을 적용한다. 배율은 pivot(관절·기준점)을 중심으로 걸린다. */
export function applyAdjustment(layer: AvatarLayer, adjustments?: SlotAdjustments): AvatarLayer {
  const a = adjustments?.[layer.slot];
  if (!a) return layer;
  const s = a.scale ?? 1;
  return {
    ...layer,
    x: layer.x + (a.dx ?? 0),
    y: layer.y + (a.dy ?? 0),
    scaleX: layer.scaleX * s,
    scaleY: layer.scaleY * s,
  };
}

/**
 * 레시피 → 배치된 레이어 목록. SdAvatar(React)와 전투·길드(PixiJS)가 공유하는 유일한 좌표 계산이다.
 */
export function layoutAvatar(recipe: MercAppearance, adjustments?: SlotAdjustments): AvatarLayer[] {
  const layers: AvatarLayer[] = [];
  const add = (
    slot: AvatarSlotKey,
    partId: string,
    at: { x: number; y: number },
    pivot: { x: number; y: number },
    scale: number,
    extra: Partial<AvatarLayer> = {}
  ) => {
    const layer: AvatarLayer = {
      key: slot,
      slot,
      partId,
      x: at.x,
      y: at.y,
      pivotX: pivot.x,
      pivotY: pivot.y,
      scaleX: scale,
      scaleY: scale,
      rotation: 0,
      z: SLOT_Z[slot],
      frame: FULL,
      ...extra,
    };
    layers.push(layer);
    if (SKIN_LAYER_PARTS.has(partId)) {
      layers.push({
        ...layer,
        key: `${layer.key}_skin`,
        partId: `${partId}_skin`,
        z: layer.z + 0.01,
        tint: recipe.skinTint,
      });
    }
  };

  const torsoW = TORSO_WIDTH[recipe.bodyId] ?? 1;
  const head = headFrame(recipe.headId);
  const skin = recipe.skinTint;

  // 등 장식: 꼬리는 뿌리(우측 끝)를 엉덩이에, 날개는 가운데를 등에
  if (recipe.backId === 'back_angel_wings') {
    add('back', recipe.backId, { x: 0, y: -92 }, { x: HALF, y: HALF }, 0.78);
  } else if (recipe.backId) {
    add('back', recipe.backId, RIG.tailRoot, { x: 228, y: 166 }, 0.5);
  }

  const bodySet = BODY_SETS[recipe.outfitId];
  const setId = bodySet && bodySet.boots === recipe.bootsId ? bodySet.setId : undefined;

  // 몸통: 마네킹의 머리(턱 위)와, 신발을 신으면 골반 아래를 잘라 쓴다
  if (!setId) add('body', recipe.bodyId, { x: RIG.torsoX, y: RIG.chinY }, { x: 135, y: 128 }, 1.02, {
    tint: skin,
    // 몸통은 목·골반 틈을 메우는 용도라 옷 실루엣보다 좁아야 한다
    scaleX: recipe.bodyId === 'body_stocky' ? 0.78 : 0.9,
    frame: { ...FULL, y0: 122, y1: recipe.bootsId ? 208 : AVATAR_CANVAS_SIZE },
  });

  const inset = (setId && bodySet.shoulder) || { dx: 0, dy: 0, spread: 0 };
  if (recipe.armsId) {
    const marks = ARM_MARKS[recipe.armsId] ?? ARM_MARKS.arm_base_idle;
    const ids = marks.needsBase ? ['arm_base_fist', recipe.armsId] : [recipe.armsId];
    const posed = recipe.armsId === 'arm_base_cheer' || recipe.armsId === 'arm_base_ready';
    ids.forEach((id, i) => {
      const m = ARM_MARKS[id] ?? ARM_MARKS.arm_base_idle;
      (['far', 'near'] as const).forEach((side) => {
        const shoulder = side === 'near' ? RIG.shoulderNear : RIG.shoulderFar;
        add(
          'arms',
          id,
          { x: RIG.torsoX + (shoulder.x + (side === 'near' ? inset.dx : -inset.dx)) * torsoW, y: shoulder.y + inset.dy },
          { x: m[side][0], y: m[side][1] },
          RIG.armScale * m.ratio,
          {
            key: `arms_${side}_${i}`,
            arm: side,
            rotation: posed ? 0 : (side === 'near' ? 1 : -1) * (RIG.armSpread + inset.spread),
            z: SLOT_Z.arms + (side === 'near' ? 0.1 : 0) + i * 0.02,
            frame: side === 'near' ? { ...FULL, x1: HALF } : { ...FULL, x0: HALF },
            tint: id.startsWith('arm_base_') ? skin : undefined,
          }
        );
      });
    });
  }

  if (recipe.bootsId && !setId) {
    add(
      'boots',
      recipe.bootsId,
      { x: RIG.torsoX, y: 0 },
      { x: HALF, y: BOOT_SOLE_Y[recipe.bootsId] ?? 205 },
      RIG.bootsScale,
      {
        scaleX: RIG.bootsScale * torsoW,
        tint: recipe.bootsId === 'leg_base_bare' ? skin : undefined,
      }
    );
  }

  if (setId) {
    const m = BODY_SET_MARKS;
    add('outfit', setId, { x: RIG.torsoX, y: 0 }, { x: m.cx, y: m.soleY }, m.scale, { scaleX: m.scale * torsoW });
  } else add('outfit', recipe.outfitId, { x: RIG.torsoX, y: RIG.collarY }, { x: 133, y: 18 }, RIG.outfitScale, {
    scaleX: RIG.outfitScale * torsoW,
  });

  if (head.marks.backHair) {
    // 긴 머리는 어깨 뒤로 넘긴다 (날개·꼬리보다는 앞)
    add(
      'head',
      `${recipe.headId}_back`,
      { x: 0, y: RIG.chinY },
      { x: head.marks.cx, y: head.marks.chin },
      head.scale,
      { key: 'head_back', z: SLOT_Z.body - 0.5, frame: { ...FULL, y0: 184 } }
    );
  }
  add('head', recipe.headId, { x: 0, y: RIG.chinY }, { x: head.marks.cx, y: head.marks.chin }, head.scale);

  if (recipe.raceHeadId && !headIncludesRaceFeatures(recipe.headId)) {
    const isSideEar = recipe.raceHeadId === 'race_ear_elf';
    add(
      'raceHead',
      recipe.raceHeadId,
      { x: 0, y: isSideEar ? head.eyeY + 6 : head.eyeY - 52 },
      { x: HALF, y: HALF },
      isSideEar ? 0.68 : 0.58
    );
  }

  // 모자 위치를 먼저 구해 챙 위로 삐져나오는 머리카락을 정확한 높이에서 자른다
  const hat = recipe.hatId ? HAT_MARKS[recipe.hatId] ?? DEFAULT_HAT_MARKS : undefined;
  const brimY = head.eyeY - RIG.browLift - (hat?.lift ?? 0);

  const hair = resolveHairUnderHat(recipe.hatId, headAllowsHair(recipe.headId) ? recipe.hairId : undefined);
  if (hair.partId) {
    const m = HAIR_MARKS[hair.partId] ?? DEFAULT_HAIR_MARKS;
    const scale = (RIG.skullWidth * 1.03) / m.w;
    const cut = hair.clipAtBrim ? m.eyeY - (head.eyeY - brimY + 3) / scale : 0;
    add('hair', hair.partId, { x: 0, y: head.eyeY }, { x: m.cx, y: m.eyeY }, scale, {
      frame: { ...FULL, y0: Math.max(0, cut) },
    });
    // 두상에 그려진 뿔이 머리카락에 묻히지 않게 뿔만 한 번 더 올린다
    if (recipe.headId.startsWith('head_tiefling_')) {
      add(
        'head',
        `${recipe.headId}_horns`,
        { x: 0, y: RIG.chinY },
        { x: head.marks.cx, y: head.marks.chin },
        head.scale,
        { key: 'horns', z: SLOT_Z.hair + 0.1 }
      );
    }
  }

  layers.push(layoutFace(recipe, recipe.faceId));
  const muzzle = layoutMuzzle(recipe, recipe.faceId);
  if (muzzle) layers.push(muzzle);

  const propId = resolveTraitPropUnderHat(recipe.hatId, recipe.traitPropId);
  if (propId === 'prop_mouth_rose') {
    // 줄기 끝을 물고 꽃은 얼굴 바깥으로 눕혀, 눈과 코를 가리지 않게 한다
    const m = head.marks.muzzle;
    const mouth = m
      ? { x: (m.x - head.marks.cx) * head.scale + 2, y: RIG.chinY - (head.marks.chin - m.y) * head.scale + 11 }
      : { x: head.eyeX + 10, y: head.eyeY + 30 };
    add('traitProp', propId, mouth, { x: 48, y: 212 }, 0.22, { scaleX: -0.22, rotation: -0.95 });
  } else if (propId) {
    const o = PROP_OFFSETS[propId] ?? { dx: 0, dy: 0, scale: 0.3 };
    add('traitProp', propId, { x: head.eyeX + o.dx, y: head.eyeY + o.dy }, { x: HALF, y: HALF }, o.scale);
  }

  if (recipe.hatId && hat) {
    if (hat.hood) {
      add('hat', recipe.hatId, { x: head.eyeX * 0.6, y: head.eyeY + 9 }, { x: hat.cx, y: hat.brimY }, 90 / hat.w);
    } else {
      add(
        'hat',
        recipe.hatId,
        { x: 0, y: brimY },
        { x: hat.cx, y: hat.brimY },
        (RIG.skullWidth * (hat.fit ?? 1)) / hat.w
      );
    }
  }

  if (recipe.comicFxId) layers.push(layoutFx(recipe, recipe.comicFxId));

  return layers.map((l) => applyAdjustment(l, adjustments)).sort((a, b) => a.z - b.z);
}
