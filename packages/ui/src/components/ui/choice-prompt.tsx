'use client';

import * as React from 'react';
import { cva } from 'class-variance-authority';
import { cn } from '@aazucena/utils';

const choicePromptVariants = cva('flex flex-col', {
  variants: {
    variant: {
      default: 'gap-2 rounded-control border border-rule bg-panel p-3',
      /** No box: it sits inside a chat bubble. */
      bubble: 'gap-1.5',
    },
  },
  defaultVariants: { variant: 'default' },
});

const choiceVariants = cva(
  'inline-flex items-center transition-[background-color,border-color] duration-(--motion-base) outline-none focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-signal focus-visible:outline-solid disabled:pointer-events-none',
  {
    variants: {
      variant: {
        default: 'h-control rounded-control border px-3 text-sm',
        bubble: 'h-8 gap-1 rounded-control border px-3 text-[13px]',
      },
      chosen: {
        true: 'border-signal-line bg-signal-faint',
        false: 'border-rule hover:bg-state disabled:text-muted-foreground',
      },
    },
    compoundVariants: [
      { variant: 'default', chosen: true, className: 'text-foreground' },
      { variant: 'bubble', chosen: true, className: 'text-signal' },
    ],
    defaultVariants: { variant: 'default', chosen: false },
  },
);

export interface ChoicePromptProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'onChange'> {
  /**
   * The question. Leave it out when the line above already asks it; then name the
   * group with `label` or `aria-label`.
   */
  text?: string;
  /** A small label above the question. In `bubble` it defaults to `YOU CHOOSE`, then `YOU CHOSE`. */
  label?: string;
  /** `bubble` is the compact, boxless style for a chat bubble. */
  variant?: 'default' | 'bubble';
  /** Two or three choices. */
  choices: Array<{ id: string; label: string }>;
  /** The id of the choice made; the others disable. */
  chosenId?: string;
  /** Makes every choice inert without choosing one, for example while a reply streams. */
  disabled?: boolean;
  onChoose: (id: string) => void;
}

/**
 * A short question with two or three answers. Choices in through props,
 * `onChoose(id)` out; once one is chosen the others disable.
 */
const ChoicePrompt = React.forwardRef<HTMLDivElement, ChoicePromptProps>(
  (
    {
      className,
      text,
      label,
      variant = 'default',
      choices,
      chosenId,
      disabled = false,
      onChoose,
      ...props
    },
    ref,
  ) => {
    const bubble = variant === 'bubble';
    const shown =
      label ?? (bubble ? (chosenId !== undefined ? 'YOU CHOSE' : 'YOU CHOOSE') : undefined);
    return (
      <div
        ref={ref}
        role="group"
        aria-label={shown ?? text}
        className={cn(choicePromptVariants({ variant }), className)}
        {...props}
      >
        {shown ? <span className="micro-label text-muted-foreground">{shown}</span> : null}
        {text ? <p className="text-sm text-foreground">{text}</p> : null}
        <div className={cn('flex flex-wrap', bubble ? 'gap-1.5' : 'gap-2')}>
          {choices.map((c) => {
            const chosen = chosenId === c.id;
            return (
              <button
                key={c.id}
                type="button"
                aria-pressed={chosen}
                disabled={disabled || chosenId !== undefined}
                onClick={() => onChoose(c.id)}
                className={cn(choiceVariants({ variant, chosen }))}
              >
                {bubble && chosen ? (
                  <span aria-hidden="true" className="font-mono text-xs">
                    ✓
                  </span>
                ) : null}
                {c.label}
              </button>
            );
          })}
        </div>
      </div>
    );
  },
);
ChoicePrompt.displayName = 'ChoicePrompt';

export { ChoicePrompt, choicePromptVariants };
