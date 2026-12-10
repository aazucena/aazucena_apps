import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { ReactionChip } from '@aazucena/ui';

/**
 * ## Engineering Standards
 *
 * | Principle | Detail |
 * |-----------|--------|
 * | CDD | `size` (sm / md) and `selected`; props mirror the Figma variant names |
 * | UX | An unselected chip is an outline with no fill; a selected chip has the signal tint. Never shows a count |
 * | A11y | A toggle button: `aria-pressed` carries the state, `aria-label="<emoji> reaction"` names it |
 */
const meta = {
  title: 'Components/Primitives/ReactionChip',
  component: ReactionChip,
  parameters: { layout: 'centered' },
  tags: ['autodocs', 'interaction-test'],
  args: { emoji: '👍', onToggle: fn() },
  argTypes: {
    emoji: { control: 'text', table: { category: 'Content' } },
    selected: {
      control: 'boolean',
      table: { category: 'State', defaultValue: { summary: 'false' } },
    },
    size: {
      control: 'select',
      options: ['sm', 'md'],
      table: { category: 'Appearance', defaultValue: { summary: 'md' } },
    },
    disabled: { control: 'boolean', table: { category: 'State' } },
    onToggle: { action: 'toggled', table: { category: 'Events' } },
  },
} satisfies Meta<typeof ReactionChip>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Medium, unselected: the quick-row look. */
export const MediumDefault: Story = { args: { size: 'md', selected: false } };

/** Medium, selected: the visitor's own reaction. */
export const MediumSelected: Story = { args: { size: 'md', selected: true } };

/** Small, unselected. */
export const SmallDefault: Story = { args: { size: 'sm', selected: false } };

/** Small, selected: the bubble look. */
export const SmallSelected: Story = { args: { size: 'sm', selected: true } };

/** Tab reaches the chip; Enter and Space toggle it. */
export const KeyboardToggle: Story = {
  tags: ['!autodocs'],
  args: { emoji: '😂' },
  play: async ({ canvasElement, args }) => {
    const chip = within(canvasElement).getByRole('button', { name: '😂 reaction' });
    await userEvent.tab();
    await expect(chip).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(args.onToggle).toHaveBeenCalledTimes(1);
    await expect(args.onToggle).toHaveBeenLastCalledWith('😂');
    await userEvent.keyboard(' ');
    await expect(args.onToggle).toHaveBeenCalledTimes(2);
  },
};

/** `aria-pressed` follows `selected`. */
export const PressedState: Story = {
  tags: ['!autodocs'],
  args: { selected: true },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('button', { name: '👍 reaction' }),
    ).toHaveAttribute('aria-pressed', 'true');
  },
};

/** Disabled: dashed border and muted text, and it takes no input. */
export const Disabled: Story = {
  args: { disabled: true },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('button', { name: '👍 reaction' })).toBeDisabled();
  },
};
