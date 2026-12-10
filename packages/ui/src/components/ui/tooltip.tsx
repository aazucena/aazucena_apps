'use client';

/** @shadcn standard component */
import * as React from 'react';
import * as TooltipPrimitive from '@radix-ui/react-tooltip';

import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@aazucena/utils';

const TooltipProvider = TooltipPrimitive.Provider;

const Tooltip = TooltipPrimitive.Root;

const TooltipTrigger = TooltipPrimitive.Trigger;

const tooltipContentVariants = cva(
  'z-(--z-tooltip) origin-[--radix-tooltip-content-transform-origin] overflow-hidden rounded-control px-3 py-1.5 text-xs animate-in fade-in-0 zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2',
  {
    variants: {
      variant: {
        default: 'bg-panel-raised text-foreground border border-rule',
        glass: 'glass text-foreground',
        cyber:
          'glass bg-signal-faint border-signal/40 text-foreground dark:bg-panel dark:text-signal',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

const TooltipContent = React.forwardRef<
  React.ElementRef<typeof TooltipPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof TooltipPrimitive.Content> &
    VariantProps<typeof tooltipContentVariants> & {
      /** Draws a pointer toward the trigger, filled like the box. */
      arrow?: boolean;
    }
>(({ className, sideOffset = 4, variant, arrow = false, children, ...props }, ref) => (
  <TooltipPrimitive.Portal>
    <TooltipPrimitive.Content
      ref={ref}
      sideOffset={sideOffset}
      // The pointer sits outside the box, so it must not be clipped
      className={cn(tooltipContentVariants({ variant }), arrow && 'overflow-visible', className)}
      {...props}
    >
      {children}
      {arrow ? (
        <TooltipPrimitive.Arrow asChild>
          {/* Filled like the box; the rule colour is on the two slanted edges only,
              so the box border shows no seam under the pointer. */}
          <svg
            data-slot="tooltip-arrow"
            width="14"
            height="8"
            viewBox="-1 -1 14 8"
            aria-hidden="true"
            className="-mt-[2px]"
          >
            <path d="M0 0 L6 6 L12 0 Z" className="fill-panel-raised" />
            <path d="M0 0 L6 6 L12 0" fill="none" className="stroke-rule" strokeWidth="1" />
          </svg>
        </TooltipPrimitive.Arrow>
      ) : null}
    </TooltipPrimitive.Content>
  </TooltipPrimitive.Portal>
));
TooltipContent.displayName = TooltipPrimitive.Content.displayName;

export { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider };
