import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { ReactionBar } from '@aazucena/ui';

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
    renderPicker: ({ onSelect, close }) => (
      <div className="flex gap-2">
        <button type="button" onClick={() => onSelect('🎉')}>
          Pick party
        </button>
        <button type="button" onClick={close}>
          Close picker
        </button>
      </div>
    ),
  },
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

/** At the cap: the add button is disabled and shows its reason. */
export const AtCap: Story = {
  args: {
    reactions: ['👍', '😂', '😮', '❤️', '🎉'].map((emoji) => ({ emoji, selected: true })),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('button', { name: 'Add reaction' })).toBeDisabled();
    await expect(canvas.getByText('5 OF 5 // REMOVE ONE TO ADD')).toBeVisible();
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

/** The add button opens the picker; a pick calls `onToggle` and closes; `close` closes. */
export const PickerOpens: Story = {
  tags: ['!autodocs'],
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const body = within(document.body);
    await userEvent.click(canvas.getByRole('button', { name: 'Add reaction' }));
    await userEvent.click(await body.findByRole('button', { name: 'Pick party' }));
    await expect(args.onToggle).toHaveBeenCalledWith('🎉');
    await waitFor(() => expect(body.queryByRole('button', { name: 'Pick party' })).toBeNull());
    await userEvent.click(canvas.getByRole('button', { name: 'Add reaction' }));
    await userEvent.click(await body.findByRole('button', { name: 'Close picker' }));
    await waitFor(() => expect(body.queryByRole('button', { name: 'Close picker' })).toBeNull());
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
