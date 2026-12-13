// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { PhoneDialTabs } from "../PhoneDialTabs";

afterEach(cleanup);

const tab = (name: string) => ({
  id: name,
  name,
  label: name,
  content: <p>{name}</p>,
});

describe("PhoneDialTabs geometry", () => {
  it.each([1, 2, 5])("has no NaN in the dial with %i tab(s)", (count) => {
    const tabs = Array.from({ length: count }, (_, i) => tab(`t${i}`));
    const { container } = render(<PhoneDialTabs tabs={tabs} />);
    const bad = [...container.querySelectorAll("*")].flatMap((el) =>
      [...el.attributes]
        .filter((a) => a.value.includes("NaN"))
        .map((a) => `${el.tagName}.${a.name}=${a.value}`),
    );
    expect(bad).toEqual([]);
    expect(container.innerHTML).not.toContain("NaN");
  });
});
