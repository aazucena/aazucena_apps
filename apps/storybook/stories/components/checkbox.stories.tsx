import type { Meta, StoryObj } from '@storybook/react-vite';
import { Checkbox } from '@aazucena/ui';
import { Label } from '@aazucena/ui';
import { within, userEvent, expect } from 'storybook/test';

/**
 * ## Engineering Standards
 * - **Pattern:** Radix UI based primitive for boolean selection.
 * - **Accessibility:** Uses standard `aria-checked` states and maintains focus rings for keyboard users.
 * - **Design:** Supports a `cyber` variant (signal rule, Fira Code labels).
 * - **State:** Handles `checked`, `unchecked`, `indeterminate`, and `disabled` states.
 */
const meta = {
  title: 'Components/Primitives/Checkbox',
  component: Checkbox,
  parameters: {
    design: {
      type: 'figma',
      url: 'https://www.figma.com/design/KIKPyhRdGbeBhj8dS0km2G/Avra-Design-System?node-id=20-19',
    },
    layout: 'centered',
    docs: {
      description: {
        component: 'A control that allows the user to toggle between checked and unchecked states.',
      },
    },
  },
  tags: ['autodocs'],
  argTypes: {
    variant: {
      control: 'select',
      options: ['default', 'cyber'],
      description: 'The visual style of the checkbox',
      table: { category: 'Appearance' },
    },
    disabled: {
      control: 'boolean',
      description: 'Prevents interaction',
      table: { category: 'State' },
    },
    checked: {
      control: 'boolean',
      description: 'The checked state of the checkbox',
      table: { category: 'State' },
    },
  },
} satisfies Meta<typeof Checkbox>;

export default meta;
type Story = StoryObj<typeof meta>;

// --- STORIES ---

/**
 * The standard checkbox implementation with a label.
 */
export const Basic: Story = {
  args: {
    variant: 'default',
  },
  render: (args) => (
    <div className="flex items-center gap-3">
      <Checkbox {...args} id="terms" />
      <Label htmlFor="terms" className="cursor-pointer">
        Accept terms and conditions
      </Label>
    </div>
  ),
};

/**
 * Cyber variant: signal rule and Fira Code labels.
 */
export const Cyber: Story = {
  args: {
    variant: 'cyber',
  },
  render: (args) => (
    <div className="flex items-center gap-3 rounded-card border border-rule bg-background p-6">
      <Checkbox {...args} id="cyber-lock" />
      <Label
        htmlFor="cyber-lock"
        className="cursor-pointer font-mono text-[10px] tracking-widest text-signal"
      >
        ENCRYPT_PAYLOAD_VOLUME
      </Label>
    </div>
  ),
};

/**
 * Demonstrates the checkbox in a disabled state.
 */
export const Disabled: Story = {
  args: {
    disabled: true,
    checked: true,
  },
  render: (args) => (
    <div className="flex items-center gap-3">
      <Checkbox {...args} id="disabled-opt" />
      <Label htmlFor="disabled-opt" className="opacity-50">
        Locked Configuration
      </Label>
    </div>
  ),
};

/**
 * Multiple checkboxes in a vertical group for selection lists.
 */
export const Checklist: Story = {
  render: () => (
    <div className="w-64 space-y-4 rounded-card border bg-muted/5 p-6">
      <h4 className="mb-4 text-[10px] font-black tracking-[0.2em] text-muted-foreground uppercase">
        MODULE_SUBSCRIPTION
      </h4>
      <div className="group flex items-center justify-between">
        <Label
          htmlFor="c1"
          className="cursor-pointer text-xs transition-colors group-hover:text-primary"
        >
          Telemetry_Core
        </Label>
        <Checkbox id="c1" defaultChecked />
      </div>
      <div className="group flex items-center justify-between">
        <Label
          htmlFor="c2"
          className="cursor-pointer text-xs transition-colors group-hover:text-primary"
        >
          AI_Orchestrator
        </Label>
        <Checkbox id="c2" />
      </div>
      <div className="group flex items-center justify-between">
        <Label
          htmlFor="c3"
          className="cursor-pointer text-xs transition-colors group-hover:text-primary"
        >
          Edge_Ingestion
        </Label>
        <Checkbox id="c3" defaultChecked />
      </div>
    </div>
  ),
};

/**
 * Automated interaction test: click to check, click to uncheck, Space key.
 */
export const InteractionTest: Story = {
  tags: ['!autodocs'],
  render: () => (
    <div className="flex items-center gap-3">
      <Checkbox id="interaction-test" />
      <Label htmlFor="interaction-test" className="cursor-pointer">
        Toggle me
      </Label>
    </div>
  ),
  play: async ({ canvasElement }: any) => {
    const canvas = within(canvasElement);
    const checkbox = canvas.getByRole('checkbox');
    await expect(checkbox).not.toBeChecked();
    await userEvent.click(checkbox);
    await expect(checkbox).toBeChecked();
    await userEvent.click(checkbox);
    await expect(checkbox).not.toBeChecked();
    // Space key toggle
    checkbox.focus();
    await userEvent.keyboard(' ');
    await expect(checkbox).toBeChecked();
  },
};
