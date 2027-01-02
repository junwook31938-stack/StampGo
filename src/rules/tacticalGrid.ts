import { createRng } from '../utils/rng';
import type {
  ClassId,
  Contract,
  ContractObjective,
  GridCoord,
  Mercenary,
  PartyFormationMap,
  TerrainId,
  WeaponSkillMotion,
  WeaponStyle,
} from '../types/game';
import type { SkillTargetPattern, TacticalTile, TacticalTileKind } from '../types/battle';

/**
 * 유니콘 오버로드 벤치마킹 3×3 vs 3×3 고정 진영 보드 규격:
 * - 좌측 아군 3×3: col 0(후열) · col 1(중열) · col 2(전열) × row 0(상) · row 1(중) · row 2(하)
 * - 우측 적군 3×3: col 3(적 전열) · col 4(적 중열) · col 5(적 후열) × row 0(상) · row 1(중) · row 2(하)
 * - 중앙은 넓은 교전 스테이지(CENTER_GAP)로 비워 근접 돌격·엄호·케미 협공이 한눈에 보이게 한다.
 */
export const SIDE_COLS = 3;
export const SIDE_ROWS = 3;
export const GRID_COLS = 6; // 0..2 아군, 3..5 적군
export const GRID_ROWS = 3; // 0=상, 1=중, 2=하
export const ALLY_DEPLOY_MAX_COL = 2;
export const ENEMY_DEPLOY_MIN_COL = 3;

/** 1400×820 아레나 좌표계 안의 3×3 vs 3×3 보드 치수 (큼직하고 쾌적한 시야) */
export const TILE_W = 148;
export const TILE_H = 152;
export const CENTER_GAP = 160;
export const BOARD_LEFT = 176;
export const BOARD_TOP = 192;
export const SIDE_BOARD_W = SIDE_COLS * TILE_W; // 444
export const ENEMY_BOARD_LEFT = BOARD_LEFT + SIDE_BOARD_W + CENTER_GAP; // 780
export const BOARD_W = SIDE_BOARD_W * 2 + CENTER_GAP; // 1048
export const BOARD_H = SIDE_ROWS * TILE_H; // 456

export interface PatternMeta {
  id: SkillTargetPattern;
  label: string;
  shortTag: string;
  icon: string;
  desc: string;
  badgeClass: string;
}

export const PATTERN_META: Record<SkillTargetPattern, PatternMeta> = {
  front_single: {
    id: 'front_single',
    label: '전열 타격',
    shortTag: '전열',
    icon: '⚔️',
    desc: '가장 앞선 줄의 적 1기를 노립니다.',
    badgeClass: 'bg-amber-800 text-amber-50',
  },
  back_snipe: {
    id: 'back_snipe',
    label: '후열 저격',
    shortTag: '후열저격',
    icon: '🎯',
    desc: '전열을 넘어 적 후열(사제·마법사·궁수)을 먼저 노립니다.',
    badgeClass: 'bg-violet-700 text-white',
  },
  row_pierce: {
    id: 'row_pierce',
    label: '가로 1줄 관통',
    shortTag: '열관통',
    icon: '➡️',
    desc: '같은 가로줄의 전열·중열·후열을 한꺼번에 꿰뚫습니다.',
    badgeClass: 'bg-sky-700 text-white',
  },
  col_sweep: {
    id: 'col_sweep',
    label: '세로 1열 쓸기',
    shortTag: '전열쓸기',
    icon: '🌪️',
    desc: '적의 가장 앞선 세로 열(상·중·하) 전체를 베어 넘깁니다.',
    badgeClass: 'bg-orange-700 text-white',
  },
  cross_aoe: {
    id: 'cross_aoe',
    label: '십자(+) 폭격',
    shortTag: '십자폭격',
    icon: '💥',
    desc: '목표 칸과 상하좌우 인접 칸을 한꺼번에 타격합니다.',
    badgeClass: 'bg-rose-700 text-white',
  },
  all_enemies: {
    id: 'all_enemies',
    label: '적 진영 전체',
    shortTag: '전체광역',
    icon: '☄️',
    desc: '적 3×3 진영 전체에 광역 공격을 퍼붓습니다.',
    badgeClass: 'bg-fuchsia-700 text-white',
  },
  ally_heal: {
    id: 'ally_heal',
    label: '아군 치유',
    shortTag: '치유',
    icon: '✨',
    desc: '가장 다친 아군을 치유하고 위험 시 즉시 응급 치유합니다.',
    badgeClass: 'bg-emerald-700 text-white',
  },
  ally_row_buff: {
    id: 'ally_row_buff',
    label: '진영 고무',
    shortTag: '고무버프',
    icon: '🚩',
    desc: '같은 열·인접 아군의 공격력과 행동 속도를 끌어올립니다.',
    badgeClass: 'bg-amber-600 text-amber-50',
  },
};

export interface TerrainBoardRule {
  terrainId: TerrainId;
  title: string;
  icon: string;
  summary: string;
  backlineEvasionBonus: number;
  rangedAtkMult: number;
  frontlineDmgTakenMult: number;
  frontlineSpdMult: number;
  backSnipeCritMult: number;
  flyingSpdMult: number;
}

/** 장애물 칸 난잡함 대신, 전장 전체에 명쾌하게 적용되는 지형 전술 규칙 1줄 */
export const TERRAIN_BOARD_RULES: Record<TerrainId, TerrainBoardRule> = {
  forest: {
    terrainId: 'forest',
    title: '숲의 은신',
    icon: '🌿',
    summary: '후열 회피 +15% · 원거리 공격력 +8%',
    backlineEvasionBonus: 0.15,
    rangedAtkMult: 1.08,
    frontlineDmgTakenMult: 1.0,
    frontlineSpdMult: 1.0,
    backSnipeCritMult: 1.0,
    flyingSpdMult: 1.0,
  },
  mountain: {
    terrainId: 'mountain',
    title: '산악 고지',
    icon: '⛰️',
    summary: '원거리 공격력 +14% · 비행 속도 +12%',
    backlineEvasionBonus: 0,
    rangedAtkMult: 1.14,
    frontlineDmgTakenMult: 1.0,
    frontlineSpdMult: 1.0,
    backSnipeCritMult: 1.0,
    flyingSpdMult: 1.12,
  },
  swamp: {
    terrainId: 'swamp',
    title: '독안개 늪지',
    icon: '💧',
    summary: '전열 속도 -10%(늪지 적응 제외) · 원거리/상태 연계 유리',
    backlineEvasionBonus: 0.05,
    rangedAtkMult: 1.06,
    frontlineDmgTakenMult: 1.0,
    frontlineSpdMult: 0.9,
    backSnipeCritMult: 1.0,
    flyingSpdMult: 1.05,
  },
  night: {
    terrainId: 'night',
    title: '야간 습격',
    icon: '🌙',
    summary: '후열 암살·치명 피해 +18% · 암살자/도적 강세',
    backlineEvasionBonus: 0.06,
    rangedAtkMult: 1.0,
    frontlineDmgTakenMult: 1.0,
    frontlineSpdMult: 1.0,
    backSnipeCritMult: 1.18,
    flyingSpdMult: 1.05,
  },
  rampart: {
    terrainId: 'rampart',
    title: '요새 성벽',
    icon: '🏰',
    summary: '전열 받는 피해 -15% · 엄호 가드 방어 강화',
    backlineEvasionBonus: 0,
    rangedAtkMult: 1.05,
    frontlineDmgTakenMult: 0.85,
    frontlineSpdMult: 1.0,
    backSnipeCritMult: 1.0,
    flyingSpdMult: 1.0,
  },
};

export interface TileMeta {
  kind: TacticalTileKind;
  name: string;
  shortTag: string;
  desc: string;
  elevation: number;
}

export const TILE_META: Record<TacticalTileKind, TileMeta> = {
  plain: {
    kind: 'plain',
    name: '전술 진영',
    shortTag: '진영',
    desc: '부대가 자리 잡는 기본 진영 칸입니다.',
    elevation: 0,
  },
  rock: { kind: 'rock', name: '차단', shortTag: '차단', desc: '사용 안 함', elevation: 0 },
  bush: { kind: 'bush', name: '엄폐', shortTag: '엄폐', desc: '후열 은신 구역', elevation: 0 },
  highground: { kind: 'highground', name: '고지', shortTag: '고지', desc: '사격 보너스 구역', elevation: 1 },
  mud: { kind: 'mud', name: '늪지', shortTag: '늪지', desc: '전열 감속 구역', elevation: 0 },
  shrine: { kind: 'shrine', name: '지휘석', shortTag: '지휘', desc: '중열 지휘 구역', elevation: 0 },
};

/** 잡졸 판정 (광역기 1방 컷으로 확 쓸어버리는 쾌감 제공) */
export const FODDER_ENEMY_SPRITES = new Set([
  'enemy_goblin_infantry',
  'enemy_wild_wolf',
  'enemy_undead_skeleton',
  'enemy_bandit_raider',
]);

/** 2.5D 테이블탑 행별 원근 스케일 (상단 살짝 작게 · 하단 큼직하게) */
export const ROW_DEPTH_SCALE = [0.91, 1.0, 1.1] as const;

/** 2.5D 사다리꼴 원근 테이블탑 투시 변환 (상단 폭 0.88x → 하단 폭 1.08x) */
export function projectBoardPoint(rawX: number, rawY: number): { x: number; y: number } {
  const cx = BOARD_LEFT + BOARD_W * 0.5;
  const t = (rawY - BOARD_TOP) / BOARD_H;
  const scaleX = 0.88 + Math.max(-0.2, Math.min(1.25, t)) * 0.2;
  const clampedT = Math.max(0, Math.min(1, t));
  const perspT = t < 0 ? t * 0.86 : t > 1 ? 1 + (t - 1) * 1.12 : Math.pow(clampedT, 1.08);
  return {
    x: cx + (rawX - cx) * scaleX,
    y: BOARD_TOP + perspT * BOARD_H,
  };
}

/** 3×3 진영 칸 1개의 2.5D 사다리꼴 4개 꼭짓점 (좌상 → 우상 → 우하 → 좌하) */
export function cellCorners(col: number, row: number, inset = 5): Array<{ x: number; y: number }> {
  const r = Math.max(0, Math.min(GRID_ROWS - 1, row));
  const c = Math.max(0, Math.min(GRID_COLS - 1, col));
  const x0 =
    c <= ALLY_DEPLOY_MAX_COL
      ? BOARD_LEFT + c * TILE_W + inset
      : ENEMY_BOARD_LEFT + (c - ENEMY_DEPLOY_MIN_COL) * TILE_W + inset;
  const x1 = x0 + TILE_W - inset * 2;
  const y0 = BOARD_TOP + r * TILE_H + inset;
  const y1 = y0 + TILE_H - inset * 2;
  return [
    projectBoardPoint(x0, y0),
    projectBoardPoint(x1, y0),
    projectBoardPoint(x1, y1),
    projectBoardPoint(x0, y1),
  ];
}

/** 좌측 아군 보드 / 우측 적군 보드 외곽 사다리꼴 4꼭짓점 */
export function sideBoardCorners(isAlly: boolean, pad = 12): Array<{ x: number; y: number }> {
  const x0 = (isAlly ? BOARD_LEFT : ENEMY_BOARD_LEFT) - pad;
  const x1 = (isAlly ? BOARD_LEFT : ENEMY_BOARD_LEFT) + SIDE_BOARD_W + pad;
  const y0 = BOARD_TOP - pad;
  const y1 = BOARD_TOP + BOARD_H + pad;
  return [
    projectBoardPoint(x0, y0),
    projectBoardPoint(x1, y0),
    projectBoardPoint(x1, y1),
    projectBoardPoint(x0, y1),
  ];
}

/** 유니콘 오버로드 × 다키스트 던전 템포·연출 튜닝 상수 */
export const TACTICAL_TUNING = {
  maxRounds: 16,
  escortTargetRounds: 5,
  defendGateSurviveRounds: 5,
  /** 1x 기준 1회 행동 약 0.68~0.85초 (예고 → 돌격/조준 → 순차 타격·반응 → 복귀) */
  phaseTelegraphSec: 0.16,
  phaseDashSec: 0.14,
  phaseImpactSec: 0.24,
  phaseImpactHitAtSec: 0.06,
  /** 광역 다중 타격 시 개체 간 순차 타격 간격(초) — '타-타-타-탕!' 싹쓸이 손맛 */
  staggerHitStepSec: 0.065,
  phaseReactionBeatSec: 0.18,
  phaseReturnSec: 0.12,
  phaseSelectPauseSec: 0.04,
  gaugeThreshold: 100,
  /** 밀치기 연쇄 충돌 / 벽 충돌 추가 피해 비율 */
  pushCollisionBonusRatio: 0.28,
  pushWallBonusRatio: 0.22,
  /** 패시브 반응 수치 (유니콘 오버로드식 엄호·협공·응급치유·마무리) */
  guardCoverDamageMult: 0.62,
  loverCoverDamageMult: 0.68,
  enemyGuardDamageMult: 0.72,
  assistFollowupAtkMult: 0.58,
  packFollowupAtkMult: 0.45,
  killChainAtkMult: 0.78,
  finisherVolleyThresholdPct: 0.34,
  finisherVolleyAtkMult: 0.72,
  emergencyHealThresholdPct: 0.56,
  emergencyHealRatio: 0.16,
  bannerAuraAtkMult: 1.18,
  bannerAuraSpdMult: 1.14,
  antiAirMult: 1.55,
  /** 1개체 스폰 전환 후 한 번에 보드 위에 올라오는 최대 적 수 (초과분은 웨이브 증원 대기) */
  maxEnemyBoardUnits: 7,
  stackSplitThreshold: 99,
} as const;

export function tileIndex(col: number, row: number): number {
  return row * GRID_COLS + col;
}

export function inBounds(col: number, row: number): boolean {
  return col >= 0 && col < GRID_COLS && row >= 0 && row < GRID_ROWS;
}

export function isFrontCol(col: number, isAlly: boolean): boolean {
  return isAlly ? col === 2 : col === 3;
}

export function isBackCol(col: number, isAlly: boolean): boolean {
  return isAlly ? col === 0 : col === 5;
}

/** 3×3 아군(col 0..2) / 중앙 교전 공간 / 3×3 적군(col 3..5)의 2.5D 원근 보정 중심 좌표 */
export function cellToWorld(col: number, row: number): { x: number; y: number } {
  const r = Math.max(0, Math.min(GRID_ROWS - 1, row));
  const c = Math.max(0, Math.min(GRID_COLS - 1, col));
  const rawX =
    c <= ALLY_DEPLOY_MAX_COL
      ? BOARD_LEFT + (c + 0.5) * TILE_W
      : ENEMY_BOARD_LEFT + (c - ENEMY_DEPLOY_MIN_COL + 0.5) * TILE_W;
  const rawY = BOARD_TOP + (r + 0.62) * TILE_H;
  return projectBoardPoint(rawX, rawY);
}

/** 근접 공격자가 돌격해 부딪히는 중앙 교전 지점 좌표 (2.5D 원근 보정 적용) */
export function clashWorldPos(attackerIsAlly: boolean, targetRow: number, isBackSnipe = false): { x: number; y: number } {
  const r = Math.max(0, Math.min(GRID_ROWS - 1, targetRow));
  const rawY = BOARD_TOP + (r + 0.62) * TILE_H;
  if (isBackSnipe) {
    const rawX = attackerIsAlly ? ENEMY_BOARD_LEFT + TILE_W * 1.9 : BOARD_LEFT + TILE_W * 1.1;
    return projectBoardPoint(rawX, rawY);
  }
  const center = BOARD_LEFT + SIDE_BOARD_W + CENTER_GAP * 0.5;
  return projectBoardPoint(attackerIsAlly ? center + 26 : center - 26, rawY);
}

export function slotLabel(col: number, row: number): string {
  const rowNames = ['상', '중', '하'];
  const rLabel = rowNames[Math.max(0, Math.min(2, row))];
  if (col <= 2) {
    const cNames = ['후열', '중열', '전열'];
    return `${cNames[Math.max(0, col)]}·${rLabel}`;
  }
  const eNames = ['적 전열', '적 중열', '적 후열'];
  return `${eNames[Math.min(2, col - 3)]}·${rLabel}`;
}

export function boardPreviewSeed(contract: Pick<Contract, 'id' | 'terrainId' | 'objective'>): number {
  const raw = `${contract.id}|${contract.terrainId}|${contract.objective ?? 'annihilate'}`;
  let h = 2166136261 >>> 0;
  for (let i = 0; i < raw.length; i++) {
    h ^= raw.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 1337;
}

/** 깔끔한 6×3(아군 3×3 + 적군 3×3) 진영 타일 생성 (장애물 난잡함 제거) */
export function generateTacticalBoard(
  _terrainId: TerrainId,
  _objective: ContractObjective,
  _seed: number
): TacticalTile[] {
  const tiles: TacticalTile[] = [];
  for (let r = 0; r < GRID_ROWS; r++) {
    for (let c = 0; c < GRID_COLS; c++) {
      tiles.push({ col: c, row: r, kind: 'plain', elevation: 0 });
    }
  }
  return tiles;
}

/** 직업·무기·비행 여부에 따른 기본 공격 패턴 */
export function basicPatternFor(
  classId: ClassId,
  weaponStyle?: WeaponStyle,
  isFlying = false
): SkillTargetPattern {
  if (classId === 'cleric') return 'ally_heal';
  if (classId === 'bannerman') return 'ally_row_buff';
  if (classId === 'rogue' || classId === 'archer' || isFlying) return 'back_snipe';
  if (classId === 'mage') return 'cross_aoe';
  if (classId === 'barbarian' || weaponStyle === 'greataxe') return 'row_pierce';
  return 'front_single';
}

/** 무기 스킬 모션별 3×3 전술 범위 패턴 */
export function skillPatternFor(motion: WeaponSkillMotion): SkillTargetPattern {
  switch (motion) {
    case 'whirlwind_slash':
      return 'col_sweep';
    case 'earthshatter_leap':
      return 'cross_aoe';
    case 'shadow_ambush':
      return 'back_snipe';
    case 'fan_volley':
      return 'all_enemies';
    case 'flame_storm':
      return 'cross_aoe';
    case 'frost_wave':
      return 'row_pierce';
    case 'holy_ring':
      return 'ally_heal';
    case 'war_cry':
      return 'ally_row_buff';
  }
}

/**
 * 3×3 진영에서 특정 패턴과 중심 대상 좌표로 실제 영향받는 적 칸(최대 9칸)을 산출한다.
 * BattleSimulator(실제 피격)와 PixiArenaRenderer(붉은 예고 타일)가 100% 동일한 좌표를 사용!
 */
export function expandPatternCells(
  pattern: SkillTargetPattern,
  targetIsAlly: boolean,
  anchor: GridCoord
): GridCoord[] {
  const minC = targetIsAlly ? 0 : ENEMY_DEPLOY_MIN_COL;
  const maxC = targetIsAlly ? ALLY_DEPLOY_MAX_COL : GRID_COLS - 1;
  const clampInSide = (c: number, r: number) => c >= minC && c <= maxC && r >= 0 && r < GRID_ROWS;

  if (pattern === 'row_pierce') {
    const out: GridCoord[] = [];
    for (let c = minC; c <= maxC; c++) out.push({ col: c, row: anchor.row });
    return out;
  }
  if (pattern === 'col_sweep') {
    const out: GridCoord[] = [];
    for (let r = 0; r < GRID_ROWS; r++) out.push({ col: anchor.col, row: r });
    return out;
  }
  if (pattern === 'cross_aoe') {
    const candidates: GridCoord[] = [
      { col: anchor.col, row: anchor.row },
      { col: anchor.col - 1, row: anchor.row },
      { col: anchor.col + 1, row: anchor.row },
      { col: anchor.col, row: anchor.row - 1 },
      { col: anchor.col, row: anchor.row + 1 },
    ];
    return candidates.filter((p) => clampInSide(p.col, p.row));
  }
  if (pattern === 'all_enemies') {
    const out: GridCoord[] = [];
    for (let r = 0; r < GRID_ROWS; r++) {
      for (let c = minC; c <= maxC; c++) out.push({ col: c, row: r });
    }
    return out;
  }
  return [anchor];
}

/** 직업별 아군 3×3 기본 선호 열 (0=후열, 1=중열, 2=전열) */
export function preferredAllyCol(classId: ClassId): number {
  if (classId === 'warrior' || classId === 'barbarian') return 2;
  if (classId === 'rogue' || classId === 'bannerman') return 1;
  return 0;
}

/** 출격 파티 용병을 3×3 아군 진영에 직업 기준으로 깔끔하게 자동 배치 */
export function autoPlacePartyOnGrid(
  party: Pick<Mercenary, 'id' | 'classId'>[],
  _tiles: TacticalTile[],
  existing?: PartyFormationMap,
  reservedKeys?: Set<string>
): PartyFormationMap {
  const result: PartyFormationMap = {};
  const used = new Set<string>(reservedKeys ?? []);

  const isFree = (c: number, r: number): boolean => {
    if (c < 0 || c > ALLY_DEPLOY_MAX_COL || r < 0 || r >= SIDE_ROWS) return false;
    return !used.has(`${c},${r}`);
  };

  // 1) 플레이어가 지정한 유효 3×3 좌표 우선 보존
  for (const m of party) {
    const pos = existing?.[m.id];
    if (pos && isFree(pos.col, pos.row)) {
      result[m.id] = { col: pos.col, row: pos.row };
      used.add(`${pos.col},${pos.row}`);
    }
  }

  // 2) 미지정 용병은 직업 선호 열 + 중앙 행(1 → 0 → 2) 우선 배치
  const rowOrder = [1, 0, 2];
  for (const m of party) {
    if (result[m.id]) continue;
    const prefCol = preferredAllyCol(m.classId);
    const colOrder = prefCol === 2 ? [2, 1, 0] : prefCol === 1 ? [1, 2, 0] : [0, 1, 2];

    let placed = false;
    for (const c of colOrder) {
      for (const r of rowOrder) {
        if (isFree(c, r)) {
          result[m.id] = { col: c, row: r };
          used.add(`${c},${r}`);
          placed = true;
          break;
        }
      }
      if (placed) break;
    }
  }
  return result;
}

/** 테스트/미리보기용 간단한 결정론적 셔플 헬퍼 */
export function seededPick<T>(arr: T[], seed: number): T | undefined {
  if (arr.length === 0) return undefined;
  const rng = createRng(seed >>> 0);
  return arr[Math.floor(rng() * arr.length)];
}
