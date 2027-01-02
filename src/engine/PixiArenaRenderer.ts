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
import {
  ALL_ALLY_ACTION_SPRITE_IDS,
  ALL_ALLY_HIT_SPRITE_IDS,
  ALL_ALLY_SPRITE_IDS,
  allyActionSpriteId,
  allyHitSpriteId,
  enemyActionSpriteId,
  resolveAllySpriteId,
} from '../data/allySprites';
import { AVATAR_CANVAS_SIZE, muzzleForFace } from '../data/avatarAnchors';
import { TERRAINS } from '../data/terrains';
import { WEAPONS } from '../data/weapons';
import { FORCE_TUNING, GUEST_PERSONALITY, specOf } from '../rules/forces';
import {
  BOARD_H,
  BOARD_LEFT,
  BOARD_TOP,
  BOARD_W,
  CENTER_GAP,
  ENEMY_BOARD_LEFT,
  ROW_DEPTH_SCALE,
  SIDE_BOARD_W,
  SIDE_COLS,
  SIDE_ROWS,
  TILE_H,
  TILE_W,
  cellCorners,
  cellToWorld,
  projectBoardPoint,
  sideBoardCorners,
} from '../rules/tacticalGrid';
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
import {
  playBattleClash,
  playBattleConfetti,
  playBattleHit,
  playBattleSkill,
  playWoodClack,
} from '../utils/soundFx';
import type { BattleSimulator } from './BattleSimulator';
import {
  buildPaperBackdrop,
  updatePaperBackdrop,
  type PaperBackdropRig,
} from './paperBackdrop';
import { buildPixiAvatar, type PixiAvatar } from './pixiAvatar';

interface UnitVisual {
  root: Container;
  standeeBase?: Graphics;
  bodyGroup: Container;
  bodyGfx?: Graphics;
  enemySprite?: Sprite;
  /** 기본 스탠디 텍스처 & 다키스트 던전식 3단 스냅 컷(기합 공격 / 피격 방어) 텍스처 */
  idleTex?: Texture;
  actionTex?: Texture;
  hitTex?: Texture;
  /** 빈사(HP < 35%) 시 종이 구겨짐 주름 오버레이 */
  crumpleGfx?: Graphics;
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
  /** 기합/피격 스냅 컷 유지 종료 시각(ms) 및 총 길이(ms) */
  actionCutUntil: number;
  actionCutTotal: number;
  hitCutUntil: number;
  hitCutTotal: number;
  /** 팝업북 등장 시작 시각(초) 및 전개 시간(초) */
  popupStart: number;
  popupDuration: number;
  /** 이전 프레임 무기 각도(잔상 트리거용) */
  prevSwingAngle: number;
  /** 사망 종이 컨페티 발사 여부 */
  confettiSpawned: boolean;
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
  /** 9×5 전술 보드: 이전 프레임 격자 좌표 (칸 이동 '탁!' 효과음용) */
  lastGridCol?: number;
  lastGridRow?: number;
  /** 2.5D 종이 탄성 기울어짐(Spring Tilt) */
  tilt: number;
  tiltVel: number;
  prevHitFlash: number;
  /** 3D 페이퍼 플립 시 보이는 종이 단면 두께선 */
  paperEdgeGfx?: Graphics;
}

/** 책상 램프 빛줄기 속을 떠다니는 부유 먼지 입자 */
interface DustMote {
  gfx: Graphics;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  phase: number;
}

/** 사망 시 흩날리는 색종이 조각(페이퍼 컨페티) */
interface ConfettiPiece {
  gfx: Graphics;
  x: number;
  y: number;
  vx: number;
  vy: number;
  z: number;
  vz: number;
  rot: number;
  vrot: number;
  spin: number;
  vspin: number;
  life: number;
  maxLife: number;
}

/** 치명타·스킬·상쇄 순간 팝업되는 만화 효과음 다이컷 종이 스티커 */
interface ComicSfxSticker {
  root: Container;
  life: number;
  maxLife: number;
  tilt: number;
}

/** 무기 고속 휘두르기 잔상(고스트 종이 무기) */
interface WeaponGhost {
  spr: Sprite;
  life: number;
  maxLife: number;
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
  private backdropRig: PaperBackdropRig | null = null;
  private layerBoard: Container | null = null;
  private turnOverlayGfx: Graphics | null = null;
  private layerMarks: Container | null = null;
  private layerShadow: Container | null = null;
  private layerEntities: Container | null = null;
  private layerVfx: Container | null = null;
  private lampLayer: Container | null = null;
  private dustMotes: DustMote[] = [];
  private vfxGfx: Graphics | null = null;
  private vfxSpritePool: Sprite[] = [];
  private labelLayer: Container | null = null;
  private calloutLayer: Container | null = null;
  private vignetteGfx: Graphics | null = null;
  private onSelectUnit: ((unitId: string | null) => void) | null = null;
  private selectedUnitId: string | null = null;
  private lastSimulator: BattleSimulator | null = null;
  private pointerDownHandler: ((e: PointerEvent) => void) | null = null;
  private pointerMoveHandler: ((e: PointerEvent) => void) | null = null;
  private pointerLeaveHandler: (() => void) | null = null;
  private pointerTargetX = 0;
  private pointerNormX = 0;
  private stageFocusX = BOARD_LEFT + BOARD_W * 0.5;

  private texCache: Map<string, Texture> = new Map();
  private unitVisuals: Map<string, UnitVisual> = new Map();
  private calloutPool: Text[] = [];
  private calloutTexts: Map<string, Text> = new Map();
  private marks: Particle[] = [];
  private sparks: Particle[] = [];
  private confetti: ConfettiPiece[] = [];
  private sfxStickers: ComicSfxSticker[] = [];
  private weaponGhosts: WeaponGhost[] = [];
  private seenSfxCallouts: Set<string> = new Set();
  private lastSfxStickerAt = 0;
  private sfxSeq = 0;
  private introElapsed = 0;
  private spawnSeq = 0;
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
    for (const id of ALL_ALLY_ACTION_SPRITE_IDS) urls.add(getAllySpriteUrl(id));
    for (const id of ALL_ALLY_HIT_SPRITE_IDS) urls.add(getAllySpriteUrl(id));
    urls.add(getMapMarkerUrl('map_token_wagon'));
    urls.add(getPropSpriteUrl('prop_barricade'));
    // 9×5 전술 보드 타일 propSprite 프리로드 (decal_mud_puddle 포함 모두 sprites/props/)
    for (const tile of simulator.tiles ?? []) {
      if (!tile.propSprite) continue;
      urls.add(getPropSpriteUrl(tile.propSprite));
    }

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
        if (!u.enemySpriteId.startsWith('minion_')) {
          urls.add(getEnemySpriteUrl(enemyActionSpriteId(u.enemySpriteId)));
        }
      }
    }
    // 예비 증원 웨이브 포함 출현 예정 적군의 기본·기합 공격 컷까지 미리 프리로드
    for (const g of simulator.config.enemies) {
      const spec = specOf(g, 'enemy');
      if (spec) {
        urls.add(soldierUrl(spec.sprite));
        if (!spec.sprite.startsWith('minion_')) {
          urls.add(getEnemySpriteUrl(enemyActionSpriteId(spec.sprite)));
        }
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
        if (spec) {
          urls.add(soldierUrl(spec.sprite));
          if (!spec.sprite.startsWith('minion_')) {
            urls.add(getEnemySpriteUrl(enemyActionSpriteId(spec.sprite)));
          }
        }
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

    const vignetteGfx = new Graphics();
    vignetteGfx.eventMode = 'none';
    this.vignetteGfx = vignetteGfx;
    app.stage.addChild(vignetteGfx);

    this.pointerDownHandler = (e: PointerEvent) => {
      if (!this.app || !this.world || !this.lastSimulator) return;
      const rect = this.app.canvas.getBoundingClientRect();
      const cx = e.clientX - rect.left;
      const cy = e.clientY - rect.top;
      const wx = (cx - this.world.x) / this.world.scale.x;
      const wy = (cy - this.world.y) / this.world.scale.y;

      let bestUnit: BattleUnit | null = null;
      let bestDist = 96;
      for (const u of this.lastSimulator.units) {
        if (u.state === 'dead') continue;
        const d = Math.hypot(u.x - wx, u.y - 55 - wy);
        if (d < bestDist) {
          bestDist = d;
          bestUnit = u;
        }
      }
      this.onSelectUnit?.(bestUnit ? bestUnit.id : null);
    };
    app.canvas.addEventListener('pointerdown', this.pointerDownHandler);
    this.pointerMoveHandler = (e: PointerEvent) => {
      if (!this.app) return;
      const rect = this.app.canvas.getBoundingClientRect();
      if (rect.width <= 0) return;
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointerTargetX = Math.max(-1, Math.min(1, nx));
    };
    this.pointerLeaveHandler = () => {
      this.pointerTargetX = 0;
    };
    app.canvas.addEventListener('pointermove', this.pointerMoveHandler);
    app.canvas.addEventListener('pointerleave', this.pointerLeaveHandler);

    this.layerFloor = new Container();
    this.layerBoard = new Container();
    this.turnOverlayGfx = new Graphics();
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

    this.layerBoard.addChild(this.turnOverlayGfx);
    world.addChild(this.layerFloor);

    // ② 다층 팝업북 원경 시차 (Parallax Paper Cutout Backdrop): 보드 뒤 상단 2겹 다이컷 배경 판
    this.backdropRig = buildPaperBackdrop(terrainId, arenaWidth, BOARD_TOP);
    world.addChild(this.backdropRig.root);

    world.addChild(this.layerBoard);
    world.addChild(this.layerShadow);
    world.addChild(this.layerEntities);
    world.addChild(this.layerVfx);

    this.lampLayer = new Container();
    this.lampLayer.eventMode = 'none';
    this.buildLampAtmosphere(arenaWidth, arenaHeight);
    world.addChild(this.lampLayer);

    this.buildTacticalBoard();

    for (let i = 0; i < simulator.props.length; i++) {
      this.createPropVisual(simulator.props[i], i);
    }
    for (const unit of simulator.units) {
      this.createUnitVisual(unit);
    }

    this.cameraX = BOARD_LEFT + BOARD_W * 0.5;
    this.cameraY = BOARD_TOP + BOARD_H * 0.5 - 18;
    this.stageFocusX = this.cameraX;
    this.pointerTargetX = 0;
    this.pointerNormX = 0;
  }

  public setOnSelectUnit(cb: ((unitId: string | null) => void) | null): void {
    this.onSelectUnit = cb;
  }

  public setSelectedUnitId(unitId: string | null): void {
    this.selectedUnitId = unitId;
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

  /** 좌상단 책상 램프 빛줄기(God Ray) & 28개 부유 먼지 입자 생성 */
  private buildLampAtmosphere(width: number, height: number): void {
    if (!this.lampLayer) return;
    const rays = new Graphics();
    rays
      .poly([
        width * 0.02, -40,
        width * 0.28, -40,
        width * 0.78, height + 60,
        width * 0.34, height + 60,
      ])
      .fill({ color: 0xffe5ad, alpha: 0.08 });
    rays
      .poly([
        width * 0.14, -40,
        width * 0.42, -40,
        width * 0.94, height + 60,
        width * 0.56, height + 60,
      ])
      .fill({ color: 0xffe5ad, alpha: 0.045 });
    this.lampLayer.addChild(rays);

    this.dustMotes.length = 0;
    for (let i = 0; i < 28; i++) {
      const radius = 1.6 + ((i * 13) % 10) * 0.22;
      const gfx = new Graphics();
      gfx.circle(0, 0, radius).fill({ color: 0xfff3c4, alpha: 0.72 });
      const x = ((i * 197 + 80) % Math.max(200, width - 120)) + 60;
      const y = ((i * 131 + 50) % Math.max(200, height - 100)) + 50;
      gfx.position.set(x, y);
      this.lampLayer.addChild(gfx);
      this.dustMotes.push({
        gfx,
        x,
        y,
        vx: 8 + (i % 5) * 2.5,
        vy: -5 - (i % 4) * 1.8,
        radius,
        phase: i * 0.73,
      });
    }
  }

  /** 유니콘 오버로드식 2.5D 사다리꼴 원근 테이블탑 보드 + 원목 앞면 두께 베벨 */
  private buildTacticalBoard(): void {
    if (!this.layerBoard || !this.turnOverlayGfx) return;

    const frame = new Graphics();
    const toFlat = (pts: Array<{ x: number; y: number }>) => pts.flatMap((p) => [p.x, p.y]);
    const bevelH = 22;

    // ── 중앙 교전 무대 (원근 투시 황금 교차선/문양 원형 라인) ──
    const gapX = BOARD_LEFT + SIDE_BOARD_W;
    const centerRawX = gapX + CENTER_GAP * 0.5;
    const centerRawY = BOARD_TOP + BOARD_H * 0.5;
    const gapPoly = [
      projectBoardPoint(gapX + 4, BOARD_TOP + 12),
      projectBoardPoint(ENEMY_BOARD_LEFT - 4, BOARD_TOP + 12),
      projectBoardPoint(ENEMY_BOARD_LEFT - 4, BOARD_TOP + BOARD_H - 12),
      projectBoardPoint(gapX + 4, BOARD_TOP + BOARD_H - 12),
    ];
    frame.poly(toFlat(gapPoly)).fill({ color: 0xfef3c7, alpha: 0.1 });

    const centerPt = projectBoardPoint(centerRawX, centerRawY);
    frame
      .ellipse(centerPt.x, centerPt.y, Math.min(CENTER_GAP * 0.44, 68), Math.min(CENTER_GAP * 0.34, 52))
      .fill({ color: 0xfbbf24, alpha: 0.09 })
      .stroke({ color: 0xf59e0b, width: 2.4, alpha: 0.46 });
    frame
      .ellipse(centerPt.x, centerPt.y, Math.min(CENTER_GAP * 0.3, 46), Math.min(CENTER_GAP * 0.22, 34))
      .stroke({ color: 0xfef3c7, width: 1.6, alpha: 0.56 });

    const vTop = projectBoardPoint(centerRawX, BOARD_TOP + 22);
    const vBot = projectBoardPoint(centerRawX, BOARD_TOP + BOARD_H - 22);
    const hLeft = projectBoardPoint(gapX + 18, centerRawY);
    const hRight = projectBoardPoint(ENEMY_BOARD_LEFT - 18, centerRawY);
    frame
      .moveTo(vTop.x, vTop.y)
      .lineTo(vBot.x, vBot.y)
      .stroke({ color: 0xd97706, width: 2, alpha: 0.3 });
    frame
      .moveTo(hLeft.x, hLeft.y)
      .lineTo(hRight.x, hRight.y)
      .stroke({ color: 0xd97706, width: 2, alpha: 0.25 });

    const drawWoodBoard = (isAlly: boolean) => {
      const outer = sideBoardCorners(isAlly, 14);
      const inner = sideBoardCorners(isAlly, 4);
      const frontLeft = outer[3];
      const frontRight = outer[2];

      // 바닥 그림자
      frame
        .poly([
          frontLeft.x - 6, frontLeft.y + bevelH,
          frontRight.x + 8, frontRight.y + bevelH,
          frontRight.x + 20, frontRight.y + bevelH + 14,
          frontLeft.x + 6, frontLeft.y + bevelH + 14,
        ])
        .fill({ color: 0x261509, alpha: 0.36 });

      // 두께 22px 3D 호두나무 원목 보드 앞면 베벨
      frame
        .poly([
          frontLeft.x, frontLeft.y,
          frontRight.x, frontRight.y,
          frontRight.x, frontRight.y + bevelH,
          frontLeft.x, frontLeft.y + bevelH,
        ])
        .fill({ color: isAlly ? 0x4d3118 : 0x432319, alpha: 0.98 })
        .stroke({ color: 0x2b170b, width: 2.5 });
      frame
        .moveTo(frontLeft.x + 4, frontLeft.y + 5)
        .lineTo(frontRight.x - 4, frontRight.y + 5)
        .stroke({ color: 0xd4a373, width: 1.4, alpha: 0.45 });

      // 원목 상판
      frame
        .poly(toFlat(outer))
        .fill({ color: isAlly ? 0x7c5832 : 0x6b3f2e, alpha: 0.95 })
        .stroke({ color: isAlly ? 0x4a2f16 : 0x3f1d16, width: 3.5 });
      frame
        .poly(toFlat(inner))
        .fill({ color: isAlly ? 0xf4e7c8 : 0xf3dfd8, alpha: isAlly ? 0.32 : 0.28 })
        .stroke({ color: isAlly ? 0xfef3c7 : 0xfecdd3, width: 2, alpha: isAlly ? 0.72 : 0.65 });

      // 황동 모서리 리벳
      for (const pt of outer) {
        frame.circle(pt.x, pt.y, 4.2).fill(0xd99b26).stroke({ color: 0x4a2f16, width: 1.3 });
      }
      frame.circle(frontLeft.x + 12, frontLeft.y + bevelH * 0.52, 3.2).fill(0xfbbf24).stroke({ color: 0x4a2f16, width: 1 });
      frame.circle(frontRight.x - 12, frontRight.y + bevelH * 0.52, 3.2).fill(0xfbbf24).stroke({ color: 0x4a2f16, width: 1 });
    };

    drawWoodBoard(true);
    drawWoodBoard(false);

    // ── 아군 3×3 사다리꼴 타일 (col 0..2) ──
    for (let r = 0; r < SIDE_ROWS; r++) {
      for (let c = 0; c < SIDE_COLS; c++) {
        const pts = cellCorners(c, r, 5);
        const isEven = (c + r) % 2 === 0;
        const isFront = c === SIDE_COLS - 1;
        frame
          .poly(toFlat(pts))
          .fill({ color: isEven ? 0xf6ecd3 : 0xefe1bf, alpha: isFront ? 0.58 : 0.45 })
          .stroke({
            color: isFront ? 0x059669 : 0xb48a4a,
            width: isFront ? 2.4 : 1.5,
            alpha: isFront ? 0.8 : 0.54,
          });
      }
    }
    // 아군 전열 방패 방어선 강조선 (col 2 우측 변)
    const allyFrontTop = projectBoardPoint(BOARD_LEFT + SIDE_BOARD_W, BOARD_TOP + 6);
    const allyFrontBot = projectBoardPoint(BOARD_LEFT + SIDE_BOARD_W, BOARD_TOP + BOARD_H - 6);
    frame
      .moveTo(allyFrontTop.x, allyFrontTop.y)
      .lineTo(allyFrontBot.x, allyFrontBot.y)
      .stroke({ color: 0x10b981, width: 4.5, alpha: 0.85 });

    // ── 적군 3×3 사다리꼴 타일 (col 3..5) ──
    for (let r = 0; r < SIDE_ROWS; r++) {
      for (let c = 0; c < SIDE_COLS; c++) {
        const pts = cellCorners(c + 3, r, 5);
        const isEven = (c + r) % 2 === 0;
        const isFront = c === 0;
        frame
          .poly(toFlat(pts))
          .fill({ color: isEven ? 0xf5e0dc : 0xedcfc9, alpha: isFront ? 0.58 : 0.45 })
          .stroke({
            color: isFront ? 0xe11d48 : 0x9f6b61,
            width: isFront ? 2.4 : 1.5,
            alpha: isFront ? 0.8 : 0.54,
          });
      }
    }
    // 적 전열 강조선 (col 3 좌측 변)
    const enemyFrontTop = projectBoardPoint(ENEMY_BOARD_LEFT, BOARD_TOP + 6);
    const enemyFrontBot = projectBoardPoint(ENEMY_BOARD_LEFT, BOARD_TOP + BOARD_H - 6);
    frame
      .moveTo(enemyFrontTop.x, enemyFrontTop.y)
      .lineTo(enemyFrontBot.x, enemyFrontBot.y)
      .stroke({ color: 0xf43f5e, width: 4.5, alpha: 0.85 });

    this.layerBoard.addChildAt(frame, 0);

    // ── 보드 상단 열 라벨 텍스트 (원근 보정) ──
    const allyLabels = ['후열', '중열', '전열'];
    const enemyLabels = ['적 전열', '적 중열', '적 후열'];
    for (let c = 0; c < SIDE_COLS; c++) {
      const aPos = projectBoardPoint(BOARD_LEFT + (c + 0.5) * TILE_W, BOARD_TOP - 16);
      const aLabel = new Text({
        text: allyLabels[c],
        style: new TextStyle({
          fontFamily: 'Pretendard, Malgun Gothic, sans-serif',
          fontSize: 15,
          fontWeight: '900',
          fill: c === 2 ? '#ecfdf5' : '#fef3c7',
          stroke: { color: '#3b2412', width: 4, join: 'round' },
        }),
        resolution: TEXT_RESOLUTION,
      });
      aLabel.anchor.set(0.5, 1);
      aLabel.position.set(aPos.x, aPos.y);
      this.layerBoard.addChild(aLabel);

      const ePos = projectBoardPoint(ENEMY_BOARD_LEFT + (c + 0.5) * TILE_W, BOARD_TOP - 16);
      const eLabel = new Text({
        text: enemyLabels[c],
        style: new TextStyle({
          fontFamily: 'Pretendard, Malgun Gothic, sans-serif',
          fontSize: 15,
          fontWeight: '900',
          fill: c === 0 ? '#ffe4e6' : '#fef3c7',
          stroke: { color: '#3f1d16', width: 4, join: 'round' },
        }),
        resolution: TEXT_RESOLUTION,
      });
      eLabel.anchor.set(0.5, 1);
      eLabel.position.set(ePos.x, ePos.y);
      this.layerBoard.addChild(eLabel);
    }

    // 격자선 위에 현재 차례 스포트라이트 / 다중 타겟 예고 / 결전 포커스 사선 레이어 배치
    this.layerBoard.addChild(this.turnOverlayGfx);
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
    // 따뜻한 책상 램프 빛을 받은 사선 종이 실루엣 그림자 (2.5D 입체감)
    if (!unit.isObjective) {
      const shW = unit.radius * 0.92 * shadowScale;
      const shH = unit.radius * (unit.isBoss ? 2.15 : 1.85);
      const slantX = 24 * shadowScale;
      const slantY = 14 * shadowScale;
      shadow
        .poly([
          -shW * 0.72, 2,
          shW * 0.72, 2,
          shW * 0.85 + slantX, shH * 0.36 + slantY,
          -shW * 0.55 + slantX, shH * 0.38 + slantY,
        ])
        .fill({ color: 0x3b2412, alpha: unit.isFlying ? 0.14 : 0.24 });
    }
    shadow
      .ellipse(0, 0, unit.radius * 0.95 * shadowScale, unit.radius * 0.48 * shadowScale)
      .fill({ color: 0x261509, alpha: unit.isFlying ? 0.24 : 0.32 });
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
      const bw = unit.radius * 1.75;
      const bh = unit.radius * 0.55;
      const rimCol = unit.isAlly ? 0x3b2412 : 0x261414;
      const topCol = unit.raceId
        ? unit.accentColor
        : unit.isAlly
        ? 0x64748b
        : unit.isBoss
        ? 0xb45309
        : 0x7f2929;
      // 받침대 두께 9px (원목 측면)
      standeeBase.ellipse(0, 9, bw, bh).fill(rimCol).stroke({ color: 0x160d07, width: 1.8 });
      // 받침대 상판
      standeeBase.ellipse(0, 0, bw * 0.94, bh * 0.88).fill(topCol).stroke({ color: 0xfef3c7, width: unit.raceId || unit.isBoss ? 1.8 : 1.0, alpha: 0.78 });
      // 종이 인형이 꽂히는 중앙 슬릿 홈
      standeeBase.roundRect(-bw * 0.55, -2, bw * 1.1, 4, 2).fill({ color: 0x160d07, alpha: 0.72 });
      root.addChild(standeeBase);
    }

    const bodyGroup = new Container();
    let bodyGfx: Graphics | undefined;
    let enemySprite: Sprite | undefined;
    let idleTex: Texture | undefined;
    let actionTex: Texture | undefined;
    let hitTex: Texture | undefined;
    let crumpleGfx: Graphics | undefined;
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
        const targetH = unit.isObjective === 'wagon' ? 124 : 134;
        enemySprite.scale.set(targetH / Math.max(1, objTex.height));
        bodyGroup.addChild(enemySprite);
      } else {
        bodyGfx = new Graphics();
        this.drawBeanBody(bodyGfx, unit, false);
        bodyGroup.addChild(bodyGfx);
      }
    } else if (unit.raceId) {
      const spriteId = resolveAllySpriteId({
        id: unit.mercenaryId ?? unit.guestId,
        raceId: unit.raceId,
        classId: unit.classId,
      });
      const allyTex = this.texCache.get(getAllySpriteUrl(spriteId));
      actionTex = this.texCache.get(getAllySpriteUrl(allyActionSpriteId(spriteId)));
      hitTex = this.texCache.get(getAllySpriteUrl(allyHitSpriteId(spriteId)));

      if (allyTex) {
        idleTex = allyTex;
        enemySprite = new Sprite(allyTex);
        enemySprite.anchor.set(0.5, 0.91);
        const targetSize = unit.radius * 6.6;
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
      idleTex = tex;
      if (!unit.enemySpriteId.startsWith('minion_')) {
        actionTex = this.texCache.get(getEnemySpriteUrl(enemyActionSpriteId(unit.enemySpriteId)));
      }
      enemySprite = new Sprite(tex);
      enemySprite.anchor.set(0.5, 0.91);
      const targetSize = unit.radius * (unit.isBoss ? 6.1 : 5.75);
      enemySprite.scale.set(targetSize / Math.max(tex.width, tex.height));
      bodyGroup.addChild(enemySprite);
    } else {
      bodyGfx = new Graphics();
      this.drawBeanBody(bodyGfx, unit, false);
      bodyGroup.addChild(bodyGfx);
    }

    // 빈사 시(HP < 35%) 표시되는 종이 구겨짐 주름선 오버레이
    if (!unit.isObjective && enemySprite) {
      crumpleGfx = new Graphics();
      const cr = unit.radius;
      crumpleGfx
        .moveTo(-cr * 0.95, -cr * 2.15)
        .lineTo(-cr * 0.25, -cr * 1.65)
        .lineTo(-cr * 0.65, -cr * 1.1)
        .lineTo(cr * 0.15, -cr * 0.55)
        .stroke({ color: 0x3b2614, width: 2.2, alpha: 0.48 });
      crumpleGfx
        .moveTo(cr * 0.85, -cr * 1.95)
        .lineTo(cr * 0.2, -cr * 1.35)
        .lineTo(cr * 0.6, -cr * 0.75)
        .stroke({ color: 0x3b2614, width: 2, alpha: 0.44 });
      crumpleGfx
        .moveTo(-cr * 0.9, -cr * 2.12)
        .lineTo(-cr * 0.2, -cr * 1.62)
        .stroke({ color: 0xfffbeb, width: 1.4, alpha: 0.55 });
      crumpleGfx.visible = false;
      bodyGroup.addChild(crumpleGfx);
    }

    const shieldGfx = new Graphics();
    shieldGfx.circle(0, -unit.radius, unit.radius * 1.45).stroke({ color: 0xfef08a, width: 2.5, alpha: 0.8 });
    shieldGfx.visible = false;
    root.addChild(shieldGfx);

    // 3D 페이퍼 플립 시 보이는 크림화이트 종이 단면 두께선
    let paperEdgeGfx: Graphics | undefined;
    if (!unit.isObjective) {
      paperEdgeGfx = new Graphics();
      const eh = unit.radius * 3.2;
      paperEdgeGfx
        .roundRect(-2.5, -eh, 5, eh, 2)
        .fill(0xfffaee)
        .stroke({ color: 0x4a3219, width: 1.2 });
      paperEdgeGfx.visible = false;
      root.addChild(paperEdgeGfx);
    }

    const weaponPivot = new Container();
    weaponPivot.x = unit.radius * 1.45;
    weaponPivot.y = -unit.radius * 1.8;

    const weaponGlowGfx = new Graphics();
    weaponGlowGfx.circle(0, -10, 22).fill({ color: unit.weaponSkill?.vfxColor ?? 0xfef08a, alpha: 0.48 });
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
        const targetW = (unit.weaponStyle === 'banner' ? 108 : 80) * unit.scale;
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

    const spawnIdx = this.spawnSeq++;
    const isInitialWave = this.introElapsed < 0.5;
    const popupStart = isInitialWave
      ? (unit.isAlly ? 0.03 : 0.12) + (spawnIdx % 7) * 0.045
      : this.introElapsed;
    const popupDuration = isInitialWave ? 0.42 : 0.26;
    if (!unit.isObjective) {
      // 팝업북 등장 초기 상태: 바닥에 납작 누워 대기
      bodyGroup.scale.set(unit.facing >= 0 ? 1 : -1, 0.06);
    }

    this.unitVisuals.set(unit.id, {
      root,
      standeeBase,
      bodyGroup,
      bodyGfx,
      enemySprite,
      idleTex,
      actionTex,
      hitTex,
      crumpleGfx,
      allyFxSprite,
      avatar,
      defaultFaceId,
      currentFaceId: defaultFaceId,
      fxUntil: 0,
      flipScale: unit.facing >= 0 ? 1 : -1,
      fxPop: 0,
      actionCutUntil: 0,
      actionCutTotal: 260,
      hitCutUntil: 0,
      hitCutTotal: 300,
      popupStart,
      popupDuration,
      prevSwingAngle: 0,
      confettiSpawned: false,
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
      lastGridCol: unit.gridCol,
      lastGridRow: unit.gridRow,
      tilt: 0,
      tiltVel: 0,
      prevHitFlash: 0,
      paperEdgeGfx,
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
    this.lastSimulator = simulator;

    const now = performance.now();
    const frameDt = Math.min(0.05, this.lastSyncAt ? (now - this.lastSyncAt) / 1000 : 0.016);
    this.lastSyncAt = now;
    this.introElapsed += frameDt;
    const detailed = simulator.units.length <= DETAIL_UNIT_LIMIT;
    this.vfxGfx.clear();
    this.updateTurnOverlay(simulator, now);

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

    // 2) 유닛 동기화 + 60fps 리퀴드 보간 + 실시간 표정/FX 전환 + 결전 포커스 컷
    const alpha = simulator.getTickAlpha();
    const inFocusCut =
      simulator.focusTimer > 0 && Boolean(simulator.focusActorId) && !simulator.finished;
    const focusSet = new Set<string>();
    if (inFocusCut && simulator.focusActorId) {
      focusSet.add(simulator.focusActorId);
      for (const tid of simulator.focusTargetIds ?? []) focusSet.add(tid);
    }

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

      const prevX = u.prevX ?? u.x;
      const prevY = u.prevY ?? u.y;
      const prevZ = u.prevZ ?? u.z;
      const prevSwing = u.prevSwingAngle ?? u.weaponSwingAngle;
      const prevThrust = u.prevThrust ?? u.weaponThrust;
      const rx = prevX + (u.x - prevX) * alpha;
      const ry = prevY + (u.y - prevY) * alpha;
      const rz = prevZ + (u.z - prevZ) * alpha;
      const rSwing = prevSwing + (u.weaponSwingAngle - prevSwing) * alpha;
      const rThrust = prevThrust + (u.weaponThrust - prevThrust) * alpha;

      if (u.state === 'dead' && u.raceId) {
        if (!vis.confettiSpawned) {
          vis.confettiSpawned = true;
          this.spawnPaperConfetti(u.x, u.y - u.z - u.radius, u.accentColor, 14);
        }
        // 쓰러진 종이 스탠디가 받침대에서 옆으로 납작하게 넘어져 누가 어디서 쓰러졌는지 남는다
        vis.root.position.set(u.x, u.y);
        vis.bodyGroup.rotation = -Math.PI / 2;
        vis.bodyGroup.skew.x = 0;
        vis.bodyGroup.y = -4;
        vis.root.alpha = 0.78;
        vis.root.zIndex = u.y - 40;
        if (vis.standeeBase) vis.standeeBase.alpha = 0.5;
        if (vis.crumpleGfx) vis.crumpleGfx.visible = true;
        if (vis.enemySprite && vis.idleTex) vis.enemySprite.texture = vis.idleTex;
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
        if (!vis.confettiSpawned) {
          vis.confettiSpawned = true;
          this.spawnPaperConfetti(u.x, u.y - u.z - u.radius, u.isBoss ? 0xf59e0b : u.bodyColor, u.isBoss ? 20 : 10);
        }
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

      // 칸 이동 시 원목 말 '탁!' 효과음
      if (
        vis.lastGridCol !== undefined &&
        vis.lastGridRow !== undefined &&
        (u.gridCol !== vis.lastGridCol || u.gridRow !== vis.lastGridRow)
      ) {
        playWoodClack();
      }
      vis.lastGridCol = u.gridCol;
      vis.lastGridRow = u.gridRow;

      if (u.mercenaryId) {
        allySumX += rx;
        allySumY += ry;
        allyCount++;
      }

      vis.root.visible = true;
      vis.shadow.visible = true;
      vis.shadow.x = rx;
      vis.shadow.y = ry + 4;
      vis.shadow.scale.set(Math.max(0.5, 1 - rz * 0.006));

      // ① 팝업북 등장(Pop-Up Book Intro): 바닥에 납작 누워 있던 종이 스탠디가 탄성 있게 벌떡 일어남
      let popupScaleY = 1;
      let popupSkew = 0;
      if (!u.isObjective && !simulator.finished) {
        const rawP = (this.introElapsed - vis.popupStart) / vis.popupDuration;
        if (rawP <= 0) {
          popupScaleY = 0.06;
          popupSkew = 0.34 * -(u.facing >= 0 ? 1 : -1);
        } else if (rawP < 1) {
          const c1 = 1.9;
          const c3 = c1 + 1;
          const t1 = rawP - 1;
          popupScaleY = Math.max(0.06, 1 + c3 * t1 * t1 * t1 + c1 * t1 * t1);
          popupSkew = (1 - rawP) * 0.34 * -(u.facing >= 0 ? 1 : -1);
        }
      }

      // ② 다키스트 던전식 3단 스냅 컷 (아군: 기본↔기합 공격↔피격 방어 / 적군: 기본↔기합 공격)
      let inActionCut = false;
      let inHitCut = false;
      if (vis.enemySprite && (vis.actionTex || vis.hitTex)) {
        if (vis.actionTex) {
          if (u.state === 'skill' || u.weaponGlowActive) {
            vis.actionCutTotal = 340;
            vis.actionCutUntil = Math.max(vis.actionCutUntil, now + 340);
          } else if (u.state === 'strike') {
            vis.actionCutTotal = 260;
            vis.actionCutUntil = Math.max(vis.actionCutUntil, now + 260);
          }
        }
        if (vis.hitTex && (u.hitFlashTimer > 0 || u.knockbackTimer > 0)) {
          vis.hitCutTotal = 300;
          vis.hitCutUntil = Math.max(vis.hitCutUntil, now + 300);
        }
        inActionCut = Boolean(vis.actionTex) && now < vis.actionCutUntil;
        inHitCut = !inActionCut && Boolean(vis.hitTex) && now < vis.hitCutUntil;
        const wantedTex = inActionCut ? vis.actionTex : inHitCut ? vis.hitTex : vis.idleTex;
        if (wantedTex && vis.enemySprite.texture !== wantedTex) {
          vis.enemySprite.texture = wantedTex;
        }
      }
      const snapRemaining = Math.max(0, vis.actionCutUntil - now);
      const hitRemaining = Math.max(0, vis.hitCutUntil - now);
      const snapBoost =
        inActionCut && snapRemaining > 0
          ? 1 + Math.sin(Math.min(1, snapRemaining / Math.max(1, vis.actionCutTotal)) * Math.PI) * 0.13
          : inHitCut && hitRemaining > 0
          ? 1 - Math.sin(Math.min(1, hitRemaining / Math.max(1, vis.hitCutTotal)) * Math.PI) * 0.05
          : 1;

      // ③ 빈사 종이 구겨짐(HP < 35%)
      const hpRatioLive = u.hp / Math.max(1, u.maxHp);
      const isCrumpled = !u.isObjective && hpRatioLive < 0.35;
      if (vis.crumpleGfx) {
        vis.crumpleGfx.visible = isCrumpled;
      }
      const crumpleSkew = isCrumpled ? Math.sin(now * 0.016 + i * 2.1) * 0.05 : 0;

      // ③-2 종이 탄성 기울어짐(Spring Tilt)
      if (!u.isObjective) {
        if (u.hitFlashTimer > 0 && vis.prevHitFlash <= 0) {
          vis.tiltVel += -u.facing * 4.5;
        }
        vis.prevHitFlash = u.hitFlashTimer;
        const targetTilt = u.state === 'move' ? -u.facing * 0.11 : 0;
        vis.tiltVel += (92 * (targetTilt - vis.tilt) - 9.5 * vis.tiltVel) * frameDt;
        vis.tilt += vis.tiltVel * frameDt;
      }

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
      const isFlipEdge = !u.isObjective && absFlip < 0.16;
      if (vis.paperEdgeGfx) {
        vis.paperEdgeGfx.visible = !u.isObjective && absFlip < 0.24;
      }
      const flipHop = !u.isObjective && absFlip < 0.45 ? Math.sin((1 - absFlip / 0.45) * Math.PI) * 6 : 0;

      // ④ 결전 포커스 스냅 컷: 참여 유닛 부각(+350 zIndex, 1.12x) · 비참여 유닛 0.44 딤
      const isFocused = inFocusCut && focusSet.has(u.id);
      const focusBoost = isFocused ? 1.12 : 1.0;
      const targetAlpha = inFocusCut && !isFocused ? 0.44 : 1.0;
      vis.root.alpha += (targetAlpha - vis.root.alpha) * Math.min(1, frameDt * 14);

      // 이동·대기 중 종이 인형 특유의 통통 흔들림(워블)
      const moveBob =
        !u.isObjective && u.state === 'move' ? Math.abs(Math.sin(now * 0.014 + i * 1.3)) * 5 : 0;
      const walkTilt =
        !u.isObjective && u.state === 'move' ? Math.sin(now * 0.014 + i * 1.3) * 0.07 : 0;

      const rowDepth = ROW_DEPTH_SCALE[Math.max(0, Math.min(2, u.gridRow))] ?? 1.0;
      const elevLift = (u.elevation ?? 0) > 0 ? 10 : 0;
      vis.root.x = rx;
      vis.root.y = ry - rz - elevLift;
      vis.root.zIndex = ry + (isFocused ? 350 : 0);
      if (vis.standeeBase) {
        vis.standeeBase.scale.set(rowDepth * focusBoost);
      }
      vis.bodyGroup.scale.set(
        signedFlip * u.squashX * snapBoost * rowDepth * focusBoost,
        u.squashY * popupScaleY * snapBoost * rowDepth * focusBoost
      );
      vis.bodyGroup.skew.x = popupSkew !== 0 ? popupSkew : vis.tilt + crumpleSkew;
      vis.bodyGroup.y = -(flipHop + moveBob);

      // 종이 인형 공격 기울기 + 피격 움찔 (피격 방어 컷 중엔 살짝 버티며 뒤로 밀림)
      const recoil = u.hitFlashTimer > 0 ? -6.5 : inHitCut ? -3.2 : 0;
      const lunge = u.isObjective ? 0 : u.raceId ? rThrust * 0.45 : rThrust * 0.95;
      vis.bodyGroup.x = u.facing * (lunge + recoil);
      if (!u.isObjective) {
        const attackLean = u.raceId
          ? rSwing * 0.085 + u.facing * rThrust * 0.012
          : u.facing * rThrust * 0.022;
        vis.bodyGroup.rotation = walkTilt + attackLean;
      }

      vis.shieldGfx.visible = u.shieldHp > 0;
      vis.weaponGlowGfx.visible = u.weaponGlowActive;

      const isFlash = u.hitFlashTimer > 0;
      const paperTint = isFlash
        ? 0xff8f7a
        : isFlipEdge
        ? 0xe7d3b0
        : isCrumpled
        ? 0xf0e2c6
        : 0xffffff;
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
        vis.weaponPivot.y = -u.radius * 1.8 + Math.sin(u.weaponOrbitAngle) * u.weaponOrbitRadius * 0.65;
        vis.weaponPivot.rotation = u.weaponOrbitAngle + Math.PI * 0.5;
      } else if (inHitCut && u.state !== 'strike' && u.state !== 'skill') {
        // 피격·방어 스냅 컷 중엔 무기를 몸 쪽으로 살짝 당겨 막는 각도로 전환
        vis.weaponPivot.x = u.radius * 1.15 + u.weaponOffsetX;
        vis.weaponPivot.y = -u.radius * 1.7 + u.weaponOffsetY;
        vis.weaponPivot.rotation = -0.38 * u.facing;
      } else {
        vis.weaponPivot.x = u.radius * 1.45 + rThrust + u.weaponOffsetX;
        vis.weaponPivot.y = -u.radius * 1.8 + u.weaponOffsetY;
        vis.weaponPivot.rotation =
          rSwing * u.facing * (vis.weaponSprite ? weaponGrip(u.weaponSpriteKey).swing : 1);
      }

      // ④ 무기 휘두르기 잔상 궤적(아크 트레일 + 고스트 페이퍼 무기)
      const swingDelta = Math.abs(rSwing - vis.prevSwingAngle);
      if (vis.weaponPivot.visible && (u.state === 'strike' || u.state === 'skill' || u.weaponOrbitRadius > 0)) {
        const arcCx = rx + u.facing * u.radius * 0.5;
        const arcCy = ry - rz - u.radius * 1.8;
        const arcR = u.radius * (u.state === 'skill' ? 3.2 : 2.6);
        const dirAng = u.facing >= 0 ? 0 : Math.PI;
        const span = u.state === 'skill' ? 1.5 : 1.05;
        const trailCol = u.weaponGlowColor ?? u.weaponColor ?? 0xfef08a;
        this.vfxGfx
          .arc(arcCx, arcCy, arcR, dirAng - span * 0.8, dirAng + span * 0.8)
          .stroke({ color: trailCol, width: u.state === 'skill' ? 12 : 8, alpha: 0.42 });
        this.vfxGfx
          .arc(arcCx, arcCy, arcR * 0.96, dirAng - span * 0.65, dirAng + span * 0.65)
          .stroke({ color: 0xfffbeb, width: u.state === 'skill' ? 4.5 : 2.8, alpha: 0.72 });

        if (vis.weaponSprite && vis.weaponSprite.texture && (swingDelta > 0.32 || u.state === 'skill')) {
          this.spawnWeaponGhost(
            vis.weaponSprite.texture,
            rx + vis.bodyGroup.x + vis.weaponPivot.x * signedFlip,
            ry - rz + vis.bodyGroup.y + vis.weaponPivot.y,
            vis.weaponSprite.scale.x * signedFlip,
            vis.weaponSprite.scale.y,
            vis.weaponPivot.rotation + vis.weaponSprite.rotation,
            vis.weaponSprite.anchor.x,
            vis.weaponSprite.anchor.y,
            trailCol
          );
        }
      }
      vis.prevSwingAngle = rSwing;
      if (vis.avatar) this.poseArms(vis.avatar, vis.weaponPivot);

      if (vis.labelContainer) {
        vis.labelContainer.visible = true;
        vis.labelContainer.x = rx;
        if (u.raceId || u.isObjective) vis.labelContainer.scale.set(this.textScale());
        // 확대된 캐릭터 머리가 위 행 발밑과 겹쳐도 가리지 않도록 원목 받침대 정면 하단에 배치
        vis.labelContainer.y = ry + 22;
        if (u.hp !== vis.lastHp) {
          if (detailed && u.hp < vis.lastHp && now - vis.lastSparkAt > 110) {
            vis.lastSparkAt = now;
            playBattleHit(false);
            this.addParticle(this.sparks, this.layerVfx, 'vfx_hit_starburst', MAX_SPARKS, {
              x: rx + u.facing * u.radius * 0.5, y: ry - u.radius * 1.4, size: u.radius * 2.4, alpha: 0.95, life: 0.16, grow: 0.5,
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
    this.updatePaperConfetti(frameDt);
    this.updateWeaponGhosts(frameDt);
    this.updateComicSfxStickers(frameDt);
    this.updateDustMotes(simulator.config.arenaWidth, simulator.config.arenaHeight, frameDt, now);
    this.updateAuraRings(simulator);
    if (detailed) this.fadeCoveringProps(simulator);

    // 3) Layer 4 VFX: 가산 블렌딩(add) + tint 스프라이트 풀 + 폴백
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

    // 4) Layer 4 데미지 / COMBO / CLASH / 자충우돌 / 무기 스킬 팝업 텍스트 + 만화 효과음 종이 스티커
    this.syncCallouts(simulator.callouts, now);

    // 5) 3×3 vs 3×3 보드 + 다키스트 던전식 임팩트 줌인/줌아웃
    const screenW = this.app.screen.width;
    const screenH = this.app.screen.height;
    const { arenaWidth, arenaHeight } = simulator.config;
    const boardPadW = BOARD_W + 90;
    const boardPadH = BOARD_H + 148;
    const boardFitZoom = Math.min(screenW / boardPadW, screenH / boardPadH);
    const coverZoom = Math.max(screenW / arenaWidth, screenH / arenaHeight);
    this.finaleBlend += ((simulator.finished ? 1 : 0) - this.finaleBlend) * 0.08;
    const baseFitZoom = Math.min(1.22, Math.max(coverZoom * 0.9, boardFitZoom));
    const camLerp = 1 - Math.exp(-frameDt * 11);
    const impactZoomMult = simulator.finished ? 1.0 : Math.max(1.0, Math.min(1.32, simulator.currentZoom ?? 1.0));
    const targetZoom = baseFitZoom * impactZoomMult;
    this.zoom = this.zoom === 0 ? targetZoom : this.zoom + (targetZoom - this.zoom) * camLerp;
    const zoom = this.zoom + (Math.min(this.zoom, boardFitZoom) - this.zoom) * this.finaleBlend;

    const boardCenterX = BOARD_LEFT + BOARD_W * 0.5;
    const boardCenterY = BOARD_TOP + BOARD_H * 0.5 - 18;
    const defaultFocusX = allyCount > 0 ? boardCenterX * 0.9 + (allySumX / allyCount) * 0.1 : boardCenterX;
    const defaultFocusY = allyCount > 0 ? boardCenterY * 0.92 + (allySumY / allyCount) * 0.08 : boardCenterY;
    const focusBlend = simulator.finished ? 0 : Math.max(0, Math.min(1, (impactZoomMult - 1.0) / 0.18));
    const simFocusX = simulator.cameraFocusX ?? boardCenterX;
    const simFocusY = simulator.cameraFocusY ?? boardCenterY;
    const focusX = defaultFocusX + (simFocusX - defaultFocusX) * focusBlend;
    const focusY = defaultFocusY + (simFocusY - defaultFocusY) * focusBlend;
    this.cameraX += (focusX - this.cameraX) * camLerp;
    this.cameraY += (focusY - this.cameraY) * camLerp;

    const halfW = screenW / 2 / zoom;
    const halfH = screenH / 2 / zoom;
    const panel = (90 * this.finaleBlend) / zoom;
    this.cameraX =
      halfW * 2 >= arenaWidth ? boardCenterX : Math.max(halfW, Math.min(arenaWidth - halfW, this.cameraX));
    this.cameraY =
      halfH * 2 >= arenaHeight
        ? boardCenterY + panel * 0.4
        : Math.max(halfH, Math.min(arenaHeight - halfH + panel, this.cameraY));

    const shakeX = simulator.shakeIntensity > 0 ? (Math.random() - 0.5) * simulator.shakeIntensity * 1.1 : 0;
    const shakeY = simulator.shakeIntensity > 0 ? (Math.random() - 0.5) * simulator.shakeIntensity * 1.1 : 0;

    this.world.scale.set(zoom);
    this.world.x = screenW * 0.5 - this.cameraX * zoom + shakeX;
    this.world.y = screenH * 0.5 - this.cameraY * zoom + shakeY;

    // ② 다층 팝업북 원경 시차 갱신 (카메라 이동 + 줌 + 턴 시선 + 포인터 시차)
    if (this.backdropRig) {
      const activeUnit = simulator.activeUnitId
        ? simulator.units.find((u) => u.id === simulator.activeUnitId && u.state !== 'dead')
        : undefined;
      const targetStageX = simulator.finished
        ? boardCenterX
        : simulator.focusTimer > 0 && simulator.cameraFocusX !== undefined
        ? simulator.cameraFocusX
        : activeUnit
        ? activeUnit.x
        : boardCenterX;
      this.stageFocusX += (targetStageX - this.stageFocusX) * (1 - Math.exp(-frameDt * 5.5));
      this.pointerNormX += (this.pointerTargetX - this.pointerNormX) * (1 - Math.exp(-frameDt * 6));
      updatePaperBackdrop(this.backdropRig, {
        introElapsed: this.introElapsed,
        frameDt,
        now,
        cameraX: this.cameraX,
        cameraY: this.cameraY,
        boardCenterX,
        boardCenterY,
        stageFocusX: this.stageFocusX,
        pointerNormX: this.pointerNormX,
        zoomMult: impactZoomMult,
        shakeIntensity: simulator.shakeIntensity,
        finished: simulator.finished,
      });
    }

    // 6) 다키스트 던전식 따뜻한 암갈색 양피지 스포트라이트 비네트 (절대 검은색 금지)
    if (this.vignetteGfx) {
      this.vignetteGfx.clear();
      const vAlpha = simulator.finished ? 0 : Math.max(0, Math.min(0.45, simulator.vignetteAlpha ?? 0));
      if (vAlpha > 0.01) {
        const layers = 4;
        for (let l = 0; l < layers; l++) {
          const frac = (l + 1) / layers;
          const bw = screenW * (0.14 - frac * 0.028);
          const bh = screenH * (0.18 - frac * 0.036);
          const a = vAlpha * (0.28 + frac * 0.18);
          // 상·하·좌·우 4변 가장자리 따뜻한 암갈색(0x261509)
          this.vignetteGfx.rect(0, 0, screenW, bh * (1 - l * 0.18)).fill({ color: 0x261509, alpha: a });
          this.vignetteGfx.rect(0, screenH - bh * (1 - l * 0.18), screenW, bh * (1 - l * 0.18)).fill({ color: 0x261509, alpha: a });
          this.vignetteGfx.rect(0, 0, bw * (1 - l * 0.18), screenH).fill({ color: 0x261509, alpha: a });
          this.vignetteGfx.rect(screenW - bw * (1 - l * 0.18), 0, bw * (1 - l * 0.18), screenH).fill({ color: 0x261509, alpha: a });
        }
      }
    }
  }

  /** 책상 램프 빛줄기 속 28개 부유 먼지 입자 갱신 */
  private updateDustMotes(width: number, height: number, dt: number, now: number): void {
    for (let i = 0; i < this.dustMotes.length; i++) {
      const m = this.dustMotes[i];
      m.x += (m.vx + Math.sin(now * 0.0008 + m.phase) * 4) * dt;
      m.y += m.vy * dt;
      if (m.x > width + 16) m.x = -16;
      if (m.y < -16) m.y = height + 16;
      m.gfx.position.set(m.x, m.y);
      m.gfx.alpha = 0.25 + 0.5 * (0.5 + 0.5 * Math.sin(now * 0.002 + m.phase));
    }
  }

  /** 유니콘 오버로드식 현재 차례 스포트라이트 + 다중 타겟 예고 + 결전 포커스 집중 사선 (2.5D 사다리꼴 밀착) */
  private updateTurnOverlay(simulator: BattleSimulator, now: number): void {
    const g = this.turnOverlayGfx;
    if (!g) return;
    g.clear();
    if (simulator.finished) return;

    const toFlat = (pts: Array<{ x: number; y: number }>) => pts.flatMap((p) => [p.x, p.y]);
    const activeId = simulator.activeUnitId ?? null;
    const activeUnit = activeId ? simulator.units.find((u) => u.id === activeId && u.state !== 'dead') : undefined;
    const pulse = 0.5 + 0.5 * Math.sin(now * 0.008);

    // 1) 현재 행동 유닛의 고정 진영 칸: 2.5D 사다리꼴 황금 발광 + 바닥 링
    if (activeUnit) {
      const pts = cellCorners(activeUnit.gridCol, activeUnit.gridRow, 5);
      g.poly(toFlat(pts))
        .fill({ color: 0xfde047, alpha: 0.18 + pulse * 0.12 })
        .stroke({ color: 0xfacc15, width: 4 + pulse * 1.5, alpha: 0.9 + pulse * 0.1 });
      const center = cellToWorld(activeUnit.gridCol, activeUnit.gridRow);
      g.ellipse(center.x, center.y + 8, TILE_W * 0.34 + pulse * 4, TILE_H * 0.22 + pulse * 2.5)
        .stroke({ color: 0xfef08a, width: 2.8, alpha: 0.78 + pulse * 0.2 });
    }

    // 2) 다중 타겟 예고 하이라이트 (2.5D 사다리꼴)
    const bannerPattern = simulator.activeSkillBanner?.pattern;
    const isAllySupport = bannerPattern === 'ally_heal' || bannerPattern === 'ally_row_buff';
    const targetCells = simulator.activeTargetCells ?? [];
    for (let i = 0; i < targetCells.length; i++) {
      const cell = targetCells[i];
      const outerPts = cellCorners(cell.col, cell.row, 5);
      const innerPts = cellCorners(cell.col, cell.row, 11);
      const fillCol = isAllySupport ? 0x10b981 : 0xe11d48;
      const strokeCol = isAllySupport ? 0x34d399 : 0xf97316;
      g.poly(toFlat(outerPts))
        .fill({ color: fillCol, alpha: 0.22 + pulse * 0.14 })
        .stroke({ color: strokeCol, width: 4 + pulse * 1.2, alpha: 0.92 });
      g.poly(toFlat(innerPts))
        .stroke({ color: isAllySupport ? 0xd1fae5 : 0xfef08a, width: 1.8, alpha: 0.65 + pulse * 0.25 });
    }

    // 3) 결전 포커스 스냅 컷 중 공격자↔피격자 대각선 임팩트 집중 사선 4줄
    if (simulator.focusTimer > 0.12 && simulator.focusActorId) {
      const fx = simulator.cameraFocusX ?? BOARD_LEFT + BOARD_W * 0.5;
      const fy = simulator.cameraFocusY ?? BOARD_TOP + BOARD_H * 0.5;
      const sAlpha = Math.min(1, (simulator.focusTimer - 0.12) * 5.0);
      const offsets = [-86, -28, 30, 88];
      for (let k = 0; k < offsets.length; k++) {
        const off = offsets[k];
        const w = k === 1 || k === 2 ? 4.5 : 2.6;
        const col = k % 2 === 0 ? 0xfef08a : 0xfffbeb;
        g.moveTo(fx - 260, fy - 120 + off)
          .lineTo(fx + 260, fy + 110 + off)
          .stroke({ color: col, width: w, alpha: 0.78 * sAlpha });
      }
    }

    // 4) 클릭 선택된 유닛 칸: 2.5D 사다리꼴 하늘색/상아색 선택 테두리
    if (this.selectedUnitId) {
      const selUnit = simulator.units.find((u) => u.id === this.selectedUnitId && u.state !== 'dead');
      if (selUnit) {
        const selPts = cellCorners(selUnit.gridCol, selUnit.gridRow, 5);
        g.poly(toFlat(selPts)).stroke({ color: 0x38bdf8, width: 5.5, alpha: 0.92 });
        g.poly(toFlat(cellCorners(selUnit.gridCol, selUnit.gridRow, 9))).stroke({ color: 0xfffbeb, width: 2.2, alpha: 0.95 });
      }
    }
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

  /** 사망 시 흩날리는 페이퍼 컨페티(색종이 조각) 생성 */
  private spawnPaperConfetti(x: number, y: number, accentColor: number, count: number): void {
    if (!this.layerVfx) return;
    playBattleConfetti();
    const palette = [0xfffaee, 0xfde047, accentColor, 0xfb7185, 0xe7d3aa];
    for (let i = 0; i < count; i++) {
      if (this.confetti.length >= 110) {
        const oldest = this.confetti.shift();
        oldest?.gfx.destroy();
      }
      const w = 5 + ((i * 7) % 5);
      const h = 3 + ((i * 5) % 4);
      const col = palette[(i + this.sfxSeq) % palette.length];
      const gfx = new Graphics();
      gfx.rect(-w / 2, -h / 2, w, h).fill(col).stroke({ color: 0x2c1b0e, width: 1 });
      gfx.position.set(x, y);
      this.layerVfx.addChild(gfx);

      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
      const spd = 65 + Math.random() * 125;
      this.confetti.push({
        gfx,
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd * 0.55,
        z: 10 + Math.random() * 18,
        vz: 130 + Math.random() * 140,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 14,
        spin: Math.random() * Math.PI * 2,
        vspin: 10 + Math.random() * 12,
        life: 0.95 + Math.random() * 0.35,
        maxLife: 1.2,
      });
    }
  }

  private updatePaperConfetti(dt: number): void {
    for (let i = this.confetti.length - 1; i >= 0; i--) {
      const p = this.confetti[i];
      p.life -= dt;
      if (p.life <= 0) {
        p.gfx.destroy();
        this.confetti.splice(i, 1);
        continue;
      }
      p.vz -= 420 * dt;
      p.z = Math.max(0, p.z + p.vz * dt);
      if (p.z <= 0) {
        p.vx *= Math.pow(0.05, dt);
        p.vy *= Math.pow(0.05, dt);
        p.vz = 0;
      } else {
        p.vx *= Math.pow(0.32, dt);
        p.vy *= Math.pow(0.32, dt);
        p.rot += p.vrot * dt;
        p.spin += p.vspin * dt;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.gfx.position.set(p.x, p.y - p.z);
      p.gfx.rotation = p.rot;
      p.gfx.scale.set(Math.max(0.15, Math.abs(Math.cos(p.spin))), 1);
      p.gfx.alpha = Math.min(1, p.life / 0.35);
    }
  }

  /** 무기 고속 휘두르기 시 짧은 종이 잔상 생성 */
  private spawnWeaponGhost(
    tex: Texture,
    x: number,
    y: number,
    scaleX: number,
    scaleY: number,
    rotation: number,
    anchorX: number,
    anchorY: number,
    tint: number
  ): void {
    if (!this.layerVfx || this.weaponGhosts.length >= 24) return;
    const spr = new Sprite(tex);
    spr.anchor.set(anchorX, anchorY);
    spr.position.set(x, y);
    spr.scale.set(scaleX, scaleY);
    spr.rotation = rotation;
    spr.tint = tint;
    spr.alpha = 0.42;
    this.layerVfx.addChildAt(spr, 0);
    this.weaponGhosts.push({ spr, life: 0.14, maxLife: 0.14 });
  }

  private updateWeaponGhosts(dt: number): void {
    for (let i = this.weaponGhosts.length - 1; i >= 0; i--) {
      const g = this.weaponGhosts[i];
      g.life -= dt;
      if (g.life <= 0) {
        g.spr.destroy();
        this.weaponGhosts.splice(i, 1);
        continue;
      }
      g.spr.alpha = (g.life / g.maxLife) * 0.42;
    }
  }

  /** 치명타 순간에만 깔끔하고 강렬한 '크리티컬!' 황금-진홍 다이컷 배지 팝업 (만화 의성어 완전 제거) */
  private spawnCriticalBadge(x: number, y: number): void {
    if (!this.calloutLayer || this.sfxStickers.length >= 6) return;
    const seq = this.sfxSeq++;

    const root = new Container();
    const burst = new Graphics();
    const spikes = 10;
    const outerPts: number[] = [];
    const innerPts: number[] = [];
    for (let k = 0; k < spikes * 2; k++) {
      const a = (Math.PI * k) / spikes;
      const isTip = k % 2 === 0;
      const rx = isTip ? 54 : 38;
      const ry = isTip ? 24 : 16;
      outerPts.push(Math.cos(a) * (rx + 5), Math.sin(a) * (ry + 4));
      innerPts.push(Math.cos(a) * rx, Math.sin(a) * ry);
    }
    // 바깥 크림화이트 다이컷 종이 테두리
    burst.poly(outerPts).fill(0xfffaee).stroke({ color: 0x3b2614, width: 2.2 });
    // 안쪽 진홍-황금 크리티컬 배지
    burst.poly(innerPts).fill(0xdc2626).stroke({ color: 0xfde047, width: 2.6 });
    root.addChild(burst);

    const txt = new Text({
      text: '크리티컬!',
      style: new TextStyle({
        fontFamily: 'Pretendard, Malgun Gothic, sans-serif',
        fontSize: 17,
        fontWeight: '900',
        fill: '#fef08a',
        stroke: { color: '#450a0a', width: 4, join: 'round' },
      }),
      resolution: TEXT_RESOLUTION,
    });
    txt.anchor.set(0.5, 0.5);
    root.addChild(txt);

    const tilt = (seq % 2 === 0 ? 1 : -1) * 0.1;
    root.position.set(x + (seq % 2 === 0 ? 18 : -18), y - 22);
    root.rotation = tilt;
    this.calloutLayer.addChild(root);

    this.sfxStickers.push({ root, life: 0.56, maxLife: 0.56, tilt });
  }

  private updateComicSfxStickers(dt: number): void {
    const base = this.textScale();
    for (let i = this.sfxStickers.length - 1; i >= 0; i--) {
      const s = this.sfxStickers[i];
      s.life -= dt;
      if (s.life <= 0) {
        s.root.destroy({ children: true });
        this.sfxStickers.splice(i, 1);
        continue;
      }
      const age = 1 - s.life / s.maxLife;
      const pop = age < 0.2 ? 1.55 - (age / 0.2) * 0.55 : 1;
      s.root.scale.set(base * pop);
      s.root.y -= 18 * dt;
      s.root.alpha = Math.min(1, (s.life / s.maxLife) * 2.4);
    }
  }

  /** 글씨마다 Text 하나를 끝까지 써서, 내용이 바뀔 때만 다시 그린다 */
  private syncCallouts(callouts: FloatingCallout[], now: number): void {
    const live = new Set<string>();
    const base = this.textScale();
    for (const data of callouts) {
      live.add(data.id);
      if (!this.seenSfxCallouts.has(data.id)) {
        this.seenSfxCallouts.add(data.id);
        if (data.kind === 'clash' || data.kind === 'combo') playBattleClash();
        else if (data.kind === 'skill') playBattleSkill();
        else if (data.kind === 'damage' && data.isCrit) {
          playBattleHit(true);
          if (now - this.lastSfxStickerAt > 260) {
            this.lastSfxStickerAt = now;
            this.spawnCriticalBadge(data.x, data.y);
          }
        }
      }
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
    this.seenSfxCallouts.clear();
    this.marks.length = 0;
    this.sparks.length = 0;
    for (const p of this.confetti) p.gfx.destroy();
    this.confetti.length = 0;
    for (const s of this.sfxStickers) s.root.destroy({ children: true });
    this.sfxStickers.length = 0;
    for (const g of this.weaponGhosts) g.spr.destroy();
    this.weaponGhosts.length = 0;
    for (const m of this.dustMotes) m.gfx.destroy();
    this.dustMotes.length = 0;
    this.lampLayer = null;
    this.backdropRig = null;
    this.propVisuals.length = 0;
    if (this.app) {
      if (this.pointerDownHandler) {
        this.app.canvas.removeEventListener('pointerdown', this.pointerDownHandler);
        this.pointerDownHandler = null;
      }
      if (this.pointerMoveHandler) {
        this.app.canvas.removeEventListener('pointermove', this.pointerMoveHandler);
        this.pointerMoveHandler = null;
      }
      if (this.pointerLeaveHandler) {
        this.app.canvas.removeEventListener('pointerleave', this.pointerLeaveHandler);
        this.pointerLeaveHandler = null;
      }
      this.app.destroy(true, { children: true });
      this.app = null;
    }
    this.vignetteGfx = null;
    this.onSelectUnit = null;
    this.lastSimulator = null;
  }
}
