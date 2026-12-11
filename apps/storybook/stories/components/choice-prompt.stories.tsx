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
