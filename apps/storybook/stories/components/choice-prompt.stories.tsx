import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { ChoicePrompt } from '@aazucena/ui';

/**
 * ## Engineering Standards
 *
 * | Principle | Detail |
 * |-----------|--------|
 * | CDD | Two or three choices; the chosen one is marked and the others disable |
 * | A11y | Each choice is a toggle button; the chosen one has `aria-pressed="true"` |
 * | Data | Choices in through props, `onChoose(id)` out |
 */
const meta = {
  title: 'Components/Composed/ChoicePrompt',
  component: ChoicePrompt,
  parameters: { layout: 'centered' },
  tags: ['autodocs', 'interaction-test'],
  args: {
    label: 'RIN // ASKS',
    text: 'Did you mean the build, or the design?',
    choices: [
      { id: 'build', label: 'The build' },
      { id: 'design', label: 'The design' },
    ],
    onChoose: fn(),
  },
  argTypes: {
    text: { control: 'text', table: { category: 'Content' } },
    label: { control: 'text', table: { category: 'Content' } },
    choices: { control: 'object', table: { category: 'Content' } },
    chosenId: { control: 'text', table: { category: 'State' } },
    onChoose: { action: 'chosen', table: { category: 'Events' } },
  },
} satisfies Meta<typeof ChoicePrompt>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Two choices; clicking one calls `onChoose` with its id. */
export const TwoChoices: Story = {
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'The design' }));
    await expect(args.onChoose).toHaveBeenCalledWith('design');
  },
};

/** Three choices. */
export const ThreeChoices: Story = {
  args: {
    choices: [
      { id: 'a', label: 'The build' },
      { id: 'b', label: 'The design' },
      { id: 'c', label: 'Both' },
    ],
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getAllByRole('button')).toHaveLength(3);
  },
};

/** Chosen: the others are disabled and the chosen one is pressed. */
export const Chosen: Story = {
  args: { chosenId: 'build' },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('button', { name: 'The build' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(canvas.getByRole('button', { name: 'The design' })).toBeDisabled();
    await expect(canvas.getByRole('button', { name: 'The build' })).toBeDisabled();
    await userEvent.keyboard('{Enter}');
    await expect(args.onChoose).not.toHaveBeenCalled();
  },
};

/** Without text: only the choices show; the group keeps its name from `aria-label`. */
export const WithoutText: Story = {
  args: { label: undefined, text: undefined, 'aria-label': 'Rin guesses' },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const group = canvas.getByRole('group', { name: 'Rin guesses' });
    await expect(group.querySelector('p')).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: 'The design' }));
    await expect(args.onChoose).toHaveBeenCalledWith('design');
  },
};

/**
 * Bubble: the compact style for a chat bubble. No box, a `YOU CHOOSE` label, small
 * buttons side by side that wrap; after a choice the label reads `YOU CHOSE` and the pick shows a check.
 */
export const Bubble: Story = {
  args: { variant: 'bubble', label: undefined, text: undefined, 'aria-label': 'Rin guesses' },
  render: (args) => (
    <div className="flex w-80 flex-col gap-6 rounded-card border border-rule bg-panel p-3">
      <ChoicePrompt {...args} aria-label="Before" />
      <ChoicePrompt {...args} aria-label="After" chosenId="build" />
    </div>
  ),
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const before = canvas.getByRole('group', { name: 'Before' });
    const after = canvas.getByRole('group', { name: 'After' });
    await expect(within(before).getByText('YOU CHOOSE')).toBeVisible();
    await expect(within(after).getByText('YOU CHOSE')).toBeVisible();
    // no box
    const style = getComputedStyle(before);
    await expect(style.borderTopWidth).toBe('0px');
    await expect(style.backgroundColor).toBe('rgba(0, 0, 0, 0)');
    // small buttons on one row
    const [a, b] = within(before).getAllByRole('button');
    await expect(a!.getBoundingClientRect().top).toBe(b!.getBoundingClientRect().top);
    await expect(a!.getBoundingClientRect().height).toBeLessThanOrEqual(32);
    // chosen: a check, the name stays the label, the other dims
    const chosen = within(after).getByRole('button', { name: 'The build' });
    await expect(chosen.textContent).toContain('✓');
    await expect(chosen).toHaveAttribute('aria-pressed', 'true');
    await expect(within(after).getByRole('button', { name: 'The design' })).toBeDisabled();
    await userEvent.click(within(before).getByRole('button', { name: 'The design' }));
    await expect(args.onChoose).toHaveBeenCalledWith('design');
  },
};

/** Disabled: every choice is inert, for instance while a reply is still streaming; nothing is chosen. */
export const Disabled: Story = {
  args: { disabled: true },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    for (const b of canvas.getAllByRole('button')) {
      await expect(b).toBeDisabled();
      await expect(b).toHaveAttribute('aria-pressed', 'false');
    }
    // disabled buttons have pointer-events: none, so activate by keyboard instead
    canvas.getByRole('button', { name: 'The design' }).focus();
    await userEvent.keyboard('{Enter}');
    await expect(args.onChoose).not.toHaveBeenCalled();
  },
};
