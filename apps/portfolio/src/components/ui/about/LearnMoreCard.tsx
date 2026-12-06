/**
 * LearnMoreCard Component
 * Interactive card linking to detailed content pages
 * Used in AboutSection for "Learn More" CTAs
 */

import type { JSX } from "react";
import { IconRenderer } from "@aazucena/ui";
import { ArrowRight } from "@aazucena/icons";
import { cn } from "@aazucena/utils";
import type { IconComponent } from "@aazucena/types";
import { cmsTone } from "~/lib/utils/cms-tone";

export type LearnMoreCardVariant =
  "cyan-blue" | "emerald-teal" | "purple-pink" | "orange-red" | "indigo-purple";

export interface LearnMoreCardProps {
  /** Link destination */
  href?: string;
  /** Card title */
  title: string;
  /** CMS colour name; mapped to a signal or series tone, neutral signal when unknown. */
  variant?: LearnMoreCardVariant;
  /** Card description */
  children?: React.ReactNode;
  /** Icon for the card header */
  icon: IconComponent;
  /** Button text */
  buttonText: string;
  /** Button icon */
  buttonIcon?: IconComponent;
  /** Additional card classes */
  className?: string;
  /** Additional icon container classes */
  iconClassName?: string;
  /** Additional button classes */
  buttonClassName?: string;
}

/**
 * LearnMoreCard
 *
 * Interactive card with:
 * - Flat panel surface with a rule border
 * - Icon in a state tile, in its CMS tone
 * - Title, description, and CTA button
 * - Hover state tone
 *
 * @example
 * ```tsx
 * <LearnMoreCard
 *   href="/journey"
 *   title="My Journey"
 *   icon={MapIcon}
 *   buttonText="Explore Timeline"
 *   buttonIcon={ArrowRightIcon}
 * >
 *   Discover my professional path and key milestones
 * </LearnMoreCard>
 * ```
 */
export function LearnMoreCard({
  className,
  iconClassName,
  buttonClassName,
  href,
  title,
  children,
  icon,
  buttonText,
  buttonIcon,
  variant,
}: LearnMoreCardProps): JSX.Element {
  return (
    <div className="linked-card hover-grow [--grow:1.02]">
      <a
        href={href}
        className={cn(
          "group block h-full press rounded-card border border-rule bg-panel p-3 text-left transition-colors duration-(--motion-base) hover:border-rule-strong focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-signal md:p-4",
          className,
        )}
      >
        {/* Left-aligned whatever the section sets (the About grid centres its stats).
            Icon in a tile, as on main and in the sidebar stat rows. */}
        {/* Header row: icon + title, arrow inline on mobile */}
        <div className="flex items-center justify-between gap-3 md:mb-2 md:justify-start">
          <div className="flex items-center gap-3">
            <div
              className={cn(
                "flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-control bg-state text-signal md:h-8 md:w-8",
                iconClassName,
              )}
              style={{ color: cmsTone(variant) ?? undefined }}
            >
              <IconRenderer icon={icon} className="h-3.5 w-3.5 md:h-5 md:w-5" />
            </div>
            <h4 className="text-sm font-semibold text-foreground md:text-base">
              {title}
            </h4>
          </div>
          <ArrowRight className="h-3 w-3 flex-shrink-0 hover-nudge text-signal [--nudge-x:4px] md:hidden" />
        </div>

        {/* Description: desktop only */}
        {children && (
          <p className="mb-2 hidden text-sm text-muted-foreground md:block">
            {children}
          </p>
        )}

        {/* Button row: desktop only */}
        <div
          className={cn(
            "hidden items-center gap-2 text-xs font-medium text-signal md:flex",
            buttonClassName,
          )}
        >
          <span>{buttonText}</span>
          {buttonIcon ? (
            <IconRenderer
              icon={buttonIcon}
              className="h-3 w-3 hover-nudge [--nudge-x:4px]"
            />
          ) : (
            <ArrowRight className="h-3 w-3 hover-nudge [--nudge-x:4px]" />
          )}
        </div>
      </a>
    </div>
  );
}
