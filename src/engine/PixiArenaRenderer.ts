import {
  Application,
  Assets,
  BitmapText,
  Container,
  Graphics,
  Sprite,
  Text,
  TextStyle,
  Texture,
  TilingSprite,
} from 'pixi.js';
import { ALL_ALLY_SPRITE_IDS, resolveAllySpriteId } from '../data/allySprites';
import { AVATAR_CANVAS_SIZE, muzzleForFace } from '../data/avatarAnchors';
import { TERRAINS } from '../data/terrains';
import { WEAPONS } from '../data/weapons';
import { FORCE_TUNING, GUEST_PERSONALITY, specOf } from '../rules/forces';
import { useAvatarStudioStore } from '../store/useAvatarStudioStore';
import type { BattleProp, BattleUnit, FloatingCallout, SlashVfx } from '../types/battle';
import type { MercAppearance, TerrainId, WeaponStyle } from '../types/game';
import {
  getAllySpriteUrl,
  getAvatarPartUrl,
  getEnemySpriteUrl,
  getMapMarkerUrl,
  getNpcSpriteUrl,
  getPropSpriteUrl,
  getTileUrl,
  getVfxUrl,
  getWeaponSpriteUrl,
} from '../utils/assetUrls';
import { buildMercAppearance } from '../utils/avatarBuilder';
import { layoutAvatar } from '../utils/avatarLayout';
import type { BattleSimulator } from './BattleSimulator';
import { buildPixiAvatar, type PixiAvatar } from './pixiAvatar';

interface UnitVisual {
  root: Container;
  standeeBase?: Graphics;
  bodyGroup: Container;
  bodyGfx?: Graphics;
  enemySprite?: Sprite;
  allyFxSprite?: Sprite;
  avatar?: PixiAvatar;
  defaultFaceId?: string;
  currentFaceId?: string;
  currentFxId?: string;
  fxUntil: number;
  /** 3D 종이 뒤집기 애니메이션용 현재 X 배율 (-1 ~ +1) */
  flipScale: number;
  /** 스티커 팝인 애니메이션 타이머 (0 ~ 1) */
  fxPop: number;
  shieldGfx: Graphics;
  weaponPivot: Container;
  weaponSprite?: Sprite;
  weaponGfx: Graphics;
  weaponGlowGfx: Graphics;
  shadow: Graphics;
  labelContainer?: Container;
  hpBarFill?: Graphics;
  enemyHpFill?: Sprite;
  enemyHpText?: BitmapText;
  /** 마지막으로 그린 체력. 값이 바뀔 때만 다시 그린다 */
  lastHp: number;
  lastHitFlash: boolean;
  /** 쓰러지기 시작한 시각(ms). 쓰러지는 동작을 그린다 */
  deadAt?: number;
  lastSparkAt: number;
}

/** 잠깐 나타났다 사라지는 그림(바닥 자국, 타격 불꽃, 먼지) */
interface Particle {
  spr: Sprite;
  life: number;
  maxLife: number;
  alpha: number;
  scale: number;
  grow: number;
}

interface PropVisual {
  spr: Sprite;
  halfW: number;
  height: number;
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
  heal: 'vfx_heal_cross',
};

const TERRAIN_LIGHT: Partial<Record<TerrainId, { color: number; alpha: number }>> = {
  night: { color: 0xc3d2ee, alpha: 0.5 },
  swamp: { color: 0xdfe8c0, alpha: 0.28 },
};
const MARK_ID = 'decal_crater';
/** 그림 아래쪽 여백을 뺀, 물체가 땅에 닿는 높이 비율. 적지 않은 것은 0.92 */
const PROP_FOOT: Record<string, number> = {
  prop_barricade: 0.88,
  prop_cliff_rock: 0.88,
  prop_camp_tent: 0.81,
  prop_forest_bush: 0.79,
  prop_rubble_pile: 0.79,
  prop_tree_stump: 0.74,
};
/** 이보다 많이 싸우면 타격 불꽃과 소품 비침을 생략해 가볍게 그린다 */
const DETAIL_UNIT_LIMIT = 90;
const MAX_MARKS = 16;
const MAX_SPARKS = 40;
/** 글씨는 화면 배율과 무관하게 같은 크기로 그려 번지지 않게 한다 */
const TEXT_RESOLUTION = Math.min(window.devicePixelRatio || 1, 2) * 1.5;
const MINION_SPRITE_IDS = [
  'minion_kingdom_squire',
  'minion_merchant_guard',
  'minion_forest_ranger',
  'minion_temple_acolyte',
];

/** 적과 아군 병사는 그림이 서로 다른 폴더에 있다 */
const soldierUrl = (id: string) => (id.startsWith('minion_') ? getNpcSpriteUrl(id) : getEnemySpriteUrl(id));

/** 길드·명단과 같은 외형 */
function battleAppearance(unit: BattleUnit): MercAppearance {
  return buildMercAppearance({
    id: unit.mercenaryId ?? unit.guestId,
    name: unit.name,
    raceId: unit.raceId ?? 'human',
    classId: unit.classId,
    personality: unit.personality,
  });
}

/** 256 캔버스 환산 아바타 높이 = 유닛 반지름 × 이 값 */
const AVATAR_HEIGHT_PER_RADIUS = 3.15;
/** 리그 좌표 기준 어깨~손바닥 길이 */
const ARM_REACH = 54;

/** 45° 대각선 원본 무기 스프라이트를 수평 0° 기준으로 정렬하는 기본 각도 오프셋 */
const WEAPON_DIAG_OFFSET = -Math.PI / 4;

/** 무기 PNG(대각선)에서 손이 쥐는 지점·세우는 각도·휘두름 비율. 활과 석궁은 휘두르지 않고 적을 겨눈다. */
function weaponGrip(key: string | undefined): { x: number; y: number; rotation: number; swing: number } {
  if (key?.includes('crossbow')) return { x: 0.36, y: 0.64, rotation: Math.PI / 4, swing: 0.1 };
  if (key?.includes('bow')) return { x: 0.36, y: 0.4, rotation: Math.PI * 0.75, swing: 0.1 };
  if (key?.includes('banner')) return { x: 0.38, y: 0.74, rotation: 0.12, swing: 0.35 };
  // 독 단검만 원화가 칼끝을 왼쪽 아래로 그려 자루가 반대편에 있다
  if (key?.includes('poison_dagger')) return { x: 0.64, y: 0.34, rotation: Math.PI * 0.75, swing: 1 };
  return { x: 0.28, y: 0.72, rotation: WEAPON_DIAG_OFFSET, swing: 1 };
}

/**
 * PixiJS v8 기반 4단 레이어 디오라마 탑다운 아레나 렌더러 (v5 — 1·2차 에셋 연동).
 * - Layer 1: tiles/tile_*.png TilingSprite + 몇 초 뒤 사라지는 바닥 자국
 * - Layer 2: 그림자 (비행 적 3종 & 세력 미니언 그림자 분리)
 * - Layer 3: 아군 2차 모듈형 SD 아바타(head + faces_default 포함, 중복 raceHead 자동 숨김) + 45° 보정 무기 Sprite
 * - Layer 4: vfx/vfx_*.png 가산 블렌딩(add) + tint + 팝업 콜아웃
 */
export class PixiArenaRenderer {
  private app: Application | null = null;
  private world: Container | null = null;
  private layerFloor: Container | null = null;
  private layerMarks: Container | null = null;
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
  private calloutTexts: Map<string, Text> = new Map();
  private marks: Particle[] = [];
  private sparks: Particle[] = [];
  private propVisuals: PropVisual[] = [];
  private lastSyncAt = 0;
  private zoom = 0;
  private auraRings: Map<string, Graphics> = new Map();
  private struckWipes: Set<string> = new Set();
  private destroyed = false;
  private cameraX = 700;
  private cameraY = 410;
  private finaleBlend = 0;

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
    for (const id of [MARK_ID, 'vfx_arrow_proj', 'vfx_hit_starburst', 'vfx_explosion', 'vfx_lightning']) urls.add(getVfxUrl(id));
    for (const id of MINION_SPRITE_IDS) urls.add(getNpcSpriteUrl(id));
    for (const id of ALL_ALLY_SPRITE_IDS) urls.add(getAllySpriteUrl(id));
    urls.add(getMapMarkerUrl('map_token_wagon'));
    urls.add(getPropSpriteUrl('prop_barricade'));

    // 실시간 표정 / 코믹 VFX 전환용 핵심 텍스처
    for (const face of ['face_hit_wince', 'face_star_hype', 'face_ko_xx']) {
      urls.add(getAvatarPartUrl(face));
      urls.add(getAvatarPartUrl(muzzleForFace(face)));
    }
    urls.add(getAvatarPartUrl('fx_anger_vein'));
    urls.add(getAvatarPartUrl('fx2_angry_steam'));
    urls.add(getAvatarPartUrl('fx_stun_stars'));
    urls.add(getAvatarPartUrl('fx2_star_burst'));
    urls.add(getAvatarPartUrl('fx_sweat_drops'));
    urls.add(getAvatarPartUrl('fx_escaping_ghost'));
    urls.add(getAvatarPartUrl('prop_cheek_bandage'));

    for (const u of simulator.units) {
      if (u.raceId) {
        for (const layer of layoutAvatar(battleAppearance(u))) urls.add(getAvatarPartUrl(layer.partId));
        if (u.weaponSpriteKey) urls.add(getWeaponSpriteUrl(u.weaponSpriteKey));
      } else if (u.enemySpriteId) {
        urls.add(soldierUrl(u.enemySpriteId));
      }
    }
    // 나중에 나타날 숨은 적의 그림도 미리 불러온다
    for (const g of simulator.upcomingGroups) {
      if (g.guest) {
        const look = buildMercAppearance({ ...g.guest, personality: GUEST_PERSONALITY });
        for (const layer of layoutAvatar(look)) urls.add(getAvatarPartUrl(layer.partId));
        urls.add(getWeaponSpriteUrl(WEAPONS[g.guest.weaponId].spriteKey ?? ''));
      } else {
        const spec = specOf(g, 'enemy');
        if (spec) urls.add(soldierUrl(spec.sprite));
      }
    }

    await Promise.allSettled(Array.from(urls).map((url) => this.loadTexSafe(url)));
  }

  public async init(hostEl: HTMLElement, simulator: BattleSimulator): Promise<void> {
    const app = new Application();
    await app.init({
      resizeTo: hostEl,
      antialias: true,
      backgroundColor: 0xc9ae7c,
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

    this.layerMarks = new Container();
    this.layerFloor.addChild(this.layerMarks);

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
      const light = TERRAIN_LIGHT[terrainId];
      if (light) {
        // 밤과 늪도 어둡지 않게 밝은 빛을 한 겹 깐다
        const glow = new Sprite(Texture.WHITE);
        glow.setSize(width, height);
        glow.tint = light.color;
        glow.alpha = light.alpha;
        this.layerFloor.addChild(glow);
      }

      const border = new Graphics();
      border.rect(8, 8, width - 16, height - 16).stroke({ color: 0x8a6a3c, width: 12, alpha: 0.6 });
      this.layerFloor.addChild(border);
      return;
    }

    const g = new Graphics();
    g.rect(0, 0, width, height).fill(terrain.floorBaseColor);
    g.rect(8, 8, width - 16, height - 16).stroke({ color: 0x8a6a3c, width: 12, alpha: 0.6 });
    this.layerFloor.addChild(g);
  }

  private createPropVisual(prop: BattleProp, index: number): void {
    if (!this.layerEntities || !this.layerShadow) return;

    const shadow = new Graphics();
    shadow.ellipse(0, 0, prop.radius * 1.15, prop.radius * 0.4).fill({ color: 0x000000, alpha: 0.26 });
    shadow.x = prop.x;
    shadow.y = prop.y;
    this.layerShadow.addChild(shadow);

    const pool = PROP_TEXTURE_MAP[prop.kind];
    const propId = pool[index % pool.length];
    const tex = this.texCache.get(getPropSpriteUrl(propId));

    if (tex) {
      const spr = new Sprite(tex);
      spr.anchor.set(0.5, PROP_FOOT[propId] ?? 0.92);
      const targetSize = prop.radius * 3.4 * prop.scale;
      spr.scale.set(targetSize / Math.max(tex.width, tex.height));
      spr.x = prop.x;
      spr.y = prop.y;
      spr.zIndex = prop.y;
      this.layerEntities.addChild(spr);
      this.propVisuals.push({ spr, halfW: targetSize * 0.42, height: targetSize * 0.8 });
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

    // 보드게임 페이퍼 스탠디 발밑 원목/토큰 받침대 (종이 인형이 꽂혀 회전하지 않고 바닥에 고정)
    let standeeBase: Graphics | undefined;
    if (!unit.isObjective && !unit.isFlying) {
      standeeBase = new Graphics();
      const bw = unit.radius * (unit.isBoss ? 1.55 : unit.raceId ? 1.25 : 1.05);
      const bh = unit.radius * (unit.isBoss ? 0.56 : unit.raceId ? 0.46 : 0.38);
      const rimCol = unit.isAlly ? 0x3b2412 : 0x261414;
      const topCol = unit.raceId
        ? unit.accentColor
        : unit.isAlly
        ? 0x64748b
        : unit.isBoss
        ? 0xb45309
        : 0x7f2929;
      // 받침대 두께(원목 측면)
      standeeBase.ellipse(0, 4, bw, bh).fill(rimCol).stroke({ color: 0x160d07, width: 1.6 });
      // 받침대 상판
      standeeBase.ellipse(0, 0, bw * 0.94, bh * 0.88).fill(topCol).stroke({ color: 0xfef3c7, width: unit.raceId || unit.isBoss ? 1.5 : 0.8, alpha: 0.75 });
      // 종이 인형이 꽂히는 중앙 슬릿 홈
      standeeBase.roundRect(-bw * 0.55, -1.5, bw * 1.1, 3, 1.5).fill({ color: 0x160d07, alpha: 0.7 });
      root.addChild(standeeBase);
    }

    const bodyGroup = new Container();
    let bodyGfx: Graphics | undefined;
    let enemySprite: Sprite | undefined;
    let allyFxSprite: Sprite | undefined;
    let avatar: PixiAvatar | undefined;
    let defaultFaceId: string | undefined;

    if (unit.isObjective) {
      const objUrl =
        unit.isObjective === 'wagon'
          ? getMapMarkerUrl('map_token_wagon')
          : getPropSpriteUrl('prop_barricade');
      const objTex = this.texCache.get(objUrl);
      if (objTex) {
        enemySprite = new Sprite(objTex);
        enemySprite.anchor.set(0.5, 0.9);
        const targetH = unit.isObjective === 'wagon' ? 92 : 100;
        enemySprite.scale.set(targetH / Math.max(1, objTex.height));
        bodyGroup.addChild(enemySprite);
      } else {
        bodyGfx = new Graphics();
        this.drawBeanBody(bodyGfx, unit, false);
        bodyGroup.addChild(bodyGfx);
      }
    } else if (unit.raceId) {
      const allyTex = this.texCache.get(
        getAllySpriteUrl(
          resolveAllySpriteId({
            id: unit.mercenaryId ?? unit.guestId,
            raceId: unit.raceId,
            classId: unit.classId,
          })
        )
      );

      if (allyTex) {
        enemySprite = new Sprite(allyTex);
        enemySprite.anchor.set(0.5, 0.91);
        const targetSize = unit.radius * 3.95;
        enemySprite.scale.set(targetSize / Math.max(allyTex.width, allyTex.height));
        bodyGroup.addChild(enemySprite);

        allyFxSprite = new Sprite();
        allyFxSprite.anchor.set(0.5, 0.5);
        allyFxSprite.y = -targetSize * 0.98;
        allyFxSprite.visible = false;
        root.addChild(allyFxSprite);
      } else {
        // 폴백: 2차 모듈형 SD 아바타 조립
        const recipe = battleAppearance(unit);
        defaultFaceId = recipe.faceId;

        avatar = buildPixiAvatar(
          recipe,
          (partId) => this.texCache.get(getAvatarPartUrl(partId)),
          useAvatarStudioStore.getState().globalAnchors
        );
        avatar.container.scale.set((unit.radius * AVATAR_HEIGHT_PER_RADIUS) / AVATAR_CANVAS_SIZE);
        bodyGroup.addChild(avatar.container);
      }
    } else if (unit.enemySpriteId && this.texCache.has(soldierUrl(unit.enemySpriteId))) {
      const tex = this.texCache.get(soldierUrl(unit.enemySpriteId))!;
      enemySprite = new Sprite(tex);
      enemySprite.anchor.set(0.5, 0.91);
      const targetSize = unit.radius * (unit.isBoss ? 3.6 : 3.35);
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
    weaponPivot.x = unit.radius * 0.96;
    weaponPivot.y = -unit.radius * 1.15;

    const weaponGlowGfx = new Graphics();
    weaponGlowGfx.circle(0, -10, 18).fill({ color: unit.weaponSkill?.vfxColor ?? 0xfef08a, alpha: 0.48 });
    weaponGlowGfx.visible = false;
    weaponPivot.addChild(weaponGlowGfx);

    let weaponSprite: Sprite | undefined;
    const weaponGfx = new Graphics();
    if (unit.raceId) {
      const wTex = unit.weaponSpriteKey ? this.texCache.get(getWeaponSpriteUrl(unit.weaponSpriteKey)) : undefined;
      if (wTex) {
        // 빈손 종이 인형 옆에 떠서 360° 휘두르는 다이컷 종이 무기 스프라이트
        weaponSprite = new Sprite(wTex);
        const grip = weaponGrip(unit.weaponSpriteKey);
        weaponSprite.anchor.set(grip.x, grip.y);
        const targetW = (unit.weaponStyle === 'banner' ? 70 : 48) * unit.scale;
        weaponSprite.scale.set(targetW / Math.max(wTex.width, wTex.height));
        weaponSprite.rotation = grip.rotation;
        weaponPivot.addChild(weaponSprite);
      } else {
        this.drawFloatingWeapon(weaponGfx, unit.weaponStyle, unit.weaponColor, unit.weaponGlowColor, unit.isAlly);
        weaponGfx.scale.set(1.35 * unit.scale);
      }
    }
    weaponPivot.addChild(weaponGfx);

    weaponPivot.visible = !unit.isObjective && Boolean(unit.raceId);
    bodyGroup.addChild(weaponPivot);
    root.addChild(bodyGroup);
    this.layerEntities.addChild(root);

    let labelContainer: Container | undefined;
    let hpBarFill: Graphics | undefined;
    let enemyHpFill: Sprite | undefined;
    let enemyHpText: BitmapText | undefined;

    if (unit.isObjective) {
      labelContainer = new Container();
      const nameText = new Text({
        text: unit.isObjective === 'wagon' ? '🐎 상단 마차' : '🏰 성문 바리케이드',
        style: new TextStyle({
          fontFamily: 'Pretendard, Malgun Gothic, sans-serif',
          fontSize: 13,
          fontWeight: '900',
          fill: '#fef3c7',
          stroke: { color: '#78350f', width: 4, join: 'round' },
        }),
        resolution: TEXT_RESOLUTION,
      });
      nameText.anchor.set(0.5, 0.5);
      nameText.y = -16;
      labelContainer.addChild(nameText);

      const hpBg = new Graphics();
      hpBg.roundRect(-35, -5, 70, 9, 3).fill({ color: 0x1c1917, alpha: 0.95 }).stroke({ color: 0xfbbf24, width: 1.5 });
      labelContainer.addChild(hpBg);

      hpBarFill = new Graphics();
      hpBarFill.roundRect(-33.5, -3.5, 67, 6, 2).fill(0x22c55e);
      labelContainer.addChild(hpBarFill);

      this.labelLayer.addChild(labelContainer);
    } else if (unit.raceId) {
      labelContainer = new Container();
      const nameText = new Text({
        text: unit.name,
        style: new TextStyle({
          fontFamily: 'Pretendard, Malgun Gothic, sans-serif',
          fontSize: 13,
          fontWeight: '800',
          // 내 용병은 흰색, 함께 싸우는 다른 용병은 하늘색, 적이 된 용병은 분홍색
          fill: unit.mercenaryId ? '#ffffff' : unit.isAlly ? '#bae6fd' : '#fda4af',
          stroke: { color: '#22140a', width: 3.5, join: 'round' },
        }),
        resolution: TEXT_RESOLUTION,
      });
      nameText.anchor.set(0.5, 0.5);
      nameText.y = -13;
      // 명패 없이 테두리 글씨만 써서 옆 용병의 얼굴을 덜 가린다
      labelContainer.addChild(nameText);

      const hpBg = new Graphics();
      hpBg.roundRect(-25, -4, 50, 7, 3).fill({ color: 0x1c1917, alpha: 0.92 });
      labelContainer.addChild(hpBg);

      hpBarFill = new Graphics();
      hpBarFill.roundRect(-23.5, -2.5, 47, 4, 2).fill(0x22c55e);
      labelContainer.addChild(hpBarFill);

      this.labelLayer.addChild(labelContainer);
    } else {
      // 적 체력바: 한 번에 묶어 그려지는 단색 스프라이트와 비트맵 숫자를 써서 수가 많아도 가볍다
      const barW = unit.isBoss ? 72 : 34;
      const barH = unit.isBoss ? 6 : 4;
      labelContainer = new Container();
      const bg = new Sprite(Texture.WHITE);
      bg.anchor.set(0.5);
      bg.setSize(barW + 2, barH + 2);
      bg.tint = 0x1c1917;
      enemyHpFill = new Sprite(Texture.WHITE);
      enemyHpFill.anchor.set(0, 0.5);
      enemyHpFill.x = -barW / 2;
      enemyHpFill.setSize(barW, barH);
      enemyHpFill.tint = unit.isAlly ? 0x22c55e : 0xe11d48;
      enemyHpText = new BitmapText({
        text: '',
        style: {
          fontFamily: 'Pretendard, Malgun Gothic, sans-serif',
          fontSize: 24,
          fontWeight: '800',
          fill: '#ffffff',
          stroke: { color: '#0b0806', width: 6 },
        },
      });
      enemyHpText.anchor.set(0.5, 1);
      enemyHpText.scale.set(unit.isBoss ? 0.5 : 0.38);
      enemyHpText.y = -barH / 2;
      labelContainer.addChild(bg, enemyHpFill, enemyHpText);
      // 용병 이름표가 위에 오도록 맨 아래에 깐다
      this.labelLayer.addChildAt(labelContainer, 0);
    }

    this.unitVisuals.set(unit.id, {
      root,
      standeeBase,
      bodyGroup,
      bodyGfx,
      enemySprite,
      allyFxSprite,
      avatar,
      defaultFaceId,
      currentFaceId: defaultFaceId,
      fxUntil: 0,
      flipScale: unit.facing >= 0 ? 1 : -1,
      fxPop: 0,
      shieldGfx,
      weaponPivot,
      weaponSprite,
      weaponGfx,
      weaponGlowGfx,
      shadow,
      labelContainer,
      hpBarFill,
      enemyHpFill,
      enemyHpText,
      lastHp: -1,
      lastHitFlash: false,
      lastSparkAt: 0,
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

    const now = performance.now();
    const frameDt = Math.min(0.05, this.lastSyncAt ? (now - this.lastSyncAt) / 1000 : 0.016);
    this.lastSyncAt = now;
    const detailed = simulator.units.length <= DETAIL_UNIT_LIMIT;

    // 1) 큰 기술이 남긴 바닥 자국: 몇 초 뒤 사라져 전장이 지저분해지지 않는다
    for (const decal of simulator.newDecals) {
      if (decal.kind !== 'scorch' || decal.radius > 120 || decal.radius < 24) continue;
      this.addParticle(this.marks, this.layerMarks, MARK_ID, MAX_MARKS, {
        x: decal.x,
        y: decal.y,
        size: Math.min(130, decal.radius * 2),
        flat: 0.6,
        alpha: 0.4,
        life: 2.6,
      });
    }
    simulator.newDecals.length = 0;
    this.updateParticles(this.marks, frameDt);

    // 2) 유닛 동기화 + 실시간 표정/FX 전환 + 무기 45° 보정 회전
    let allySumX = 0;
    let allySumY = 0;
    let allyCount = 0;

    for (let i = 0; i < simulator.units.length; i++) {
      const u = simulator.units[i];
      let vis = this.unitVisuals.get(u.id);
      if (!vis) {
        // 전투 중에 나타난 숨은 적
        this.createUnitVisual(u);
        vis = this.unitVisuals.get(u.id);
        if (!vis) continue;
      }

      if (u.state === 'dead' && u.raceId) {
        // 쓰러진 종이 스탠디가 받침대에서 옆으로 납작하게 넘어져 누가 어디서 쓰러졌는지 남는다
        vis.root.position.set(u.x, u.y);
        vis.bodyGroup.rotation = -Math.PI / 2;
        vis.bodyGroup.y = -4;
        vis.root.alpha = 0.78;
        vis.root.zIndex = u.y - 40;
        if (vis.standeeBase) vis.standeeBase.alpha = 0.5;
        vis.weaponPivot.visible = false;
        vis.avatar?.setFx(undefined);
        if (vis.allyFxSprite) {
          const ghostTex = this.texCache.get(getAvatarPartUrl('fx_escaping_ghost'));
          if (ghostTex) {
            vis.allyFxSprite.texture = ghostTex;
            vis.allyFxSprite.scale.set(28 / Math.max(1, ghostTex.width));
            vis.allyFxSprite.y = -32 + Math.sin(now * 0.005 + i) * 4;
            vis.allyFxSprite.visible = true;
          } else {
            vis.allyFxSprite.visible = false;
          }
        }
        if (vis.enemySprite && !vis.avatar) vis.enemySprite.tint = 0x9ca3af;
        if (vis.currentFaceId !== 'face_ko_xx') {
          vis.avatar?.setFace('face_ko_xx');
          vis.currentFaceId = 'face_ko_xx';
        }
        vis.shadow.visible = false;
        if (vis.labelContainer) vis.labelContainer.visible = false;
        continue;
      }
      if (u.state === 'dead') {
        if (vis.deadAt === undefined) {
          vis.deadAt = now;
          if (detailed) {
            this.addParticle(this.sparks, this.layerVfx, 'vfx_explosion', MAX_SPARKS, {
              x: u.x, y: u.y - u.radius * 0.6, size: u.radius * 3, alpha: 0.75, life: 0.38, grow: 0.5, tint: 0xf5e6c8,
            });
          }
        }
        // 맞은 쪽으로 튕기며 넘어져 사라진다
        const fall = (now - vis.deadAt) / 420;
        vis.root.visible = fall < 1;
        vis.root.rotation = -u.facing * Math.min(1, fall * 1.6) * 1.45;
        vis.root.y = u.y - Math.sin(Math.min(1, fall) * Math.PI) * 16;
        vis.root.alpha = Math.max(0, 1 - fall * fall);
        vis.shadow.visible = false;
        if (vis.labelContainer) vis.labelContainer.visible = false;
        continue;
      }

      if (u.mercenaryId) {
        allySumX += u.x;
        allySumY += u.y;
        allyCount++;
      }

      vis.root.visible = true;
      vis.shadow.visible = true;
      vis.shadow.x = u.x;
      vis.shadow.y = u.y + 4;
      vis.shadow.scale.set(Math.max(0.5, 1 - u.z * 0.006));

      // 3D 종이 뒤집기(Paper Flip): 방향이 바뀔 때 +1 -> 0 -> -1 로 촥! 뒤집히는 연출
      const targetFlip = u.facing >= 0 ? 1 : -1;
      if (!u.isObjective && vis.flipScale !== targetFlip) {
        const flipStep = frameDt * 15;
        if (Math.abs(targetFlip - vis.flipScale) <= flipStep) {
          vis.flipScale = targetFlip;
        } else {
          vis.flipScale += Math.sign(targetFlip - vis.flipScale) * flipStep;
        }
      }
      const absFlip = u.isObjective ? 1 : Math.abs(vis.flipScale);
      const signedFlip = u.isObjective
        ? 1
        : (vis.flipScale >= 0 ? 1 : -1) * Math.max(0.06, absFlip);
      const isFlipEdge = !u.isObjective && absFlip < 0.45;
      const flipHop = isFlipEdge ? Math.sin((1 - absFlip / 0.45) * Math.PI) * 6 : 0;

      // 이동·대기 중 종이 인형 특유의 통통 흔들림(워블)
      const moveBob =
        !u.isObjective && u.state === 'move' ? Math.abs(Math.sin(now * 0.014 + i * 1.3)) * 5 : 0;
      const walkTilt =
        !u.isObjective && u.state === 'move' ? Math.sin(now * 0.014 + i * 1.3) * 0.07 : 0;

      vis.root.x = u.x;
      vis.root.y = u.y - u.z;
      vis.root.zIndex = u.y;
      vis.bodyGroup.scale.set(signedFlip * u.squashX, u.squashY);
      vis.bodyGroup.y = -(flipHop + moveBob);

      // 종이 인형 공격 기울기 + 피격 움찔
      const recoil = u.hitFlashTimer > 0 ? -4.5 : 0;
      const lunge = u.isObjective ? 0 : u.raceId ? u.weaponThrust * 0.45 : u.weaponThrust * 0.95;
      vis.bodyGroup.x = u.facing * (lunge + recoil);
      if (!u.isObjective) {
        const attackLean = u.raceId
          ? u.weaponSwingAngle * 0.085 + u.facing * u.weaponThrust * 0.012
          : u.facing * u.weaponThrust * 0.022;
        vis.bodyGroup.rotation = walkTilt + attackLean;
      }

      vis.shieldGfx.visible = u.shieldHp > 0;
      vis.weaponGlowGfx.visible = u.weaponGlowActive;

      const isFlash = u.hitFlashTimer > 0;
      const paperTint = isFlash ? 0xff8f7a : isFlipEdge ? 0xe9d8b5 : 0xffffff;
      if (vis.enemySprite && vis.enemySprite.tint !== paperTint) {
        vis.enemySprite.tint = paperTint;
      }
      if (isFlash !== vis.lastHitFlash) {
        if (vis.avatar) vis.avatar.container.tint = isFlash ? 0xffa08c : 0xffffff;
        if (vis.bodyGfx) {
          this.drawBeanBody(vis.bodyGfx, u, isFlash);
        }
        vis.lastHitFlash = isFlash;
      }

      // 아군 실시간 표정 (모듈 폴백 시)
      if (vis.avatar && vis.defaultFaceId) {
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
          vis.avatar.setFace(desiredFace);
          vis.currentFaceId = desiredFace;
        }
      }

      // 만화 종이 스티커 효과: 상호작용·피격·스킬·원한 발동 시에만 머리 위에 찰싹! 팝인
      if (vis.avatar || vis.allyFxSprite) {
        const hpRatio = u.hp / Math.max(1, u.maxHp);
        const trigger =
          u.knockbackTimer > 0
            ? 'fx_stun_stars'
            : u.state === 'skill'
            ? 'fx2_star_burst'
            : isFlash && hpRatio < 0.45
            ? 'prop_cheek_bandage'
            : u.grudgeFaction && u.state === 'strike'
            ? 'fx_anger_vein'
            : undefined;
        if (trigger) vis.fxUntil = now + 720;
        const desiredFx = trigger ?? (now < vis.fxUntil ? vis.currentFxId : undefined);
        if (vis.currentFxId !== desiredFx) {
          vis.avatar?.setFx(desiredFx);
          if (vis.allyFxSprite) {
            const fxTex = desiredFx ? this.texCache.get(getAvatarPartUrl(desiredFx)) : undefined;
            if (fxTex) {
              vis.allyFxSprite.texture = fxTex;
              vis.fxPop = 1.0;
              vis.allyFxSprite.visible = true;
            } else {
              vis.allyFxSprite.visible = false;
            }
          }
          vis.currentFxId = desiredFx;
        }
        if (vis.allyFxSprite && vis.allyFxSprite.visible && vis.allyFxSprite.texture) {
          vis.fxPop = Math.max(0, vis.fxPop - frameDt * 5.5);
          const popScale = 1 + Math.sin(vis.fxPop * Math.PI) * 0.45;
          vis.allyFxSprite.scale.set((36 / Math.max(1, vis.allyFxSprite.texture.width)) * popScale);
        }
      }

      if (u.weaponOrbitRadius > 0) {
        vis.weaponPivot.x = Math.cos(u.weaponOrbitAngle) * u.weaponOrbitRadius;
        vis.weaponPivot.y = -u.radius * 1.05 + Math.sin(u.weaponOrbitAngle) * u.weaponOrbitRadius * 0.65;
        vis.weaponPivot.rotation = u.weaponOrbitAngle + Math.PI * 0.5;
      } else {
        vis.weaponPivot.x = u.radius * 0.96 + u.weaponThrust + u.weaponOffsetX;
        vis.weaponPivot.y = -u.radius * 1.15 + u.weaponOffsetY;
        vis.weaponPivot.rotation =
          u.weaponSwingAngle * u.facing * (vis.weaponSprite ? weaponGrip(u.weaponSpriteKey).swing : 1);
      }
      if (vis.avatar) this.poseArms(vis.avatar, vis.weaponPivot);

      if (vis.labelContainer) {
        vis.labelContainer.visible = true;
        vis.labelContainer.x = u.x;
        if (u.raceId || u.isObjective) vis.labelContainer.scale.set(this.textScale());
        vis.labelContainer.y = u.y - u.z - (u.isObjective ? 96 : u.radius * (u.raceId ? 3.45 : 3.5));
        if (u.hp !== vis.lastHp) {
          if (detailed && u.hp < vis.lastHp && now - vis.lastSparkAt > 110) {
            vis.lastSparkAt = now;
            this.addParticle(this.sparks, this.layerVfx, 'vfx_hit_starburst', MAX_SPARKS, {
              x: u.x + u.facing * u.radius * 0.4, y: u.y - u.radius * 0.9, size: u.radius * 2.1, alpha: 0.95, life: 0.16, grow: 0.5,
              tint: u.isAlly ? 0xff9c8a : 0xfff3c4, angle: (i * 1.7 + now * 0.01) % 6.28,
            });
          }
          vis.lastHp = u.hp;
          const hpRatio = Math.max(0, Math.min(1, u.hp / u.maxHp));
          if (vis.hpBarFill) {
            const barColor = !u.isAlly
              ? 0xe11d48
              : u.isObjective
              ? hpRatio > 0.5 ? 0x10b981 : hpRatio > 0.25 ? 0xfbbf24 : 0xef4444
              : hpRatio > 0.5 ? 0x22c55e : hpRatio > 0.25 ? 0xf59e0b : 0xef4444;
            vis.hpBarFill.clear();
            if (u.isObjective) {
              vis.hpBarFill.roundRect(-33.5, -3.5, Math.max(1, 67 * hpRatio), 6, 2).fill(barColor);
            } else {
              vis.hpBarFill.roundRect(-23.5, -2.5, Math.max(1, 47 * hpRatio), 4, 2).fill(barColor);
            }
          }
          if (vis.enemyHpFill && vis.enemyHpText) {
            vis.enemyHpFill.width = Math.max(1, (u.isBoss ? 72 : 34) * hpRatio);
            vis.enemyHpText.text = Math.max(1, Math.ceil(u.hp)).toLocaleString('ko-KR');
            // 아직 안 맞은 적은 막대만 보여 숫자가 서로 겹치지 않게 한다. 대규모 전투에서는 대장만 숫자를 보인다
            vis.enemyHpText.visible = u.isBoss || (detailed && !u.isAlly && u.hp < u.maxHp);
          }
        }
      }
    }

    this.updateParticles(this.sparks, frameDt);
    this.updateAuraRings(simulator);
    if (detailed) this.fadeCoveringProps(simulator);

    // 3) Layer 4 VFX: 가산 블렌딩(add) + tint 스프라이트 풀 + 폴백
    this.vfxGfx.clear();
    let vfxSprIdx = 0;

    for (let i = 0; i < simulator.vfx.length; i++) {
      const fx = simulator.vfx[i];
      const t = Math.max(0, fx.life / fx.maxLife);
      if (fx.kind === 'chemi_wipe') {
        // 화면을 덮는 번개 대신 적 한 명 한 명에게 떨어지는 번개
        if (!this.struckWipes.has(fx.id)) {
          this.struckWipes.add(fx.id);
          this.strikeLightning(simulator, fx.color);
        }
        continue;
      }
      if (fx.kind === 'warning') {
        // 공격이 떨어질 자리: 안쪽 원이 다 차면 터진다
        this.vfxGfx.ellipse(fx.x, fx.y, fx.radius, fx.radius * 0.8).fill({ color: fx.color, alpha: 0.12 });
        this.vfxGfx.ellipse(fx.x, fx.y, fx.radius, fx.radius * 0.8).stroke({ color: fx.color, width: 3, alpha: 0.75 });
        this.vfxGfx.ellipse(fx.x, fx.y, fx.radius * (1 - t), fx.radius * 0.8 * (1 - t)).fill({ color: fx.color, alpha: 0.2 });
        continue;
      }
      if (fx.kind === 'aim_line') {
        this.vfxGfx.moveTo(fx.x, fx.y).lineTo(fx.targetX ?? fx.x, fx.targetY ?? fx.y).stroke({ color: fx.color, width: 1.5 + (1 - t) * 2, alpha: 0.55 });
        continue;
      }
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
        // 바닥에 퍼지는 고리와 폭발은 돌리지 않아야 땅에 붙어 보인다
        const grounded = fx.kind === 'heal' || fx.kind === 'holy_ring' || fx.kind === 'shockwave' || fx.kind === 'flame_storm' || fx.kind === 'earthshatter';
        spr.position.set(fx.x, fx.y - 8);
        spr.rotation = grounded ? 0 : fx.angle;
        spr.tint = fx.color;
        spr.alpha = Math.min(1, t * 1.1);
        const rScale = Math.min(300, fx.radius * (1.35 + (1 - t) * 0.65)) / Math.max(tex.width, tex.height);
        spr.scale.set(rScale);
      } else if (fx.kind === 'projectile' && fx.targetX !== undefined && fx.targetY !== undefined) {
        // 선이 아니라 화살이 날아간다
        const px = fx.x + (fx.targetX - fx.x) * (1 - t);
        const py = fx.y + (fx.targetY - fx.y) * (1 - t);
        const ang = Math.atan2(fx.targetY - fx.y, fx.targetX - fx.x);
        const tailX = px - Math.cos(ang) * 26;
        const tailY = py - Math.sin(ang) * 26;
        this.vfxGfx.moveTo(tailX, tailY).lineTo(px, py).stroke({ color: 0x4a2f17, width: 2.6 });
        this.vfxGfx
          .poly([
            px + Math.cos(ang) * 8, py + Math.sin(ang) * 8,
            px + Math.cos(ang + 2.3) * 5, py + Math.sin(ang + 2.3) * 5,
            px + Math.cos(ang - 2.3) * 5, py + Math.sin(ang - 2.3) * 5,
          ])
          .fill(0xf8fafc);
      } else if (fx.kind === 'afterimage' && fx.targetX !== undefined && fx.targetY !== undefined) {
        this.vfxGfx.moveTo(fx.x, fx.y - 10).lineTo(fx.targetX, fx.targetY - 10).stroke({ color: fx.color, width: 5 * t, alpha: t * 0.7 });
      }
    }

    for (let i = vfxSprIdx; i < this.vfxSpritePool.length; i++) {
      this.vfxSpritePool[i].visible = false;
    }

    // 4) Layer 4 데미지 / COMBO / CLASH / 자충우돌 / 무기 스킬 팝업 텍스트
    this.syncCallouts(simulator.callouts);

    // 5) 동적 카메라 추적 + 줌 전환 + 흔들림
    const view = this.battleBounds(simulator);
    const focusX = allyCount > 0 ? view.x * 0.7 + (allySumX / allyCount) * 0.3 : view.x;
    const focusY = allyCount > 0 ? view.y * 0.7 + (allySumY / allyCount) * 0.3 : view.y;
    this.cameraX += (focusX - this.cameraX) * 0.06;
    this.cameraY += (focusY - this.cameraY) * 0.06;

    const screenW = this.app.screen.width;
    const screenH = this.app.screen.height;
    const { arenaWidth, arenaHeight } = simulator.config;
    // 전투가 끝나면 전장이 거의 다 보이도록 물러나, 누가 남고 누가 쓰러졌는지 보여 준다
    const coverZoom = Math.max(screenW / arenaWidth, screenH / arenaHeight);
    this.finaleBlend += ((simulator.finished ? 1 : 0) - this.finaleBlend) * 0.08;
    // 싸우는 사람들이 화면을 채우도록 당긴다. 대규모 전투는 전장이 화면을 채울 만큼만 당긴다
    const fitZoom = detailed
      ? Math.max(
          coverZoom,
          Math.min(2, Math.max(1.3, Math.min(screenW / (view.w + 200), (screenH - 110) / (view.h + 170))))
        )
      : Math.max(coverZoom, simulator.currentZoom);
    this.zoom = this.zoom === 0 ? fitZoom : this.zoom + (fitZoom - this.zoom) * 0.035;
    const zoom = this.zoom + (Math.min(this.zoom, coverZoom) - this.zoom) * this.finaleBlend;
    // 전장 바깥의 빈 공간이 보이지 않게 카메라를 가둔다. 결과 창이 가리는 아래쪽만 여유를 둔다
    const halfW = screenW / 2 / zoom;
    const halfH = screenH / 2 / zoom;
    const panel = (110 * this.finaleBlend) / zoom;
    this.cameraX =
      halfW * 2 >= arenaWidth ? arenaWidth / 2 : Math.max(halfW, Math.min(arenaWidth - halfW, this.cameraX));
    this.cameraY =
      halfH * 2 >= arenaHeight
        ? arenaHeight / 2 + panel / 2
        : Math.max(
            halfH,
            Math.min(arenaHeight - halfH + panel, this.cameraY)
          );

    const shakeX = simulator.shakeIntensity > 0 ? (Math.random() - 0.5) * simulator.shakeIntensity * 1.1 : 0;
    const shakeY = simulator.shakeIntensity > 0 ? (Math.random() - 0.5) * simulator.shakeIntensity * 1.1 : 0;

    this.world.scale.set(zoom);
    this.world.x = screenW * 0.5 - this.cameraX * zoom + shakeX;
    this.world.y = screenH * 0.5 - this.cameraY * zoom + shakeY;
  }

  /** 무기 든 팔(먼 쪽)은 손잡이를 향해 뻗고, 반대 팔은 반동처럼 작게 따라 움직인다. */
  private poseArms(avatar: PixiAvatar, weapon: Container): void {
    const { near, far } = avatar;
    if (!far) return;
    const k = avatar.container.scale.x;
    const dx = weapon.x / k - far.joint.x;
    const dy = weapon.y / k - far.joint.y;
    // 팔은 아래(+y)로 늘어진 그림이므로 90°를 뺀다
    far.joint.rotation = Math.atan2(dy, dx) - Math.PI / 2;
    const stretch = Math.max(0.8, Math.min(1.25, Math.hypot(dx, dy) / ARM_REACH));
    far.joint.scale.set(1, stretch);
    if (near) near.joint.rotation = near.restRotation + Math.sin(far.joint.rotation + Math.PI / 2) * 0.35;
  }

  /** 글씨를 화면에서 늘 같은 크기로 보이게 하는 배율 */
  private textScale(): number {
    return 1 / Math.max(1, this.world?.scale.x ?? 1);
  }

  private addParticle(
    list: Particle[],
    layer: Container | null,
    texId: string,
    max: number,
    o: {
      x: number;
      y: number;
      size: number;
      alpha: number;
      life: number;
      flat?: number;
      grow?: number;
      tint?: number;
      angle?: number;
      anchorY?: number;
    }
  ): void {
    const tex = this.texCache.get(getVfxUrl(texId));
    if (!tex || !layer) return;
    // 다 쓴 그림을 다시 쓰고, 꽉 차면 가장 오래된 것을 바꾼다
    let p = list.find((item) => item.life <= 0);
    if (!p && list.length >= max) p = list.reduce((a, b) => (a.life < b.life ? a : b));
    if (!p) {
      const spr = new Sprite();
      if (layer === this.layerVfx) layer.addChildAt(spr, 0);
      else layer.addChild(spr);
      p = { spr, life: 0, maxLife: 1, alpha: 1, scale: 1, grow: 0 };
      list.push(p);
    }
    p.life = p.maxLife = o.life;
    p.alpha = o.alpha;
    p.grow = o.grow ?? 0;
    p.scale = o.size / Math.max(tex.width, tex.height);
    p.spr.texture = tex;
    p.spr.anchor.set(0.5, o.anchorY ?? 0.5);
    p.spr.position.set(o.x, o.y);
    p.spr.rotation = o.angle ?? 0;
    p.spr.tint = o.tint ?? 0xffffff;
    p.spr.scale.set(p.scale, p.scale * (o.flat ?? 1));
    p.spr.alpha = o.alpha;
    p.spr.visible = true;
  }

  private updateParticles(list: Particle[], dt: number): void {
    for (const p of list) {
      if (p.life <= 0) continue;
      p.life -= dt;
      const t = Math.max(0, p.life / p.maxLife);
      p.spr.visible = t > 0;
      p.spr.alpha = p.alpha * Math.min(1, t * 1.6);
      if (p.grow) p.spr.scale.set(p.scale * (1 + (1 - t) * p.grow));
    }
  }

  /** 기수의 깃발이 닿는 범위를 바닥에 옅게 그린다 */
  private updateAuraRings(simulator: BattleSimulator): void {
    if (!this.layerShadow) return;
    for (const u of simulator.units) {
      if (u.classId !== 'bannerman' || !u.raceId) continue;
      let ring = this.auraRings.get(u.id);
      if (!ring) {
        ring = new Graphics();
        const r = FORCE_TUNING.bannerRadius;
        ring.circle(0, 0, r).fill({ color: 0xfb923c, alpha: 0.07 }).stroke({ color: 0xea580c, width: 2, alpha: 0.35 });
        this.layerShadow.addChildAt(ring, 0);
        this.auraRings.set(u.id, ring);
      }
      ring.visible = u.state !== 'dead' && !simulator.finished;
      ring.position.set(u.x, u.y);
    }
  }

  private strikeLightning(simulator: BattleSimulator, color: number): void {
    let left = 14;
    for (const u of simulator.units) {
      if (u.isAlly || u.state === 'dead') continue;
      if (left-- <= 0) break;
      this.addParticle(this.sparks, this.layerVfx, 'vfx_lightning', MAX_SPARKS, {
        x: u.x, y: u.y, size: 150, alpha: 0.9, life: 0.5, anchorY: 0.93, tint: color,
      });
    }
  }

  /** 소품 뒤에 사람이 있으면 소품을 비쳐 보이게 한다 */
  private fadeCoveringProps(simulator: BattleSimulator): void {
    for (const { spr, halfW, height } of this.propVisuals) {
      let covers = false;
      for (const u of simulator.units) {
        if (u.state === 'dead') continue;
        if (u.y < spr.y && u.y > spr.y - height && Math.abs(u.x - spr.x) < halfW) {
          covers = true;
          break;
        }
      }
      spr.alpha += ((covers ? 0.4 : 1) - spr.alpha) * 0.15;
    }
  }

  /** 살아 있는 모두를 담는 범위 */
  private battleBounds(simulator: BattleSimulator): { x: number; y: number; w: number; h: number } {
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    for (const u of simulator.units) {
      if (u.state === 'dead') continue;
      x0 = Math.min(x0, u.x);
      x1 = Math.max(x1, u.x);
      y0 = Math.min(y0, u.y);
      y1 = Math.max(y1, u.y);
    }
    if (x0 === Infinity) return { x: this.cameraX, y: this.cameraY, w: 0, h: 0 };
    return { x: (x0 + x1) / 2, y: (y0 + y1) / 2 - 20, w: x1 - x0, h: y1 - y0 };
  }

  /** 글씨마다 Text 하나를 끝까지 써서, 내용이 바뀔 때만 다시 그린다 */
  private syncCallouts(callouts: FloatingCallout[]): void {
    const live = new Set<string>();
    const base = this.textScale();
    for (const data of callouts) {
      live.add(data.id);
      let item = this.calloutTexts.get(data.id);
      if (!item) {
        item = this.calloutPool.pop();
        if (!item) {
          item = new Text({
            text: '',
            style: new TextStyle({
              fontFamily: 'Pretendard, Malgun Gothic, sans-serif',
              fontSize: 20,
              fontWeight: '900',
              fill: '#ffffff',
              stroke: { color: '#22140a', width: 5, join: 'round' },
            }),
            resolution: TEXT_RESOLUTION,
          });
          item.anchor.set(0.5, 0.5);
          this.calloutLayer!.addChild(item);
        }
        item.text = data.text;
        item.style.fill = data.kind === 'bark' ? '#fffbeb' : data.color;
        item.style.fontSize = data.kind === 'bark' ? 14 : 20;
        item.style.stroke = data.kind === 'bark'
          ? { color: '#1c1108', width: 5, join: 'round' }
          : { color: '#22140a', width: 5, join: 'round' };
        item.visible = true;
        this.calloutTexts.set(data.id, item);
      }
      const age = 1 - data.life / data.maxLife;
      // 처음에 크게 튀어나왔다가 제 크기로 돌아온다
      const pop = 1 + Math.max(0, 1 - age * 7) * 0.5;
      const size =
        data.kind === 'damage'
          ? data.isCrit ? 1.15 : 0.78
          : data.kind === 'bark'
          ? 1.15
          : data.kind === 'skill'
          ? 0.95
          : 0.9;
      item.position.set(data.x, data.y);
      item.alpha = Math.min(1, (data.life / data.maxLife) * 2.2);
      item.scale.set(base * size * pop);
    }
    for (const [id, item] of this.calloutTexts) {
      if (live.has(id)) continue;
      item.visible = false;
      this.calloutPool.push(item);
      this.calloutTexts.delete(id);
    }
  }

  public destroy(): void {
    this.destroyed = true;
    this.unitVisuals.clear();
    this.calloutPool.length = 0;
    this.vfxSpritePool.length = 0;
    this.auraRings.clear();
    this.calloutTexts.clear();
    this.marks.length = 0;
    this.sparks.length = 0;
    this.propVisuals.length = 0;
    if (this.app) {
      this.app.destroy(true, { children: true });
      this.app = null;
    }
  }
}
