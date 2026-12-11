import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { EmojiPicker, ReactionAdd, ReactionBar } from '@aazucena/ui';
import { FIXTURE_URL, stubEmojiFetch } from '../fixtures/emoji-fetch';

const QUICK = ['👍', '👎', '😂', '😮', '❤️'];

/**
 * ## Engineering Standards
 *
 * | Principle | Detail |
 * |-----------|--------|
 * | CDD | `default` row with a quick set and an add button; `bubble` is a bare row of small chips |
 * | UX | Chips hug their content; at the cap the add button is disabled and says why; read-only shows chips without buttons |
 * | Data | Data in through props, `onToggle` out; no fetching and no reward logic |
 */
const meta = {
  title: 'Components/Composed/ReactionBar',
  component: ReactionBar,
  parameters: { layout: 'centered' },
  tags: ['autodocs', 'interaction-test'],
  args: {
    quick: QUICK,
    reactions: [],
    onToggle: fn(),
    renderPicker: ({ onSelect }) => (
      <EmojiPicker variant="bubble" emojibaseUrl={FIXTURE_URL} onSelect={onSelect} />
    ),
  },
  beforeEach: stubEmojiFetch,
  argTypes: {
    variant: {
      control: 'select',
      options: ['default', 'bubble'],
      table: { category: 'Appearance', defaultValue: { summary: 'default' } },
    },
    align: {
      control: 'select',
      options: ['start', 'end'],
      table: { category: 'Appearance', defaultValue: { summary: 'start' } },
    },
    max: { control: 'number', table: { category: 'Behavior', defaultValue: { summary: '5' } } },
    readOnly: { control: 'boolean', table: { category: 'State' } },
    reactions: { control: 'object', table: { category: 'Content' } },
    quick: { control: 'object', table: { category: 'Content' } },
    onToggle: { action: 'toggled', table: { category: 'Events' } },
  },
} satisfies Meta<typeof ReactionBar>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Empty: the quick row only, plus the add button. */
export const Empty: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.tab();
    await expect(canvas.getByRole('button', { name: '👍 reaction' })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(args.onToggle).toHaveBeenCalledWith('👍');
    await userEvent.keyboard(' ');
    await expect(args.onToggle).toHaveBeenCalledTimes(2);
    for (let i = 0; i < 5; i++) await userEvent.tab();
    await expect(canvas.getByRole('button', { name: 'Add reaction' })).toHaveFocus();
  },
};

/** With reactions: the visitor's own, selected. */
export const WithReactions: Story = {
  args: {
    reactions: [
      { emoji: '👍', selected: true },
      { emoji: '😂', selected: true },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('button', { name: '👍 reaction' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(canvas.getByRole('button', { name: 'Add reaction' })).toBeEnabled();
  },
};

/** At the cap: the add button looks disabled; hover or focus says why in a tooltip. */
export const AtCap: Story = {
  args: {
    reactions: ['👍', '😂', '😮', '❤️', '🎉'].map((emoji) => ({ emoji, selected: true })),
  },
  decorators: [
    (Story) => (
      <div className="px-40 pt-24 pb-8">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(document.body);
    const text = 'You can add up to 5. Remove one to add another.';
    await expect(canvas.queryByText(/OF 5|REMOVE ONE TO ADD/)).toBeNull();
    for (let i = 0; i < 6; i++) await userEvent.tab();
    const add = canvas.getByRole('button', { name: 'Add reaction' });
    await expect(add).toHaveFocus();
    await expect(add).toHaveAttribute('aria-disabled', 'true');
    await expect(add).toHaveAccessibleDescription(text);
    await userEvent.keyboard('{Enter}');
    await expect(body.queryByRole('dialog')).toBeNull();
    const tip = await body.findByRole('tooltip');
    await waitFor(() => expect(tip).toBeVisible(), { timeout: 2000 });
    await expect(tip.textContent).toBe(text);
    const content = document.body.querySelector('[data-side]') as HTMLElement;
    await waitFor(() => expect(content.getAttribute('data-side')).toBe('top'));
    const arrow = document.body.querySelector('[data-slot="tooltip-arrow"]') as SVGElement;
    await expect(arrow).not.toBeNull();
    await new Promise((r) => setTimeout(r, 400));
    const c = add.getBoundingClientRect();
    const b = content.getBoundingClientRect();
    const a = arrow.getBoundingClientRect();
    await expect(b.bottom).toBeLessThanOrEqual(c.top);
    await expect(a.bottom).toBeLessThanOrEqual(c.top + 1);
    await expect(a.top).toBeGreaterThanOrEqual(b.bottom - 2);
    await expect(a.left + a.width / 2).toBeGreaterThanOrEqual(c.left);
    await expect(a.left + a.width / 2).toBeLessThanOrEqual(c.right);
  },
};

/** With chip tooltips: `describeChip` makes each chip explain itself on hover and focus. */
export const WithChipTooltips: Story = {
  args: {
    variant: 'bubble',
    align: 'end',
    describeChip: (emoji) =>
      emoji === '👍' || emoji === '👎'
        ? "Rates my answer. I won't ask about it."
        : "I'll ask what you meant in my next reply.",
  },
  decorators: [
    (Story) => (
      <div className="w-96 px-8 pt-24 pb-8">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(document.body);
    await userEvent.tab();
    await expect(canvas.getByRole('button', { name: '👍 reaction' })).toHaveFocus();
    const first = await body.findByRole('tooltip');
    await waitFor(() => expect(first).toBeVisible(), { timeout: 2000 });
    await expect(first.textContent).toBe("Rates my answer. I won't ask about it.");
    await userEvent.tab();
    await userEvent.tab();
    await expect(canvas.getByRole('button', { name: '😂 reaction' })).toHaveFocus();
    await waitFor(
      () =>
        expect(body.getByRole('tooltip').textContent).toBe(
          "I'll ask what you meant in my next reply.",
        ),
      { timeout: 2000 },
    );
  },
};

/** Read-only: chips without buttons, no quick row, no add. */
export const ReadOnly: Story = {
  args: { readOnly: true, reactions: [{ emoji: '👍', selected: true }] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryAllByRole('button')).toHaveLength(0);
    await expect(canvas.getByText('👍')).toBeVisible();
  },
};

/** Bubble: a bare row of small chips, right-aligned. */
export const BubbleEnd: Story = {
  args: {
    variant: 'bubble',
    align: 'end',
    reactions: [{ emoji: '👍', selected: true }],
  },
  decorators: [
    (Story) => (
      <div className="w-80 rounded-card border border-rule p-3">
        <Story />
      </div>
    ),
  ],
};

/**
 * The add button opens the real picker upward: category headings over grids of emojis.
 * A pick calls `onToggle` and closes; Escape closes.
 */
export const PickerOpens: Story = {
  tags: ['!autodocs'],
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <div className="flex min-h-[460px] items-end justify-center p-8">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const body = within(document.body);
    await userEvent.click(canvas.getByRole('button', { name: 'Add reaction' }));
    await expect(await body.findByText('Smileys & emotion')).toBeVisible();
    await expect(body.getByText('Activities')).toBeInTheDocument();
    await userEvent.click(await body.findByRole('gridcell', { name: 'Party popper' }));
    await expect(args.onToggle).toHaveBeenCalledWith('🎉');
    await waitFor(() => expect(body.queryByRole('gridcell', { name: 'Party popper' })).toBeNull());
    await userEvent.click(canvas.getByRole('button', { name: 'Add reaction' }));
    await body.findByRole('searchbox', { name: 'Search emoji' });
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(body.queryByRole('searchbox', { name: 'Search emoji' })).toBeNull());
  },
};

/**
 * `popoverProps` forwards `collisionBoundary` and `collisionPadding` to the picker's
 * popover, so a chat panel can keep it inside its own edges; an end-aligned bar opens it end-aligned.
 */
export const PickerStaysInBoundary: Story = {
  tags: ['!autodocs'],
  parameters: { layout: 'fullscreen' },
  args: { variant: 'bubble', align: 'end' },
  render: (args) => {
    const [box, setBox] = React.useState<HTMLDivElement | null>(null);
    return (
      <div className="flex min-h-[460px] items-end p-8 pl-40">
        <div
          ref={setBox}
          data-testid="boundary"
          className="w-80 rounded-card border border-rule p-4"
        >
          <ReactionBar {...args} popoverProps={{ collisionBoundary: box, collisionPadding: 0 }} />
        </div>
      </div>
    );
  },
  play: async ({ canvasElement }) => {
    const body = within(document.body);
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Add reaction' }));
    const dialog = await body.findByRole('dialog', { name: 'Add a reaction' });
    await body.findByRole('searchbox', { name: 'Search emoji' });
    await new Promise((r) => setTimeout(r, 400));
    const box = within(canvasElement).getByTestId('boundary').getBoundingClientRect();
    const pop = dialog.getBoundingClientRect();
    // the bubble picker (304px) fits a 320px panel with its border and padding
    await expect(pop.width).toBeLessThanOrEqual(box.width - 2);
    await expect(pop.left).toBeGreaterThanOrEqual(box.left - 1);
    await expect(pop.right).toBeLessThanOrEqual(box.right + 1);
  },
};

/** Without a picker there is no add button. */
export const NoPicker: Story = {
  tags: ['!autodocs'],
  args: { renderPicker: undefined },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole('button', { name: 'Add reaction' })).toBeNull();
  },
};

/** A disabled add button swallows click, Enter and Space. */
export const AddDisabledIgnoresInput: Story = {
  tags: ['!autodocs'],
  render: () => {
    const onClick = fn();
    (window as any).__addClick = onClick;
    return <ReactionAdd disabled disabledReason="You can add up to 5." onClick={onClick} />;
  },
  play: async ({ canvasElement }) => {
    const add = within(canvasElement).getByRole('button', { name: 'Add reaction' });
    const spy = (window as any).__addClick;
    await userEvent.tab();
    await expect(add).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await userEvent.keyboard(' ');
    await userEvent.click(add);
    await expect(spy).not.toHaveBeenCalled();
  },
};
