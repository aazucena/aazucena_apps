import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { EmojiPicker, ReactionBar } from '@aazucena/ui';
import { FIXTURE_URL, HANGING_URL, stubEmojiFetch } from '../fixtures/emoji-fetch';

/**
 * ## Engineering Standards
 *
 * | Principle | Detail |
 * |-----------|--------|
 * | CDD | `default` and `bubble` (the compact size for the chat panel: 304 px wide, 272 px tall); optional skin tone button |
 * | UX | Search is focused on open; arrow keys move through the grid; Enter picks; emojis the device cannot draw are hidden |
 * | Data | Frimousse loads emoji data on demand; stories point `emojibaseUrl` at a small local fixture and stub `fetch`, so nothing reaches a CDN |
 * | A11y | Search and skin tone button are named; the grid is a keyboard-navigable `grid` |
 */
const meta = {
  title: 'Components/Composed/EmojiPicker',
  component: EmojiPicker,
  parameters: { layout: 'centered' },
  tags: ['autodocs', 'interaction-test'],
  beforeEach: stubEmojiFetch,
  args: { emojibaseUrl: FIXTURE_URL, onSelect: fn() },
  argTypes: {
    variant: {
      control: 'select',
      options: ['default', 'bubble'],
      table: { category: 'Appearance', defaultValue: { summary: 'default' } },
    },
    skinTones: {
      control: 'boolean',
      table: { category: 'Behavior', defaultValue: { summary: 'false' } },
    },
    emojibaseUrl: { control: 'text', table: { category: 'Data' } },
    onSelect: { action: 'selected', table: { category: 'Events' } },
  },
} satisfies Meta<typeof EmojiPicker>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Default size: category headings, a grid under each, search focused on open. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('gridcell', { name: 'Grinning face' });
    await expect(canvas.getByText('Smileys & emotion')).toBeVisible();
    await expect(canvas.getByRole('searchbox', { name: 'Search emoji' })).toHaveFocus();
  },
};

/** The compact size for the chat panel; fits 320 px wide and stays under 280 px tall. */
export const Bubble: Story = {
  args: { variant: 'bubble' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('gridcell', { name: 'Grinning face' });
    const root = canvasElement.querySelector('[frimousse-root]') as HTMLElement;
    const box = root.getBoundingClientRect();
    await expect(box.width).toBeLessThanOrEqual(320);
    await expect(box.height).toBeLessThanOrEqual(280);
  },
};

/** While the data loads, a loading line shows (here the request never resolves). */
export const Loading: Story = {
  tags: ['!autodocs', 'no-visual'],
  args: { emojibaseUrl: HANGING_URL },
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByText('Loading')).toBeVisible();
  },
};

/** A search with no match shows the empty state. */
export const NoResults: Story = {
  tags: ['!autodocs'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('gridcell', { name: 'Grinning face' });
    await userEvent.type(canvas.getByRole('searchbox', { name: 'Search emoji' }), 'zzzz');
    await expect(await canvas.findByText('No emoji found')).toBeVisible();
  },
};

/** Typing filters the grid. */
export const SearchFilters: Story = {
  tags: ['!autodocs'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('gridcell', { name: 'Grinning face' });
    await userEvent.type(canvas.getByRole('searchbox', { name: 'Search emoji' }), 'trophy');
    await waitFor(() =>
      expect(canvas.queryByRole('gridcell', { name: 'Grinning face' })).toBeNull(),
    );
    await expect(canvas.getByRole('gridcell', { name: 'Trophy' })).toBeVisible();
  },
};

/** Arrow keys move through the grid and Enter picks the active emoji. */
export const KeyboardPick: Story = {
  tags: ['!autodocs'],
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('gridcell', { name: 'Grinning face' });
    await expect(canvas.getByRole('searchbox', { name: 'Search emoji' })).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}');
    await userEvent.keyboard('{ArrowRight}');
    const activeEmoji = () => canvasElement.querySelector('[frimousse-emoji][data-active]');
    await waitFor(() => expect(activeEmoji()).not.toBeNull());
    const expected = activeEmoji()!.textContent!;
    await userEvent.keyboard('{Enter}');
    await expect(args.onSelect).toHaveBeenCalledWith(expected);
  },
};

/** A click on an emoji calls `onSelect` with the emoji. */
export const ClickPick: Story = {
  tags: ['!autodocs'],
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('gridcell', { name: 'Party popper' }));
    await expect(args.onSelect).toHaveBeenCalledWith('🎉');
  },
};

/** `skinTones` adds the skin tone button beside the search field. */
export const SkinTonesOn: Story = {
  args: { skinTones: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('gridcell', { name: 'Grinning face' });
    await expect(canvas.getByRole('button', { name: /Skin tone/ })).toBeVisible();
  },
};

/** Without `skinTones` there is no skin tone button. */
export const SkinTonesOff: Story = {
  tags: ['!autodocs'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('gridcell', { name: 'Grinning face' });
    await expect(canvas.queryByRole('button', { name: /Skin tone/ })).toBeNull();
  },
};

/** Inside a `ReactionBar`, Escape closes the picker's popover and returns focus to the add button. */
export const EscapeClosesInReactionBar: Story = {
  tags: ['!autodocs'],
  parameters: { layout: 'fullscreen' },
  render: (args) => (
    <div className="flex min-h-[420px] items-end justify-center p-8">
      <ReactionBar
        variant="bubble"
        quick={['👍']}
        reactions={[]}
        onToggle={fn()}
        renderPicker={({ onSelect }) => (
          <EmojiPicker {...args} variant="bubble" onSelect={onSelect} />
        )}
      />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(document.body);
    await userEvent.click(canvas.getByRole('button', { name: 'Add reaction' }));
    await body.findByRole('gridcell', { name: 'Grinning face' });
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(body.queryByRole('searchbox', { name: 'Search emoji' })).toBeNull());
    await expect(canvas.getByRole('button', { name: 'Add reaction' })).toHaveFocus();
  },
};
