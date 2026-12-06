import type { Meta, StoryObj } from '@storybook/react-vite';
import { Logo } from '@aazucena/ui';

/**
 * ## Engineering Standards
 * - **CDD Pattern:** Atomic brand primitive for universal site identification.
 * - **Accessibility:** Built with standard `role="img"` and supports `aria-label` for semantic screen reader recognition.
 * - **UX:** Features hover-triggered scale and rotation feedback for interactive depth.
 * - **Design:** `cyber` renders the mark in signal with a mono wordmark.
 * - **Architecture:** Leverages centralized SVG constants from the `@aazucena/design-system`.
 */
const meta = {
  title: 'Components/Identity/Logo',
  component: Logo,
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'The primary brand mark for the project. Features multiple visual variants, size presets, and interactive hover states.',
      },
    },
  },
  tags: ['autodocs'],
  argTypes: {
    variant: {
      control: 'select',
      options: ['main', 'alt', 'white', 'cyber'],
      description: 'The visual theme and color palette',
      table: { category: 'Appearance' },
    },
    size: {
      control: 'select',
      options: ['xs', 'sm', 'default', 'lg', 'xl', '2xl'],
      description: 'Standard size presets',
      table: { category: 'Appearance' },
    },
    logoType: {
      control: 'radio',
      options: ['main', 'alt'],
      description: 'The SVG path variation',
      table: { category: 'Content' },
    },
    hover: {
      control: 'boolean',
      description: 'Enable scale and rotation on hover',
      table: { category: 'Behavior' },
    },
  },
} satisfies Meta<typeof Logo>;

export default meta;
type Story = StoryObj<typeof meta>;

// --- STORIES ---

/**
 * Standard implementation using the primary brand color.
 */
export const Basic: Story = {
  args: {
    variant: 'main',
    size: 'default',
    hover: true,
  },
};

/**
 * Cyber variant: signal rule and Fira Code labels.
 */
export const Cyber: Story = {
  args: {
    ...Basic.args,
    variant: 'cyber',
    size: 'xl',
  },
  render: (args) => (
    <div className="flex justify-center rounded-card border border-signal/10 bg-background p-12">
      <Logo {...args} />
    </div>
  ),
};

/**
 * Demonstrates the range of available size presets.
 */
export const Sizes: Story = {
  render: () => (
    <div className="flex items-end gap-8">
      <div className="space-y-2 text-center">
        <Logo size="xs" />
        <p className="font-mono text-[10px] text-muted-foreground">XS</p>
      </div>
      <div className="space-y-2 text-center">
        <Logo size="sm" />
        <p className="font-mono text-[10px] text-muted-foreground">SM</p>
      </div>
      <div className="space-y-2 text-center">
        <Logo size="default" />
        <p className="font-mono text-[10px] text-muted-foreground">DEFAULT</p>
      </div>
      <div className="space-y-2 text-center">
        <Logo size="lg" />
        <p className="font-mono text-[10px] text-muted-foreground">LG</p>
      </div>
      <div className="space-y-2 text-center">
        <Logo size="xl" />
        <p className="font-mono text-[10px] text-muted-foreground">XL</p>
      </div>
      <div className="space-y-2 text-center">
        <Logo size="2xl" />
        <p className="font-mono text-[10px] text-muted-foreground">2XL</p>
      </div>
    </div>
  ),
};

/**
 * Alternative logo mark variation.
 */
export const AltMark: Story = {
  args: {
    logoType: 'alt',
    size: 'xl',
    variant: 'main',
  },
};

/**
 * White variant for placement over dark or high-contrast backgrounds.
 */
export const OnDark: Story = {
  args: {
    variant: 'white',
    size: 'xl',
  },
  render: (args) => (
    <div className="flex justify-center rounded-card border border-rule bg-background p-12">
      <Logo {...args} />
    </div>
  ),
};
