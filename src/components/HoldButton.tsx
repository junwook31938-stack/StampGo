import { useEffect, useRef, useState, type ReactNode } from 'react';

const HOLD_MS = 650;

/** 실수로 누르지 않도록 잠시 꾹 눌러야 실행되는 버튼. 누르는 동안 막대가 차오른다 */
export function HoldButton({
  onHold,
  className,
  title,
  children,
}: {
  onHold: () => void;
  className: string;
  title: string;
  children: ReactNode;
}) {
  const [holding, setHolding] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  const cancel = () => {
    window.clearTimeout(timer.current);
    timer.current = undefined;
    setHolding(false);
  };
  const start = () => {
    if (timer.current !== undefined) return;
    setHolding(true);
    timer.current = window.setTimeout(() => {
      cancel();
      onHold();
    }, HOLD_MS);
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);

  return (
    <button
      type="button"
      title={title}
      onPointerDown={(e) => e.button === 0 && start()}
      onPointerUp={cancel}
      onPointerLeave={cancel}
      onPointerCancel={cancel}
      onKeyDown={(e) => {
        if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) start();
      }}
      onKeyUp={cancel}
      onBlur={cancel}
      onContextMenu={(e) => e.preventDefault()}
      className={`relative touch-none select-none overflow-hidden ${className}`}
    >
      <span
        aria-hidden
        className="absolute inset-y-0 left-0 bg-amber-300/70"
        style={{ width: holding ? '100%' : '0%', transition: holding ? `width ${HOLD_MS}ms linear` : 'none' }}
      />
      <span className="relative flex items-center gap-1.5">{children}</span>
    </button>
  );
}
