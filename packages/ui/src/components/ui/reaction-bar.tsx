'use client';

import * as React from 'react';
import { Plus, Smile } from '@aazucena/icons';
import { cn } from '@aazucena/utils';
import { Popover, PopoverContent, PopoverTrigger } from './popover';
import { ReactionChip } from './reaction-chip';

export interface ReactionAddProps extends Omit<
  React.ButtonHTMLAttributes<HTMLButtonElement>,
  'children'
> {
  /** Shown next to the button while it is disabled. */
  disabledReason?: string;
  size?: 'sm' | 'md';
}

/** The add button of a `ReactionBar`: `+` and a smile icon. */
const ReactionAdd = React.forwardRef<HTMLButtonElement, ReactionAddProps>(
  ({ className, disabled, disabledReason, size = 'md', ...props }, ref) => (
    <span className="inline-flex items-center gap-2">
      <button
        ref={ref}
        type="button"
        aria-label="Add reaction"
        disabled={disabled}
        className={cn(
          'inline-flex shrink-0 items-center justify-center gap-0.5 rounded-badge border px-2 transition-[background-color,border-color] duration-(--motion-base) outline-none focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-signal focus-visible:outline-solid disabled:pointer-events-none',
          size === 'sm' ? 'h-6 min-w-6' : 'h-8 min-w-8',
          disabled
            ? 'border-dashed border-rule text-muted-foreground'
            : 'border-rule text-foreground hover:bg-state',
          className,
        )}
        {...props}
      >
        <Plus size={12} aria-hidden="true" />
        <Smile size={16} aria-hidden="true" />
      </button>
      {disabled && disabledReason ? (
        <span className="micro-label text-muted-foreground">{disabledReason}</span>
      ) : null}
    </span>
  ),
);
ReactionAdd.displayName = 'ReactionAdd';

export interface ReactionBarProps {
  variant?: 'default' | 'bubble';
  /** The visitor's reactions, one per emoji. */
  reactions: Array<{ emoji: string; selected: boolean }>;
  /** The quick set shown while there is room. */
  quick: string[];
  /** The most reactions one message takes. */
  max?: number;
  readOnly?: boolean;
  align?: 'start' | 'end';
  onToggle: (emoji: string) => void;
  /** Renders the full picker inside the add button's popover. */
  renderPicker?: (props: {
    onSelect: (emoji: string) => void;
    close: () => void;
  }) => React.ReactNode;
  className?: string;
}

/**
 * A row of reaction chips with a quick set and an add button. Data in through
 * props, `onToggle` out; it does no fetching and keeps no state but the popover.
 */
const ReactionBar = React.forwardRef<HTMLDivElement, ReactionBarProps>(
  (
    {
      variant = 'default',
      reactions,
      quick,
      max = 5,
      readOnly = false,
      align = 'start',
      onToggle,
      renderPicker,
      className,
    },
    ref,
  ) => {
    const [open, setOpen] = React.useState(false);
    const bubble = variant === 'bubble';
    const size = bubble ? 'sm' : 'md';
    const atCap = reactions.length >= max;
    const chosen = new Set(reactions.map((r) => r.emoji));
    const quickLeft = quick.filter((e) => !chosen.has(e));

    const row = cn(
      'flex w-fit max-w-full flex-wrap items-center gap-1.5',
      align === 'end' && 'ml-auto justify-end',
      !bubble && 'rounded-control border border-rule bg-panel p-1.5',
      className,
    );

    if (readOnly) {
      return (
        <div ref={ref} role="group" aria-label="Reactions" className={row}>
          {reactions.map((r) => (
            <span
              key={r.emoji}
              role="img"
              aria-label={`${r.emoji} reaction`}
              className={cn(
                'inline-flex items-center justify-center rounded-badge border border-signal-line bg-signal-faint leading-none',
                size === 'sm' ? 'h-6 min-w-6 px-1.5 text-sm' : 'h-8 min-w-8 px-2 text-base',
              )}
            >
              <span aria-hidden="true">{r.emoji}</span>
            </span>
          ))}
        </div>
      );
    }

    return (
      <div ref={ref} role="group" aria-label="Reactions" className={row}>
        {reactions.map((r) => (
          <ReactionChip
            key={r.emoji}
            emoji={r.emoji}
            selected={r.selected}
            size={size}
            onToggle={onToggle}
          />
        ))}
        {!atCap &&
          quickLeft.map((emoji) => (
            <ReactionChip key={emoji} emoji={emoji} size={size} onToggle={onToggle} />
          ))}
        {atCap ? (
          <ReactionAdd
            disabled
            size={size}
            disabledReason={`${reactions.length} OF ${max} // REMOVE ONE TO ADD`}
          />
        ) : (
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
              <ReactionAdd size={size} />
            </PopoverTrigger>
            <PopoverContent side="top" className="w-auto p-2">
              {renderPicker ? (
                renderPicker({
                  onSelect: (emoji) => {
                    onToggle(emoji);
                    setOpen(false);
                  },
                  close: () => setOpen(false),
                })
              ) : (
                <span className="micro-label text-muted-foreground">NO PICKER</span>
              )}
            </PopoverContent>
          </Popover>
        )}
      </div>
    );
  },
);
ReactionBar.displayName = 'ReactionBar';

export { ReactionBar, ReactionAdd };
