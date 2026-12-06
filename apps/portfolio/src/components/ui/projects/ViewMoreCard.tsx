/**
 * ViewMoreCard Component
 * "View All Projects" CTA card for ProjectsSection carousel
 * Displayed on the last page of projects
 */

import type { JSX } from "react";

export interface ViewMoreCardProps {
  /** Link destination */
  href: string;
  /** Main heading text */
  title: string;
  /** Subtitle/description text */
  subtitle: string;
  /** Click handler that respects drag state */
  onClick: (_e: React.MouseEvent<HTMLAnchorElement>) => void;
}

/**
 * ViewMoreCard
 *
 * Flat panel card that links to the full projects list page.
 * Designed to fill a project card slot on the last carousel page.
 *
 * @example
 * ```tsx
 * <ViewMoreCard
 *   href="/projects"
 *   title="View All Projects"
 *   subtitle="Explore my complete portfolio"
 *   onClick={handleLinkClick}
 * />
 * ```
 */
export function ViewMoreCard({
  href,
  title,
  subtitle,
  onClick,
}: ViewMoreCardProps): JSX.Element {
  return (
    <a
      href={href}
      className="flex w-[min(85vw,320px)] cursor-pointer items-center justify-center rounded-card border border-rule bg-panel p-6 text-left no-underline transition-colors hover:border-signal hover:bg-state focus-visible:outline-1 focus-visible:outline-signal md:w-[420px]"
      onClick={onClick}
    >
      <div className="text-center">
        <h3 className="mb-2 text-3xl font-semibold text-foreground">{title}</h3>
        <p className="text-muted-foreground">{subtitle}</p>
      </div>
    </a>
  );
}
