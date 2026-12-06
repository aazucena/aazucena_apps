import type { Meta, StoryObj } from '@storybook/react-vite';
import { ThemeToggle } from '@aazucena/ui';
import { ThemeProvider } from 'next-themes';

/**
 * ## Engineering Standards
 * - **Pattern:** Interactive utility primitive for global theme orchestration (Dark/Light).
 * - **UX:** Features smooth `rotate` and `scale` icon transitions with tactile `active:scale-95` feedback.
 * - **Aesthetics:** Aligned with site-wide themes (`glass`, `cyber`, `ghost`) with support for high-fidelity ``.
 * - **Architecture:** Consumes `@aazucena/hooks` `useTheme` for centralized state management.
 * - **Accessibility:** Built with standard Button semantics and `aria-label="Toggle theme"`.
 */
const meta = {
  title: 'Components/Primitives/ThemeToggle',
  component: ThemeToggle,
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'A persistent toggle component for switching between light and dark visual themes.',
      },
    },
  },
  tags: ['autodocs'],
  argTypes: {
    variant: {
      control: 'select',
      options: ['default', 'glass', 'cyber', 'ghost'],
      description: 'The visual style of the toggle button',
      table: { category: 'Appearance' },
    },
    size: {
      control: 'radio',
      options: ['sm', 'default', 'lg'],
      description: 'Physical dimensions',
      table: { category: 'Appearance' },
    },
  },
  decorators: [
    (Story) => (
      <ThemeProvider attribute="class" defaultTheme="dark" enableSystem>
        <Story />
      </ThemeProvider>
    ),
  ],
} satisfies Meta<typeof ThemeToggle>;

export default meta;
type Story = StoryObj<typeof meta>;

// --- STORIES ---

/**
 * Standard implementation for general site-wide theme switching.
 */
export const Basic: Story = {
  args: {
    variant: 'default',
    size: 'default',
  },
};

/**
 * Cyber variant: signal rule and Fira Code labels.
 */
export const CyberTerminal: Story = {
  args: {
    variant: 'cyber',
  },
  render: (args) => (
    <div className="flex flex-col items-center gap-6 rounded-card border border-signal/10 bg-background p-12">
      <span className="font-mono text-[10px] tracking-[0.4em] text-signal uppercase">
        Atmosphere_Shift
      </span>
      <ThemeToggle {...args} />
    </div>
  ),
};

/**
 * Immersive glass variant, ideal for top-level toolbars or floating overlays.
 */
export const GlassAtmospheric: Story = {
  args: {
    variant: 'glass',
    size: 'lg',
  },
  render: (args) => (
    <div className="rounded-card p-20">
      <ThemeToggle {...args} />
    </div>
  ),
};

/**
 * Minimalist ghost version for placement within dense navigation bars.
 */
export const GhostNavigation: Story = {
  args: {
    variant: 'ghost',
    size: 'sm',
  },
  render: (args) => (
    <div className="flex items-center gap-6 rounded-control border bg-card px-6 py-2">
      <span className="text-xs font-black tracking-widest text-muted-foreground uppercase">
        System_Mode
      </span>
      <ThemeToggle {...args} />
    </div>
  ),
};

/**
 * Comparison of the available size presets.
 */
export const Sizes: Story = {
  render: () => (
    <div className="flex items-center gap-8">
      <div className="space-y-2 text-center">
        <ThemeToggle size="sm" variant="default" />
        <p className="font-mono text-[10px] text-muted-foreground">SM</p>
      </div>
      <div className="space-y-2 text-center">
        <ThemeToggle size="default" variant="default" />
        <p className="font-mono text-[10px] text-muted-foreground">DEFAULT</p>
      </div>
      <div className="space-y-2 text-center">
        <ThemeToggle size="lg" variant="default" />
        <p className="font-mono text-[10px] text-muted-foreground">LG</p>
      </div>
    </div>
  ),
};
