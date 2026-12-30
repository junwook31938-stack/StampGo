export interface SpatialEntity {
  id: string;
  x: number;
  y: number;
}

/**
 * O(N²) 근접 탐색을 방지하기 위한 균일 공간 분할 격자 (Spatial Hash Grid).
 * 200~500마리 대규모 전투에서도 GC 부담을 줄이기 위해 정수 셀 키를 사용한다.
 */
export class SpatialHashGrid<T extends SpatialEntity> {
  private readonly cellSize: number;
  private readonly invCellSize: number;
  private readonly buckets: Map<number, T[]> = new Map();

  constructor(cellSize = 72) {
    this.cellSize = cellSize;
    this.invCellSize = 1 / cellSize;
  }

  private getKey(cx: number, cy: number): number {
    return (cx + 1024) * 8192 + (cy + 1024);
  }

  public clear(): void {
    this.buckets.clear();
  }

  public insert(entity: T): void {
    const cx = Math.floor(entity.x * this.invCellSize);
    const cy = Math.floor(entity.y * this.invCellSize);
    const key = this.getKey(cx, cy);
    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = [];
      this.buckets.set(key, bucket);
    }
    bucket.push(entity);
  }

  public queryRadius(x: number, y: number, radius: number, out: T[] = []): T[] {
    out.length = 0;
    const minCx = Math.floor((x - radius) * this.invCellSize);
    const maxCx = Math.floor((x + radius) * this.invCellSize);
    const minCy = Math.floor((y - radius) * this.invCellSize);
    const maxCy = Math.floor((y + radius) * this.invCellSize);
    const rSq = radius * radius;

    for (let cy = minCy; cy <= maxCy; cy++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const bucket = this.buckets.get(this.getKey(cx, cy));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const item = bucket[i];
          const dx = item.x - x;
          const dy = item.y - y;
          if (dx * dx + dy * dy <= rSq) {
            out.push(item);
          }
        }
      }
    }
    return out;
  }

  public findNearest(
    x: number,
    y: number,
    maxRadius: number,
    predicate: (item: T) => boolean
  ): T | null {
    const maxCellRadius = Math.ceil(maxRadius * this.invCellSize);
    const originCx = Math.floor(x * this.invCellSize);
    const originCy = Math.floor(y * this.invCellSize);

    let best: T | null = null;
    let bestDistSq = maxRadius * maxRadius;

    // 중심 셀부터 점진적 링 탐색으로 가까운 대상을 빠르게 찾는다.
    for (let ring = 0; ring <= maxCellRadius; ring++) {
      if (best && ring * this.cellSize > Math.sqrt(bestDistSq) + this.cellSize) {
        break;
      }

      for (let dy = -ring; dy <= ring; dy++) {
        for (let dx = -ring; dx <= ring; dx++) {
          if (ring > 0 && Math.abs(dx) !== ring && Math.abs(dy) !== ring) continue;
          const bucket = this.buckets.get(this.getKey(originCx + dx, originCy + dy));
          if (!bucket) continue;

          for (let i = 0; i < bucket.length; i++) {
            const item = bucket[i];
            if (!predicate(item)) continue;
            const ddx = item.x - x;
            const ddy = item.y - y;
            const distSq = ddx * ddx + ddy * ddy;
            if (distSq < bestDistSq) {
              bestDistSq = distSq;
              best = item;
            }
          }
        }
      }
    }

    return best;
  }
}
