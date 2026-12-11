'use client';

import * as React from 'react';
import { cn } from '@aazucena/utils';

export interface ChoicePromptProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'onChange'> {
  /**
   * The question. Leave it out when the line above already asks it; then name the
   * group with `label` or `aria-label`.
   */
  text?: string;
  /** A small label above the question. */
  label?: string;
  /** Two or three choices. */
  choices: Array<{ id: string; label: string }>;
  /** The id of the choice made; the others disable. */
  chosenId?: string;
  onChoose: (id: string) => void;
}

/**
 * A short question with two or three answers. Choices in through props,
 * `onChoose(id)` out; once one is chosen the others disable.
 */
const ChoicePrompt = React.forwardRef<HTMLDivElement, ChoicePromptProps>(
  ({ className, text, label, choices, chosenId, onChoose, ...props }, ref) => (
    <div
      ref={ref}
      role="group"
      aria-label={label ?? text}
      className={cn(
        'flex flex-col gap-2 rounded-control border border-rule bg-panel p-3',
        className,
      )}
      {...props}
    >
      {label ? <span className="micro-label text-muted-foreground">{label}</span> : null}
      {text ? <p className="text-sm text-foreground">{text}</p> : null}
      <div className="flex flex-wrap gap-2">
        {choices.map((c) => {
          const chosen = chosenId === c.id;
          const locked = chosenId !== undefined;
          return (
            <button
              key={c.id}
              type="button"
              aria-pressed={chosen}
              disabled={locked}
              onClick={() => onChoose(c.id)}
              className={cn(
                'inline-flex h-control items-center rounded-control border px-3 text-sm transition-[background-color,border-color] duration-(--motion-base) outline-none focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-signal focus-visible:outline-solid disabled:pointer-events-none',
                chosen
                  ? 'border-signal-line bg-signal-faint text-foreground'
                  : 'border-rule hover:bg-state disabled:text-muted-foreground',
              )}
            >
              {c.label}
            </button>
          );
        })}
      </div>
    </div>
  ),
);
ChoicePrompt.displayName = 'ChoicePrompt';

export { ChoicePrompt };
