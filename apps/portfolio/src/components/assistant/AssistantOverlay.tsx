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
