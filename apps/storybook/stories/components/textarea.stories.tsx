import type { Meta, StoryObj } from '@storybook/react-vite';
import { Textarea } from '@aazucena/ui';
import { Label, Badge, Button } from '@aazucena/ui';
import { Terminal, Shield, Zap, Activity } from '@aazucena/icons';
import { within, userEvent, expect } from 'storybook/test';

/**
 * ## Engineering Standards
 * - **CDD Pattern:** Atomic input primitive for multi-line text-based data entry.
 * - **Accessibility:** Supports standard HTML textarea attributes; focus rings and error states are visually distinct.
 * - **Design:** Includes high-fidelity `glass` and `cyber` variants aligned with the atmospheric design system.
 * - **UX:** Features `min-h-[60px]` base height and standard padding scales for consistent text flow.
 */
const meta = {
  title: 'Components/Primitives/Textarea',
  component: Textarea,
  parameters: {
    design: {
      type: 'figma',
      url: 'https://www.figma.com/design/KIKPyhRdGbeBhj8dS0km2G/Avra-Design-System?node-id=16-9',
    },
    layout: 'centered',
    docs: {
      description: {
        component:
          'A versatile multi-line input component for long-form text, code snippets, or system logs.',
      },
    },
  },
  tags: ['autodocs', 'interaction-test'],
  argTypes: {
    variant: {
      control: 'select',
      options: ['default', 'glass', 'cyber'],
      description: 'The visual theme of the input',
      table: { category: 'Appearance' },
    },
    disabled: {
      control: 'boolean',
      description: 'Prevents user interaction',
      table: { category: 'State' },
    },
    rows: {
      control: 'number',
      description: 'Initial number of visible lines',
      table: { category: 'Layout' },
    },
  },
} satisfies Meta<typeof Textarea>;

export default meta;
type Story = StoryObj<typeof meta>;

// --- STORIES ---

/**
 * Standard implementation for general feedback or messages.
 */
export const Basic: Story = {
  args: {
    placeholder: 'Enter detailed message here...',
    variant: 'default',
    rows: 4,
  },
  render: (args) => (
    <div className="w-[450px] space-y-3">
      <Label className="font-bold tracking-tight">Full_Message_Content</Label>
      <Textarea {...args} className="rounded-card border-rule" />
    </div>
  ),
};

/**
 * Cyber variant: signal rule and Fira Code labels.
 */
export const CyberTerminal: Story = {
  args: {
    variant: 'cyber',
    placeholder: 'PASTE_SIGNAL_TRACE...',
    rows: 6,
    className: 'font-mono text-xs uppercase tracking-widest',
  },
  render: (args) => (
    <div className="w-[500px] rounded-card border border-signal/10 bg-background p-8">
      <div className="mb-6 flex items-center gap-3">
        <Terminal className="size-4 animate-pulse text-signal" />
        <span className="font-mono text-[10px] tracking-[0.3em] text-signal uppercase">
          // KERNEL_INPUT_SHELL
        </span>
      </div>
      <Textarea {...args} />
      <div className="mt-6 flex items-center justify-between">
        <p className="font-mono text-[9px] text-signal uppercase italic">Awaiting_Secure_Uplink</p>
        <Button variant="cyber" size="sm">
          TRANSMIT
        </Button>
      </div>
    </div>
  ),
};

/**
 * Immersive glass variant, ideal for placement over cinematic backgrounds.
 */
export const GlassAtmospheric: Story = {
  args: {
    variant: 'glass',
    placeholder: 'Document your architectural philosophy...',
    rows: 5,
  },
  render: (args) => (
    <div className="rounded-card p-20">
      <div className="w-[450px] space-y-4">
        <div className="flex items-center justify-between">
          <Badge variant="outline" className="border-rule bg-state text-foreground">
            ATMOSPHERE_V1
          </Badge>
          <div className="size-2 animate-pulse rounded-full bg-success" />
        </div>
        <Textarea
          {...args}
          className="rounded-card border-rule bg-state p-6 text-foreground placeholder:text-foreground/40"
        />
      </div>
    </div>
  ),
};

/**
 * Visual feedback for textarea in a disabled state.
 */
export const Disabled: Story = {
  args: {
    'aria-label': 'Locked buffer',
    disabled: true,
    value:
      'SYSTEM_LOCK_ACTIVE: Unauthorized access to this buffer is prohibited by Security_Enclave_V4.',
    variant: 'cyber',
    rows: 3,
  },
  render: (args) => (
    <div className="w-[400px]">
      <Textarea {...args} />
    </div>
  ),
};
/**
 * Automated interaction test: type in textarea, verify value updates.
 */
export const InteractionTest: Story = {
  tags: ['!autodocs'],
  render: (args) => (
    <div className="w-80">
      <Textarea {...args} placeholder="Type your message..." />
    </div>
  ),
  play: async ({ canvasElement }: any) => {
    const canvas = within(canvasElement);
    const textarea = canvas.getByRole('textbox');
    await userEvent.type(textarea, 'Hello from interaction test');
    await expect(textarea).toHaveValue('Hello from interaction test');
    await userEvent.clear(textarea);
    await expect(textarea).toHaveValue('');
  },
};
