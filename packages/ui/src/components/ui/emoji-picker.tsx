'use client';

import * as React from 'react';
import { EmojiPicker as Frimousse } from 'frimousse';
import { cn } from '@aazucena/utils';

export interface EmojiPickerProps {
  /** `bubble` is the compact size for the chat panel: fits 320 px wide, 280 px tall at most. */
  variant?: 'default' | 'bubble';
  /** Show the skin tone button beside the search field. */
  skinTones?: boolean;
  /**
   * Where Frimousse loads emoji data from (`<url>/en/data.json`, `<url>/en/messages.json`).
   * Leave unset to use its CDN; stories and tests point it at a local fixture.
   */
  emojibaseUrl?: string;
  /** Called with the picked emoji, as a string. */
  onSelect: (emoji: string) => void;
  className?: string;
}

/** Frimousse counts rows and columns from 0; ARIA counts from 1, and axe rejects 0. */
function ariaIndexFromOne(value: unknown) {
  return typeof value === 'number' || typeof value === 'string' ? Number(value) + 1 : undefined;
}

const rootSize = {
  default: 'h-[352px] w-[344px]',
  bubble: 'h-[272px] w-[304px]',
} as const;

const cellSize = {
  default: 'size-9 text-xl',
  bubble: 'size-8 text-lg',
} as const;

/**
 * A searchable emoji picker with category headings, wrapping Frimousse. Emojis the
 * device cannot draw are hidden by Frimousse. Search is focused on open; arrow keys
 * move through the grid and Enter picks.
 */
const EmojiPicker = React.forwardRef<HTMLDivElement, EmojiPickerProps>(
  ({ variant = 'default', skinTones = false, emojibaseUrl, onSelect, className }, ref) => {
    const cell = cellSize[variant];
    const searchRef = React.useRef<HTMLInputElement>(null);
    // Focus search on open, as a picker is a search-first control
    React.useEffect(() => {
      searchRef.current?.focus();
    }, []);
    const components = React.useMemo(
      () => ({
        CategoryHeader: ({
          category,
          className: headerClass,
          ...props
        }: {
          category: { label: string };
          className?: string;
        } & React.ComponentProps<'div'>) => (
          <div
            className={cn(
              variant === 'bubble' ? 'bg-popover' : 'bg-panel',
              'px-2 pt-2 pb-1 micro-label text-muted-foreground',
              headerClass,
            )}
            {...props}
          >
            {category.label}
          </div>
        ),
        Row: ({ className: rowClass, ...props }: React.ComponentProps<'div'>) => (
          <div
            className={cn('scroll-my-1 px-1', rowClass)}
            {...props}
            aria-rowindex={ariaIndexFromOne(props['aria-rowindex'])}
          />
        ),
        Emoji: ({
          emoji,
          className: emojiClass,
          ...props
        }: { emoji: { emoji: string } } & React.ComponentProps<'button'>) => (
          // Frimousse gives each cell role=gridcell, which supports aria-colindex
          // eslint-disable-next-line jsx-a11y/role-supports-aria-props
          <button
            type="button"
            className={cn(
              'flex items-center justify-center rounded-control data-[active]:bg-state',
              cell,
              emojiClass,
            )}
            {...props}
            aria-colindex={ariaIndexFromOne(props['aria-colindex'])}
          >
            {emoji.emoji}
          </button>
        ),
      }),
      [cell, variant],
    );

    return (
      <Frimousse.Root
        ref={ref}
        columns={variant === 'bubble' ? 8 : 9}
        emojibaseUrl={emojibaseUrl}
        onEmojiSelect={({ emoji }) => onSelect(emoji)}
        className={cn(
          'isolate flex flex-col text-foreground',
          // `bubble` sits inside a popover that draws the frame; `default` draws its own
          variant === 'default' && 'rounded-control border border-rule bg-panel',
          rootSize[variant],
          className,
        )}
      >
        <div className="flex items-center gap-1 p-2">
          <Frimousse.Search
            ref={searchRef}
            aria-label="Search emoji"
            placeholder="Search"
            className="h-control min-w-0 flex-1 rounded-control border border-rule bg-transparent px-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-1 focus-visible:outline-offset-1 focus-visible:outline-signal focus-visible:outline-solid"
          />
          {skinTones && (
            <Frimousse.SkinToneSelector
              aria-label="Skin tone"
              className="flex size-control shrink-0 items-center justify-center rounded-control border border-rule hover:bg-state focus-visible:outline-1 focus-visible:outline-offset-1 focus-visible:outline-signal focus-visible:outline-solid"
            />
          )}
        </div>
        <Frimousse.Viewport className="relative flex-1">
          <Frimousse.Loading className="absolute inset-0 flex items-center justify-center text-sm text-muted-foreground">
            Loading
          </Frimousse.Loading>
          <Frimousse.Empty className="absolute inset-0 flex items-center justify-center text-sm text-muted-foreground">
            No emoji found
          </Frimousse.Empty>
          <Frimousse.List className="pb-1 select-none" components={components} />
        </Frimousse.Viewport>
      </Frimousse.Root>
    );
  },
);
EmojiPicker.displayName = 'EmojiPicker';

export { EmojiPicker };
