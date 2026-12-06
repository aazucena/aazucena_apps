/**
 * ExperienceActions Component
 * Action buttons for experience section (toggle view all, link to full timeline)
 */

import type { JSX } from "react";
import { ArrowRight } from "@aazucena/icons";

export interface ExperienceActionsProps {
  /** Full timeline page URL */
  timelineUrl: string;
}

/**
 * ExperienceActions
 * Link to the full experiences timeline page
 */
export function ExperienceActions({
  timelineUrl,
}: ExperienceActionsProps): JSX.Element {
  return (
    <div className="mt-6 flex items-center justify-center">
      <a
        href={`/${timelineUrl}`}
        className="flex h-control items-center gap-2 rounded-control bg-signal px-4 text-sm font-medium text-signal-foreground transition-colors hover:bg-signal/90 focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-signal"
      >
        View Full Timeline
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </a>
    </div>
  );
}
