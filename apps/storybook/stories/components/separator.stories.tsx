import type { Meta, StoryObj } from '@storybook/react-vite';
import { Separator } from '@aazucena/ui';

/**
 * ## Engineering Standards
 * - **Pattern:** Radix UI based primitive for visual and semantic separation of content.
 * - **Accessibility:** Uses standard `role="separator"` and `aria-orientation` attributes; supports `decorative` prop for hiding from screen readers.
 * - **Design:** Optimized for high-fidelity technical depth with support for `glass`, `cyber`, and `gradient` presets.
 * - **Performance:** Lightweight CSS-driven component with standard thickness presets.
 */
const meta = {
  title: 'Components/Primitives/Separator',
  component: Separator,
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component: 'A simple line component used to separate content visually and semantically.',
      },
    },
  },
  tags: ['autodocs'],
  argTypes: {
    orientation: {
      control: 'radio',
      options: ['horizontal', 'vertical'],
      description: 'The physical axis of the line',
      table: { category: 'Layout' },
    },
    variant: {
      control: 'select',
      options: ['default', 'glass', 'cyber', 'gradient', 'cyber-gradient'],
      description: 'The visual theme and color palette',
      table: { category: 'Appearance' },
    },
    thickness: {
      control: 'radio',
      options: ['thin', 'default', 'thick'],
      description: 'The visual weight of the line',
      table: { category: 'Appearance' },
    },
    decorative: {
      control: 'boolean',
      description: 'If true, hide from screen readers',
      table: { category: 'Behavior' },
    },
  },
} satisfies Meta<typeof Separator>;

export default meta;
type Story = StoryObj<typeof meta>;

// --- STORIES ---

/**
 * Standard implementation for separating blocks of text or items.
 */
export const Basic: Story = {
  args: {
    orientation: 'horizontal',
    variant: 'default',
  },
  render: (args) => (
    <div className="w-[400px] space-y-4">
      <p className="text-sm font-bold">Protocol_Header</p>
      <Separator {...args} />
      <p className="text-xs text-muted-foreground">
        Initializing ingestion sequence for primary node cluster US_EAST_01.
      </p>
    </div>
  ),
};

/**
 * Cyber variant: signal rule and Fira Code labels.
 */
export const CyberTerminal: Story = {
  args: {
    variant: 'cyber',
    thickness: 'default',
  },
  render: (args) => (
    <div className="w-[500px] space-y-6 rounded-card border border-signal/10 bg-background p-8">
      <div className="flex items-center justify-between font-mono text-[10px] text-signal">
        <span>// SESSION_ID: 0x7F42</span>
        <span>STATUS: ACTIVE</span>
      </div>
      <Separator {...args} />
      <div className="flex items-center justify-between font-mono text-[9px] text-signal">
        <span>UPLINK_READY</span>
        <span>LATENCY: 12ms</span>
      </div>
    </div>
  ),
};

/**
 * Modern gradient variant for high-impact section dividers.
 */
export const Highlight: Story = {
  args: {
    variant: 'gradient',
    thickness: 'thick',
  },
  render: (args) => (
    <div className="w-[600px] space-y-8">
      <h2 className="text-4xl font-black tracking-tighter uppercase">Project_Intelligence</h2>
      <Separator {...args} />
      <div className="flex h-20 items-center justify-center rounded-card border border-dashed bg-muted/20 text-xs tracking-widest text-muted-foreground uppercase italic">
        Main_Content_Stage
      </div>
    </div>
  ),
};

/**
 * Demonstrates the vertical orientation within a flex container.
 */
export const VerticalSplit: Story = {
  args: {
    orientation: 'vertical',
  },
  render: (args) => (
    <div className="flex h-12 items-center space-x-6 rounded-control border bg-card px-6 py-2">
      <div className="text-xs font-black tracking-widest uppercase">Blog</div>
      <Separator {...args} />
      <div className="text-xs font-black tracking-widest uppercase">Docs</div>
      <Separator {...args} />
      <div className="text-xs font-black tracking-widest uppercase">Intel</div>
    </div>
  ),
};

/**
 * Immersive glass variant, ideal for placement over animated backgrounds.
 */
export const GlassAtmospheric: Story = {
  args: {
    variant: 'glass',
  },
  render: (args) => (
    <div className="flex w-[600px] flex-col items-center gap-6 rounded-card p-20">
      <span className="text-[10px] font-black tracking-[0.4em] text-muted-foreground uppercase">
        Atmospheric_Control
      </span>
      <Separator {...args} className="w-1/2" />
      <div className="rounded-card border-rule glass p-8 text-xs font-bold text-foreground uppercase">
        Layer_Sync_Active
      </div>
    </div>
  ),
};
