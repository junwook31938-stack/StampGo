import { Container, Rectangle, Sprite, Texture } from 'pixi.js';
import { AVATAR_CANVAS_SIZE } from '../data/avatarAnchors';
import type { MercAppearance } from '../types/game';
import {
  applyAdjustment,
  layoutAvatar,
  layoutFace,
  layoutFx,
  layoutMuzzle,
  type AvatarLayer,
  type SlotAdjustments,
} from '../utils/avatarLayout';

type GetTexture = (partId: string) => Texture | undefined;

/** 어깨 관절이 원점인 팔. rotation 0 = 아래로 늘어뜨린 자세. */
export interface PixiArm {
  joint: Container;
  restRotation: number;
}

export interface PixiAvatar {
  /** 원점 = 두 발 사이 지면, 단위 = 리그 좌표 */
  container: Container;
  near?: PixiArm;
  far?: PixiArm;
  setFace: (faceId: string) => void;
  setFx: (fxId: string | undefined) => void;
}

// 잘라 쓰는 텍스처는 원본 source를 구독하므로 매번 만들지 않고 재사용한다
const frameCache = new WeakMap<Texture, Map<string, Texture>>();

function framedTexture(tex: Texture, f: AvatarLayer['frame']): Texture {
  if (f.x0 === 0 && f.y0 === 0 && f.x1 === AVATAR_CANVAS_SIZE && f.y1 === AVATAR_CANVAS_SIZE) return tex;
  const key = `${f.x0},${f.y0},${f.x1},${f.y1}`;
  let byFrame = frameCache.get(tex);
  if (!byFrame) frameCache.set(tex, (byFrame = new Map()));
  let framed = byFrame.get(key);
  if (!framed) {
    const k = tex.width / AVATAR_CANVAS_SIZE;
    framed = new Texture({
      source: tex.source,
      frame: new Rectangle(f.x0 * k, f.y0 * k, (f.x1 - f.x0) * k, (f.y1 - f.y0) * k),
    });
    byFrame.set(key, framed);
  }
  return framed;
}

function applyLayer(spr: Sprite, tex: Texture, layer: AvatarLayer): void {
  const { frame } = layer;
  const k = AVATAR_CANVAS_SIZE / tex.width;
  spr.texture = framedTexture(tex, frame);
  spr.anchor.set(
    (layer.pivotX - frame.x0) / (frame.x1 - frame.x0),
    (layer.pivotY - frame.y0) / (frame.y1 - frame.y0)
  );
  spr.position.set(layer.x, layer.y);
  spr.scale.set(layer.scaleX * k, layer.scaleY * k);
  spr.rotation = layer.rotation;
  spr.zIndex = layer.z;
  spr.tint = layer.tint ?? 0xffffff;
}

/** layoutAvatar() 결과를 Pixi 컨테이너로 조립한다 (전투·길드 공용). */
export function buildPixiAvatar(
  recipe: MercAppearance,
  getTexture: GetTexture,
  adjustments?: SlotAdjustments
): PixiAvatar {
  const container = new Container();
  container.sortableChildren = true;
  const arms: { near?: PixiArm; far?: PixiArm } = {};
  let faceSprite: Sprite | undefined;
  let muzzleSprite: Sprite | undefined;
  let fxSprite: Sprite | undefined;

  for (const layer of layoutAvatar(recipe, adjustments)) {
    const tex = getTexture(layer.partId);
    if (!tex) continue;
    const spr = new Sprite();
    applyLayer(spr, tex, layer);
    if (layer.arm) {
      let arm = arms[layer.arm];
      if (!arm) {
        const joint = new Container();
        joint.position.set(layer.x, layer.y);
        joint.rotation = layer.rotation;
        joint.zIndex = layer.z;
        container.addChild(joint);
        arm = arms[layer.arm] = { joint, restRotation: layer.rotation };
      }
      spr.position.set(0, 0);
      spr.rotation = 0;
      arm.joint.addChild(spr);
      continue;
    }
    container.addChild(spr);
    if (layer.key === 'face') faceSprite = spr;
    if (layer.key === 'muzzle') muzzleSprite = spr;
    if (layer.slot === 'comicFx') fxSprite = spr;
  }

  const swap = (spr: Sprite, layer: AvatarLayer) => {
    const tex = getTexture(layer.partId);
    if (tex) applyLayer(spr, tex, applyAdjustment(layer, adjustments));
  };

  return {
    container,
    ...arms,
    setFace: (faceId) => {
      if (faceSprite) swap(faceSprite, layoutFace(recipe, faceId));
      const muzzle = layoutMuzzle(recipe, faceId);
      if (muzzleSprite && muzzle) swap(muzzleSprite, muzzle);
    },
    setFx: (fxId) => {
      if (!fxId) {
        if (fxSprite) fxSprite.visible = false;
        return;
      }
      if (!fxSprite) container.addChild((fxSprite = new Sprite()));
      swap(fxSprite, layoutFx(recipe, fxId));
      fxSprite.visible = true;
    },
  };
}
