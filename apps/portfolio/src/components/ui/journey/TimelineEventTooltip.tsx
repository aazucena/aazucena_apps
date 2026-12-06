/**
 * TimelineEventTooltip
 *
 * Rich hover popup for the journey ChronologyTimeline.
 * Rendered via the `hoverPopup` render prop — package owns positioning,
 * this component owns content.
 *
 * Mirrors the rich popup from the old local InteractiveTimeline:
 * type badge + duration, title, subtitle, skills, experience link /
 * education field+GPA+honors.
 */

import { AwardBadge } from "@aazucena/icons";
import { Badge } from "@aazucena/ui";
import type { TimelineEvent } from "@aazucena/visualizations";

interface TimelineEventTooltipProps {
  event: TimelineEvent | null;
  pos: { x: number; y: number } | null;
}

function formatDate(d: Date | string | undefined): string {
  if (!d) return "";
  return new Date(d).toLocaleDateString("en-US", {
    month: "short",
    year: "numeric",
  });
}

function calcDuration(start: Date | string, end?: Date | string): string {
  const s = new Date(start).getTime();
  const e = end ? new Date(end).getTime() : Date.now();
  const months = Math.round((e - s) / (1000 * 60 * 60 * 24 * 30.44));
  if (months < 12) return `${months}mo`;
  const years = Math.floor(months / 12);
  const rem = months % 12;
  return rem > 0 ? `${years}y ${rem}mo` : `${years}y`;
}

export function TimelineEventTooltip({
  event,
  pos,
}: TimelineEventTooltipProps) {
  if (!event || !pos) return null;

  const type = String((event as any).type || "");
  const company = (event as any).company as string | undefined;
  const institution = (event as any).institution as string | undefined;
  const slug = (event as any).slug as string | undefined;
  const field = (event as any).field as string | undefined;
  const gpa = (event as any).gpa as number | null | undefined;
  const honors = (event as any).honors as string | null | undefined;

  const rawSkills = (event as any).skills as
    (string | { name: string })[] | undefined;
  const skills = rawSkills?.map((s) => (typeof s === "string" ? s : s.name));

  const isExperience = type === "experience";
  const isEducation = type === "education";
  const subtitle = company || institution || event.subtitle || "";

  // Position card above the hovered node, centered horizontally
  const style: React.CSSProperties = {
    position: "absolute",
    left: pos.x,
    top: pos.y - 10,
    transform: "translate(-50%, -100%)",
    zIndex: 20,
    maxWidth: "300px",
    minWidth: "240px",
    pointerEvents: "none",
  };

  return (
    <div
      style={style}
      role="tooltip"
      className="rounded-control border border-rule bg-panel-raised p-3 font-mono text-foreground"
    >
      {/* Type + duration */}
      <div className="mb-2 flex items-start justify-between gap-2">
        <Badge variant={isExperience ? "cyber" : "outline"} size="xs">
          {type}
        </Badge>
        <span className="micro-label text-muted-foreground">
          {formatDate(event.date)}
          {event.endDate ? ` → ${formatDate(event.endDate)}` : " → Present"}
          {" · "}
          {calcDuration(event.date, event.endDate)}
        </span>
      </div>

      <h3 className="mb-1 text-sm leading-tight font-semibold text-foreground">
        {event.name}
      </h3>

      {subtitle && (
        <p className="mb-3 text-xs text-muted-foreground">{subtitle}</p>
      )}

      {skills && skills.length > 0 && (
        <div className="border-t border-rule pt-3">
          <ul className="flex flex-wrap gap-1">
            {skills.slice(0, 5).map((s, idx) => (
              <li key={idx}>
                <Badge variant="secondary" size="xs">
                  {s}
                </Badge>
              </li>
            ))}
            {skills.length > 5 && (
              <li>
                <Badge variant="outline" size="xs">
                  +{skills.length - 5}
                </Badge>
              </li>
            )}
          </ul>
        </div>
      )}

      {isExperience && slug && (
        <p className="mt-3 micro-label text-signal">
          Click node to view details →
        </p>
      )}

      {isEducation && (field || gpa || honors) && (
        <div className="mt-2 space-y-1 border-t border-rule pt-2">
          {field && (
            <p className="text-xs text-muted-foreground">
              <span className="text-foreground">Field:</span> {field}
            </p>
          )}
          {gpa && (
            <p className="text-xs text-muted-foreground">
              <span className="text-foreground">GPA:</span> {gpa.toFixed(2)}
            </p>
          )}
          {honors && (
            <p className="flex items-center gap-1.5 text-xs text-foreground">
              <AwardBadge
                aria-hidden
                size={14}
                className="shrink-0 text-signal"
              />
              {honors}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
