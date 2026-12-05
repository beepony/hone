interface ShortcutKeycapsProps {
  keys: string[];
  size?: 'sm' | 'md';
  variant?: 'pill' | 'recorder';
}

function ModifierGlyph({ symbol, size }: { symbol: string; size: number }) {
  const commonProps = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2.2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
    className: 'block shrink-0',
  };

  if (symbol === '⌘') {
    return (
      <svg {...commonProps}>
        <path d="M15 6v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3V6a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3" />
      </svg>
    );
  }

  if (symbol === '⇧') {
    return (
      <svg {...commonProps}>
        <path d="M12 3.5L4.5 12h4.25v8.5h6.5V12h4.25L12 3.5Z" />
      </svg>
    );
  }

  if (symbol === '⌥') {
    return (
      <svg {...commonProps}>
        <path d="M3.5 6.5h5l6.5 11h5.5" />
        <path d="M14.5 6.5h6" />
      </svg>
    );
  }

  if (symbol === '⌃') {
    return (
      <svg {...commonProps}>
        <path d="M5.5 15.5L12 8.5l6.5 7" />
      </svg>
    );
  }

  return null;
}

const MODIFIER_SYMBOLS = new Set(['⌘', '⇧', '⌥', '⌃']);

export function ShortcutKeycaps({
  keys,
  size = 'sm',
  variant = 'pill',
}: ShortcutKeycapsProps) {
  const iconSize = size === 'sm' ? 10.5 : 11.5;
  const boxSizeClass =
    size === 'sm'
      ? 'h-[20px] min-w-[20px] rounded-[5.5px] text-[11px]'
      : 'h-[22px] min-w-[22px] rounded-[6px] text-[11.5px]';
  const surfaceClass =
    variant === 'pill'
      ? 'bg-[#F4F4F5] text-[#18181B] border border-black/[0.12] border-b-[1.5px] border-b-black/[0.2] shadow-[inset_0_1px_0_rgba(255,255,255,0.9)] dark:bg-[#27272A] dark:text-[#F4F4F5] dark:border-white/[0.12] dark:border-b-black/50 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
      : 'bg-white text-[#18181B] border border-black/[0.12] border-b-[1.5px] border-b-black/[0.18] shadow-[0_1px_1px_rgba(0,0,0,0.04)] dark:bg-[#27272A] dark:text-[#F4F4F5] dark:border-white/[0.14] dark:border-b-black/50 dark:shadow-none';

  return (
    <span className="inline-flex items-center gap-[3px]">
      {keys.map((keyLabel, index) => {
        const isModifierSymbol = MODIFIER_SYMBOLS.has(keyLabel);
        const isWide = !isModifierSymbol && keyLabel.length > 1;
        return (
          <kbd
            key={`${keyLabel}-${index}`}
            aria-label={keyLabel}
            className={`inline-flex shrink-0 select-none items-center justify-center font-sans font-semibold leading-none tracking-[-0.01em] ${boxSizeClass} ${surfaceClass} ${
              isWide ? 'px-1.5' : 'px-0'
            }`}
          >
            {isModifierSymbol ? (
              <ModifierGlyph symbol={keyLabel} size={iconSize} />
            ) : (
              <span className="block leading-none">{keyLabel}</span>
            )}
          </kbd>
        );
      })}
    </span>
  );
}
