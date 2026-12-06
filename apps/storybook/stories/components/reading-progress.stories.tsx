import type { Meta, StoryObj } from '@storybook/react-vite';
import { ReadingProgress } from '@aazucena/ui';

/**
 * ## Engineering Standards
 * - **Pattern:** Global scroll-synced indicator for long-form content readability.
 * - **Animation:** Orchestrated with Framer Motion `useScroll` and `useSpring` for physics-based fluid movement.
 * - **UX:** Fixed to the viewport top with `origin-left` to ensure accurate percentage representation.
 * - **Variants:** Supports `glass` and `cyber` (signal bar) variants.
 * - **Accessibility:** Automatically hidden during print using `print:hidden`.
 */
const meta = {
  title: 'Components/Primitives/ReadingProgress',
  component: ReadingProgress,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'A progress bar fixed to the top of the viewport that fills as the user scrolls down the page.',
      },
    },
  },
  tags: ['autodocs'],
  argTypes: {
    variant: {
      control: 'select',
      options: ['default', 'glass', 'cyber'],
      description: 'The visual theme of the bar',
      table: { category: 'Appearance' },
    },
  },
} satisfies Meta<typeof ReadingProgress>;

export default meta;
type Story = StoryObj<typeof meta>;

// --- STORIES ---

/**
 * Standard implementation with a vibrant brand gradient. **Scroll the preview below.**
 */
export const Basic: Story = {
  args: {
    variant: 'default',
  },
  render: (args) => (
    <div className="relative h-[200vh] w-full bg-muted/5">
      <ReadingProgress {...args} />
      <div className="flex h-screen flex-col items-center justify-center space-y-4">
        <p className="font-mono text-xs tracking-[0.4em] text-muted-foreground uppercase">
          ↓ SCROLL_TO_FILL_BAR ↓
        </p>
        <div className="h-96 w-px bg-current/10" />
      </div>
    </div>
  ),
};

/**
 * Cyber variant: signal rule and Fira Code labels.
 */
export const CyberTerminal: Story = {
  args: {
    variant: 'cyber',
  },
  render: (args) => (
    <div className="relative h-[200vh] w-full bg-background">
      <ReadingProgress {...args} />
      <div className="flex h-screen flex-col items-center justify-center">
        <h1 className="animate-pulse font-mono text-xl tracking-[0.3em] text-signal uppercase">
          // DATA_STREAM_INBOUND
        </h1>
      </div>
    </div>
  ),
};

/**
 * Immersive glass variant, ideal for placement over complex backgrounds.
 */
export const GlassAtmospheric: Story = {
  args: {
    variant: 'glass',
  },
  render: (args) => (
    <div className="relative h-[200vh] w-full">
      <ReadingProgress {...args} className="h-2 border-b border-rule" />
      <div className="flex h-screen flex-col items-center justify-center">
        <div className="rounded-card border-rule glass p-12 text-foreground">
          <h2 className="text-2xl font-black tracking-tighter uppercase">Atmospheric_Reading</h2>
        </div>
      </div>
    </div>
  ),
};
