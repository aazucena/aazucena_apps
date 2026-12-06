import type { Meta, StoryObj } from '@storybook/react-vite';
import { Watermark } from '@aazucena/ui';

/**
 * ## Engineering Standards
 * - **CDD Pattern:** Layout primitive for high-impact background branding.
 * - **UX:** Features `pointer-events-none` and `select-none` to ensure zero interference with foreground content.
 * - **Accessibility:** Built with `aria-hidden="true"` to prevent screen reader noise.
 * - **Aesthetics:** Uses ultra-low opacity (`0.02` to `0.05`) and high-weight `font-black` for subtle architectural depth.
 * - **Responsiveness:** Scales dynamically across breakpoints to maintain "massive" feel.
 */
const meta = {
  title: 'Components/Layout/Watermark',
  component: Watermark,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'A background typography component used for large-scale branding. Automatically centers itself and handles responsive scaling.',
      },
    },
  },
  tags: ['autodocs'],
  argTypes: {
    size: {
      control: 'select',
      options: ['sm', 'md', 'lg', 'xl', 'huge'],
      description: 'The massive font size preset',
      table: { category: 'Appearance' },
    },
    text: {
      control: 'text',
      description: 'The background string to display',
      table: { category: 'Content' },
    },
  },
} satisfies Meta<typeof Watermark>;

export default meta;
type Story = StoryObj<typeof meta>;

// --- STORIES ---

/**
 * Standard implementation for section backgrounds.
 */
export const Basic: Story = {
  args: {
    text: 'AAZUCENA',
    size: 'lg',
  },
  render: (args) => (
    <div className="relative m-10 h-[500px] w-full overflow-hidden rounded-card border bg-background">
      <Watermark {...args} />
      <div className="relative z-10 flex h-full flex-col items-center justify-center gap-4 p-20 text-center">
        <h1 className="text-5xl font-black tracking-tighter uppercase">Foreground_Content</h1>
        <p className="max-w-md text-muted-foreground">
          The watermark sits at z-index 0, providing a subtle architectural layer behind your
          primary components.
        </p>
      </div>
    </div>
  ),
};

/**
 * Demonstrates the massive "huge" size preset for landing page heroes.
 */
export const HugeBranding: Story = {
  args: {
    text: 'ENGINEERING',
    size: 'huge',
  },
  render: (args) => (
    <div className="relative h-screen w-full overflow-hidden bg-background text-foreground">
      <Watermark {...args} className="dark:opacity-[0.03]" />
      <div className="relative z-10 flex h-full items-center justify-center">
        <div className="rounded-card border-rule glass p-12 text-center">
          <h2 className="text-3xl font-black tracking-widest uppercase">Center_Node</h2>
        </div>
      </div>
    </div>
  ),
};

/**
 * Showcase of different size presets in smaller containers.
 */
export const SizePresets: Story = {
  args: {
    text: 'Watermark',
  },
  render: () => (
    <div className="space-y-12 p-20">
      <div className="relative h-40 w-full overflow-hidden rounded-card border border-dashed bg-muted/5">
        <Watermark text="SMALL" size="sm" />
        <div className="relative z-10 p-4 text-[10px] font-bold text-muted-foreground uppercase">
          Size: sm
        </div>
      </div>
      <div className="relative h-40 w-full overflow-hidden rounded-card border border-dashed bg-muted/5">
        <Watermark text="MEDIUM" size="md" />
        <div className="relative z-10 p-4 text-[10px] font-bold text-muted-foreground uppercase">
          Size: md
        </div>
      </div>
      <div className="relative h-40 w-full overflow-hidden rounded-card border border-dashed bg-muted/5">
        <Watermark text="LARGE" size="lg" />
        <div className="relative z-10 p-4 text-[10px] font-bold text-muted-foreground uppercase">
          Size: lg
        </div>
      </div>
    </div>
  ),
};
