// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { useState } from "react";
import { Popover } from "../Popover";

// happy-dom has no Web Animations, so framer-motion's exit animation aborts noisily;
// these tests are about focus, not motion
vi.mock("framer-motion", async () => {
  const { forwardRef } = await import("react");
  const div = forwardRef<HTMLDivElement, Record<string, unknown>>(
    ({ children, role, tabIndex, ...rest }, ref) => (
      <div
        ref={ref}
        role={role as string}
        tabIndex={tabIndex as number}
        aria-label={rest["aria-label"] as string}
      >
        {children as React.ReactNode}
      </div>
    ),
  );
  return {
    motion: { div },
    AnimatePresence: ({ children }: { children: React.ReactNode }) => children,
    MotionConfig: ({ children }: { children: React.ReactNode }) => children,
  };
});

afterEach(cleanup);

function Harness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Open</button>
      <button onClick={() => setOpen(false)}>Other</button>
      <Popover isOpen={open} onClose={() => setOpen(false)} ariaLabel="Panel">
        <button>Inside</button>
      </Popover>
    </>
  );
}

describe("Popover focus", () => {
  it("moves focus into the dialog when it opens", async () => {
    render(<Harness />);
    const opener = screen.getByRole("button", { name: "Open" });
    opener.focus();
    opener.click();
    const dialog = await screen.findByRole("dialog", { name: "Panel" });
    await waitFor(() =>
      expect(dialog.contains(document.activeElement)).toBe(true),
    );
  });

  it("returns focus to the opener when it closes", async () => {
    render(<Harness />);
    const opener = screen.getByRole("button", { name: "Open" });
    opener.focus();
    opener.click();
    const dialog = await screen.findByRole("dialog", { name: "Panel" });
    await waitFor(() =>
      expect(dialog.contains(document.activeElement)).toBe(true),
    );
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });

  it("leaves focus on another control that was clicked outside", async () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    await screen.findByRole("dialog", { name: "Panel" });
    // A click on a control outside focuses it, then closes the popover
    const other = screen.getByRole("button", { name: "Other" });
    other.focus();
    fireEvent.click(other);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(other);
  });
});
