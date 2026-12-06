import type { Meta, StoryObj } from '@storybook/react-vite';
import { Skeleton } from '@aazucena/ui';

/**
 * ## Engineering Standards
 * - **CDD Pattern:** Loading primitive for building high-fidelity shimmer/pulse placeholders.
 * - **UX:** Features smooth `animate-pulse` behavior to signify active loading without layout shifts.
 * - **Aesthetics:** Aligned with site-wide themes (`glass`, `cyber`) with support for high-fidelity background effects.
 * - **Responsiveness:** Highly flexible through Tailwind width/height utility classes.
 */
const meta = {
  title: 'Components/Primitives/Skeleton',
  component: Skeleton,
  parameters: {
    design: {
      type: 'figma',
      url: 'https://www.figma.com/design/KIKPyhRdGbeBhj8dS0km2G/Avra-Design-System?node-id=31-649',
    },
    layout: 'centered',
    docs: {
      description: {
        component: 'A placeholder component used to represent content that is currently loading.',
      },
    },
  },
  tags: ['autodocs'],
  argTypes: {
    variant: {
      control: 'select',
      options: ['default', 'glass', 'cyber'],
      description: 'The visual theme of the placeholder',
      table: { category: 'Appearance' },
    },
  },
} satisfies Meta<typeof Skeleton>;

export default meta;
type Story = StoryObj<typeof meta>;

// --- STORIES ---

/**
 * Standard implementation for profile or entity headers.
 */
export const ProfileHeader: Story = {
  render: (args) => (
    <div className="flex items-center gap-6">
      <Skeleton {...args} className="size-16 rounded-full" />
      <div className="space-y-3">
        <Skeleton {...args} className="h-5 w-[200px] rounded-control" />
        <Skeleton {...args} className="h-3 w-[150px] rounded-control opacity-60" />
      </div>
    </div>
  ),
};

/**
 * Cyber variant: signal rule and Fira Code labels.
 */
export const CyberModule: Story = {
  args: {
    variant: 'cyber',
  },
  render: (args) => (
    <div className="w-[450px] space-y-8 rounded-card border border-signal/10 bg-background p-8">
      <div className="flex items-center justify-between">
        <Skeleton {...args} className="h-4 w-32" />
        <Skeleton {...args} className="h-6 w-12 rounded-full" />
      </div>
      <Skeleton {...args} className="h-32 w-full rounded-card" />
      <div className="grid grid-cols-2 gap-4">
        <Skeleton {...args} className="h-12 w-full rounded-card" />
        <Skeleton {...args} className="h-12 w-full rounded-card" />
      </div>
    </div>
  ),
};

/**
 * Immersive glass variant, ideal for placement over animated atmospheric layers.
 */
export const GlassAtmospheric: Story = {
  args: {
    variant: 'glass',
  },
  render: (args) => (
    <div className="rounded-card p-20">
      <div className="w-[350px] space-y-6">
        <Skeleton {...args} className="h-10 w-2/3 rounded-full border-rule" />
        <div className="space-y-3">
          <Skeleton {...args} className="h-3 w-full rounded-control border-rule" />
          <Skeleton {...args} className="h-3 w-full rounded-control border-rule" />
          <Skeleton {...args} className="h-3 w-1/2 rounded-control border-rule" />
        </div>
      </div>
    </div>
  ),
};

/**
 * Demonstrates a complex grid of card placeholders.
 */
export const DataGrid: Story = {
  render: () => (
    <div className="grid w-[800px] grid-cols-1 gap-8 md:grid-cols-3">
      {[1, 2, 3, 4, 5, 6].map((i) => (
        <div key={i} className="space-y-4 rounded-card border bg-card p-6">
          <Skeleton className="aspect-video w-full rounded-card" />
          <div className="space-y-2">
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-3 w-1/2 opacity-60" />
          </div>
        </div>
      ))}
    </div>
  ),
};
