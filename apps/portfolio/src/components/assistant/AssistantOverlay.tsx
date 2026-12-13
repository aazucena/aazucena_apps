"use client";

import * as React from "react";
import { X } from "@aazucena/icons";
import { Button } from "@aazucena/ui";

export interface AssistantOverlayProps {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export function AssistantOverlaySection({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <p className="micro-label text-muted-foreground">{label}</p>
      {children}
    </div>
  );
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Keeps Tab and Shift+Tab inside `root`: the last control wraps to the first, and back. */
function trapTab(e: React.KeyboardEvent<HTMLElement>, root: HTMLElement) {
  if (e.key !== "Tab") return;
  const items = Array.from(
    root.querySelectorAll<HTMLElement>(FOCUSABLE),
  ).filter(
    (el) =>
      el.tabIndex >= 0 &&
      !el.closest("[inert]") &&
      !el.hidden &&
      el.getClientRects().length > 0,
  );
  const first = items[0];
  const last = items[items.length - 1];
  if (!first || !last) return;
  const active = document.activeElement;
  if (e.shiftKey && (active === first || !root.contains(active))) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && (active === last || !root.contains(active))) {
    e.preventDefault();
    first.focus();
  }
}

export function AssistantOverlay({
  icon,
  title,
  subtitle,
  onClose,
  children,
  footer,
}: AssistantOverlayProps) {
  const closeRef = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => {
    closeRef.current?.focus();
  }, []);
  return (
    <div
      role="dialog"
      aria-label={title}
      onKeyDown={(e) => trapTab(e, e.currentTarget)}
      className="absolute inset-0 z-10 flex flex-col overflow-y-auto bg-panel"
    >
      {/* Header band */}
      <div className="flex items-center gap-4 border-b border-rule px-5 pt-5 pb-4">
        {icon}
        <div className="flex-1">
          <p className="text-base font-semibold">{title}</p>
          <p className="text-xs text-muted-foreground">{subtitle}</p>
        </div>
        <Button
          ref={closeRef}
          variant="ghost"
          size="icon"
          onClick={onClose}
          className="size-8 text-muted-foreground hover:text-foreground"
          aria-label="Close"
        >
          <X size={16} />
        </Button>
      </div>

      {/* Body */}
      <div className="flex-1 space-y-4 px-5 pt-3 pb-5 text-sm">{children}</div>

      {/* Footer */}
      {footer && <div className="border-t border-rule px-5 pb-5">{footer}</div>}
    </div>
  );
}
