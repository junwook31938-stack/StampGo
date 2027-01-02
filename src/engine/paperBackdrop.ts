import { Container, Graphics } from 'pixi.js';
import type { TerrainId } from '../types/game';

/** 2.5D 팝업북 원경 시차(Parallax Paper Cutout Backdrop) 리깅 */
export interface PaperBackdropRig {
  root: Container;
  skyBand: Graphics;
  farLayer: Container;
  nearLayer: Container;
  ambientNodes: Array<{
    node: Container;
    baseX: number;
    baseY: number;
    ampX: number;
    ampY: number;
    speed: number;
    phase: number;
  }>;
  flickerNodes: Array<{
    node: Graphics;
    baseAlpha: number;
    phase: number;
  }>;
  centerX: number;
  farBaseY: number;
  nearBaseY: number;
  /** 테이블 진동 시 종이 배경판이 미세하게 출렁이는 관성 기울기 */
  wobble: number;
  wobbleVel: number;
}

export interface BackdropUpdateParams {
  introElapsed: number;
  frameDt: number;
  now: number;
  cameraX: number;
  cameraY: number;
  boardCenterX: number;
  boardCenterY: number;
  /** 현재 행동 유닛 또는 포커스 기준 시선 X (넓은 화면에서도 시차가 살아 움직이도록 보조) */
  stageFocusX: number;
  /** 마우스 포인터 정규화 좌표 (-1 ~ +1) */
  pointerNormX: number;
  /** 현재 임팩트 줌 배율 (1.0 ~ 1.32) */
  zoomMult: number;
  /** 테이블 흔들림 강도 */
  shakeIntensity: number;
  finished: boolean;
}

/** 4-패스 통합 다이컷 종이 실루엣 조각 정의 (겹쳐도 내부 흰 선 없이 외곽만 매끈한 종이 테두리) */
type SilhouetteShape =
  | { kind: 'poly'; pts: number[] }
  | { kind: 'circle'; x: number; y: number; r: number }
  | { kind: 'ellipse'; x: number; y: number; rx: number; ry: number }
  | { kind: 'rect'; x: number; y: number; w: number; h: number; r?: number };

const CREAM_EDGE = 0xfffaee;
const INK_OUTLINE = 0x3b2614;
const SHADOW_SEPIA = 0x261509;

function traceShape(g: Graphics, s: SilhouetteShape, ox = 0, oy = 0): void {
  if (s.kind === 'poly') {
    const shifted = ox === 0 && oy === 0 ? s.pts : s.pts.map((v, i) => v + (i % 2 === 0 ? ox : oy));
    g.poly(shifted);
  } else if (s.kind === 'circle') {
    g.circle(s.x + ox, s.y + oy, s.r);
  } else if (s.kind === 'ellipse') {
    g.ellipse(s.x + ox, s.y + oy, s.rx, s.ry);
  } else {
    if (s.r && s.r > 0) g.roundRect(s.x + ox, s.y + oy, s.w, s.h, s.r);
    else g.rect(s.x + ox, s.y + oy, s.w, s.h);
  }
}

/** 여러 도형을 하나의 연속된 다이컷 종이 오려내기 판으로 합성한다 */
function renderDieCutCutout(
  parent: Container,
  shapes: SilhouetteShape[],
  drawArt: (art: Graphics) => void,
  opts: {
    borderWidth?: number;
    shadowOffsetX?: number;
    shadowOffsetY?: number;
    shadowAlpha?: number;
  } = {}
): void {
  const bw = opts.borderWidth ?? 10;
  const sx = opts.shadowOffsetX ?? 9;
  const sy = opts.shadowOffsetY ?? 7;
  const sa = opts.shadowAlpha ?? 0.22;

  // 1) 우하단 투하 그림자 (좌상단 책상 램프 광원과 일치)
  const shadow = new Graphics();
  for (const s of shapes) {
    traceShape(shadow, s, sx, sy);
    shadow.fill({ color: SHADOW_SEPIA, alpha: sa });
  }
  parent.addChild(shadow);

  // 2) 외곽 세피아 잉크 윤곽 (종이 절단면 테두리)
  const outerInk = new Graphics();
  for (const s of shapes) {
    traceShape(outerInk, s);
    outerInk.fill(INK_OUTLINE).stroke({ color: INK_OUTLINE, width: bw + 4.5, join: 'round', cap: 'round' });
  }
  parent.addChild(outerInk);

  // 3) 크림화이트 다이컷 종이 여백
  const creamEdge = new Graphics();
  for (const s of shapes) {
    traceShape(creamEdge, s);
    creamEdge.fill(CREAM_EDGE).stroke({ color: CREAM_EDGE, width: bw, join: 'round', cap: 'round' });
  }
  parent.addChild(creamEdge);

  // 4) 컬러 일러스트 본체 + 내부 디테일 잉크선
  const art = new Graphics();
  drawArt(art);
  parent.addChild(art);
}

/** 팝업북 바닥 접힘 경첩(크래프트 종이 접선) */
function drawPopUpFoldTab(parent: Container, xStart: number, xEnd: number, baseY: number, isNear: boolean): void {
  const g = new Graphics();
  // 바닥면 접힘 그림자
  g.rect(xStart, baseY - 2, xEnd - xStart, isNear ? 12 : 9).fill({
    color: SHADOW_SEPIA,
    alpha: isNear ? 0.26 : 0.16,
  });
  // 종이 접힘 띠
  g.rect(xStart, baseY - 5, xEnd - xStart, 6)
    .fill(isNear ? 0xefe1c1 : 0xf6ebd4)
    .stroke({ color: INK_OUTLINE, width: 1.4, alpha: 0.55 });
  // 점선 접힘 자국
  for (let x = xStart + 14; x < xEnd - 14; x += 28) {
    g.moveTo(x, baseY - 2)
      .lineTo(x + 14, baseY - 2)
      .stroke({ color: 0x7c5a34, width: 1.2, alpha: 0.45 });
  }
  parent.addChild(g);
}

/** 둥근 다이컷 종이 구름 소품 */
function createPaperCloud(
  x: number,
  y: number,
  scale: number,
  tint: number
): Container {
  const c = new Container();
  c.position.set(x, y);
  const shapes: SilhouetteShape[] = [
    { kind: 'ellipse', x: 0, y: 2, rx: 38 * scale, ry: 15 * scale },
    { kind: 'circle', x: -18 * scale, y: -5 * scale, r: 16 * scale },
    { kind: 'circle', x: 4 * scale, y: -11 * scale, r: 20 * scale },
    { kind: 'circle', x: 24 * scale, y: -3 * scale, r: 14 * scale },
  ];
  renderDieCutCutout(
    c,
    shapes,
    (art) => {
      for (const s of shapes) {
        traceShape(art, s);
        art.fill(tint);
      }
      // 구름 하단 은은한 종이 음영선
      art
        .moveTo(-30 * scale, 10 * scale)
        .lineTo(30 * scale, 10 * scale)
        .stroke({ color: 0xc9b99b, width: 2.2 * scale, alpha: 0.65, cap: 'round' });
    },
    { borderWidth: 6.5, shadowOffsetX: 6, shadowOffsetY: 5, shadowAlpha: 0.14 }
  );
  return c;
}

/** 삼각 다층 침엽수 폴리곤 생성 헬퍼 */
function pineTreePoly(cx: number, baseY: number, w: number, h: number): number[] {
  const topY = baseY - h;
  return [
    cx, topY,
    cx + w * 0.28, topY + h * 0.28,
    cx + w * 0.16, topY + h * 0.28,
    cx + w * 0.42, topY + h * 0.58,
    cx + w * 0.26, topY + h * 0.58,
    cx + w * 0.5, baseY,
    cx - w * 0.5, baseY,
    cx - w * 0.26, topY + h * 0.58,
    cx - w * 0.42, topY + h * 0.58,
    cx - w * 0.16, topY + h * 0.28,
    cx - w * 0.28, topY + h * 0.28,
  ];
}

/**
 * 지형별 2겹 다층 팝업북 원경 시차(Parallax Paper Cutout Backdrop)를 생성한다.
 * - 절대 검은 배경을 쓰지 않고 따뜻한 동화책 양피지/색지 팔레트를 유지한다.
 * - 뒷겹(farLayer)과 앞겹(nearLayer)은 각각 독립된 종이 오려내기 판으로 서 있으며
 *   카메라 이동·줌인 시 서로 다른 속도로 엇갈려 2.5D 디오라마 입체감을 만든다.
 */
export function buildPaperBackdrop(
  terrainId: TerrainId,
  arenaWidth: number,
  boardTop: number
): PaperBackdropRig {
  const root = new Container();
  root.eventMode = 'none';

  const centerX = arenaWidth * 0.5;
  const xMin = -340;
  const xMax = arenaWidth + 340;
  const spanW = xMax - xMin;
  const farBaseY = boardTop - 22;
  const nearBaseY = boardTop - 6;

  // ── 0) 상단 수평선 파스텔 하늘 양피지 띠 (전장 바닥과 수직 원경을 부드럽게 분리) ──
  const skyPalette: Record<TerrainId, { top: number; low: number; rim: number; alpha: number }> = {
    forest: { top: 0xdbe8cc, low: 0xf2ebd6, rim: 0xc9b489, alpha: 0.78 },
    mountain: { top: 0xd7e3ee, low: 0xf1eadb, rim: 0xbba88a, alpha: 0.8 },
    rampart: { top: 0xdae2eb, low: 0xf2e6cf, rim: 0xb59b76, alpha: 0.78 },
    swamp: { top: 0xcce0d6, low: 0xe6ebd8, rim: 0x99ab92, alpha: 0.78 },
    night: { top: 0x7c8cb5, low: 0xb2bdd9, rim: 0x8e9bb8, alpha: 0.74 },
  };
  const sky = skyPalette[terrainId];
  const skyBand = new Graphics();
  skyBand.rect(xMin, -180, spanW, boardTop + 140).fill({ color: sky.top, alpha: sky.alpha });
  skyBand.rect(xMin, boardTop - 105, spanW, 102).fill({ color: sky.low, alpha: sky.alpha * 0.65 });
  // 부드러운 종이 수평선 경계선
  skyBand
    .moveTo(xMin, nearBaseY + 2)
    .lineTo(xMax, nearBaseY + 2)
    .stroke({ color: sky.rim, width: 3, alpha: 0.55 });
  root.addChild(skyBand);

  // ── 1) 뒷겹(원경) · 앞겹(중경) 컨테이너 (바닥 접선을 피벗으로 팝업 전개) ──
  const farLayer = new Container();
  farLayer.pivot.set(centerX, farBaseY);
  farLayer.position.set(centerX, farBaseY);
  farLayer.scale.set(1, 0.05);

  const nearLayer = new Container();
  nearLayer.pivot.set(centerX, nearBaseY);
  nearLayer.position.set(centerX, nearBaseY);
  nearLayer.scale.set(1, 0.05);

  root.addChild(farLayer);
  root.addChild(nearLayer);

  const ambientNodes: PaperBackdropRig['ambientNodes'] = [];
  const flickerNodes: PaperBackdropRig['flickerNodes'] = [];

  if (terrainId === 'forest') {
    buildForestBackdrop(farLayer, nearLayer, xMin, xMax, farBaseY, nearBaseY, ambientNodes);
  } else if (terrainId === 'mountain') {
    buildMountainBackdrop(farLayer, nearLayer, xMin, xMax, farBaseY, nearBaseY, ambientNodes);
  } else if (terrainId === 'rampart') {
    buildRampartBackdrop(farLayer, nearLayer, xMin, xMax, farBaseY, nearBaseY, ambientNodes);
  } else if (terrainId === 'swamp') {
    buildSwampBackdrop(farLayer, nearLayer, xMin, xMax, farBaseY, nearBaseY, ambientNodes, flickerNodes);
  } else {
    buildNightBackdrop(farLayer, nearLayer, xMin, xMax, farBaseY, nearBaseY, ambientNodes, flickerNodes);
  }

  drawPopUpFoldTab(farLayer, xMin + 40, xMax - 40, farBaseY, false);
  drawPopUpFoldTab(nearLayer, xMin + 20, xMax - 20, nearBaseY, true);

  return {
    root,
    skyBand,
    farLayer,
    nearLayer,
    ambientNodes,
    flickerNodes,
    centerX,
    farBaseY,
    nearBaseY,
    wobble: 0,
    wobbleVel: 0,
  };
}

/** 1) 울창한 숲: 원경 소나무 능선 + 종이 구름 / 근경 참나무·양치식물 종이 오려내기 */
function buildForestBackdrop(
  farLayer: Container,
  nearLayer: Container,
  xMin: number,
  xMax: number,
  farBaseY: number,
  nearBaseY: number,
  ambientNodes: PaperBackdropRig['ambientNodes']
): void {
  // 구름 3개 (원경 뒤쪽 하늘에 천천히 부유)
  const clouds = [
    { x: 140, y: farBaseY - 122, s: 0.95, ph: 0.4 },
    { x: 690, y: farBaseY - 134, s: 1.05, ph: 2.1 },
    { x: 1240, y: farBaseY - 118, s: 0.88, ph: 4.0 },
  ];
  for (const cl of clouds) {
    const node = createPaperCloud(cl.x, cl.y, cl.s, 0xfdf9ec);
    farLayer.addChild(node);
    ambientNodes.push({
      node,
      baseX: cl.x,
      baseY: cl.y,
      ampX: 14,
      ampY: 3.5,
      speed: 0.00045,
      phase: cl.ph,
    });
  }

  // 원경 뒷겹: 완만한 숲 언덕 + 연속 소나무 실루엣
  const farHillPts: number[] = [xMin, farBaseY];
  const hillStep = 140;
  for (let x = xMin; x <= xMax + hillStep; x += hillStep) {
    const idx = Math.round((x - xMin) / hillStep);
    const dipCenter = Math.abs(x - 700) < 220 ? -14 : 0;
    const h = 58 + ((idx * 37) % 34) + dipCenter;
    farHillPts.push(x, farBaseY - h);
  }
  farHillPts.push(xMax, farBaseY);

  const farPines: Array<{ x: number; w: number; h: number }> = [];
  for (let x = xMin + 60; x <= xMax - 60; x += 92) {
    const distCenter = Math.abs(x - 700);
    if (distCenter < 110) continue; // 중앙 배너 시야 여백 확보
    const hash = Math.abs(Math.sin(x * 0.031));
    farPines.push({
      x: x + (hash - 0.5) * 26,
      w: 58 + hash * 28,
      h: 82 + hash * 52,
    });
  }

  const farShapes: SilhouetteShape[] = [
    { kind: 'poly', pts: farHillPts },
    ...farPines.map((p): SilhouetteShape => ({ kind: 'poly', pts: pineTreePoly(p.x, farBaseY - 12, p.w, p.h) })),
  ];

  renderDieCutCutout(
    farLayer,
    farShapes,
    (art) => {
      art.poly(farHillPts).fill(0x88aa82).stroke({ color: INK_OUTLINE, width: 2, join: 'round' });
      for (const p of farPines) {
        const pts = pineTreePoly(p.x, farBaseY - 12, p.w, p.h);
        art.poly(pts).fill(0x73986e).stroke({ color: INK_OUTLINE, width: 2, join: 'round' });
        // 왼쪽 햇빛 하이라이트 면
        art
          .poly([p.x, farBaseY - 12 - p.h + 4, p.x - p.w * 0.34, farBaseY - 12 - p.h * 0.25, p.x, farBaseY - 12 - p.h * 0.22])
          .fill({ color: 0xa7c99d, alpha: 0.45 });
      }
    },
    { borderWidth: 10.5, shadowOffsetX: 8, shadowOffsetY: 6, shadowAlpha: 0.18 }
  );

  // 근경 앞겹: 좌우 참나무 군락 + 중앙 낮은 수풀 (보드 뒤를 포근하게 감쌈)
  const nearBasePts = [
    xMin, nearBaseY,
    xMin, nearBaseY - 46,
    180, nearBaseY - 52,
    460, nearBaseY - 42,
    600, nearBaseY - 24,
    800, nearBaseY - 24,
    940, nearBaseY - 44,
    1220, nearBaseY - 54,
    xMax, nearBaseY - 46,
    xMax, nearBaseY,
  ];
  const oakClusters = [
    { x: -160, y: nearBaseY - 62, r: 44 },
    { x: -60, y: nearBaseY - 78, r: 48 },
    { x: 65, y: nearBaseY - 70, r: 46 },
    { x: 165, y: nearBaseY - 86, r: 50 },
    { x: 280, y: nearBaseY - 66, r: 40 },
    { x: 400, y: nearBaseY - 56, r: 34 },
    { x: 1000, y: nearBaseY - 58, r: 36 },
    { x: 1120, y: nearBaseY - 72, r: 44 },
    { x: 1235, y: nearBaseY - 88, r: 52 },
    { x: 1360, y: nearBaseY - 74, r: 46 },
    { x: 1485, y: nearBaseY - 68, r: 44 },
    { x: 1585, y: nearBaseY - 60, r: 40 },
  ];
  const nearShapes: SilhouetteShape[] = [
    { kind: 'poly', pts: nearBasePts },
    ...oakClusters.map((o): SilhouetteShape => ({ kind: 'circle', x: o.x, y: o.y, r: o.r })),
  ];

  renderDieCutCutout(
    nearLayer,
    nearShapes,
    (art) => {
      art.poly(nearBasePts).fill(0x4c7845).stroke({ color: INK_OUTLINE, width: 2.2, join: 'round' });
      // 나무 줄기
      for (const o of oakClusters) {
        art
          .roundRect(o.x - 8, o.y + o.r * 0.45, 16, nearBaseY - (o.y + o.r * 0.45), 3)
          .fill(0x7c4d2b)
          .stroke({ color: INK_OUTLINE, width: 2 });
      }
      // 둥근 잎 수관
      for (let i = 0; i < oakClusters.length; i++) {
        const o = oakClusters[i];
        const col = i % 2 === 0 ? 0x5c8f4f : 0x6ea059;
        art.circle(o.x, o.y, o.r).fill(col).stroke({ color: INK_OUTLINE, width: 2.2 });
        art.circle(o.x - o.r * 0.25, o.y - o.r * 0.22, o.r * 0.52).fill({ color: 0x93be72, alpha: 0.55 });
      }
      // 하단 작은 양치식물/야생화 포인트
      for (let x = 80; x <= 1320; x += 155) {
        art.circle(x, nearBaseY - 14, 5).fill(0xfef08a).stroke({ color: INK_OUTLINE, width: 1.4 });
      }
    },
    { borderWidth: 11, shadowOffsetX: 10, shadowOffsetY: 7, shadowAlpha: 0.25 }
  );
}

/** 2) 험준한 산악: 원경 설산 연봉 + 구름 / 근경 적갈색 바위 절벽·고산 소나무 */
function buildMountainBackdrop(
  farLayer: Container,
  nearLayer: Container,
  xMin: number,
  xMax: number,
  farBaseY: number,
  nearBaseY: number,
  ambientNodes: PaperBackdropRig['ambientNodes']
): void {
  const clouds = [
    { x: 260, y: farBaseY - 130, s: 0.9, ph: 1.1 },
    { x: 1140, y: farBaseY - 126, s: 0.95, ph: 3.4 },
  ];
  for (const cl of clouds) {
    const node = createPaperCloud(cl.x, cl.y, cl.s, 0xfcf8ee);
    farLayer.addChild(node);
    ambientNodes.push({
      node,
      baseX: cl.x,
      baseY: cl.y,
      ampX: 16,
      ampY: 3,
      speed: 0.0004,
      phase: cl.ph,
    });
  }

  // 원경: 뾰족한 알프스 설산 봉우리 연맥
  const peaks = [
    { x: -180, w: 290, h: 125 },
    { x: 60, w: 320, h: 148 },
    { x: 310, w: 280, h: 126 },
    { x: 540, w: 260, h: 104 },
    { x: 750, w: 280, h: 116 },
    { x: 990, w: 310, h: 146 },
    { x: 1250, w: 330, h: 152 },
    { x: 1500, w: 280, h: 122 },
  ];
  const farShapes: SilhouetteShape[] = [
    { kind: 'rect', x: xMin, y: farBaseY - 38, w: xMax - xMin, h: 38 },
    ...peaks.map((p): SilhouetteShape => ({
      kind: 'poly',
      pts: [p.x - p.w * 0.5, farBaseY, p.x, farBaseY - p.h, p.x + p.w * 0.5, farBaseY],
    })),
  ];

  renderDieCutCutout(
    farLayer,
    farShapes,
    (art) => {
      art.rect(xMin, farBaseY - 38, xMax - xMin, 38).fill(0x8895a6).stroke({ color: INK_OUTLINE, width: 2 });
      for (const p of peaks) {
        const topY = farBaseY - p.h;
        // 좌측 양지 면
        art
          .poly([p.x - p.w * 0.5, farBaseY, p.x, topY, p.x + 10, farBaseY])
          .fill(0x9ca8b8)
          .stroke({ color: INK_OUTLINE, width: 2, join: 'round' });
        // 우측 음영 면
        art
          .poly([p.x, topY, p.x + p.w * 0.5, farBaseY, p.x + 10, farBaseY])
          .fill(0x7c899b)
          .stroke({ color: INK_OUTLINE, width: 2, join: 'round' });
        // 만년설 봉우리 모자
        const snowH = p.h * 0.36;
        const snowW = p.w * 0.19;
        art
          .poly([
            p.x, topY,
            p.x + snowW, topY + snowH,
            p.x + snowW * 0.35, topY + snowH * 0.78,
            p.x, topY + snowH * 1.05,
            p.x - snowW * 0.38, topY + snowH * 0.8,
            p.x - snowW, topY + snowH,
          ])
          .fill(0xfdfaf2)
          .stroke({ color: INK_OUTLINE, width: 1.8, join: 'round' });
      }
    },
    { borderWidth: 11, shadowOffsetX: 9, shadowOffsetY: 6, shadowAlpha: 0.2 }
  );

  // 근경: 따뜻한 황토·암갈색 절벽 바위 + 고산 침엽수
  const crags = [
    { x: -160, w: 220, h: 86 },
    { x: 40, w: 210, h: 96 },
    { x: 250, w: 190, h: 78 },
    { x: 440, w: 170, h: 52 },
    { x: 700, w: 320, h: 32 },
    { x: 960, w: 180, h: 58 },
    { x: 1160, w: 210, h: 88 },
    { x: 1380, w: 220, h: 94 },
    { x: 1560, w: 200, h: 80 },
  ];
  const alpinePines = [
    { x: 165, w: 46, h: 72 },
    { x: 345, w: 40, h: 60 },
    { x: 1055, w: 42, h: 64 },
    { x: 1265, w: 48, h: 76 },
  ];
  const nearShapes: SilhouetteShape[] = [
    { kind: 'rect', x: xMin, y: nearBaseY - 28, w: xMax - xMin, h: 28 },
    ...crags.map((c): SilhouetteShape => ({
      kind: 'poly',
      pts: [
        c.x - c.w * 0.5, nearBaseY,
        c.x - c.w * 0.34, nearBaseY - c.h * 0.78,
        c.x - c.w * 0.06, nearBaseY - c.h,
        c.x + c.w * 0.28, nearBaseY - c.h * 0.84,
        c.x + c.w * 0.5, nearBaseY,
      ],
    })),
    ...alpinePines.map((p): SilhouetteShape => ({ kind: 'poly', pts: pineTreePoly(p.x, nearBaseY - 12, p.w, p.h) })),
  ];

  renderDieCutCutout(
    nearLayer,
    nearShapes,
    (art) => {
      art.rect(xMin, nearBaseY - 28, xMax - xMin, 28).fill(0x7c6249).stroke({ color: INK_OUTLINE, width: 2 });
      for (const c of crags) {
        const pts = [
          c.x - c.w * 0.5, nearBaseY,
          c.x - c.w * 0.34, nearBaseY - c.h * 0.78,
          c.x - c.w * 0.06, nearBaseY - c.h,
          c.x + c.w * 0.28, nearBaseY - c.h * 0.84,
          c.x + c.w * 0.5, nearBaseY,
        ];
        art.poly(pts).fill(0x8e7257).stroke({ color: INK_OUTLINE, width: 2.2, join: 'round' });
        // 바위 음영면
        art
          .poly([
            c.x - c.w * 0.06, nearBaseY - c.h,
            c.x + c.w * 0.28, nearBaseY - c.h * 0.84,
            c.x + c.w * 0.5, nearBaseY,
            c.x + c.w * 0.04, nearBaseY,
          ])
          .fill({ color: 0x6b533c, alpha: 0.65 });
      }
      for (const p of alpinePines) {
        art.poly(pineTreePoly(p.x, nearBaseY - 12, p.w, p.h)).fill(0x4e7446).stroke({ color: INK_OUTLINE, width: 2, join: 'round' });
      }
    },
    { borderWidth: 11, shadowOffsetX: 10, shadowOffsetY: 7, shadowAlpha: 0.25 }
  );
}

/** 3) 철벽 성벽: 원경 중세 성채·첨탑·펄럭이는 깃발 / 근경 석조 성곽·망루·방패 문장 */
function buildRampartBackdrop(
  farLayer: Container,
  nearLayer: Container,
  xMin: number,
  xMax: number,
  farBaseY: number,
  nearBaseY: number,
  ambientNodes: PaperBackdropRig['ambientNodes']
): void {
  const clouds = [
    { x: 180, y: farBaseY - 128, s: 0.85, ph: 0.8 },
    { x: 1200, y: farBaseY - 130, s: 0.9, ph: 2.7 },
  ];
  for (const cl of clouds) {
    const node = createPaperCloud(cl.x, cl.y, cl.s, 0xfef9ed);
    farLayer.addChild(node);
    ambientNodes.push({
      node,
      baseX: cl.x,
      baseY: cl.y,
      ampX: 12,
      ampY: 2.5,
      speed: 0.00042,
      phase: cl.ph,
    });
  }

  // 원경: 성채 본성 + 뾰족 지붕 첨탑들
  const towers = [
    { x: -120, w: 84, h: 104, roofH: 42 },
    { x: 130, w: 76, h: 96, roofH: 38 },
    { x: 350, w: 94, h: 118, roofH: 48 },
    { x: 700, w: 128, h: 106, roofH: 46 },
    { x: 1050, w: 94, h: 118, roofH: 48 },
    { x: 1270, w: 76, h: 96, roofH: 38 },
    { x: 1510, w: 84, h: 104, roofH: 42 },
  ];
  const farShapes: SilhouetteShape[] = [
    { kind: 'rect', x: xMin, y: farBaseY - 62, w: xMax - xMin, h: 62 },
    ...towers.flatMap((t): SilhouetteShape[] => [
      { kind: 'rect', x: t.x - t.w * 0.5, y: farBaseY - t.h, w: t.w, h: t.h },
      {
        kind: 'poly',
        pts: [
          t.x - t.w * 0.58, farBaseY - t.h,
          t.x, farBaseY - t.h - t.roofH,
          t.x + t.w * 0.58, farBaseY - t.h,
        ],
      },
    ]),
  ];

  renderDieCutCutout(
    farLayer,
    farShapes,
    (art) => {
      art.rect(xMin, farBaseY - 62, xMax - xMin, 62).fill(0x9ca0a6).stroke({ color: INK_OUTLINE, width: 2 });
      for (const t of towers) {
        art.rect(t.x - t.w * 0.5, farBaseY - t.h, t.w, t.h).fill(0xb2b6bc).stroke({ color: INK_OUTLINE, width: 2 });
        art
          .poly([
            t.x - t.w * 0.58, farBaseY - t.h,
            t.x, farBaseY - t.h - t.roofH,
            t.x + t.w * 0.58, farBaseY - t.h,
          ])
          .fill(0x556a87)
          .stroke({ color: INK_OUTLINE, width: 2.2, join: 'round' });
        // 아치 창문
        art
          .roundRect(t.x - 8, farBaseY - t.h + 18, 16, 24, 8)
          .fill(0xfef08a)
          .stroke({ color: INK_OUTLINE, width: 1.8 });
      }
    },
    { borderWidth: 10.5, shadowOffsetX: 9, shadowOffsetY: 6, shadowAlpha: 0.2 }
  );

  // 첨탑 위 종이 깃발 (미세하게 펄럭임)
  for (let i = 0; i < towers.length; i++) {
    const t = towers[i];
    const flag = new Container();
    const fx = t.x;
    const fy = farBaseY - t.h - t.roofH;
    flag.position.set(fx, fy);
    const fg = new Graphics();
    fg.moveTo(0, 2).lineTo(0, -24).stroke({ color: INK_OUTLINE, width: 2.4 });
    fg.poly([0, -24, 26, -18, 0, -11])
      .fill(i % 2 === 0 ? 0xdc2626 : 0xd97706)
      .stroke({ color: INK_OUTLINE, width: 1.8, join: 'round' });
    flag.addChild(fg);
    farLayer.addChild(flag);
    ambientNodes.push({
      node: flag,
      baseX: fx,
      baseY: fy,
      ampX: 2.5,
      ampY: 1,
      speed: 0.0024,
      phase: i * 1.1,
    });
  }

  // 근경: 톱니 흉벽 성벽 + 좌우 망루
  const wallH = 52;
  const nearShapes: SilhouetteShape[] = [
    { kind: 'rect', x: xMin, y: nearBaseY - wallH, w: xMax - xMin, h: wallH },
  ];
  for (let x = xMin + 12; x < xMax - 20; x += 48) {
    nearShapes.push({ kind: 'rect', x, y: nearBaseY - wallH - 16, w: 28, h: 18, r: 2 });
  }
  const nearBastions = [
    { x: 110, w: 120, h: 94 },
    { x: 1290, w: 120, h: 94 },
  ];
  for (const b of nearBastions) {
    nearShapes.push({ kind: 'rect', x: b.x - b.w * 0.5, y: nearBaseY - b.h, w: b.w, h: b.h, r: 3 });
    for (let k = -1; k <= 1; k++) {
      nearShapes.push({ kind: 'rect', x: b.x + k * 36 - 13, y: nearBaseY - b.h - 16, w: 26, h: 18, r: 2 });
    }
  }

  renderDieCutCutout(
    nearLayer,
    nearShapes,
    (art) => {
      art.rect(xMin, nearBaseY - wallH, xMax - xMin, wallH).fill(0x8e867c).stroke({ color: INK_OUTLINE, width: 2.2 });
      // 석조 벽돌 줄눈
      art.moveTo(xMin, nearBaseY - 26).lineTo(xMax, nearBaseY - 26).stroke({ color: 0x5c5349, width: 1.5, alpha: 0.6 });
      for (let x = xMin + 12; x < xMax - 20; x += 48) {
        art.roundRect(x, nearBaseY - wallH - 16, 28, 18, 2).fill(0xa39b90).stroke({ color: INK_OUTLINE, width: 2 });
        art.moveTo(x + 14, nearBaseY - 26).lineTo(x + 14, nearBaseY).stroke({ color: 0x5c5349, width: 1.4, alpha: 0.5 });
      }
      // 좌우 돌출 망루 + 황금 문장 방패
      for (const b of nearBastions) {
        art.roundRect(b.x - b.w * 0.5, nearBaseY - b.h, b.w, b.h, 3).fill(0x9b9286).stroke({ color: INK_OUTLINE, width: 2.4 });
        for (let k = -1; k <= 1; k++) {
          art.roundRect(b.x + k * 36 - 13, nearBaseY - b.h - 16, 26, 18, 2).fill(0xb0a79b).stroke({ color: INK_OUTLINE, width: 2 });
        }
        // 문장 방패 장식
        art
          .poly([b.x - 16, nearBaseY - 62, b.x + 16, nearBaseY - 62, b.x + 14, nearBaseY - 40, b.x, nearBaseY - 28, b.x - 14, nearBaseY - 40])
          .fill(b.x < 700 ? 0x1d4ed8 : 0xb91c1c)
          .stroke({ color: 0xfbbf24, width: 2.4, join: 'round' });
      }
    },
    { borderWidth: 11, shadowOffsetX: 10, shadowOffsetY: 7, shadowAlpha: 0.26 }
  );
}

/** 4) 독안개 늪지: 원경 사이프러스 숲·종이 안개 띠 / 근경 수양버들·부들 갈대·발광 버섯 */
function buildSwampBackdrop(
  farLayer: Container,
  nearLayer: Container,
  xMin: number,
  xMax: number,
  farBaseY: number,
  nearBaseY: number,
  ambientNodes: PaperBackdropRig['ambientNodes'],
  flickerNodes: PaperBackdropRig['flickerNodes']
): void {
  // 원경: 물안개 낀 늪지 숲 언덕
  const ridgePts: number[] = [xMin, farBaseY];
  for (let x = xMin; x <= xMax + 120; x += 120) {
    const h = 46 + (Math.abs(Math.sin(x * 0.017)) * 42);
    ridgePts.push(x, farBaseY - h);
  }
  ridgePts.push(xMax, farBaseY);

  const cypresses: Array<{ x: number; w: number; h: number }> = [];
  for (let x = xMin + 80; x <= xMax - 80; x += 145) {
    if (Math.abs(x - 700) < 120) continue;
    const h = 90 + Math.abs(Math.cos(x * 0.02)) * 44;
    cypresses.push({ x, w: 68, h });
  }

  const farShapes: SilhouetteShape[] = [
    { kind: 'poly', pts: ridgePts },
    ...cypresses.flatMap((c): SilhouetteShape[] => [
      { kind: 'ellipse', x: c.x, y: farBaseY - c.h * 0.72, rx: c.w * 0.56, ry: c.h * 0.34 },
      { kind: 'rect', x: c.x - 9, y: farBaseY - c.h * 0.55, w: 18, h: c.h * 0.55 },
    ]),
  ];

  renderDieCutCutout(
    farLayer,
    farShapes,
    (art) => {
      art.poly(ridgePts).fill(0x749488).stroke({ color: INK_OUTLINE, width: 2, join: 'round' });
      for (const c of cypresses) {
        art.rect(c.x - 9, farBaseY - c.h * 0.55, 18, c.h * 0.55).fill(0x5b5245).stroke({ color: INK_OUTLINE, width: 1.8 });
        art.ellipse(c.x, farBaseY - c.h * 0.72, c.w * 0.56, c.h * 0.34).fill(0x638578).stroke({ color: INK_OUTLINE, width: 2 });
      }
    },
    { borderWidth: 10.5, shadowOffsetX: 8, shadowOffsetY: 6, shadowAlpha: 0.18 }
  );

  // 떠다니는 종이 물안개 구름 띠
  const mists = [
    { x: 240, y: farBaseY - 36, s: 1.15, ph: 0.3 },
    { x: 700, y: farBaseY - 42, s: 1.25, ph: 2.0 },
    { x: 1160, y: farBaseY - 34, s: 1.1, ph: 4.1 },
  ];
  for (const m of mists) {
    const node = createPaperCloud(m.x, m.y, m.s, 0xe4f2ea);
    node.alpha = 0.88;
    farLayer.addChild(node);
    ambientNodes.push({
      node,
      baseX: m.x,
      baseY: m.y,
      ampX: 20,
      ampY: 2.5,
      speed: 0.0005,
      phase: m.ph,
    });
  }

  // 근경: 갈대 숲 + 고목 + 발광 늪지 버섯
  const reedBasePts = [
    xMin, nearBaseY,
    xMin, nearBaseY - 40,
    240, nearBaseY - 48,
    560, nearBaseY - 26,
    840, nearBaseY - 26,
    1160, nearBaseY - 48,
    xMax, nearBaseY - 40,
    xMax, nearBaseY,
  ];
  const willows = [
    { x: 70, r: 44, y: nearBaseY - 72 },
    { x: 240, r: 38, y: nearBaseY - 64 },
    { x: 1160, r: 40, y: nearBaseY - 66 },
    { x: 1330, r: 46, y: nearBaseY - 74 },
  ];
  const nearShapes: SilhouetteShape[] = [
    { kind: 'poly', pts: reedBasePts },
    ...willows.map((w): SilhouetteShape => ({ kind: 'ellipse', x: w.x, y: w.y, rx: w.r * 1.15, ry: w.r * 0.82 })),
  ];

  renderDieCutCutout(
    nearLayer,
    nearShapes,
    (art) => {
      art.poly(reedBasePts).fill(0x4c6e5c).stroke({ color: INK_OUTLINE, width: 2.2, join: 'round' });
      for (const w of willows) {
        art.roundRect(w.x - 9, w.y + 18, 18, nearBaseY - (w.y + 18), 4).fill(0x634d3b).stroke({ color: INK_OUTLINE, width: 2 });
        art.ellipse(w.x, w.y, w.r * 1.15, w.r * 0.82).fill(0x527a61).stroke({ color: INK_OUTLINE, width: 2.2 });
        // 늘어지는 버들가지 선
        for (let dx = -24; dx <= 24; dx += 12) {
          art.moveTo(w.x + dx, w.y + 10).lineTo(w.x + dx, w.y + 42).stroke({ color: 0x3b5946, width: 2, alpha: 0.7 });
        }
      }
      // 부들 갈대 이삭
      for (let x = 310; x <= 1090; x += 96) {
        if (Math.abs(x - 700) < 95) continue;
        art.moveTo(x, nearBaseY - 4).lineTo(x - 4, nearBaseY - 44).stroke({ color: 0x3f624c, width: 2.4 });
        art.roundRect(x - 7, nearBaseY - 52, 6, 15, 3).fill(0x7c4a2d).stroke({ color: INK_OUTLINE, width: 1.4 });
      }
    },
    { borderWidth: 11, shadowOffsetX: 10, shadowOffsetY: 7, shadowAlpha: 0.25 }
  );

  // 발광 민트 버섯 (부드럽게 호흡)
  for (const mx of [150, 410, 990, 1250]) {
    const glow = new Graphics();
    glow.circle(mx, nearBaseY - 18, 16).fill({ color: 0x5eead4, alpha: 0.34 });
    glow.ellipse(mx, nearBaseY - 18, 10, 6).fill(0x5eead4).stroke({ color: INK_OUTLINE, width: 1.6 });
    nearLayer.addChild(glow);
    flickerNodes.push({ node: glow, baseAlpha: 0.9, phase: mx * 0.02 });
  }
}

/** 5) 칠흑의 야간 (검은색 배제·동화풍 황혼 남색 종이극장 + 매달린 황금 초승달/별 + 횃불 유적) */
function buildNightBackdrop(
  farLayer: Container,
  nearLayer: Container,
  xMin: number,
  xMax: number,
  farBaseY: number,
  nearBaseY: number,
  ambientNodes: PaperBackdropRig['ambientNodes'],
  flickerNodes: PaperBackdropRig['flickerNodes']
): void {
  // 매달린 종이 초승달 (실에 매달린 팝업북 종이극장 느낌)
  const moonNode = new Container();
  moonNode.position.set(1060, farBaseY - 122);
  const stringGfx = new Graphics();
  stringGfx.moveTo(0, -140).lineTo(0, -24).stroke({ color: 0x4a3219, width: 1.6, alpha: 0.65 });
  moonNode.addChild(stringGfx);
  const moonShapes: SilhouetteShape[] = [{ kind: 'circle', x: 0, y: 0, r: 26 }];
  renderDieCutCutout(
    moonNode,
    moonShapes,
    (art) => {
      art.circle(0, 0, 26).fill(0xfde047).stroke({ color: INK_OUTLINE, width: 2.2 });
      art.circle(10, -4, 19).fill(0x7c8cb5);
    },
    { borderWidth: 6.5, shadowOffsetX: 5, shadowOffsetY: 4, shadowAlpha: 0.16 }
  );
  farLayer.addChild(moonNode);
  ambientNodes.push({
    node: moonNode,
    baseX: 1060,
    baseY: farBaseY - 122,
    ampX: 5,
    ampY: 4,
    speed: 0.0009,
    phase: 0.5,
  });

  // 실에 매달린 황금 종이 별 4개
  const stars = [
    { x: 240, y: farBaseY - 128, s: 1.0, ph: 0.2 },
    { x: 470, y: farBaseY - 116, s: 0.8, ph: 1.6 },
    { x: 880, y: farBaseY - 134, s: 0.9, ph: 3.1 },
    { x: 1270, y: farBaseY - 120, s: 0.85, ph: 4.5 },
  ];
  for (const st of stars) {
    const sNode = new Container();
    sNode.position.set(st.x, st.y);
    const sg = new Graphics();
    sg.moveTo(0, -120).lineTo(0, -10 * st.s).stroke({ color: 0x4a3219, width: 1.2, alpha: 0.55 });
    const pts: number[] = [];
    for (let k = 0; k < 10; k++) {
      const a = (Math.PI * k) / 5 - Math.PI / 2;
      const r = (k % 2 === 0 ? 12 : 5.5) * st.s;
      pts.push(Math.cos(a) * r, Math.sin(a) * r);
    }
    sg.poly(pts).fill(CREAM_EDGE).stroke({ color: CREAM_EDGE, width: 5, join: 'round' });
    sg.poly(pts).fill(0xfef08a).stroke({ color: INK_OUTLINE, width: 1.6, join: 'round' });
    sNode.addChild(sg);
    farLayer.addChild(sNode);
    ambientNodes.push({
      node: sNode,
      baseX: st.x,
      baseY: st.y,
      ampX: 3.5,
      ampY: 3,
      speed: 0.0012,
      phase: st.ph,
    });
  }

  // 원경: 부드러운 황혼 남색 언덕 & 고성 폐허 첨탑
  const hillPts: number[] = [xMin, farBaseY];
  for (let x = xMin; x <= xMax + 150; x += 150) {
    const h = 50 + Math.abs(Math.sin(x * 0.015)) * 36;
    hillPts.push(x, farBaseY - h);
  }
  hillPts.push(xMax, farBaseY);
  const ruins = [
    { x: 180, w: 72, h: 112 },
    { x: 1210, w: 78, h: 118 },
  ];
  const farShapes: SilhouetteShape[] = [
    { kind: 'poly', pts: hillPts },
    ...ruins.map((r): SilhouetteShape => ({ kind: 'rect', x: r.x - r.w * 0.5, y: farBaseY - r.h, w: r.w, h: r.h, r: 4 })),
  ];

  renderDieCutCutout(
    farLayer,
    farShapes,
    (art) => {
      art.poly(hillPts).fill(0x63739e).stroke({ color: INK_OUTLINE, width: 2, join: 'round' });
      for (const r of ruins) {
        art.roundRect(r.x - r.w * 0.5, farBaseY - r.h, r.w, r.h, 4).fill(0x7180a8).stroke({ color: INK_OUTLINE, width: 2 });
        art.roundRect(r.x - 10, farBaseY - r.h + 22, 20, 32, 10).fill(0xfde68a).stroke({ color: INK_OUTLINE, width: 1.8 });
      }
    },
    { borderWidth: 10.5, shadowOffsetX: 8, shadowOffsetY: 6, shadowAlpha: 0.2 }
  );

  // 근경: 남색 소나무 실루엣 + 따뜻한 호박색 야영 횃불 기둥
  const nightPines = [
    { x: -120, w: 68, h: 92 },
    { x: 10, w: 74, h: 104 },
    { x: 165, w: 62, h: 86 },
    { x: 315, w: 56, h: 76 },
    { x: 1085, w: 56, h: 78 },
    { x: 1235, w: 64, h: 88 },
    { x: 1390, w: 74, h: 102 },
    { x: 1520, w: 66, h: 90 },
  ];
  const baseStrip = [
    xMin, nearBaseY,
    xMin, nearBaseY - 38,
    460, nearBaseY - 36,
    600, nearBaseY - 22,
    800, nearBaseY - 22,
    940, nearBaseY - 36,
    xMax, nearBaseY - 38,
    xMax, nearBaseY,
  ];
  const nearShapes: SilhouetteShape[] = [
    { kind: 'poly', pts: baseStrip },
    ...nightPines.map((p): SilhouetteShape => ({ kind: 'poly', pts: pineTreePoly(p.x, nearBaseY - 10, p.w, p.h) })),
  ];

  renderDieCutCutout(
    nearLayer,
    nearShapes,
    (art) => {
      art.poly(baseStrip).fill(0x4b587d).stroke({ color: INK_OUTLINE, width: 2.2, join: 'round' });
      for (const p of nightPines) {
        art.poly(pineTreePoly(p.x, nearBaseY - 10, p.w, p.h)).fill(0x526188).stroke({ color: INK_OUTLINE, width: 2, join: 'round' });
      }
      // 석조 횃불 기둥 4개
      for (const tx of [245, 445, 955, 1155]) {
        art.roundRect(tx - 6, nearBaseY - 50, 12, 46, 2).fill(0x7c746b).stroke({ color: INK_OUTLINE, width: 1.8 });
      }
    },
    { borderWidth: 11, shadowOffsetX: 10, shadowOffsetY: 7, shadowAlpha: 0.25 }
  );

  // 따뜻한 횃불 불꽃 글로우 (살아 숨 쉬는 깜박임)
  for (const tx of [245, 445, 955, 1155]) {
    const flame = new Graphics();
    flame.circle(tx, nearBaseY - 56, 20).fill({ color: 0xfbbf24, alpha: 0.28 });
    flame.circle(tx, nearBaseY - 56, 10).fill({ color: 0xf97316, alpha: 0.68 });
    flame.circle(tx, nearBaseY - 57, 5).fill(0xfef9c3);
    nearLayer.addChild(flame);
    flickerNodes.push({ node: flame, baseAlpha: 0.92, phase: tx * 0.03 });
  }
}

/** 탄성 팝업북 전개 곡선 (0 → 1, 살짝 튕기며 일어남) */
function popUpEase(elapsed: number, start: number, duration: number): number {
  const raw = (elapsed - start) / duration;
  if (raw <= 0) return 0.05;
  if (raw >= 1) return 1;
  const c1 = 1.65;
  const c3 = c1 + 1;
  const t = raw - 1;
  return Math.max(0.05, 1 + c3 * t * t * t + c1 * t * t);
}

/**
 * 매 프레임 팝업북 원경 2겹의 시차(Parallax)·줌 원근·팝업 전개·살아 움직이는 소품을 갱신한다.
 */
export function updatePaperBackdrop(rig: PaperBackdropRig, p: BackdropUpdateParams): void {
  const {
    introElapsed,
    frameDt,
    now,
    cameraX,
    cameraY,
    boardCenterX,
    boardCenterY,
    stageFocusX,
    pointerNormX,
    zoomMult,
    shakeIntensity,
    finished,
  } = p;

  // 1) 팝업북 펼침 등장 (뒷겹 먼저, 앞겹 0.08초 뒤차로 벌떡!)
  const farPopY = finished ? 1 : popUpEase(introElapsed, 0.0, 0.52);
  const nearPopY = finished ? 1 : popUpEase(introElapsed, 0.08, 0.56);

  // 2) 카메라 이동·턴 포커스·마우스 호버를 합친 일관된 물리 시차(Parallax)
  const camDx = cameraX - boardCenterX;
  const camDy = cameraY - boardCenterY;
  const focusDx = stageFocusX - boardCenterX;
  const zoomDelta = Math.max(0, zoomMult - 1.0);

  // 뒷겹(원경): 카메라가 우측으로 갈수록 보드보다 훨씬 덜 움직이도록(+) 강하게 보정 + 줌인 시 원근 역보정
  const farOffsetX = camDx * 0.56 + focusDx * 0.11 + pointerNormX * 28;
  const farOffsetY = camDy * 0.24 - zoomDelta * 14;
  const farDepthScale = 1 / (1 + zoomDelta * 0.25);

  // 앞겹(중경): 보드와 뒷겹 사이 중간 속도로 엇갈림
  const nearOffsetX = camDx * 0.26 + focusDx * 0.045 + pointerNormX * 12;
  const nearOffsetY = camDy * 0.11 - zoomDelta * 6;
  const nearDepthScale = 1 / (1 + zoomDelta * 0.11);

  // 3) 강타/충격 시 종이 배경판이 미세하게 출렁이는 탄성 기울기
  if (shakeIntensity > 1.5) {
    rig.wobbleVel += Math.sin(now * 0.045) * shakeIntensity * 0.014;
  }
  rig.wobbleVel += (-68 * rig.wobble - 8.5 * rig.wobbleVel) * frameDt;
  rig.wobble += rig.wobbleVel * frameDt;
  const clampedWobble = Math.max(-0.045, Math.min(0.045, rig.wobble));

  rig.farLayer.position.set(rig.centerX + farOffsetX, rig.farBaseY + farOffsetY);
  rig.farLayer.scale.set(farDepthScale, farDepthScale * farPopY);
  rig.farLayer.skew.x = clampedWobble * 0.65;

  rig.nearLayer.position.set(rig.centerX + nearOffsetX, rig.nearBaseY + nearOffsetY);
  rig.nearLayer.scale.set(nearDepthScale, nearDepthScale * nearPopY);
  rig.nearLayer.skew.x = clampedWobble;

  // 4) 구름·달·별·깃발 부유 모션
  for (let i = 0; i < rig.ambientNodes.length; i++) {
    const item = rig.ambientNodes[i];
    item.node.position.set(
      item.baseX + Math.sin(now * item.speed + item.phase) * item.ampX,
      item.baseY + Math.cos(now * item.speed * 1.3 + item.phase) * item.ampY
    );
  }

  // 5) 야간 횃불·늪지 발광 버섯 호흡 깜박임
  for (let i = 0; i < rig.flickerNodes.length; i++) {
    const fl = rig.flickerNodes[i];
    fl.node.alpha = fl.baseAlpha * (0.76 + 0.24 * Math.sin(now * 0.0085 + fl.phase));
  }
}
