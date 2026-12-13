/**
 * Popover Component
 * Compact UI element positioned near trigger buttons
 * Designed for toolbar panels (Settings, Info, Social)
 */

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type JSX,
  type ReactNode,
} from "react";

// Layout effect in the browser so an anchored popover is placed before it paints
const useIsoLayoutEffect =
  typeof window === "undefined" ? useEffect : useLayoutEffect;
import { motion, AnimatePresence, MotionConfig } from "framer-motion";

export type PopoverPosition =
  | "top-left"
  | "top-right"
  | "bottom-left"
  | "bottom-right"
  | "left-top"
  | "right-top";

export interface PopoverProps {
  /** Whether the popover is open */
  isOpen: boolean;

  /** Callback when popover should close */
  onClose: () => void;

  /** Where the popover appears on screen */
  position?: PopoverPosition;

  /** Popover content */
  children: ReactNode;

  /** Show subtle backdrop */
  backdrop?: boolean;

  /** Close when clicking backdrop */
  closeOnBackdropClick?: boolean;

  /** Close when pressing Escape key */
  closeOnEscape?: boolean;

  /** Custom z-index (default: 50) */
  zIndex?: number;

  /** Accessible name for the dialog panel */
  ariaLabel?: string;

  /** Show arrow pointer */
  showArrow?: boolean;

  /** Custom width */
  width?: string;

  /** Additional CSS classes */
  className?: string;

  /**
   * Element to open beneath, right edges aligned, `gap` px below it. Overrides
   * `position` while open; re-placed on resize. Return null to fall back to `position`.
   */
  anchor?: () => HTMLElement | null;

  /** Space between the anchor and the popover, in px (default 8) */
  gap?: number;
}

/**
 * Get positioning classes for the popover based on screen position
 */
function getPositionClasses(position: PopoverPosition): string {
  switch (position) {
    case "top-right":
      return "top-32 right-8";
    case "top-left":
      return "top-32 left-8"; // Aligned with potential left toolbar
    case "bottom-right":
      return "bottom-4 right-4";
    case "bottom-left":
      return "bottom-4 left-4";
    case "right-top":
      return "top-4 right-4";
    case "left-top":
      return "top-4 left-4";
    default:
      return "top-32 right-8";
  }
}

/**
 * Get arrow positioning classes
 */
function getArrowClasses(position: PopoverPosition): string {
  switch (position) {
    case "top-right":
      // Arrow points upward toward toolbar (right side)
      return "absolute -top-2 right-12 w-4 h-4 bg-panel rotate-45 border-t border-l border-rule-strong";
    case "top-left":
      // Arrow points upward toward toolbar (left side)
      return "absolute -top-2 left-12 w-4 h-4 bg-panel rotate-45 border-t border-l border-rule-strong";
    case "bottom-right":
    case "bottom-left":
      return "absolute -bottom-2 right-6 w-4 h-4 bg-panel rotate-45 border-b border-r border-rule-strong";
    case "right-top":
      return "absolute top-6 -right-2 w-4 h-4 bg-panel rotate-45 border-t border-r border-rule-strong";
    case "left-top":
      return "absolute top-6 -left-2 w-4 h-4 bg-panel rotate-45 border-t border-l border-rule-strong";
    default:
      return "absolute -top-2 right-12 w-4 h-4 bg-panel rotate-45 border-t border-l border-rule-strong";
  }
}

export function Popover({
  isOpen,
  onClose,
  position = "top-right",
  children,
  backdrop = true,
  closeOnBackdropClick = true,
  closeOnEscape = true,
  zIndex = 50,
  showArrow = false,
  ariaLabel,
  width = "320px",
  className = "",
  anchor,
  gap = 8,
}: PopoverProps): JSX.Element | null {
  // Keep the latest anchor getter without re-running the placement effect on every
  // render. Updated in a layout effect declared first, so it is current when that runs.
  const anchorRef = useRef(anchor);
  useIsoLayoutEffect(() => {
    anchorRef.current = anchor;
  });
  const [placed, setPlaced] = useState<{ top: number; right: number } | null>(
    null,
  );

  useIsoLayoutEffect(() => {
    if (!isOpen || !anchorRef.current) {
      setPlaced(null);
      return;
    }
    const place = () => {
      const el = anchorRef.current?.();
      if (!el) return setPlaced(null);
      const r = el.getBoundingClientRect();
      setPlaced({
        top: Math.round(r.bottom + gap),
        right: Math.round(document.documentElement.clientWidth - r.right),
      });
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [isOpen, gap]);

  // A dialog takes focus when it opens. On close it hands focus back to what opened
  // it after Escape, or when focus was left inside it or lost; focus the visitor sent
  // elsewhere (a click on another control) stays there.
  const dialogRef = useRef<HTMLDivElement>(null);
  const escapedRef = useRef(false);
  useEffect(() => {
    if (!isOpen) return;
    escapedRef.current = false;
    const opener = document.activeElement;
    const dialog = dialogRef.current;
    dialog?.focus({ preventScroll: true });
    return () => {
      const active = document.activeElement;
      const focusLeftBehind =
        !active || active === document.body || !!dialog?.contains(active);
      if (
        (escapedRef.current || focusLeftBehind) &&
        opener instanceof HTMLElement &&
        opener.isConnected
      ) {
        opener.focus({ preventScroll: true });
      }
    };
  }, [isOpen]);

  // Handle Escape key
  useEffect(() => {
    if (!closeOnEscape || !isOpen) return;

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        escapedRef.current = true;
        onClose();
      }
    };

    document.addEventListener("keydown", handleEscape);
    return () => document.removeEventListener("keydown", handleEscape);
  }, [isOpen, closeOnEscape, onClose]);

  // Handle backdrop click
  const handleBackdropClick = () => {
    if (closeOnBackdropClick) {
      onClose();
    }
  };

  const positionClasses = getPositionClasses(position);
  const arrowClasses = getArrowClasses(position);

  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence mode="wait">
        {isOpen && (
          <>
            {/* Subtle backdrop (optional) */}
            {backdrop && (
              <motion.div
                className="fixed inset-0"
                style={{ zIndex: zIndex - 1 }}
                onClick={handleBackdropClick}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.15 }}
              />
            )}

            {/* Popover Content */}
            <motion.div
              ref={dialogRef}
              role="dialog"
              aria-label={ariaLabel}
              tabIndex={-1}
              className={`fixed max-h-[calc(100vh-14rem)] max-w-[calc(100vw-2rem)] outline-none sm:max-h-[85vh] sm:max-w-[90vw] ${positionClasses} ${className}`}
              style={{
                zIndex,
                width,
                ...(placed && {
                  top: placed.top,
                  right: placed.right,
                  maxHeight: `calc(100dvh - ${placed.top + 16}px)`,
                }),
              }}
              initial={{ opacity: 0, scale: 0.95, y: -10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: -10 }}
              transition={{
                type: "spring",
                damping: 20,
                stiffness: 300,
                duration: 0.15,
              }}
              onClick={(e) => e.stopPropagation()} // Prevent backdrop click
            >
              {/* Arrow pointer */}
              {showArrow && <div className={arrowClasses} />}

              {/* Content wrapper with overflow handling */}
              <div className="relative overflow-hidden rounded-card border border-rule-strong bg-panel drop-shadow-lg">
                {children}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </MotionConfig>
  );
}
