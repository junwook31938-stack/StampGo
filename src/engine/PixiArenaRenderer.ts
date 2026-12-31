import { Application, Container, Graphics, RenderTexture, Sprite, Text, TextStyle } from 'pixi.js';
import { TERRAINS } from '../data/terrains';
import type { BattleProp, BattleUnit, FloorDecal } from '../types/battle';
import type { TerrainId, WeaponStyle } from '../types/game';
import type { BattleSimulator } from './BattleSimulator';

interface UnitVisual {
  root: Container;
  bodyGroup: Container;
  bodyGfx: Graphics;
  shieldGfx: Graphics;
  weaponPivot: Container;
  weaponGfx: Graphics;
  weaponGlowGfx: Graphics;
  shadow: Graphics;
  labelContainer?: Container;
  hpBarFill?: Graphics;
  lastHitFlash: boolean;
}

/**
 * PixiJS v8 기반 4단 레이어 디오라마 탑다운 아레나 렌더러 (v3).
 * - 무기군별 6종 고유 액티브 스킬 모션(360° 공전, 포물선 도약 내려찍기, 잔상 순간이동 X베기, 부채꼴 5연사, 화염폭풍 발광, 서리파동/신성고리) 완벽 렌더링
 * - Layer 1 RenderTexture 영구 바닥 데칼 베이킹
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
  private labelLayer: Container | null = null;
  private calloutLayer: Container | null = null;

  private unitVisuals: Map<string, UnitVisual> = new Map();
  private calloutPool: Text[] = [];
  private destroyed = false;
  private cameraX = 700;
  private cameraY = 410;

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
    this.layerFloor.addChild(this.buildFloorGraphics(terrainId, arenaWidth, arenaHeight));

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

    for (const prop of simulator.props) {
      this.createPropVisual(prop);
    }
    for (const unit of simulator.units) {
      this.createUnitVisual(unit);
    }

    this.cameraX = arenaWidth * 0.48;
    this.cameraY = arenaHeight * 0.5;
  }

  private buildFloorGraphics(terrainId: TerrainId, width: number, height: number): Graphics {
    const terrain = TERRAINS[terrainId];
    const g = new Graphics();

    g.rect(0, 0, width, height).fill(terrain.floorBaseColor);

    const tileSize = 64;
    for (let y = 0; y < height; y += tileSize) {
      for (let x = 0; x < width; x += tileSize) {
        if ((x / tileSize + y / tileSize) % 2 === 0) {
          g.rect(x, y, tileSize, tileSize).fill({ color: terrain.floorAccentColor, alpha: 0.34 });
        }
      }
    }

    for (let x = 0; x <= width; x += tileSize) {
      g.moveTo(x, 0).lineTo(x, height).stroke({ color: terrain.floorGridColor, width: 1, alpha: 0.35 });
    }
    for (let y = 0; y <= height; y += tileSize) {
      g.moveTo(0, y).lineTo(width, y).stroke({ color: terrain.floorGridColor, width: 1, alpha: 0.35 });
    }

    g.rect(8, 8, width - 16, height - 16).stroke({ color: 0x0b0806, width: 12, alpha: 0.65 });
    return g;
  }

  private createPropVisual(prop: BattleProp): void {
    if (!this.layerEntities || !this.layerShadow) return;

    const shadow = new Graphics();
    shadow.ellipse(0, 4, prop.radius * 0.95, prop.radius * 0.45).fill({ color: 0x000000, alpha: 0.34 });
    shadow.x = prop.x;
    shadow.y = prop.y;
    this.layerShadow.addChild(shadow);

    const g = new Graphics();
    if (prop.kind === 'tree') {
      g.roundRect(-5, -14, 10, 18, 3).fill(0x5c3a21).stroke({ color: 0x0b0806, width: 2 });
      g.circle(0, -24, prop.radius * 0.85).fill(0x1f4d2e).stroke({ color: 0x0b0806, width: 2 });
      g.circle(-6, -28, prop.radius * 0.55).fill(0x2d6a3e);
    } else if (prop.kind === 'rock') {
      g.poly([-18, 4, -14, -16, 4, -22, 18, -8, 16, 6]).fill(0x57534e).stroke({ color: 0x0b0806, width: 2 });
      g.poly([-12, -14, 4, -20, 12, -8, -4, -4]).fill(0x78716c);
    } else if (prop.kind === 'barricade') {
      g.roundRect(-24, -14, 48, 18, 3).fill(0x78350f).stroke({ color: 0x0b0806, width: 2 });
      g.rect(-20, -18, 6, 24).fill(0x92400e).stroke({ color: 0x0b0806, width: 1.5 });
      g.rect(14, -18, 6, 24).fill(0x92400e).stroke({ color: 0x0b0806, width: 1.5 });
    } else if (prop.kind === 'torch') {
      g.rect(-3, -24, 6, 26).fill(0x44403c).stroke({ color: 0x0b0806, width: 1.5 });
      g.circle(0, -28, 9).fill({ color: 0xf97316, alpha: 0.9 });
      g.circle(0, -29, 5).fill({ color: 0xfef08a, alpha: 0.95 });
    } else {
      g.roundRect(-12, -32, 24, 36, 4).fill(0x64748b).stroke({ color: 0x0b0806, width: 2 });
    }

    g.scale.set(prop.scale);
    g.x = prop.x;
    g.y = prop.y;
    g.zIndex = prop.y;
    this.layerEntities.addChild(g);
  }

  private createUnitVisual(unit: BattleUnit): void {
    if (!this.layerEntities || !this.layerShadow || !this.labelLayer) return;

    const shadow = new Graphics();
    shadow.ellipse(0, 0, unit.radius * 0.95, unit.radius * 0.48).fill({ color: 0x000000, alpha: 0.36 });
    shadow.x = unit.x;
    shadow.y = unit.y + 4;
    this.layerShadow.addChild(shadow);

    const root = new Container();
    root.x = unit.x;
    root.y = unit.y;
    root.zIndex = unit.y;

    const bodyGroup = new Container();
    const bodyGfx = new Graphics();
    this.drawBeanBody(bodyGfx, unit, false);
    bodyGroup.addChild(bodyGfx);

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

    const weaponGfx = new Graphics();
    this.drawFloatingWeapon(weaponGfx, unit.weaponStyle, unit.weaponColor, unit.weaponGlowColor, unit.isAlly);
    weaponGfx.scale.set(1.3 * unit.scale);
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
      shieldGfx,
      weaponPivot,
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

    if (!isHitFlash) {
      g.circle(r * 0.22, -r * 1.58, Math.max(1.5, r * 0.11)).fill(0x0b0806);
      g.circle(r * 0.5, -r * 1.58, Math.max(1.5, r * 0.11)).fill(0x0b0806);
    }

    if (unit.isAlly && !isHitFlash) {
      g.ellipse(0, 2, r * 0.9, r * 0.4).stroke({ color: unit.accentColor, width: 2, alpha: 0.8 });
    }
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
      // fire_staff / frost_staff / holy_staff
      g.rect(-1.8, -18, 3.6, 26).fill(0x78350f).stroke({ color: 0x0b0806, width: 1 });
      g.circle(0, -20, 6).fill(color).stroke({ color: 0x0b0806, width: 1.5 });
      if (style === 'holy_staff') {
        g.circle(0, -20, 9).stroke({ color: 0xfef9c3, width: 1.5 });
      }
    }
  }

  public sync(simulator: BattleSimulator): void {
    if (!this.app || !this.world || !this.vfxGfx || !this.calloutLayer) return;

    // 1) RenderTexture 베이킹
    if (simulator.newDecals.length > 0 && this.decalRenderTexture && this.decalStampGfx) {
      this.decalStampGfx.clear();
      for (const decal of simulator.newDecals) {
        this.drawDecalStamp(this.decalStampGfx, decal);
      }
      this.app.renderer.render({
        container: this.decalStampGfx,
        target: this.decalRenderTexture,
        clear: false,
      });
      this.decalStampGfx.clear();
      simulator.newDecals.length = 0;
    }

    // 2) 유닛 동기화 + 무기 스킬 모션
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
        this.drawBeanBody(vis.bodyGfx, u, isFlash);
        vis.lastHitFlash = isFlash;
      }

      // 무기 공전(회전 대베기) vs 일반 떠다니는 무기 오프셋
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
        vis.labelContainer.y = u.y - u.z - u.radius * 2.55;
        const hpRatio = Math.max(0, Math.min(1, u.hp / u.maxHp));
        vis.hpBarFill.clear();
        const barColor = hpRatio > 0.5 ? 0x22c55e : hpRatio > 0.25 ? 0xf59e0b : 0xef4444;
        vis.hpBarFill.roundRect(-23, -3, Math.max(1, 46 * hpRatio), 3, 1.5).fill(barColor);
      }
    }

    // 3) Layer 4 VFX (기본 + 6종 무기군 고유 스킬 VFX)
    this.vfxGfx.clear();
    for (let i = 0; i < simulator.vfx.length; i++) {
      const fx = simulator.vfx[i];
      const t = Math.max(0, fx.life / fx.maxLife);

      if (fx.kind === 'crescent') {
        const arcSpan = 1.65;
        const r = fx.radius * (0.8 + (1 - t) * 0.28);
        this.vfxGfx
          .arc(fx.x, fx.y - 10, r, fx.angle - arcSpan * 0.5, fx.angle + arcSpan * 0.5)
          .stroke({ color: fx.color, width: Math.max(3, 16 * t), alpha: t * 0.92 });
      } else if (fx.kind === 'whirlwind') {
        // 360° 원형 회전 대베기 이중 링
        const r = fx.radius * (0.65 + (1 - t) * 0.4);
        this.vfxGfx
          .circle(fx.x, fx.y, r)
          .stroke({ color: fx.color, width: Math.max(4, 18 * t), alpha: t * 0.92 });
        this.vfxGfx
          .circle(fx.x, fx.y, r * 0.72)
          .stroke({ color: 0xffffff, width: Math.max(2, 8 * t), alpha: t * 0.85 });
      } else if (fx.kind === 'earthshatter') {
        // 대지 분쇄 충격파 + 방사형 균열
        const r = fx.radius * (0.35 + (1 - t) * 0.75);
        this.vfxGfx
          .circle(fx.x, fx.y, r)
          .fill({ color: fx.color, alpha: t * 0.26 })
          .stroke({ color: 0xfef08a, width: 7 * t, alpha: t });
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2;
          this.vfxGfx
            .moveTo(fx.x, fx.y)
            .lineTo(fx.x + Math.cos(a) * r, fx.y + Math.sin(a) * r)
            .stroke({ color: 0x1c1917, width: 3 * t, alpha: t * 0.75 });
        }
      } else if (fx.kind === 'cross_slash') {
        // X자 교차 베기
        const len = fx.radius * 0.85;
        this.vfxGfx
          .moveTo(fx.x - len, fx.y - len)
          .lineTo(fx.x + len, fx.y + len)
          .stroke({ color: fx.color, width: 9 * t, alpha: t });
        this.vfxGfx
          .moveTo(fx.x + len, fx.y - len)
          .lineTo(fx.x - len, fx.y + len)
          .stroke({ color: 0xffffff, width: 7 * t, alpha: t });
      } else if (fx.kind === 'afterimage' && fx.targetX !== undefined && fx.targetY !== undefined) {
        // 순간이동 잔상 + 이동 선
        this.vfxGfx
          .circle(fx.x, fx.y - 12, fx.radius)
          .fill({ color: fx.color, alpha: t * 0.45 });
        this.vfxGfx
          .moveTo(fx.x, fx.y - 10)
          .lineTo(fx.targetX, fx.targetY - 10)
          .stroke({ color: fx.color, width: 5 * t, alpha: t * 0.7 });
      } else if (fx.kind === 'fan_arrow' && fx.targetX !== undefined && fx.targetY !== undefined) {
        // 부채꼴 관통 화살 궤적
        this.vfxGfx
          .moveTo(fx.x, fx.y)
          .lineTo(fx.targetX, fx.targetY)
          .stroke({ color: fx.color, width: 4.5 * t, alpha: t * 0.95 });
      } else if (fx.kind === 'flame_storm') {
        // 화염 폭풍 원형 장판 폭발
        const r = fx.radius * (0.45 + (1 - t) * 0.6);
        this.vfxGfx
          .circle(fx.x, fx.y, r)
          .fill({ color: fx.color, alpha: t * 0.36 })
          .stroke({ color: 0xfef08a, width: 8 * t, alpha: t });
        this.vfxGfx
          .circle(fx.x, fx.y, r * 0.55)
          .fill({ color: 0xfef08a, alpha: t * 0.42 });
      } else if (fx.kind === 'frost_wave') {
        // 전방 부채꼴 냉기 서리 파동
        const r = fx.radius * (0.4 + (1 - t) * 0.68);
        this.vfxGfx
          .arc(fx.x, fx.y, r, fx.angle - 0.75, fx.angle + 0.75)
          .stroke({ color: fx.color, width: 18 * t, alpha: t * 0.9 });
        this.vfxGfx
          .arc(fx.x, fx.y, r * 0.72, fx.angle - 0.65, fx.angle + 0.65)
          .stroke({ color: 0xe0f2fe, width: 8 * t, alpha: t * 0.85 });
      } else if (fx.kind === 'holy_ring') {
        // 신성 축복 고리
        const r = fx.radius * (0.45 + (1 - t) * 0.65);
        this.vfxGfx
          .circle(fx.x, fx.y, r)
          .fill({ color: fx.color, alpha: t * 0.2 })
          .stroke({ color: 0xfef9c3, width: 10 * t, alpha: t * 0.95 });
      } else if (fx.kind === 'shockwave' || fx.kind === 'reaction_burst') {
        const r = fx.radius * (0.35 + (1 - t) * 0.85);
        this.vfxGfx
          .circle(fx.x, fx.y, r)
          .fill({ color: fx.color, alpha: t * 0.28 })
          .stroke({ color: 0xfef08a, width: 4 * t, alpha: t });
      } else if (fx.kind === 'projectile' && fx.targetX !== undefined && fx.targetY !== undefined) {
        this.vfxGfx
          .moveTo(fx.x, fx.y)
          .lineTo(fx.targetX, fx.targetY)
          .stroke({ color: fx.color, width: 3, alpha: t });
      } else if (fx.kind === 'chemi_wipe') {
        const r = fx.radius * (1 - t * 0.78);
        this.vfxGfx
          .circle(fx.x, fx.y, r)
          .fill({ color: fx.color, alpha: t * 0.22 })
          .stroke({ color: 0xffffff, width: 12 * t, alpha: t * 0.95 });
      }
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
          data.kind === 'skill'
            ? 1.15
            : data.kind === 'combo'
            ? 1.25
            : data.kind === 'bump'
            ? 1.1
            : data.isCrit
            ? 1.2
            : 0.95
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
      g.circle(decal.x + decal.radius * 0.4, decal.y - 2, decal.radius * 0.42).fill({
        color: 0x0b0806,
        alpha: decal.alpha * 0.72,
      });
    }
  }

  public destroy(): void {
    this.destroyed = true;
    this.unitVisuals.clear();
    this.calloutPool.length = 0;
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
