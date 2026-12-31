import {
  Application,
  Assets,
  Container,
  Graphics,
  RenderTexture,
  Sprite,
  Text,
  TextStyle,
  Texture,
  TilingSprite,
} from 'pixi.js';
import {
  AVATAR_CANVAS_SIZE,
  headIncludesRaceFeatures,
  resolveSlotAnchor,
} from '../data/avatarAnchors';
import { TERRAINS } from '../data/terrains';
import type { BattleProp, BattleUnit, FloorDecal, SlashVfx } from '../types/battle';
import type { TerrainId, WeaponStyle } from '../types/game';
import {
  getAvatarPartUrl,
  getEnemySpriteUrl,
  getNpcSpriteUrl,
  getPropSpriteUrl,
  getTileUrl,
  getVfxUrl,
  getWeaponSpriteUrl,
} from '../utils/assetUrls';
import { buildMercAppearance } from '../utils/avatarBuilder';
import type { BattleSimulator } from './BattleSimulator';

interface UnitVisual {
  root: Container;
  bodyGroup: Container;
  bodyGfx?: Graphics;
  enemySprite?: Sprite;
  faceSprite?: Sprite;
  fxSprite?: Sprite;
  defaultFaceId?: string;
  currentFaceId?: string;
  defaultFxId?: string;
  currentFxId?: string;
  shieldGfx: Graphics;
  weaponPivot: Container;
  weaponSprite?: Sprite;
  weaponGfx: Graphics;
  weaponGlowGfx: Graphics;
  shadow: Graphics;
  labelContainer?: Container;
  hpBarFill?: Graphics;
  lastHitFlash: boolean;
}

const PROP_TEXTURE_MAP: Record<BattleProp['kind'], string[]> = {
  tree: ['prop_oak_tree', 'prop_forest_bush', 'prop_tree_stump'],
  rock: ['prop_cliff_rock', 'prop_rubble_pile', 'prop_broken_statue'],
  barricade: ['prop_barricade', 'prop_wall_pillar', 'prop_battle_banner'],
  torch: ['prop_pillar_torch', 'prop_campfire', 'prop_camp_tent'],
  pillar: ['prop_wall_pillar', 'prop_watchtower_ruin', 'prop_broken_statue'],
};

const VFX_TEXTURE_MAP: Partial<Record<SlashVfx['kind'], string>> = {
  crescent: 'vfx_slash_small',
  whirlwind: 'vfx_slash_large',
  earthshatter: 'vfx_explosion',
  cross_slash: 'vfx_slash_large',
  fan_arrow: 'vfx_arrow_proj',
  flame_storm: 'vfx_explosion',
  frost_wave: 'vfx_cone_shockwave',
  holy_ring: 'vfx_ground_ring',
  shockwave: 'vfx_ground_ring',
  reaction_burst: 'vfx_hit_starburst',
  chemi_wipe: 'vfx_lightning',
};

const DECAL_IDS = ['decal_crater', 'decal_scorch', 'decal_rubble_bones', 'decal_slash_scar'];
const MINION_SPRITE_IDS = [
  'minion_kingdom_squire',
  'minion_merchant_guard',
  'minion_forest_ranger',
  'minion_temple_acolyte',
];

function hexToNumber(hex: string): number {
  return parseInt(hex.replace('#', ''), 16) || 0xffffff;
}

/** 45° 대각선 원본 무기 스프라이트를 수평 0° 기준으로 정렬하는 기본 각도 오프셋 */
const WEAPON_DIAG_OFFSET = -Math.PI / 4;

/**
 * PixiJS v8 기반 4단 레이어 디오라마 탑다운 아레나 렌더러 (v5 — 1·2차 에셋 259종 전면 연동).
 * - Layer 1: tiles/tile_*.png TilingSprite + decal_* RenderTexture 영구 베이킹
 * - Layer 2: 그림자 (비행 적 3종 & 세력 미니언 그림자 분리)
 * - Layer 3: 아군 2차 모듈형 SD 아바타(head + faces_default 포함, 중복 raceHead 자동 숨김) + 45° 보정 무기 Sprite
 * - Layer 4: vfx/vfx_*.png 가산 블렌딩(add) + tint + 팝업 콜아웃
 */
export class PixiArenaRenderer {
  private app: Application | null = null;
  private world: Container | null = null;
  private layerFloor: Container | null = null;
  private decalRenderTexture: RenderTexture | null = null;
  private decalStampGfx: Graphics | null = null;
  private layerShadow: Container | null = null;
  private layerEntities: Container | null = null;
  private layerVfx: Container | null = null;
  private vfxGfx: Graphics | null = null;
  private vfxSpritePool: Sprite[] = [];
  private labelLayer: Container | null = null;
  private calloutLayer: Container | null = null;

  private texCache: Map<string, Texture> = new Map();
  private unitVisuals: Map<string, UnitVisual> = new Map();
  private calloutPool: Text[] = [];
  private destroyed = false;
  private cameraX = 700;
  private cameraY = 410;

  private async loadTexSafe(url: string): Promise<Texture | null> {
    if (this.texCache.has(url)) return this.texCache.get(url)!;
    try {
      const tex = await Assets.load<Texture>(url);
      this.texCache.set(url, tex);
      return tex;
    } catch {
      return null;
    }
  }

  private async preloadCoreTextures(simulator: BattleSimulator): Promise<void> {
    const urls = new Set<string>();
    urls.add(getTileUrl(simulator.config.terrainId));
    for (const id of Object.values(PROP_TEXTURE_MAP).flat()) urls.add(getPropSpriteUrl(id));
    for (const id of Object.values(VFX_TEXTURE_MAP)) if (id) urls.add(getVfxUrl(id));
    for (const id of DECAL_IDS) urls.add(getVfxUrl(id));
    for (const id of MINION_SPRITE_IDS) urls.add(getNpcSpriteUrl(id));

    // 실시간 표정 / 코믹 VFX 전환용 핵심 텍스처
    urls.add(getAvatarPartUrl('face_hit_wince'));
    urls.add(getAvatarPartUrl('face_star_hype'));
    urls.add(getAvatarPartUrl('face_ko_xx'));
    urls.add(getAvatarPartUrl('fx_anger_vein'));
    urls.add(getAvatarPartUrl('fx2_angry_steam'));
    urls.add(getAvatarPartUrl('fx2_clang_spark'));

    for (const u of simulator.units) {
      if (u.isAlly && u.raceId) {
        const recipe = buildMercAppearance({
          id: u.mercenaryId,
          name: u.name,
          raceId: u.raceId,
          classId: u.classId,
          personality: u.combatTemperament
            ? { combatTemperament: u.combatTemperament, loungeHabit: 'loner', quirks: [] }
            : undefined,
        });
        [
          recipe.backId,
          recipe.bodyId,
          recipe.bootsId,
          recipe.outfitId,
          recipe.armsId,
          recipe.headId,
          headIncludesRaceFeatures(recipe.headId) ? undefined : recipe.raceHeadId,
          recipe.hatId === 'hat_assassin_hood' || recipe.hatId === 'hatf_assassin_hood' || recipe.hatId === 'hatf_cleric_coif'
            ? undefined
            : recipe.hairId,
          recipe.faceId,
          recipe.traitPropId,
          recipe.hatId,
          recipe.comicFxId,
        ].forEach((partId) => {
          if (partId) urls.add(getAvatarPartUrl(partId));
        });
        if (u.weaponSpriteKey) {
          urls.add(getWeaponSpriteUrl(u.weaponSpriteKey));
        }
      } else if (u.enemySpriteId) {
        urls.add(getEnemySpriteUrl(u.enemySpriteId));
      }
    }

    await Promise.allSettled(Array.from(urls).map((url) => this.loadTexSafe(url)));
  }

  public async init(hostEl: HTMLElement, simulator: BattleSimulator): Promise<void> {
    const app = new Application();
    await app.init({
      resizeTo: hostEl,
      antialias: true,
      backgroundColor: TERRAINS[simulator.config.terrainId].floorBaseColor,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      autoDensity: true,
    });

    if (this.destroyed) {
      app.destroy(true);
      return;
    }

    await this.preloadCoreTextures(simulator);
    if (this.destroyed) {
      app.destroy(true);
      return;
    }

    hostEl.innerHTML = '';
    app.canvas.style.touchAction = 'none';
    hostEl.appendChild(app.canvas);
    this.app = app;

    const world = new Container();
    this.world = world;
    app.stage.addChild(world);

    this.layerFloor = new Container();
    this.layerShadow = new Container();
    this.layerEntities = new Container();
    this.layerEntities.sortableChildren = true;
    this.layerVfx = new Container();
    this.vfxGfx = new Graphics();
    this.labelLayer = new Container();
    this.calloutLayer = new Container();

    const { arenaWidth, arenaHeight, terrainId } = simulator.config;
    this.buildFloorLayer(terrainId, arenaWidth, arenaHeight);

    this.decalRenderTexture = RenderTexture.create({
      width: arenaWidth,
      height: arenaHeight,
      resolution: 1,
    });
    const decalSprite = new Sprite(this.decalRenderTexture);
    this.layerFloor.addChild(decalSprite);
    this.decalStampGfx = new Graphics();

    this.layerVfx.addChild(this.vfxGfx);
    this.layerVfx.addChild(this.labelLayer);
    this.layerVfx.addChild(this.calloutLayer);

    world.addChild(this.layerFloor);
    world.addChild(this.layerShadow);
    world.addChild(this.layerEntities);
    world.addChild(this.layerVfx);

    for (let i = 0; i < simulator.props.length; i++) {
      this.createPropVisual(simulator.props[i], i);
    }
    for (const unit of simulator.units) {
      this.createUnitVisual(unit);
    }

    this.cameraX = arenaWidth * 0.48;
    this.cameraY = arenaHeight * 0.5;
  }

  private buildFloorLayer(terrainId: TerrainId, width: number, height: number): void {
    if (!this.layerFloor) return;
    const terrain = TERRAINS[terrainId];
    const tileTex = this.texCache.get(getTileUrl(terrainId));

    if (tileTex) {
      const tiling = new TilingSprite({ texture: tileTex, width, height });
      tiling.tileScale.set(0.5, 0.5);
      this.layerFloor.addChild(tiling);

      const border = new Graphics();
      border.rect(8, 8, width - 16, height - 16).stroke({ color: 0x0b0806, width: 12, alpha: 0.72 });
      this.layerFloor.addChild(border);
      return;
    }

    const g = new Graphics();
    g.rect(0, 0, width, height).fill(terrain.floorBaseColor);
    g.rect(8, 8, width - 16, height - 16).stroke({ color: 0x0b0806, width: 12, alpha: 0.65 });
    this.layerFloor.addChild(g);
  }

  private createPropVisual(prop: BattleProp, index: number): void {
    if (!this.layerEntities || !this.layerShadow) return;

    const shadow = new Graphics();
    shadow.ellipse(0, 4, prop.radius * 0.95, prop.radius * 0.45).fill({ color: 0x000000, alpha: 0.34 });
    shadow.x = prop.x;
    shadow.y = prop.y;
    this.layerShadow.addChild(shadow);

    const pool = PROP_TEXTURE_MAP[prop.kind];
    const propId = pool[index % pool.length];
    const tex = this.texCache.get(getPropSpriteUrl(propId));

    if (tex) {
      const spr = new Sprite(tex);
      spr.anchor.set(0.5, 0.95);
      const targetSize = prop.radius * 4.0 * prop.scale;
      spr.scale.set(targetSize / Math.max(tex.width, tex.height));
      spr.x = prop.x;
      spr.y = prop.y;
      spr.zIndex = prop.y;
      this.layerEntities.addChild(spr);
      return;
    }

    const g = new Graphics();
    g.circle(0, -18, prop.radius * 0.85).fill(0x3f6212).stroke({ color: 0x0b0806, width: 2 });
    g.scale.set(prop.scale);
    g.x = prop.x;
    g.y = prop.y;
    g.zIndex = prop.y;
    this.layerEntities.addChild(g);
  }

  private createUnitVisual(unit: BattleUnit): void {
    if (!this.layerEntities || !this.layerShadow || !this.labelLayer) return;

    const shadow = new Graphics();
    const shadowScale = unit.isBoss ? 1.6 : 1.0;
    shadow
      .ellipse(0, 0, unit.radius * 0.95 * shadowScale, unit.radius * 0.48 * shadowScale)
      .fill({ color: 0x000000, alpha: unit.isFlying ? 0.28 : 0.36 });
    shadow.x = unit.x;
    shadow.y = unit.y + 4;
    this.layerShadow.addChild(shadow);

    const root = new Container();
    root.x = unit.x;
    root.y = unit.y;
    root.zIndex = unit.y;

    const bodyGroup = new Container();
    let bodyGfx: Graphics | undefined;
    let enemySprite: Sprite | undefined;
    let faceSprite: Sprite | undefined;
    let fxSprite: Sprite | undefined;
    let defaultFaceId: string | undefined;
    let defaultFxId: string | undefined;

    if (unit.isAlly && unit.raceId) {
      // 아군 영웅: 2차 모듈형 SD 아바타 조립 (head + faces_default 포함)
      const recipe = buildMercAppearance({
        id: unit.mercenaryId,
        name: unit.name,
        raceId: unit.raceId,
        classId: unit.classId,
        personality: unit.combatTemperament
          ? { combatTemperament: unit.combatTemperament, loungeHabit: 'loner', quirks: [] }
          : undefined,
      });
      defaultFaceId = recipe.faceId;
      defaultFxId = recipe.comicFxId;

      const avatarContainer = new Container();
      avatarContainer.sortableChildren = true;
      const targetHeight = unit.radius * 3.15;
      avatarContainer.scale.set(targetHeight / AVATAR_CANVAS_SIZE);

      const addPart = (
        slot: Parameters<typeof resolveSlotAnchor>[0],
        partId?: string,
        tint?: number
      ): Sprite | undefined => {
        if (!partId) return undefined;
        const tex = this.texCache.get(getAvatarPartUrl(partId));
        if (!tex) return undefined;
        const cfg = resolveSlotAnchor(slot, partId, recipe.bodyId);
        const spr = new Sprite(tex);
        // 모든 파츠를 React(SdAvatar)와 동일하게 256×256 마스터 캔버스 기준으로 정규화
        const normScale = AVATAR_CANVAS_SIZE / Math.max(tex.width, tex.height);
        spr.anchor.set(cfg.anchorX, cfg.anchorY);
        spr.position.set(cfg.dx, cfg.dy);
        spr.scale.set((cfg.scaleX ?? 1) * cfg.scale * normScale, cfg.scale * normScale);
        spr.zIndex = cfg.zIndex;
        if (tint !== undefined) spr.tint = tint;
        avatarContainer.addChild(spr);
        return spr;
      };

      addPart('back', recipe.backId);
      const bodySpr = addPart('body', recipe.bodyId, hexToNumber(recipe.skinTint));
      if (bodySpr && recipe.headId) {
        // head_* 종족 두상이 얹히므로 body 마네킹 머리 영역을 가려 뒤통수 삐져나옴 방지
        const bodyMask = new Graphics();
        bodyMask.rect(-140, -96, 280, 140).fill(0xffffff);
        avatarContainer.addChild(bodyMask);
        bodySpr.mask = bodyMask;
      }

      const skinNum = hexToNumber(recipe.skinTint);
      addPart('boots', recipe.bootsId, recipe.bootsId === 'leg_base_bare' ? skinNum : undefined);
      addPart('outfit', recipe.outfitId);
      addPart('arms', recipe.armsId, recipe.armsId?.startsWith('arm_base_') ? skinNum : undefined);
      addPart('head', recipe.headId);
      if (!headIncludesRaceFeatures(recipe.headId)) {
        addPart('raceHead', recipe.raceHeadId);
      }
      if (
        recipe.hatId !== 'hat_assassin_hood' &&
        recipe.hatId !== 'hatf_assassin_hood' &&
        recipe.hatId !== 'hatf_cleric_coif'
      ) {
        addPart('hair', recipe.hairId);
      }
      faceSprite = addPart('face', recipe.faceId);
      addPart('traitProp', recipe.traitPropId);
      addPart('hat', recipe.hatId);
      fxSprite = addPart('comicFx', recipe.comicFxId);

      if (!fxSprite) {
        const angerTex = this.texCache.get(getAvatarPartUrl('fx2_angry_steam'));
        if (angerTex) {
          const cfg = resolveSlotAnchor('comicFx', 'fx2_angry_steam', recipe.bodyId);
          const normScale = AVATAR_CANVAS_SIZE / Math.max(angerTex.width, angerTex.height);
          fxSprite = new Sprite(angerTex);
          fxSprite.anchor.set(cfg.anchorX, cfg.anchorY);
          fxSprite.position.set(cfg.dx, cfg.dy);
          fxSprite.scale.set(cfg.scale * normScale);
          fxSprite.zIndex = cfg.zIndex;
          fxSprite.visible = false;
          avatarContainer.addChild(fxSprite);
        }
      }

      const ring = new Graphics();
      ring.ellipse(0, 2, unit.radius * 0.92, unit.radius * 0.4).stroke({ color: unit.accentColor, width: 2, alpha: 0.85 });
      bodyGroup.addChild(ring);
      bodyGroup.addChild(avatarContainer);
    } else if (unit.enemySpriteId && this.texCache.has(getEnemySpriteUrl(unit.enemySpriteId))) {
      const tex = this.texCache.get(getEnemySpriteUrl(unit.enemySpriteId))!;
      enemySprite = new Sprite(tex);
      enemySprite.anchor.set(0.5, 0.9);
      const bossMult = unit.isBoss ? 1.6 : 1.0;
      const targetSize = unit.radius * 3.0 * bossMult;
      enemySprite.scale.set(targetSize / Math.max(tex.width, tex.height));
      bodyGroup.addChild(enemySprite);
    } else {
      bodyGfx = new Graphics();
      this.drawBeanBody(bodyGfx, unit, false);
      bodyGroup.addChild(bodyGfx);
    }

    const shieldGfx = new Graphics();
    shieldGfx.circle(0, -unit.radius, unit.radius * 1.45).stroke({ color: 0xfef08a, width: 2.5, alpha: 0.8 });
    shieldGfx.visible = false;
    root.addChild(shieldGfx);

    const weaponPivot = new Container();
    weaponPivot.x = unit.radius * 0.92;
    weaponPivot.y = -unit.radius * 0.72;

    const weaponGlowGfx = new Graphics();
    weaponGlowGfx.circle(0, -10, 16).fill({ color: unit.weaponSkill?.vfxColor ?? 0xfef08a, alpha: 0.42 });
    weaponGlowGfx.visible = false;
    weaponPivot.addChild(weaponGlowGfx);

    let weaponSprite: Sprite | undefined;
    const weaponGfx = new Graphics();
    if (unit.isAlly) {
      const wTex = unit.weaponSpriteKey ? this.texCache.get(getWeaponSpriteUrl(unit.weaponSpriteKey)) : undefined;
      if (wTex) {
        // 45° 대각선 무기 스프라이트: anchor(0.2, 0.8) + -Math.PI/4 기본 보정
        weaponSprite = new Sprite(wTex);
        weaponSprite.anchor.set(0.2, 0.8);
        const targetW = 36 * unit.scale * 1.15;
        weaponSprite.scale.set(targetW / Math.max(wTex.width, wTex.height));
        weaponSprite.rotation = WEAPON_DIAG_OFFSET;
        weaponPivot.addChild(weaponSprite);
      } else {
        this.drawFloatingWeapon(weaponGfx, unit.weaponStyle, unit.weaponColor, unit.weaponGlowColor, unit.isAlly);
        weaponGfx.scale.set(1.3 * unit.scale);
      }
    }
    weaponPivot.addChild(weaponGfx);

    bodyGroup.addChild(weaponPivot);
    root.addChild(bodyGroup);
    this.layerEntities.addChild(root);

    let labelContainer: Container | undefined;
    let hpBarFill: Graphics | undefined;

    if (unit.isAlly) {
      labelContainer = new Container();
      const plateW = 72;
      const plateBg = new Graphics();
      plateBg.roundRect(-plateW / 2, -24, plateW, 18, 5).fill({ color: 0x16110e, alpha: 0.85 });
      plateBg.roundRect(-plateW / 2, -24, plateW, 18, 5).stroke({ color: unit.accentColor, width: 1.8 });
      labelContainer.addChild(plateBg);

      const nameText = new Text({
        text: unit.name,
        style: new TextStyle({
          fontFamily: 'Pretendard, Malgun Gothic, sans-serif',
          fontSize: 10,
          fontWeight: '700',
          fill: '#f8fafc',
        }),
      });
      nameText.anchor.set(0.5, 0.5);
      nameText.y = -15;
      labelContainer.addChild(nameText);

      const hpBg = new Graphics();
      hpBg.roundRect(-24, -4, 48, 5, 2).fill({ color: 0x1c1917, alpha: 0.92 });
      labelContainer.addChild(hpBg);

      hpBarFill = new Graphics();
      hpBarFill.roundRect(-23, -3, 46, 3, 1.5).fill(0x22c55e);
      labelContainer.addChild(hpBarFill);

      this.labelLayer.addChild(labelContainer);
    }

    this.unitVisuals.set(unit.id, {
      root,
      bodyGroup,
      bodyGfx,
      enemySprite,
      faceSprite,
      fxSprite,
      defaultFaceId,
      currentFaceId: defaultFaceId,
      defaultFxId,
      currentFxId: defaultFxId,
      shieldGfx,
      weaponPivot,
      weaponSprite,
      weaponGfx,
      weaponGlowGfx,
      shadow,
      labelContainer,
      hpBarFill,
      lastHitFlash: false,
    });
  }

  private drawBeanBody(g: Graphics, unit: BattleUnit, isHitFlash: boolean): void {
    g.clear();
    const r = unit.radius;
    const bodyCol = isHitFlash ? 0xffffff : unit.bodyColor;
    const accentCol = isHitFlash ? 0xffffff : unit.accentColor;
    const outlineCol = isHitFlash ? 0xffffff : 0x0b0806;

    g.roundRect(-r * 0.72, -r * 1.15, r * 1.44, r * 1.2, r * 0.62)
      .fill(accentCol)
      .stroke({ color: outlineCol, width: 2.4 });
    g.circle(0, -r * 1.55, r * 0.78)
      .fill(bodyCol)
      .stroke({ color: outlineCol, width: 2.4 });
  }

  private drawFloatingWeapon(
    g: Graphics,
    style: WeaponStyle,
    color: number,
    glowColor: number | undefined,
    isAlly: boolean
  ): void {
    g.clear();
    if (glowColor) {
      g.circle(0, -10, 12).fill({ color: glowColor, alpha: 0.25 });
    }
    if (style === 'sword') {
      g.rect(-2.2, -23, 4.4, 21).fill(color).stroke({ color: 0x0b0806, width: 1.5 });
      g.rect(-6.5, -3, 13, 3).fill(0xd97706).stroke({ color: 0x0b0806, width: 1 });
      g.rect(-1.8, 0, 3.6, 6).fill(0x78350f);
    } else if (style === 'hammer') {
      g.rect(-2, -22, 4, 28).fill(0x78350f).stroke({ color: 0x0b0806, width: 1.2 });
      g.roundRect(-9, -24, 18, 10, 2).fill(color).stroke({ color: 0x0b0806, width: 1.6 });
    } else if (style === 'greataxe') {
      g.rect(-2, -22, 4, 28).fill(0x57534e);
      g.poly([2, -22, 13, -16, 12, -4, 2, -9]).fill(color).stroke({ color: 0x0b0806, width: 1.5 });
      if (isAlly) {
        g.poly([-2, -20, -10, -14, -9, -6, -2, -10]).fill(color).stroke({ color: 0x0b0806, width: 1.5 });
      }
    } else if (style === 'dagger') {
      g.poly([0, -16, 3.5, -4, -3.5, -4]).fill(color).stroke({ color: 0x0b0806, width: 1.5 });
      g.rect(-4, -4, 8, 2.5).fill(0x52525b);
      g.rect(-1.5, -1.5, 3, 5).fill(0x27272a);
    } else if (style === 'scythe') {
      g.rect(-1.8, -24, 3.6, 30).fill(0x3f3f46).stroke({ color: 0x0b0806, width: 1.2 });
      g.poly([0, -24, 16, -20, 14, -10, 2, -17]).fill(color).stroke({ color: 0x0b0806, width: 1.5 });
    } else if (style === 'bow') {
      g.arc(0, -6, 12, -Math.PI * 0.45, Math.PI * 0.45).stroke({ color, width: 3.2 });
      g.moveTo(2, -17).lineTo(2, 5).stroke({ color: 0xe7e5e4, width: 1 });
    } else if (style === 'crossbow') {
      g.rect(-2, -14, 4, 18).fill(0x78350f).stroke({ color: 0x0b0806, width: 1.2 });
      g.rect(-11, -12, 22, 4).fill(color).stroke({ color: 0x0b0806, width: 1.4 });
    } else {
      g.rect(-1.8, -18, 3.6, 26).fill(0x78350f).stroke({ color: 0x0b0806, width: 1 });
      g.circle(0, -20, 6).fill(color).stroke({ color: 0x0b0806, width: 1.5 });
      if (style === 'holy_staff') {
        g.circle(0, -20, 9).stroke({ color: 0xfef9c3, width: 1.5 });
      }
    }
  }

  public sync(simulator: BattleSimulator): void {
    if (!this.app || !this.world || !this.vfxGfx || !this.calloutLayer || !this.layerFloor || !this.layerVfx) return;

    // 1) RenderTexture 영구 바닥 데칼 베이킹
    if (simulator.newDecals.length > 0 && this.decalRenderTexture && this.decalStampGfx) {
      const decalContainer = new Container();
      let hasSpriteDecal = false;
      this.decalStampGfx.clear();

      for (let i = 0; i < simulator.newDecals.length; i++) {
        const decal = simulator.newDecals[i];
        const decalId = decal.kind === 'scorch' ? 'decal_scorch' : DECAL_IDS[i % DECAL_IDS.length];
        const tex = this.texCache.get(getVfxUrl(decalId));
        if (tex) {
          const spr = new Sprite(tex);
          spr.anchor.set(0.5, 0.5);
          spr.position.set(decal.x, decal.y);
          spr.rotation = decal.rotation;
          const s = (decal.radius * 2.2) / Math.max(tex.width, tex.height);
          spr.scale.set(s, s * 0.72);
          spr.alpha = Math.min(0.85, decal.alpha + 0.15);
          decalContainer.addChild(spr);
          hasSpriteDecal = true;
        } else {
          this.drawDecalStamp(this.decalStampGfx, decal);
        }
      }

      if (hasSpriteDecal) {
        this.app.renderer.render({
          container: decalContainer,
          target: this.decalRenderTexture,
          clear: false,
        });
        decalContainer.destroy({ children: true });
      }
      this.app.renderer.render({
        container: this.decalStampGfx,
        target: this.decalRenderTexture,
        clear: false,
      });
      this.decalStampGfx.clear();
      simulator.newDecals.length = 0;
    }

    // 2) 유닛 동기화 + 실시간 표정/FX 전환 + 무기 45° 보정 회전
    let allySumX = 0;
    let allySumY = 0;
    let allyCount = 0;

    for (let i = 0; i < simulator.units.length; i++) {
      const u = simulator.units[i];
      const vis = this.unitVisuals.get(u.id);
      if (!vis) continue;

      if (u.state === 'dead') {
        vis.root.visible = false;
        vis.shadow.visible = false;
        if (vis.labelContainer) vis.labelContainer.visible = false;
        continue;
      }

      if (u.isAlly) {
        allySumX += u.x;
        allySumY += u.y;
        allyCount++;
      }

      vis.root.visible = true;
      vis.shadow.visible = true;
      vis.shadow.x = u.x;
      vis.shadow.y = u.y + 4;
      vis.shadow.scale.set(Math.max(0.45, 1 - u.z * 0.01));

      vis.root.x = u.x;
      vis.root.y = u.y - u.z;
      vis.root.zIndex = u.y;
      vis.bodyGroup.scale.set(u.facing * u.squashX, u.squashY);

      vis.shieldGfx.visible = u.shieldHp > 0;
      vis.weaponGlowGfx.visible = u.weaponGlowActive;

      const isFlash = u.hitFlashTimer > 0;
      if (isFlash !== vis.lastHitFlash) {
        if (vis.enemySprite) {
          vis.enemySprite.tint = isFlash ? 0xffdddd : 0xffffff;
        }
        if (vis.bodyGfx) {
          this.drawBeanBody(vis.bodyGfx, u, isFlash);
        }
        vis.lastHitFlash = isFlash;
      }

      // 아군 실시간 표정 (기본 faces_default <-> 전투 faces)
      if (u.isAlly && vis.faceSprite && vis.defaultFaceId) {
        const hpRatio = u.hp / Math.max(1, u.maxHp);
        const desiredFace =
          hpRatio < 0.25
            ? 'face_ko_xx'
            : isFlash
            ? 'face_hit_wince'
            : u.state === 'skill' || u.weaponGlowActive
            ? 'face_star_hype'
            : vis.defaultFaceId;

        if (desiredFace !== vis.currentFaceId) {
          const faceTex = this.texCache.get(getAvatarPartUrl(desiredFace));
          if (faceTex) {
            vis.faceSprite.texture = faceTex;
            vis.currentFaceId = desiredFace;
          }
        }
      }

      // 코믹 VFX 전환 (피격 -> fx2_clang_spark, 상쇄/넉백 -> fx2_angry_steam)
      if (u.isAlly && vis.fxSprite) {
        const desiredFx = isFlash
          ? 'fx2_clang_spark'
          : u.knockbackTimer > 0 || u.state === 'skill'
          ? 'fx2_angry_steam'
          : vis.defaultFxId;
        if (desiredFx) {
          const fxTex = this.texCache.get(getAvatarPartUrl(desiredFx));
          if (fxTex && vis.currentFxId !== desiredFx) {
            vis.fxSprite.texture = fxTex;
            vis.currentFxId = desiredFx;
          }
          vis.fxSprite.visible = true;
        } else {
          vis.fxSprite.visible = false;
        }
      }

      if (u.weaponOrbitRadius > 0) {
        vis.weaponPivot.x = Math.cos(u.weaponOrbitAngle) * u.weaponOrbitRadius;
        vis.weaponPivot.y = -u.radius * 0.8 + Math.sin(u.weaponOrbitAngle) * u.weaponOrbitRadius * 0.65;
        vis.weaponPivot.rotation = u.weaponOrbitAngle + Math.PI * 0.5;
      } else {
        vis.weaponPivot.x = u.radius * 0.92 + u.weaponThrust + u.weaponOffsetX;
        vis.weaponPivot.y = -u.radius * 0.72 + u.weaponOffsetY;
        vis.weaponPivot.rotation = u.weaponSwingAngle * u.facing;
      }

      if (vis.labelContainer && vis.hpBarFill) {
        vis.labelContainer.visible = true;
        vis.labelContainer.x = u.x;
        vis.labelContainer.y = u.y - u.z - u.radius * 3.85;
        const hpRatio = Math.max(0, Math.min(1, u.hp / u.maxHp));
        vis.hpBarFill.clear();
        const barColor = hpRatio > 0.5 ? 0x22c55e : hpRatio > 0.25 ? 0xf59e0b : 0xef4444;
        vis.hpBarFill.roundRect(-23, -3, Math.max(1, 46 * hpRatio), 3, 1.5).fill(barColor);
      }
    }

    // 3) Layer 4 VFX: 가산 블렌딩(add) + tint 스프라이트 풀 + 폴백
    this.vfxGfx.clear();
    let vfxSprIdx = 0;

    for (let i = 0; i < simulator.vfx.length; i++) {
      const fx = simulator.vfx[i];
      const t = Math.max(0, fx.life / fx.maxLife);
      const vfxId = VFX_TEXTURE_MAP[fx.kind];
      const tex = vfxId ? this.texCache.get(getVfxUrl(vfxId)) : undefined;

      if (tex) {
        while (this.vfxSpritePool.length <= vfxSprIdx) {
          const s = new Sprite();
          s.anchor.set(0.5, 0.5);
          s.blendMode = 'add';
          this.layerVfx.addChildAt(s, 1);
          this.vfxSpritePool.push(s);
        }
        const spr = this.vfxSpritePool[vfxSprIdx++];
        spr.visible = true;
        spr.texture = tex;
        spr.position.set(fx.x, fx.y - 8);
        spr.rotation = fx.angle;
        spr.tint = fx.color;
        spr.alpha = Math.min(1, t * 1.1);
        const rScale = (fx.radius * (1.2 + (1 - t) * 0.65)) / Math.max(tex.width, tex.height);
        spr.scale.set(rScale);
      } else if (fx.kind === 'projectile' && fx.targetX !== undefined && fx.targetY !== undefined) {
        this.vfxGfx.moveTo(fx.x, fx.y).lineTo(fx.targetX, fx.targetY).stroke({ color: fx.color, width: 3, alpha: t });
      } else if (fx.kind === 'afterimage' && fx.targetX !== undefined && fx.targetY !== undefined) {
        this.vfxGfx.moveTo(fx.x, fx.y - 10).lineTo(fx.targetX, fx.targetY - 10).stroke({ color: fx.color, width: 5 * t, alpha: t * 0.7 });
      }
    }

    for (let i = vfxSprIdx; i < this.vfxSpritePool.length; i++) {
      this.vfxSpritePool[i].visible = false;
    }

    // 4) Layer 4 데미지 / COMBO / CLASH / 자충우돌 / 무기 스킬 팝업 텍스트
    const callouts = simulator.callouts;
    while (this.calloutPool.length < callouts.length) {
      const txt = new Text({
        text: '',
        style: new TextStyle({
          fontFamily: 'Pretendard, Malgun Gothic, sans-serif',
          fontSize: 13,
          fontWeight: '800',
          fill: '#ffffff',
          stroke: { color: '#0b0806', width: 3.5 },
        }),
      });
      txt.anchor.set(0.5, 0.5);
      this.calloutLayer.addChild(txt);
      this.calloutPool.push(txt);
    }

    for (let i = 0; i < this.calloutPool.length; i++) {
      const item = this.calloutPool[i];
      if (i < callouts.length) {
        const data = callouts[i];
        item.visible = true;
        item.text = data.text;
        item.x = data.x;
        item.y = data.y;
        item.alpha = Math.min(1, (data.life / data.maxLife) * 1.5);
        item.style.fill = data.color;
        item.scale.set(
          data.kind === 'skill' ? 1.15 : data.kind === 'combo' ? 1.25 : data.kind === 'bump' ? 1.1 : data.isCrit ? 1.2 : 0.95
        );
      } else {
        item.visible = false;
      }
    }

    // 5) 동적 카메라 추적 + 줌 전환 + 흔들림
    const focusX = allyCount > 0 ? allySumX / allyCount + 75 : simulator.config.arenaWidth * 0.5;
    const focusY = allyCount > 0 ? allySumY / allyCount : simulator.config.arenaHeight * 0.5;
    this.cameraX += (focusX - this.cameraX) * 0.08;
    this.cameraY += (focusY - this.cameraY) * 0.08;

    const screenW = this.app.screen.width;
    const screenH = this.app.screen.height;
    const zoom = simulator.currentZoom;

    const shakeX = simulator.shakeIntensity > 0 ? (Math.random() - 0.5) * simulator.shakeIntensity * 2 : 0;
    const shakeY = simulator.shakeIntensity > 0 ? (Math.random() - 0.5) * simulator.shakeIntensity * 2 : 0;

    this.world.scale.set(zoom);
    this.world.x = screenW * 0.5 - this.cameraX * zoom + shakeX;
    this.world.y = screenH * 0.5 - this.cameraY * zoom + shakeY;
  }

  private drawDecalStamp(g: Graphics, decal: FloorDecal): void {
    if (decal.kind === 'scorch') {
      g.circle(decal.x, decal.y, decal.radius).fill({ color: decal.color, alpha: decal.alpha });
      g.circle(decal.x, decal.y, decal.radius * 0.58).fill({ color: 0x000000, alpha: decal.alpha * 0.85 });
    } else {
      g.ellipse(decal.x, decal.y, decal.radius * 1.1, decal.radius * 0.55).fill({
        color: decal.color,
        alpha: decal.alpha,
      });
    }
  }

  public destroy(): void {
    this.destroyed = true;
    this.unitVisuals.clear();
    this.calloutPool.length = 0;
    this.vfxSpritePool.length = 0;
    if (this.decalRenderTexture) {
      this.decalRenderTexture.destroy(true);
      this.decalRenderTexture = null;
    }
    if (this.decalStampGfx) {
      this.decalStampGfx.destroy();
      this.decalStampGfx = null;
    }
    if (this.app) {
      this.app.destroy(true, { children: true });
      this.app = null;
    }
  }
}
