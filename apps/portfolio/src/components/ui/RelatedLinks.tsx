/**
 * RelatedLinks.tsx
 * Displays a list of related links (WebLink objects) with icons, in a ui Panel.
 */

import { ExternalLink, getIconComponent } from "@aazucena/icons";
import type { WebLink } from "@aazucena/types";
import { Panel, PanelHeader, PanelBody } from "@aazucena/ui";
import type { JSX } from "react";

interface RelatedLinksProps {
  links?: WebLink[];
  /** Panel label in the copy voice. */
  title?: string;
  className?: string;
}

export function RelatedLinks({
  links,
  title = "RELATED // LINKS",
  className,
}: RelatedLinksProps): JSX.Element | null {
  if (!links || links.length === 0) {
    return null;
  }

  return (
    <Panel className={className}>
      <PanelHeader label={title} />
      <PanelBody>
        <ul className="flex flex-col gap-1">
          {links.map((link, index) => {
            // Determine icon: Use CMS icon if provided, otherwise fallback to ExternalLink
            const Icon = (
              link.icon ? getIconComponent(link.icon) : ExternalLink
            ) as React.ElementType | string;

            return (
              <li key={index}>
                <a
                  href={link.url}
                  target={link.openInNewTab ? "_blank" : undefined}
                  rel={link.openInNewTab ? "noopener noreferrer" : undefined}
                  className="group flex items-start gap-3 rounded-control p-2 transition-colors hover:bg-background focus-visible:outline-1 focus-visible:outline-signal"
                >
                  <span className="mt-0.5 hover-grow text-signal">
                    {typeof Icon === "string" ? (
                      <span dangerouslySetInnerHTML={{ __html: Icon }} />
                    ) : (
                      <Icon size={16} aria-hidden="true" />
                    )}
                  </span>
                  <div>
                    <div className="text-sm font-medium text-foreground group-hover:text-signal group-hover:underline group-focus-visible:text-signal motion-safe:transition-[color]">
                      {link.text}
                    </div>
                    {link.description && (
                      <div className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                        {link.description}
                      </div>
                    )}
                  </div>
                </a>
              </li>
            );
          })}
        </ul>
      </PanelBody>
    </Panel>
  );
}
