'use client';

import * as React from 'react';
import { Plus, Smile } from '@aazucena/icons';
import { cn } from '@aazucena/utils';
import { Popover, PopoverContent, PopoverTrigger } from './popover';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from './tooltip';
import { ReactionChip, reactionChipVariants } from './reaction-chip';

export interface ReactionAddProps extends Omit<
  React.ButtonHTMLAttributes<HTMLButtonElement>,
  'children' | 'disabled'
> {
  /**
   * Looks disabled but stays focusable (`aria-disabled`), so the reason can show
   * in a tooltip on hover and focus; clicks are ignored.
   */
  disabled?: boolean;
  /** The tooltip text while disabled; also the button's accessible description. */
  disabledReason?: string;
  size?: 'sm' | 'md';
}

/** The add button of a `ReactionBar`: `+` and a smile icon. */
const ReactionAdd = React.forwardRef<HTMLButtonElement, ReactionAddProps>(
  ({ className, disabled, disabledReason, size = 'md', onClick, ...props }, ref) => {
    const reasonId = React.useId();
    const [tipOpen, setTipOpen] = React.useState(false);
    const button = (
      <button
        ref={ref}
        type="button"
        aria-label="Add reaction"
        aria-disabled={disabled ? true : undefined}
        aria-describedby={disabled && disabledReason && !tipOpen ? reasonId : undefined}
        onClick={(e) => {
          if (disabled) {
            e.preventDefault();
            return;
          }
          onClick?.(e);
        }}
        className={cn(
          'inline-flex shrink-0 items-center justify-center gap-0.5 rounded-badge border px-2 transition-[background-color,border-color] duration-(--motion-base) outline-none focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-signal focus-visible:outline-solid',
          size === 'sm' ? 'h-6 min-w-6' : 'h-8 min-w-8',
          disabled
            ? 'cursor-not-allowed border-dashed border-rule text-muted-foreground'
            : 'border-rule text-foreground hover:bg-state',
          className,
        )}
        {...props}
      >
        <Plus size={12} aria-hidden="true" />
        <Smile size={16} aria-hidden="true" />
      </button>
    );
    if (!disabled || !disabledReason) return button;
    return (
      <TooltipProvider delayDuration={200}>
        <Tooltip onOpenChange={setTipOpen}>
          <TooltipTrigger asChild>{button}</TooltipTrigger>
          <TooltipContent side="top" arrow>
            {disabledReason}
          </TooltipContent>
        </Tooltip>
        {/* While the tooltip is open, Radix describes the button with it instead */}
        <span id={reasonId} hidden>
          {disabledReason}
        </span>
      </TooltipProvider>
    );
  },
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
  /**
   * Explains what a chip does. When it returns text, the chip opens a tooltip with
   * it on hover and focus; without the prop, or with `undefined`, nothing changes.
   */
  describeChip?: (emoji: string) => string | undefined;
  /**
   * Passed to the picker's popover so a host panel can keep it inside its edges.
   * An end-aligned bar already opens the popover end-aligned.
   */
  popoverProps?: Pick<
    React.ComponentPropsWithoutRef<typeof PopoverContent>,
    'collisionBoundary' | 'collisionPadding' | 'align'
  >;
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
      describeChip,
      popoverProps,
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

    const chip = (emoji: string, selected?: boolean) => {
      const el = <ReactionChip emoji={emoji} selected={selected} size={size} onToggle={onToggle} />;
      const text = describeChip?.(emoji);
      if (!text) return <React.Fragment key={emoji}>{el}</React.Fragment>;
      return (
        <Tooltip key={emoji}>
          <TooltipTrigger asChild>{el}</TooltipTrigger>
          <TooltipContent side="top" arrow>
            {text}
          </TooltipContent>
        </Tooltip>
      );
    };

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
              className={cn(reactionChipVariants({ selected: true, size }), 'cursor-default')}
            >
              <span aria-hidden="true">{r.emoji}</span>
            </span>
          ))}
        </div>
      );
    }

    return (
      <TooltipProvider delayDuration={200}>
        <div ref={ref} role="group" aria-label="Reactions" className={row}>
          {reactions.map((r) => chip(r.emoji, r.selected))}
          {!atCap && quickLeft.map((emoji) => chip(emoji))}
          {!renderPicker ? null : atCap ? (
            <ReactionAdd
              disabled
              size={size}
              disabledReason={`You can add up to ${max}. Remove one to add another.`}
            />
          ) : (
            <Popover open={open} onOpenChange={setOpen}>
              <PopoverTrigger asChild>
                <ReactionAdd size={size} />
              </PopoverTrigger>
              <PopoverContent
                side="top"
                align={align === 'end' ? 'end' : 'center'}
                aria-label="Add a reaction"
                className={cn('w-auto', bubble ? 'p-1' : 'p-2')}
                {...popoverProps}
              >
                {renderPicker({
                  onSelect: (emoji) => {
                    onToggle(emoji);
                    setOpen(false);
                  },
                  close: () => setOpen(false),
                })}
              </PopoverContent>
            </Popover>
          )}
        </div>
      </TooltipProvider>
    );
  },
);
ReactionBar.displayName = 'ReactionBar';

export { ReactionBar, ReactionAdd };
