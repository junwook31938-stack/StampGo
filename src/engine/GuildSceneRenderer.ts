import {
  Application,
  Assets,
  Container,
  Graphics,
  Sprite,
  Text,
  TextStyle,
  Texture,
} from 'pixi.js';
import { ALL_ALLY_SPRITE_IDS, resolveAllySpriteId } from '../data/allySprites';
import { AVATAR_CANVAS_SIZE } from '../data/avatarAnchors';
import { GUILD_ROOM_META, getRoomCapacity } from '../data/guildRooms';
import { WEAPONS } from '../data/weapons';
import { useAvatarStudioStore } from '../store/useAvatarStudioStore';
import type { GuildRoomState, Mercenary, Relationship } from '../types/game';
import {
  getAllySpriteUrl,
  getAvatarPartUrl,
  getGuildPropUrl,
  getGuildRoomUrl,
  getNpcSpriteUrl,
  getWeaponSpriteUrl,
} from '../utils/assetUrls';
import { buildMercAppearance } from '../utils/avatarBuilder';
import { layoutAvatar } from '../utils/avatarLayout';
import { buildPixiAvatar, type PixiAvatar } from './pixiAvatar';

export const ROOM_W = 640;
export const ROOM_H = 360;
/** 의무실 배경 그림의 침대 3개: 누운 환자의 발 위치 (방 좌표) */
const CLINIC_BED_X = [180, 320, 436];
const CLINIC_BED_Y = 218;
export const STAIR_W = 220;
/** 상호작용할 때 머리 위에 띄우는 만화 효과 */
const EMOTE_IDS = [
  'fx_hearts',
  'fx_anger_vein',
  'fx2_star_burst',
  'fx2_clang_spark',
  'fx2_speech_bubble',
  'fx2_exclaim',
  'fx2_zzz',
] as const;
const EMOTE_SIZE = 64;
const EMOTE_Y = -172;

export const FLOOR_ORDER = [3, 2, 1, -1] as const;

export interface RoomRect {
  roomId: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

interface MercActor {
  mercId: string;
  root: Container;
  body: Container;
  paperSprite?: Sprite;
  weaponSprite?: Sprite;
  weaponKey?: string;
  avatar?: PixiAvatar;
  /** 3D 종이 뒤집기(Paper Flip)용 목표 방향과 현재 X 배율 */
  targetFacing: number;
  flipScale: number;
  baseScale: number;
  currentRoomId: string;
  targetRoomId: string;
  x: number;
  y: number;
  vx: number;
  walkTargetX: number;
  phase: 'idle' | 'walk_in_room' | 'to_door' | 'stair_move' | 'to_dest';
  timer: number;
  sleeping: boolean;
  /** 이 용병을 대표하는 만화 효과 */
  signatureFx: string;
  emote: Sprite;
  emoteLeft: number;
  /** 이 시간이 지나야 다른 용병과 다시 어울린다 */
  meetCooldown: number;
}

export interface GuildSceneCallbacks {
  onRoomClick: (roomId: string, clientX: number, clientY: number) => void;
  onMercClick?: (mercId: string) => void;
  onMercDropToRoom?: (mercId: string, roomId: string) => void;
}

/**
 * PixiJS v8 기반 풀뷰 개미굴 길드 하우스 캔버스.
 * - 마우스 휠 줌(0.6x ~ 1.6x) + 마우스 드래그 팬 + 경계 클램핑
 * - 층별 [좌측 방 640x360] - [중앙 계단 코어 220x360] - [우측 방 640x360] 스냅 조립
 * - 방 레벨별 프롭 오버레이 (Lv.2 카펫/방패, Lv.3 샹들리에/약장, 상단 ui_room_plaque + Lv.N)
 * - 시설별 SD 자율 행동 (보행 바운스, LOUNGE 잡담/술/하트/원수, TRAINING 허수아비 타격,
 *   CLINIC 침대 90° 눕기+이불, FORGE 대장장이 망치질+유품거부 뒷걸음질, 계단 승하강 이동)
 */
export class GuildSceneRenderer {
  private app: Application | null = null;
  private world: Container | null = null;
  private roomsLayer: Container | null = null;
  private actorsLayer: Container | null = null;
  private fxLayer: Container | null = null;

  private texCache: Map<string, Texture> = new Map();
  private roomRects: Map<string, RoomRect> = new Map();
  private roomContainers: Map<string, Container> = new Map();
  private dummySprites: Map<string, { spr: Sprite; shake: number }> = new Map();
  private actors: Map<string, MercActor> = new Map();
  private rooms: GuildRoomState[] = [];
  private roster: Mercenary[] = [];
  private relationships: Relationship[] = [];
  private callbacks: GuildSceneCallbacks;
  private paused = false;
  private destroyed = false;

  // 카메라 상태
  private camX = (ROOM_W * 2 + STAIR_W) / 2;
  private camY = (ROOM_H * FLOOR_ORDER.length) / 2;
  private zoom = 0.72;
  private isDragging = false;
  private dragStartX = 0;
  private dragStartY = 0;
  private dragMoved = false;
  private lastCamX = 0;
  private lastCamY = 0;
  private draggingActor: MercActor | null = null;
  private draggingActorOrigX = 0;
  private draggingActorOrigY = 0;
  private draggingActorStartX = 0;
  private draggingActorStartY = 0;
  private hoveredRoomId: string | null = null;
  private hoverHighlight: Graphics | null = null;
  private hoveredActorId: string | null = null;
  private actorHighlight: Graphics | null = null;
  private rafId = 0;
  private lastTime = 0;

  constructor(callbacks: GuildSceneCallbacks) {
    this.callbacks = callbacks;
  }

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

  private computeRoomRects(): void {
    this.roomRects.clear();
    FLOOR_ORDER.forEach((floor, rowIdx) => {
      const y = rowIdx * ROOM_H;
      const left = this.rooms.find((r) => r.floor === floor && r.side === 'left');
      const right = this.rooms.find((r) => r.floor === floor && r.side === 'right');
      if (left) this.roomRects.set(left.id, { roomId: left.id, x: 0, y, w: ROOM_W, h: ROOM_H });
      if (right) {
        this.roomRects.set(right.id, {
          roomId: right.id,
          x: ROOM_W + STAIR_W,
          y,
          w: ROOM_W,
          h: ROOM_H,
        });
      }
    });
  }

  private clientToWorld(clientX: number, clientY: number): { wx: number; wy: number } | null {
    if (!this.app || !this.world) return null;
    const rect = this.app.canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    return {
      wx: (sx - this.world.x) / this.zoom,
      wy: (sy - this.world.y) / this.zoom,
    };
  }

  public getActorAtClientPoint(clientX: number, clientY: number): MercActor | null {
    const pt = this.clientToWorld(clientX, clientY);
    if (!pt) return null;
    const { wx, wy } = pt;
    let best: MercActor | null = null;
    for (const actor of this.actors.values()) {
      if (
        wx >= actor.x - 42 &&
        wx <= actor.x + 42 &&
        wy >= actor.y - 125 &&
        wy <= actor.y + 15
      ) {
        if (!best || actor.y > best.y) {
          best = actor;
        }
      }
    }
    return best;
  }

  public getRoomIdAtClientPoint(clientX: number, clientY: number): string | null {
    const pt = this.clientToWorld(clientX, clientY);
    if (!pt) return null;
    const { wx, wy } = pt;
    for (const r of this.roomRects.values()) {
      if (wx >= r.x && wx <= r.x + r.w && wy >= r.y && wy <= r.y + r.h) {
        return r.roomId;
      }
    }
    return null;
  }

  public setHighlightRoom(roomId: string | null): void {
    this.hoveredRoomId = roomId;
    this.redrawHighlight();
  }

  public setHighlightActor(mercId: string | null): void {
    this.hoveredActorId = mercId;
    this.redrawActorHighlight();
  }

  private redrawActorHighlight(): void {
    if (!this.actorHighlight) return;
    this.actorHighlight.clear();
    if (!this.hoveredActorId) return;
    const actor = this.actors.get(this.hoveredActorId);
    if (!actor) return;
    this.actorHighlight
      .ellipse(actor.x, actor.y - 54, 48, 66)
      .fill({ color: 0x34d399, alpha: 0.2 })
      .stroke({ color: 0xfde047, width: 5, alpha: 0.95 });
    this.actorHighlight
      .ellipse(actor.x, actor.y + 4, 42, 14)
      .fill({ color: 0x10b981, alpha: 0.28 })
      .stroke({ color: 0x6ee7b7, width: 3, alpha: 0.95 });
  }

  public playItemUseFx(
    mercId: string,
    kind: 'consumable_heal' | 'consumable_rest' | 'consumable_clue' | 'consumable_reconcile'
  ): void {
    if (!this.fxLayer) return;
    const actor = this.actors.get(mercId);
    if (!actor) return;

    const fxKey =
      kind === 'consumable_rest'
        ? 'fx2_beer_mug'
        : kind === 'consumable_reconcile'
        ? 'fx_hearts'
        : 'fx2_star_burst';
    const startX = actor.x;
    const startY = actor.y - 90;

    const spawnFallback = () => {
      if (this.destroyed || !this.fxLayer) return;
      const g = new Graphics();
      const color =
        kind === 'consumable_heal'
          ? 0x34d399
          : kind === 'consumable_rest'
          ? 0xfbbf24
          : kind === 'consumable_reconcile'
          ? 0xf472b6
          : 0x60a5fa;
      g.circle(0, 0, 22).fill({ color, alpha: 0.85 }).stroke({ color: 0xffffff, width: 3 });
      g.position.set(startX, startY);
      this.fxLayer.addChild(g);

      let elapsed = 0;
      const duration = 0.9;
      const tick = () => {
        if (this.destroyed || !g.parent) return;
        elapsed += 0.016;
        const p = Math.min(1, elapsed / duration);
        g.y = startY - p * 54;
        g.scale.set(0.85 + p * 0.45);
        g.alpha = 1 - p;
        if (p < 1) requestAnimationFrame(tick);
        else g.destroy();
      };
      requestAnimationFrame(tick);
    };

    const spawnSprite = (tex: Texture) => {
      if (this.destroyed || !this.fxLayer) return;
      const spr = new Sprite(tex);
      spr.anchor.set(0.5, 0.5);
      spr.position.set(startX, startY);
      const baseScale = 58 / Math.max(1, tex.width, tex.height);
      spr.scale.set(baseScale);
      this.fxLayer.addChild(spr);

      let elapsed = 0;
      const duration = 0.9;
      const tick = () => {
        if (this.destroyed || !spr.parent) return;
        elapsed += 0.016;
        const p = Math.min(1, elapsed / duration);
        spr.y = startY - p * 56;
        spr.scale.set(baseScale * (0.9 + p * 0.35));
        spr.alpha = 1 - p;
        if (p < 1) requestAnimationFrame(tick);
        else spr.destroy();
      };
      requestAnimationFrame(tick);
    };

    const url = getAvatarPartUrl(fxKey);
    const cached = this.texCache.get(url);
    if (cached) {
      spawnSprite(cached);
    } else {
      void this.loadTexSafe(url).then((tex) => {
        if (tex) spawnSprite(tex);
        else spawnFallback();
      });
    }
  }

  private redrawHighlight(): void {
    if (!this.hoverHighlight) return;
    this.hoverHighlight.clear();
    if (!this.hoveredRoomId) return;
    const r = this.roomRects.get(this.hoveredRoomId);
    if (!r) return;
    this.hoverHighlight
      .roundRect(r.x + 4, r.y + 4, r.w - 8, r.h - 8, 10)
      .fill({ color: 0xfbbf24, alpha: 0.16 })
      .stroke({ color: 0xfde047, width: 6, alpha: 0.95 });
  }

  public spawnBuildDust(roomId: string): void {
    if (!this.fxLayer) return;
    const r = this.roomRects.get(roomId);
    const tex = this.texCache.get(getGuildPropUrl('fx_build_dust'));
    if (!r || !tex) return;
    const spr = new Sprite(tex);
    spr.anchor.set(0.5, 0.5);
    spr.position.set(r.x + r.w / 2, r.y + r.h * 0.62);
    spr.scale.set(0.8);
    this.fxLayer.addChild(spr);

    let life = 0.65;
    const tick = () => {
      if (this.destroyed || !spr.parent) return;
      life -= 0.016;
      spr.scale.set(spr.scale.x + 0.025);
      spr.alpha = Math.max(0, life / 0.65);
      if (life > 0) requestAnimationFrame(tick);
      else spr.destroy();
    };
    requestAnimationFrame(tick);
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
  }

  public async init(
    hostEl: HTMLElement,
    rooms: GuildRoomState[],
    roster: Mercenary[],
    relationships: Relationship[]
  ): Promise<void> {
    this.rooms = rooms;
    this.roster = roster;
    this.relationships = relationships;

    const app = new Application();
    await app.init({
      resizeTo: hostEl,
      antialias: true,
      backgroundColor: 0x1a120c,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      autoDensity: true,
    });
    if (this.destroyed) {
      app.destroy(true);
      return;
    }

    // 핵심 텍스처 프리로드
    const urls = new Set<string>();
    urls.add(getGuildRoomUrl('stair_core'));
    for (const r of rooms) urls.add(getGuildRoomUrl(r.type));
    [
      'upg_chandelier',
      'upg_crimson_carpet',
      'upg_heraldic_shield',
      'upg_apothecary_cabinet',
      'act_bed_blanket',
      'act_training_dummy',
      'fx_build_dust',
      'ui_room_plaque',
    ].forEach((k) => urls.add(getGuildPropUrl(k)));
    ['npc_staff_instructor', 'npc_staff_healer', 'npc_staff_blacksmith', 'npc_staff_counselor'].forEach((k) =>
      urls.add(getNpcSpriteUrl(k))
    );
    [
      'fx2_speech_bubble',
      'fx2_beer_mug',
      'fx2_zzz',
      'fx2_snot_bubble',
      'fx2_clang_spark',
      'fx2_angry_steam',
      'fx_hearts',
      'fx_anger_vein',
      'fx_sweat_drops',
      'face_drunk_dizzy',
      'face_wink_smug',
      'face_fierce_grit',
      'face_peaceful_sleep',
      'face_panic_terror',
      'prop_cheek_bandage',
      'prop_forehead_talisman',
    ].forEach((k) => urls.add(getAvatarPartUrl(k)));

    EMOTE_IDS.forEach((k) => urls.add(getAvatarPartUrl(k)));
    ALL_ALLY_SPRITE_IDS.forEach((k) => urls.add(getAllySpriteUrl(k)));

    for (const m of roster) {
      const rec = buildMercAppearance({
        id: m.id,
        name: m.name,
        raceId: m.raceId,
        classId: m.classId,
        personality: m.personality,
        fatigue: m.fatigue,
        injury: m.injury,
        facility: m.facility,
      });
      for (const layer of layoutAvatar(rec)) urls.add(getAvatarPartUrl(layer.partId));
      if (rec.comicFxId) urls.add(getAvatarPartUrl(rec.comicFxId));
    }
    for (const w of Object.values(WEAPONS)) {
      if (w.spriteKey) urls.add(getWeaponSpriteUrl(w.spriteKey));
    }

    await Promise.allSettled(Array.from(urls).map((u) => this.loadTexSafe(u)));
    if (this.destroyed) {
      app.destroy(true);
      return;
    }

    hostEl.innerHTML = '';
    app.canvas.style.touchAction = 'none';
    app.canvas.style.cursor = 'grab';
    hostEl.appendChild(app.canvas);
    this.app = app;

    const world = new Container();
    this.world = world;
    this.roomsLayer = new Container();
    this.actorsLayer = new Container();
    this.actorsLayer.sortableChildren = true;
    this.fxLayer = new Container();
    this.hoverHighlight = new Graphics();
    this.actorHighlight = new Graphics();

    world.addChild(this.roomsLayer);
    world.addChild(this.hoverHighlight);
    world.addChild(this.actorsLayer);
    world.addChild(this.actorHighlight);
    world.addChild(this.fxLayer);
    app.stage.addChild(world);

    this.computeRoomRects();
    this.rebuildRoomsVisual();
    this.syncActors();

    // 초기 조감 줌
    const fitW = app.screen.width / (ROOM_W * 2 + STAIR_W + 60);
    const fitH = app.screen.height / (ROOM_H * FLOOR_ORDER.length + 60);
    this.zoom = Math.max(0.6, Math.min(0.92, Math.min(fitW, fitH)));
    this.applyCamera();

    // 휠 줌 & 드래그 팬 & 클릭 이벤트
    const canvas = app.canvas;
    canvas.addEventListener('wheel', this.onWheel, { passive: false });
    canvas.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);

    this.lastTime = performance.now();
    this.loop(this.lastTime);
  }

  public updateState(
    rooms: GuildRoomState[],
    roster: Mercenary[],
    relationships: Relationship[],
    rebuildActors = false
  ): void {
    this.rooms = rooms;
    this.roster = roster;
    this.relationships = relationships;
    if (!this.app) return;
    this.computeRoomRects();
    this.rebuildRoomsVisual();
    if (rebuildActors) {
      for (const actor of this.actors.values()) {
        actor.root.destroy({ children: true });
      }
      this.actors.clear();
    }
    this.syncActors();
  }

  private async ensureRoomTextures(): Promise<void> {
    const loads: Promise<unknown>[] = [];
    for (const r of this.rooms) {
      const u = getGuildRoomUrl(r.type);
      if (!this.texCache.has(u)) loads.push(this.loadTexSafe(u));
    }
    if (loads.length > 0) await Promise.allSettled(loads);
  }

  private rebuildRoomsVisual(): void {
    if (!this.roomsLayer) return;
    this.roomsLayer.removeChildren();
    this.roomContainers.clear();
    this.dummySprites.clear();

    const totalW = ROOM_W * 2 + STAIR_W;
    const stairTex = this.texCache.get(getGuildRoomUrl('stair_core'));

    // 배경 프레임 (지하 토양 & 지상 외곽)
    const frameBg = new Graphics();
    frameBg.rect(-24, -24, totalW + 48, ROOM_H * FLOOR_ORDER.length + 48).fill(0x2a1c12);
    this.roomsLayer.addChild(frameBg);

    FLOOR_ORDER.forEach((floor, rowIdx) => {
      const y = rowIdx * ROOM_H;
      // 중앙 계단 코어
      if (stairTex) {
        const s = new Sprite(stairTex);
        s.x = ROOM_W;
        s.y = y;
        s.width = STAIR_W;
        s.height = ROOM_H;
        this.roomsLayer!.addChild(s);
      } else {
        const g = new Graphics();
        g.rect(ROOM_W, y, STAIR_W, ROOM_H).fill(0x3a2618).stroke({ color: 0x160d07, width: 4 });
        this.roomsLayer!.addChild(g);
      }

      // 층 표시 라벨
      const flLbl = new Text({
        text: floor > 0 ? `${floor}F` : `B${Math.abs(floor)}`,
        style: new TextStyle({
          fontFamily: 'Pretendard, sans-serif',
          fontSize: 18,
          fontWeight: '900',
          fill: '#fde68a',
          stroke: { color: '#160d07', width: 4 },
        }),
      });
      flLbl.anchor.set(0.5, 0.5);
      flLbl.position.set(ROOM_W + STAIR_W / 2, y + 26);
      this.roomsLayer!.addChild(flLbl);
    });

    // 각 방 모듈 렌더링 + 레벨별 장식 프롭 + 스태프 NPC
    for (const room of this.rooms) {
      const r = this.roomRects.get(room.id);
      if (!r) continue;
      const c = new Container();
      c.x = r.x;
      c.y = r.y;

      const roomTex = this.texCache.get(getGuildRoomUrl(room.type));
      if (roomTex) {
        const spr = new Sprite(roomTex);
        spr.width = ROOM_W;
        spr.height = ROOM_H;
        c.addChild(spr);
      } else {
        const fb = new Graphics();
        fb.rect(0, 0, ROOM_W, ROOM_H).fill(0x4b3320);
        c.addChild(fb);
        void this.ensureRoomTextures().then(() => {
          if (!this.destroyed) this.rebuildRoomsVisual();
        });
      }

      // 방 외곽 프레임
      const border = new Graphics();
      border.rect(0, 0, ROOM_W, ROOM_H).stroke({ color: 0x160d07, width: 6 });
      c.addChild(border);

      // 레벨별 업그레이드 프롭 오버레이
      if (room.type !== 'excavation') {
        if (room.level >= 2) {
          const carpet = this.texCache.get(getGuildPropUrl('upg_crimson_carpet'));
          if (carpet) {
            const spr = new Sprite(carpet);
            spr.anchor.set(0.5, 1);
            spr.position.set(ROOM_W * 0.5, ROOM_H - 12);
            spr.scale.set(0.75, 0.35);
            c.addChild(spr);
          }
          const shield = this.texCache.get(getGuildPropUrl('upg_heraldic_shield'));
          if (shield) {
            const spr = new Sprite(shield);
            spr.anchor.set(0.5, 0.5);
            spr.position.set(room.side === 'left' ? 76 : ROOM_W - 76, 126);
            spr.scale.set(0.32);
            c.addChild(spr);
          }
        }
        if (room.level >= 3) {
          const ch = this.texCache.get(getGuildPropUrl('upg_chandelier'));
          if (ch) {
            const spr = new Sprite(ch);
            spr.anchor.set(0.5, 0);
            spr.position.set(ROOM_W * 0.5, 6);
            spr.scale.set(0.45);
            c.addChild(spr);
          }
          if (room.type === 'clinic' || room.type === 'sanatorium') {
            const cab = this.texCache.get(getGuildPropUrl('upg_apothecary_cabinet'));
            if (cab) {
              const spr = new Sprite(cab);
              spr.anchor.set(0.5, 1);
              spr.position.set(ROOM_W * 0.16, ROOM_H - 26);
              spr.scale.set(0.52);
              c.addChild(spr);
            }
          }
        }
      }

      // 인터랙션 전용 프롭 (훈련장 허수아비 / 의무실 침대 이불)
      if (room.type === 'training') {
        const dTex = this.texCache.get(getGuildPropUrl('act_training_dummy'));
        if (dTex) {
          const spr = new Sprite(dTex);
          spr.anchor.set(0.5, 0.95);
          spr.position.set(ROOM_W * 0.56, ROOM_H - 36);
          spr.scale.set(0.62);
          c.addChild(spr);
          this.dummySprites.set(room.id, { spr, shake: 0 });
        }
      }

      // 담당 스태프 NPC 배치
      const meta = GUILD_ROOM_META[room.type];
      if (meta.staffNpcKey) {
        const nTex = this.texCache.get(getNpcSpriteUrl(meta.staffNpcKey));
        if (nTex) {
          const spr = new Sprite(nTex);
          spr.anchor.set(0.5, 0.95);
          spr.position.set(room.side === 'left' ? 110 : ROOM_W - 110, ROOM_H - 28);
          spr.scale.set(0.62);
          c.addChild(spr);
        }
      }

      // 상단 명패 (ui_room_plaque + 방 이름 + Lv.N)
      const plaqueTex = this.texCache.get(getGuildPropUrl('ui_room_plaque'));
      if (plaqueTex) {
        const pSpr = new Sprite(plaqueTex);
        pSpr.anchor.set(0.5, 0);
        pSpr.position.set(ROOM_W / 2, 8);
        pSpr.scale.set(0.95, 0.36);
        c.addChild(pSpr);
      } else {
        const pill = new Graphics();
        pill.roundRect(ROOM_W / 2 - 110, 10, 220, 38, 10).fill(0x2a1c12).stroke({ color: 0xf59e0b, width: 2.5 });
        c.addChild(pill);
      }

      const isAssignableRoom =
        room.type === 'lounge' || room.type === 'training' || room.type === 'clinic';
      const titleStr =
        room.type === 'excavation'
          ? '+ 증축 (클릭)'
          : isAssignableRoom
          ? `${meta.name} Lv.${room.level} (${this.getMercsInRoom(room).length}/${getRoomCapacity(room.type, room.level)})`
          : `${meta.name} Lv.${room.level}`;
      const lbl = new Text({
        text: titleStr,
        style: new TextStyle({
          fontFamily: 'Pretendard, Malgun Gothic, sans-serif',
          fontSize: 16,
          fontWeight: '900',
          fill: room.type === 'excavation' ? '#fef08a' : '#fff8e7',
          stroke: { color: '#160d07', width: 4 },
        }),
      });
      lbl.anchor.set(0.5, 0.5);
      lbl.position.set(ROOM_W / 2, 34);
      c.addChild(lbl);

      this.roomsLayer.addChild(c);
      this.roomContainers.set(room.id, c);
    }

    this.redrawHighlight();
  }

  private getMercsInRoom(room: GuildRoomState): Mercenary[] {
    const home = this.roster.filter(
      (m) => !m.expeditionId && m.staffRole === null && m.unavailableReason !== 'errand'
    );
    if (room.type === 'lounge') return home.filter((m) => m.facility === 'lounge');
    if (room.type === 'training') return home.filter((m) => m.facility === 'training');
    if (room.type === 'clinic') return home.filter((m) => m.facility === 'clinic');
    return [];
  }

  /** 같은 방 용병끼리 겹쳐 서지 않도록 정하는 자리 번호 */
  private slotInRoom(room: GuildRoomState, mercId: string): number {
    return Math.max(0, this.getMercsInRoom(room).findIndex((m) => m.id === mercId));
  }

  private findTargetRoomIdForMerc(m: Mercenary): string {
    const targetType =
      m.facility === 'training' ? 'training' : m.facility === 'clinic' ? 'clinic' : 'lounge';
    return (
      this.rooms.find((r) => r.type === targetType)?.id ??
      this.rooms.find((r) => r.type === 'lounge')?.id ??
      this.rooms[0]?.id
    );
  }

  private buildActorContainer(
    m: Mercenary
  ): {
    root: Container;
    body: Container;
    paperSprite?: Sprite;
    weaponSprite?: Sprite;
    weaponKey?: string;
    avatar?: PixiAvatar;
    baseScale: number;
    emote: Sprite;
    signatureFx: string;
  } {
    const rec = buildMercAppearance({
      id: m.id,
      name: m.name,
      raceId: m.raceId,
      classId: m.classId,
      personality: m.personality,
      fatigue: m.fatigue,
      injury: m.injury,
      facility: m.facility,
    });

    const root = new Container();
    // 발밑 원목 보드게임 스탠드 받침대
    const standBase = new Graphics();
    standBase.ellipse(0, 4, 34, 12).fill(0x3b2412).stroke({ color: 0x160d07, width: 2 });
    standBase.ellipse(0, 0, 31, 10).fill(0xb98544).stroke({ color: 0xfef3c7, width: 1.5, alpha: 0.75 });
    standBase.roundRect(-18, -1.5, 36, 3, 1.5).fill({ color: 0x160d07, alpha: 0.7 });
    root.addChild(standBase);

    const allyTex = this.texCache.get(
      getAllySpriteUrl(resolveAllySpriteId({ id: m.id, raceId: m.raceId, classId: m.classId }))
    );

    let body: Container;
    let paperSprite: Sprite | undefined;
    let weaponSprite: Sprite | undefined;
    let weaponKey: string | undefined;
    let avatar: PixiAvatar | undefined;
    let baseScale = 1;

    if (allyTex) {
      body = new Container();
      paperSprite = new Sprite(allyTex);
      paperSprite.anchor.set(0.5, 0.92);
      paperSprite.scale.set(112 / Math.max(allyTex.width, allyTex.height));
      body.addChild(paperSprite);

      weaponKey = WEAPONS[m.weaponId]?.spriteKey;
      const wTex = weaponKey ? this.texCache.get(getWeaponSpriteUrl(weaponKey)) : undefined;
      if (wTex) {
        weaponSprite = new Sprite(wTex);
        weaponSprite.anchor.set(0.28, 0.72);
        weaponSprite.scale.set(52 / Math.max(wTex.width, wTex.height));
        weaponSprite.position.set(28, -38);
        weaponSprite.rotation = -Math.PI / 5;
        body.addChild(weaponSprite);
      }
    } else {
      avatar = buildPixiAvatar(
        rec,
        (partId) => this.texCache.get(getAvatarPartUrl(partId)),
        useAvatarStudioStore.getState().globalAnchors
      );
      body = avatar.container;
      baseScale = 128 / AVATAR_CANVAS_SIZE;
      body.scale.set(baseScale);
    }

    const nameTag = new Text({
      text: m.name,
      style: new TextStyle({
        fontFamily: 'Pretendard, Malgun Gothic, sans-serif',
        fontSize: 13,
        fontWeight: '800',
        fill: '#fff8e7',
        stroke: { color: '#160d07', width: 4 },
      }),
    });
    nameTag.anchor.set(0.5, 1);
    nameTag.position.set(0, allyTex ? -114 : -124);

    root.addChild(body);
    root.addChild(nameTag);
    const emote = new Sprite();
    emote.anchor.set(0.5);
    emote.visible = false;
    root.addChild(emote);
    return {
      root,
      body,
      paperSprite,
      weaponSprite,
      weaponKey,
      avatar,
      baseScale,
      emote,
      signatureFx: rec.comicFxId ?? 'fx2_speech_bubble',
    };
  }

  private syncActors(): void {
    if (!this.actorsLayer) return;
    const home = this.roster.filter(
      (m) => !m.expeditionId && m.staffRole === null && m.facility !== 'idle' && m.unavailableReason !== 'errand'
    );
    const aliveIds = new Set(home.map((m) => m.id));

    for (const [id, actor] of this.actors.entries()) {
      if (!aliveIds.has(id)) {
        actor.root.destroy({ children: true });
        this.actors.delete(id);
      }
    }

    home.forEach((m, idx) => {
      const targetRoomId = this.findTargetRoomIdForMerc(m);
      const r = this.roomRects.get(targetRoomId);
      if (!r) return;

      const existing = this.actors.get(m.id);
      if (existing) {
        if (existing.targetRoomId !== targetRoomId) {
          existing.targetRoomId = targetRoomId;
          existing.phase = 'to_door';
        }
        // 무기를 갈아끼웠다면 길드 본부의 종이 무기도 즉시 교체
        const nextWKey = WEAPONS[m.weaponId]?.spriteKey;
        if (existing.weaponSprite && nextWKey && nextWKey !== existing.weaponKey) {
          const wTex = this.texCache.get(getWeaponSpriteUrl(nextWKey));
          if (wTex) {
            existing.weaponSprite.texture = wTex;
            existing.weaponSprite.scale.set(52 / Math.max(wTex.width, wTex.height));
            existing.weaponKey = nextWKey;
          }
        }
        return;
      }

      const built = this.buildActorContainer(m);
      const spawnX = r.x + 190 + (idx % 4) * 90;
      const spawnY = r.y + ROOM_H - 36;
      built.root.position.set(spawnX, spawnY);
      this.actorsLayer!.addChild(built.root);

      this.actors.set(m.id, {
        mercId: m.id,
        root: built.root,
        body: built.body,
        paperSprite: built.paperSprite,
        weaponSprite: built.weaponSprite,
        weaponKey: built.weaponKey,
        avatar: built.avatar,
        targetFacing: 1,
        flipScale: 1,
        baseScale: built.baseScale,
        currentRoomId: targetRoomId,
        targetRoomId,
        x: spawnX,
        y: spawnY,
        vx: 0,
        walkTargetX: spawnX,
        phase: 'idle',
        timer: 0.8 + Math.random() * 1.6,
        sleeping: false,
        signatureFx: built.signatureFx,
        emote: built.emote,
        emoteLeft: 0,
        meetCooldown: 2 + Math.random() * 3,
      });
    });
  }

  private loop = (now: number): void => {
    if (this.destroyed) return;
    const dt = Math.min((now - this.lastTime) / 1000, 0.05);
    this.lastTime = now;

    if (!this.paused) {
      this.stepActors(dt, now / 1000);
    }
    if (this.hoveredActorId) {
      this.redrawActorHighlight();
    }

    this.rafId = requestAnimationFrame(this.loop);
  };

  private stepActors(dt: number, t: number): void {
    const stairCenterX = ROOM_W + STAIR_W / 2;

    for (const actor of this.actors.values()) {
      if (this.draggingActor && this.draggingActor.mercId === actor.mercId) continue;
      const merc = this.roster.find((m) => m.id === actor.mercId);
      const curRect = this.roomRects.get(actor.currentRoomId);
      const dstRect = this.roomRects.get(actor.targetRoomId);
      const room = this.rooms.find((r) => r.id === actor.currentRoomId);
      if (!merc || !curRect || !dstRect || !room) continue;

      if (actor.phase === 'to_door') {
        const doorX = curRect.x === 0 ? ROOM_W - 24 : ROOM_W + STAIR_W + 24;
        const dx = doorX - actor.x;
        if (Math.abs(dx) < 8) {
          actor.phase = 'stair_move';
        } else {
          actor.x += Math.sign(dx) * 165 * dt;
          actor.targetFacing = dx >= 0 ? 1 : -1;
          actor.y = curRect.y + ROOM_H - 36 - Math.abs(Math.sin(t * 11)) * 8;
        }
      } else if (actor.phase === 'stair_move') {
        const dstY = dstRect.y + ROOM_H - 36;
        const dx = stairCenterX - actor.x;
        const dy = dstY - actor.y;
        if (Math.abs(dx) > 6) actor.x += Math.sign(dx) * 160 * dt;
        else if (Math.abs(dy) > 6) actor.y += Math.sign(dy) * 180 * dt;
        else {
          actor.currentRoomId = actor.targetRoomId;
          actor.walkTargetX = dstRect.x + 220 + Math.random() * 200;
          actor.phase = 'to_dest';
        }
      } else if (actor.phase === 'to_dest') {
        const dx = actor.walkTargetX - actor.x;
        if (Math.abs(dx) < 8) {
          actor.phase = 'idle';
          this.showEmote(
            actor,
            room.type === 'clinic'
              ? 'fx2_zzz'
              : room.type === 'training'
              ? 'fx2_clang_spark'
              : actor.signatureFx
          );
        }
        else {
          actor.x += Math.sign(dx) * 160 * dt;
          actor.targetFacing = dx >= 0 ? 1 : -1;
          actor.y = dstRect.y + ROOM_H - 36 - Math.abs(Math.sin(t * 11)) * 8;
        }
      } else {
        // 시설별 자율 행동
        if (room.type === 'clinic') {
          // 침대가 모자라면 바닥에 서서 차례를 기다린다
          const slot = this.slotInRoom(room, merc.id);
          const hasBed = slot < CLINIC_BED_X.length;
          const restX = curRect.x + (hasBed ? CLINIC_BED_X[slot] : ROOM_W * 0.42);
          actor.x += (restX - actor.x) * Math.min(1, dt * 4);
          actor.y = curRect.y + (hasBed ? CLINIC_BED_Y : ROOM_H - 36);
          actor.body.rotation = hasBed ? Math.PI * 0.45 : 0;
        } else if (room.type === 'training') {
          actor.targetFacing = 1;
          actor.body.rotation = actor.avatar ? 0 : Math.sin(t * 10) * 0.08;
          if (actor.weaponSprite) {
            actor.weaponSprite.visible = true;
            actor.weaponSprite.rotation = -0.35 + Math.sin(t * 12) * 0.95;
          }
          const targetX = curRect.x + ROOM_W * (0.2 + 0.17 * this.slotInRoom(room, merc.id));
          actor.x += (targetX - actor.x) * Math.min(1, dt * 4);
          actor.y = curRect.y + ROOM_H - 36 - Math.abs(Math.sin(t * 6)) * 5;
          const dummy = this.dummySprites.get(room.id);
          if (dummy) {
            dummy.spr.rotation = Math.sin(t * 12) * 0.08;
          }
        } else {
          actor.body.rotation = 0;
          if (actor.weaponSprite) {
            actor.weaponSprite.visible = true;
            actor.weaponSprite.rotation = -Math.PI / 5 + Math.sin(t * 5) * 0.06;
          }
          actor.timer -= dt;
          if (actor.timer <= 0) {
            actor.timer = 1.6 + Math.random() * 2.2;
            actor.walkTargetX = curRect.x + 150 + Math.random() * 340;
          }
          const dx = actor.walkTargetX - actor.x;
          if (Math.abs(dx) > 6) {
            actor.x += Math.sign(dx) * 70 * dt;
            actor.targetFacing = dx >= 0 ? 1 : -1;
            actor.y = curRect.y + ROOM_H - 36 - Math.abs(Math.sin(t * 9)) * 6;
          } else {
            actor.y = curRect.y + ROOM_H - 36;
          }
          // 원수 체크 (살짝 튕겨남 연출)
          const hasNemesis = this.relationships.some(
            (r) =>
              r.type === 'nemesis' &&
              (r.sourceId === merc.id || r.targetId === merc.id)
          );
          if (hasNemesis && Math.sin(t * 2) > 0.96) {
            actor.walkTargetX = Math.max(curRect.x + 120, Math.min(curRect.x + ROOM_W - 120, actor.x + (Math.random() > 0.5 ? 90 : -90)));
          }
        }
      }

      // 3D 종이 뒤집기(Paper Flip): 방향 전환 시 종이 카드가 팔랑 뒤집히는 연출
      if (actor.flipScale !== actor.targetFacing) {
        const step = dt * 13;
        if (Math.abs(actor.targetFacing - actor.flipScale) <= step) {
          actor.flipScale = actor.targetFacing;
        } else {
          actor.flipScale += Math.sign(actor.targetFacing - actor.flipScale) * step;
        }
      }
      const absFlip = Math.abs(actor.flipScale);
      const signedFlip = (actor.flipScale >= 0 ? 1 : -1) * Math.max(0.06, absFlip);
      actor.body.scale.x = signedFlip * actor.baseScale;
      if (actor.paperSprite) {
        actor.paperSprite.tint = absFlip < 0.45 ? 0xe9d8b5 : 0xffffff;
      }
      if (actor.weaponSprite && room.type === 'clinic') {
        actor.weaponSprite.visible = false;
      }

      const moving = actor.phase !== 'idle' || Math.abs(actor.walkTargetX - actor.x) > 6;
      if (actor.avatar) {
        this.poseArms(actor.avatar, room.type === 'clinic' ? 'rest' : room.type === 'training' ? 'punch' : moving ? 'walk' : 'rest', t);
      }
      actor.root.position.set(actor.x, actor.y);
      actor.root.zIndex = actor.y;
    }

    this.meetNeighbors(dt);
    for (const actor of this.actors.values()) this.stepEmote(actor, dt);
  }

  /** 머리 위에 만화 효과를 잠깐 띄운다 */
  private showEmote(actor: MercActor, fxId: string, seconds = 2): void {
    const tex = this.texCache.get(getAvatarPartUrl(fxId));
    if (!tex) return;
    actor.emote.texture = tex;
    actor.emote.visible = true;
    actor.emoteLeft = seconds;
  }

  private stepEmote(actor: MercActor, dt: number): void {
    if (actor.emoteLeft <= 0) return;
    actor.emoteLeft -= dt;
    if (actor.emoteLeft <= 0) {
      actor.emote.visible = false;
      return;
    }
    // 누워 있으면 머리가 옆으로 가므로 그 위에 띄운다
    const lying = actor.body.rotation !== 0;
    actor.emote.position.set(lying ? 92 : 0, lying ? -74 : EMOTE_Y);
    actor.emote.scale.set(EMOTE_SIZE / Math.max(1, actor.emote.texture.width));
    actor.emote.alpha = Math.min(1, actor.emoteLeft / 0.3);
  }

  /** 라운지에서 마주친 두 용병이 멈춰 서서 관계에 맞는 반응을 보인다 */
  private meetNeighbors(dt: number): void {
    const free: MercActor[] = [];
    for (const actor of this.actors.values()) {
      actor.meetCooldown -= dt;
      const room = this.rooms.find((r) => r.id === actor.currentRoomId);
      if (actor.phase !== 'idle' || actor.meetCooldown > 0 || actor === this.draggingActor) continue;
      if (!room || room.type === 'clinic' || room.type === 'training') continue;
      free.push(actor);
    }
    for (let i = 0; i < free.length; i++) {
      for (let j = i + 1; j < free.length; j++) {
        const [a, b] = [free[i], free[j]];
        if (a.meetCooldown > 0 || b.meetCooldown > 0) continue;
        if (a.currentRoomId !== b.currentRoomId || Math.abs(a.x - b.x) > 90) continue;
        const rel = this.relationships.find(
          (r) =>
            (r.sourceId === a.mercId && r.targetId === b.mercId) ||
            (r.sourceId === b.mercId && r.targetId === a.mercId)
        );
        const shared =
          rel?.type === 'lover'
            ? 'fx_hearts'
            : rel?.type === 'best_friend'
            ? 'fx2_star_burst'
            : rel?.type === 'rival'
            ? 'fx2_clang_spark'
            : rel?.type === 'nemesis'
            ? 'fx_anger_vein'
            : null;
        for (const [self, other] of [[a, b], [b, a]]) {
          self.walkTargetX = self.x;
          self.timer = 2.4;
          self.meetCooldown = 7 + Math.random() * 5;
          self.targetFacing = other.x >= self.x ? 1 : -1;
          this.showEmote(self, shared ?? self.signatureFx, 2.2);
        }
      }
    }
  }

  private poseArms(avatar: PixiAvatar, pose: 'rest' | 'walk' | 'punch', t: number): void {
    const swing = pose === 'walk' ? Math.sin(t * 9) * 0.4 : 0;
    if (avatar.near) avatar.near.joint.rotation = avatar.near.restRotation + swing;
    if (avatar.far) {
      avatar.far.joint.rotation =
        pose === 'punch' ? -1.15 + Math.sin(t * 12) * 0.35 : avatar.far.restRotation + swing;
    }
  }

  private applyCamera(): void {
    if (!this.app || !this.world) return;
    const totalW = ROOM_W * 2 + STAIR_W;
    const totalH = ROOM_H * FLOOR_ORDER.length;
    this.camX = Math.max(0, Math.min(totalW, this.camX));
    this.camY = Math.max(0, Math.min(totalH, this.camY));
    this.world.scale.set(this.zoom);
    this.world.x = this.app.screen.width * 0.5 - this.camX * this.zoom;
    this.world.y = this.app.screen.height * 0.5 - this.camY * this.zoom;
  }

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    this.zoom = Math.max(0.6, Math.min(1.6, this.zoom * factor));
    this.applyCamera();
  };

  private onPointerDown = (e: PointerEvent): void => {
    const actor = this.getActorAtClientPoint(e.clientX, e.clientY);
    if (actor) {
      this.draggingActor = actor;
      this.draggingActorOrigX = actor.x;
      this.draggingActorOrigY = actor.y;
      this.draggingActorStartX = e.clientX;
      this.draggingActorStartY = e.clientY;
      actor.root.scale.set(1.16);
      actor.root.alpha = 0.92;
      this.showEmote(actor, 'fx2_exclaim', 1.2);
      actor.root.zIndex = 99999;
      if (this.app) this.app.canvas.style.cursor = 'grabbing';
      return;
    }

    this.isDragging = true;
    this.dragMoved = false;
    this.dragStartX = e.clientX;
    this.dragStartY = e.clientY;
    this.lastCamX = this.camX;
    this.lastCamY = this.camY;
    if (this.app) this.app.canvas.style.cursor = 'grabbing';
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (this.draggingActor) {
      const pt = this.clientToWorld(e.clientX, e.clientY);
      if (pt) {
        this.draggingActor.root.position.set(pt.wx, pt.wy + 35);
      }
      const roomId = this.getRoomIdAtClientPoint(e.clientX, e.clientY);
      this.setHighlightRoom(roomId);
      return;
    }

    if (!this.isDragging) {
      if (this.app) {
        const hoverActor = this.getActorAtClientPoint(e.clientX, e.clientY);
        this.app.canvas.style.cursor = hoverActor ? 'pointer' : 'grab';
      }
      return;
    }

    const dx = e.clientX - this.dragStartX;
    const dy = e.clientY - this.dragStartY;
    if (Math.hypot(dx, dy) > 6) this.dragMoved = true;
    this.camX = this.lastCamX - dx / this.zoom;
    this.camY = this.lastCamY - dy / this.zoom;
    this.applyCamera();
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (this.draggingActor) {
      const actor = this.draggingActor;
      this.draggingActor = null;
      actor.root.scale.set(1);
      actor.root.alpha = 1;
      actor.root.zIndex = actor.y;
      this.setHighlightRoom(null);
      if (this.app) this.app.canvas.style.cursor = 'grab';

      const dist = Math.hypot(
        e.clientX - this.draggingActorStartX,
        e.clientY - this.draggingActorStartY
      );
      const roomId = this.getRoomIdAtClientPoint(e.clientX, e.clientY);

      if (dist > 8 && roomId) {
        actor.root.position.set(this.draggingActorOrigX, this.draggingActorOrigY);
        this.callbacks.onMercDropToRoom?.(actor.mercId, roomId);
      } else if (dist <= 8) {
        actor.root.position.set(this.draggingActorOrigX, this.draggingActorOrigY);
        this.callbacks.onMercClick?.(actor.mercId);
      } else {
        actor.root.position.set(this.draggingActorOrigX, this.draggingActorOrigY);
      }
      return;
    }

    if (!this.isDragging) return;
    this.isDragging = false;
    if (this.app) this.app.canvas.style.cursor = 'grab';
    if (!this.dragMoved) {
      const roomId = this.getRoomIdAtClientPoint(e.clientX, e.clientY);
      if (roomId) this.callbacks.onRoomClick(roomId, e.clientX, e.clientY);
    }
  };

  public destroy(): void {
    this.destroyed = true;
    cancelAnimationFrame(this.rafId);
    if (this.app) {
      this.app.canvas.removeEventListener('wheel', this.onWheel);
      this.app.canvas.removeEventListener('pointerdown', this.onPointerDown);
      window.removeEventListener('pointermove', this.onPointerMove);
      window.removeEventListener('pointerup', this.onPointerUp);
      this.app.destroy(true, { children: true });
      this.app = null;
    }
    this.actors.clear();
    this.roomRects.clear();
    this.roomContainers.clear();
  }
}
