// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { AssistantKeeperParts } from "../AssistantKeeperParts";

afterEach(cleanup);

const purposes = {
  type: "data-purposes",
  data: { question: "Is Aldrin available?", purposes: ["Hiring", "Curious"] },
} as never;

describe("AssistantKeeperParts", () => {
  it("renders a note for an unmatched flag", () => {
    render(
      <AssistantKeeperParts
        parts={[{ type: "data-flag", data: { quote: "won a Nobel" } } as never]}
        unmatched={["won a Nobel"]}
        isLatest
        onPurpose={() => {}}
      />,
    );
    expect(screen.getByText('Not in the record: "won a Nobel"')).toBeTruthy();
  });

  it("renders the unchecked note", () => {
    render(
      <AssistantKeeperParts
        parts={[
          { type: "data-unchecked", data: { reason: "timeout" } } as never,
        ]}
        isLatest
        onPurpose={() => {}}
      />,
    );
    expect(screen.getByText("Not checked against the record.")).toBeTruthy();
  });

  it("renders one button per purpose and reports the click", () => {
    const onPurpose = vi.fn();
    render(
      <AssistantKeeperParts
        parts={[purposes]}
        isLatest
        onPurpose={onPurpose}
      />,
    );
    expect(
      screen.getByText("I can answer this a few ways. Which do you mean?"),
    ).toBeTruthy();
    expect(screen.getAllByRole("button")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Curious" }));
    expect(onPurpose).toHaveBeenCalledWith("Is Aldrin available?", "Curious");
  });

  it("renders no buttons when the message is not the latest", () => {
    render(
      <AssistantKeeperParts
        parts={[purposes]}
        isLatest={false}
        onPurpose={() => {}}
      />,
    );
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });

  it("disables the buttons while a reply streams", () => {
    const onPurpose = vi.fn();
    render(
      <AssistantKeeperParts
        parts={[purposes]}
        isLatest
        disabled
        onPurpose={onPurpose}
      />,
    );
    const buttons = screen.getAllByRole("button") as HTMLButtonElement[];
    expect(buttons.every((b) => b.disabled)).toBe(true);
    fireEvent.click(buttons[0]!);
    expect(onPurpose).not.toHaveBeenCalled();
  });
});
