import { PATTERN_META } from '../rules/tacticalGrid';
import type { SkillTargetPattern } from '../types/battle';

interface PatternMiniGridProps {
  pattern: SkillTargetPattern;
  size?: 'xs' | 'sm' | 'md';
  showLabel?: boolean;
  /** 'enemy'(기본: 좌측이 적 전열 col0, 우측이 적 후열 col2) 또는 'ally'(아군 진영 대상) */
  perspective?: 'enemy' | 'ally';
  className?: string;
}

/**
 * 3×3 테트리스형 스킬/공격 범위 미니 도식.
 * col 0 = 상대 전열(앞줄), col 1 = 중열, col 2 = 후열 기준 9칸을 시각적으로 표시한다.
 */
function litCellSet(pattern: SkillTargetPattern): Set<string> {
  switch (pattern) {
    case 'front_single':
      return new Set(['0,1']);
    case 'back_snipe':
      return new Set(['2,1']);
    case 'row_pierce':
      return new Set(['0,1', '1,1', '2,1']);
    case 'col_sweep':
      return new Set(['0,0', '0,1', '0,2']);
    case 'cross_aoe':
      return new Set(['1,1', '0,1', '2,1', '1,0', '1,2']);
    case 'all_enemies':
      return new Set(['0,0', '1,0', '2,0', '0,1', '1,1', '2,1', '0,2', '1,2', '2,2']);
    case 'ally_heal':
      return new Set(['1,1', '0,1', '2,1', '1,0', '1,2']);
    case 'ally_row_buff':
      return new Set(['0,1', '1,1', '2,1']);
  }
}

function activeColorClass(pattern: SkillTargetPattern): string {
  switch (pattern) {
    case 'front_single':
      return 'bg-amber-500 border-amber-900';
    case 'back_snipe':
      return 'bg-violet-500 border-violet-950';
    case 'row_pierce':
      return 'bg-sky-500 border-sky-950';
    case 'col_sweep':
      return 'bg-orange-500 border-orange-950';
    case 'cross_aoe':
      return 'bg-rose-500 border-rose-950';
    case 'all_enemies':
      return 'bg-fuchsia-500 border-fuchsia-950';
    case 'ally_heal':
      return 'bg-emerald-500 border-emerald-950';
    case 'ally_row_buff':
      return 'bg-lime-500 border-lime-900';
  }
}

const CELL_SIZE: Record<'xs' | 'sm' | 'md', string> = {
  xs: 'h-2 w-2 rounded-[2px] border',
  sm: 'h-2.5 w-2.5 rounded-[2px] border',
  md: 'h-3.5 w-3.5 rounded-[3px] border-[1.5px]',
};

export function PatternMiniGrid({
  pattern,
  size = 'sm',
  showLabel = false,
  perspective = 'enemy',
  className = '',
}: PatternMiniGridProps) {
  const lit = litCellSet(pattern);
  const meta = PATTERN_META[pattern];
  const litCls = activeColorClass(pattern);
  const isAllyPattern = pattern === 'ally_heal' || pattern === 'ally_row_buff' || perspective === 'ally';

  return (
    <span
      className={`inline-flex items-center gap-1.5 ${className}`}
      title={`${meta.label}: ${meta.desc}`}
    >
      <span
        className={`inline-grid grid-cols-3 gap-[2px] rounded border p-[2px] ${
          isAllyPattern
            ? 'border-emerald-800/60 bg-emerald-50/90'
            : 'border-[#7c5a32]/70 bg-[#f6e8c8]'
        }`}
        aria-label={`${meta.label} 3×3 범위`}
      >
        {[0, 1, 2].map((row) =>
          [0, 1, 2].map((col) => {
            const on = lit.has(`${col},${row}`);
            return (
              <span
                key={`${col}_${row}`}
                className={`${CELL_SIZE[size]} ${
                  on
                    ? `${litCls} shadow-[inset_0_1px_0_rgba(255,255,255,0.45)]`
                    : 'border-[#bfa170]/60 bg-[#e6d3ad]/70'
                }`}
              />
            );
          })
        )}
      </span>
      {showLabel && (
        <span className="text-[11px] font-black leading-tight text-[#2b1a0c]">
          {meta.icon} {meta.label}
        </span>
      )}
    </span>
  );
}
