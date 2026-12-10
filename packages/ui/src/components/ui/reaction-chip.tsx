'use client';

import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@aazucena/utils';

const reactionChipVariants = cva(
  'inline-flex shrink-0 items-center justify-center rounded-badge border leading-none transition-[background-color,border-color] duration-(--motion-base) outline-none focus-visible:outline-1 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-signal disabled:pointer-events-none disabled:border-dashed disabled:text-muted-foreground',
  {
    variants: {
      selected: {
        false: 'border-rule bg-transparent hover:bg-state',
        true: 'border-signal-line bg-signal-faint',
      },
      size: {
        sm: 'h-6 min-w-6 px-1.5 text-sm',
        md: 'h-8 min-w-8 px-2 text-base',
      },
    },
    defaultVariants: { selected: false, size: 'md' },
  },
);

export interface ReactionChipProps
  extends
    Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'onToggle' | 'children'>,
    Omit<VariantProps<typeof reactionChipVariants>, 'selected'> {
  /** The emoji the chip shows. */
  emoji: string;
  /** Whether the visitor has this reaction. */
  selected?: boolean;
  /** Called with the emoji on click, Enter or Space. */
  onToggle?: (emoji: string) => void;
}

/**
 * A toggle button for one emoji reaction. Unselected is an outline with no fill;
 * selected has the signal tint. It never shows a count.
 */
const ReactionChip = React.forwardRef<HTMLButtonElement, ReactionChipProps>(
  ({ className, emoji, selected = false, size, onToggle, onClick, disabled, ...props }, ref) => (
    <button
      ref={ref}
      type="button"
      aria-pressed={selected}
      aria-label={`${emoji} reaction`}
      disabled={disabled}
      className={cn(reactionChipVariants({ selected, size }), className)}
      onClick={(e) => {
        onClick?.(e);
        if (!e.defaultPrevented) onToggle?.(emoji);
      }}
      {...props}
    >
      <span aria-hidden="true">{emoji}</span>
    </button>
  ),
);
ReactionChip.displayName = 'ReactionChip';

export { ReactionChip, reactionChipVariants };
