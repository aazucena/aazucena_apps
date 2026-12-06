import type { Meta, StoryObj } from '@storybook/react-vite';
import { Popover, PopoverContent, PopoverTrigger, PopoverAnchor } from '@aazucena/ui';
import { Button, Input, Label, Badge } from '@aazucena/ui';
import { CogFour as Cog, Activity, Shield, Zap, Globe, InfoCircle as Info } from '@aazucena/icons';

/**
 * ## Engineering Standards
 * - **Pattern:** Radix UI based primitive for small informational or interactive overlays.
 * - **UX:** Features sequential animations (`fade-in`, `zoom-in`) and smart positioning via `sideOffset`.
 * - **Accessibility:** Built-in focus management and keyboard ESC to close; essential for context-specific actions.
 * - **Variants:** Supports high-fidelity `glass` and `cyber` themes.
 */
type PopoverStoryArgs = React.ComponentProps<typeof Popover> & {
  variant?: 'default' | 'glass' | 'cyber';
  side?: 'top' | 'bottom' | 'left' | 'right';
};

const meta = {
  title: 'Components/Primitives/Popover',
  component: Popover,
  subcomponents: { PopoverTrigger, PopoverContent, PopoverAnchor } as any,
  parameters: {
    design: {
      type: 'figma',
      url: 'https://www.figma.com/design/KIKPyhRdGbeBhj8dS0km2G/Avra-Design-System?node-id=23-6',
    },
    layout: 'centered',
    docs: {
      description: {
        component:
          'A robust popover component for displaying content relative to a trigger element. Ideal for small settings, help text, or tool palettes.',
      },
    },
  },
  tags: ['autodocs', 'interaction-test'],
  argTypes: {
    variant: {
      control: 'select',
      options: ['default', 'glass', 'cyber'],
      description: 'The visual theme of the popover content',
      table: { category: 'Appearance' },
    },
    side: {
      control: 'select',
      options: ['top', 'bottom', 'left', 'right'],
      description: 'The preferred side for positioning',
      table: { category: 'Layout' },
    },
  },
} satisfies Meta<PopoverStoryArgs>;

export default meta;
type Story = StoryObj<PopoverStoryArgs>;

// --- STORIES ---

/**
 * Standard implementation showing a quick settings panel.
 */
export const Basic: Story = {
  render: () => (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline">Layer_Settings</Button>
      </PopoverTrigger>
      <PopoverContent className="w-80 rounded-card p-6">
        <div className="space-y-6">
          <div className="space-y-1">
            <h4 className="text-sm font-black tracking-tighter uppercase">Visual_Coordinates</h4>
            <p className="text-[10px] text-muted-foreground uppercase">
              Configure spatial distribution.
            </p>
          </div>
          <div className="space-y-4">
            <div className="grid grid-cols-3 items-center gap-4">
              <Label htmlFor="width" className="text-[10px] font-bold">
                WIDTH
              </Label>
              <Input id="width" defaultValue="100%" className="col-span-2 h-8 text-xs" />
            </div>
            <div className="grid grid-cols-3 items-center gap-4">
              <Label htmlFor="height" className="text-[10px] font-bold">
                HEIGHT
              </Label>
              <Input id="height" defaultValue="300px" className="col-span-2 h-8 text-xs" />
            </div>
          </div>
          <Button size="sm" className="w-full rounded-control text-[10px] font-bold uppercase">
            Apply_Coordinates
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  ),
};

/**
 * Cyber variant: signal rule and Fira Code labels.
 */
export const CyberSpec: Story = {
  render: () => (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="cyber">
          <Cog className="animate-spin-slow mr-2" /> CONFIG_OVERRIDE
        </Button>
      </PopoverTrigger>
      <PopoverContent variant="cyber" side="right" className="w-72 p-6 font-mono">
        <div className="space-y-6">
          <div className="mb-2 flex items-center gap-2 text-signal">
            <Activity size={14} className="animate-pulse" />
            <span className="text-[10px] font-black tracking-tighter uppercase italic">
              // KERNEL_PARAMETERS
            </span>
          </div>
          <div className="space-y-4">
            <div className="space-y-2">
              <div className="flex justify-between text-[10px] uppercase">
                <span className="text-muted-foreground">Signal_Gain</span>
                <span className="text-signal">85.4%</span>
              </div>
              <div className="h-1 overflow-hidden rounded-full bg-signal/10">
                <div className="h-full w-[85%] bg-signal" />
              </div>
            </div>
            <div className="space-y-2">
              <div className="flex justify-between text-[10px] uppercase">
                <span className="text-muted-foreground">Uplink_Buffer</span>
                <span className="text-success">0ms</span>
              </div>
              <div className="h-1 overflow-hidden rounded-full bg-success/10">
                <div className="h-full w-full bg-success" />
              </div>
            </div>
          </div>
          <div className="flex items-center justify-between border-t border-signal/10 pt-4">
            <span className="text-[9px] text-muted-foreground uppercase">Protection_Layer</span>
            <Badge variant="cyber" size="xs">
              LOCKED
            </Badge>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  ),
};

/**
 * Immersive glass variant, ideal for placement over complex backgrounds.
 */
export const GlassInfo: Story = {
  render: () => (
    <div className="rounded-card p-20">
      <Popover>
        <PopoverTrigger asChild>
          <button className="flex items-center gap-2 text-foreground transition-opacity hover:opacity-80">
            <Info size={20} />{' '}
            <span className="text-xs font-black tracking-widest uppercase">Environment_Intel</span>
          </button>
        </PopoverTrigger>
        <PopoverContent variant="glass" side="top" className="w-80 border-rule text-foreground">
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="rounded-control bg-state p-2">
                <Globe size={16} />
              </div>
              <h4 className="font-black tracking-tighter uppercase">Atmospheric_Unit</h4>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Active telemetry indicates nominal refraction across all frosted surfaces. Backdrop
              blur is performing within optimal parameters.
            </p>
            <div className="flex items-center justify-between pt-2">
              <span className="text-[9px] font-bold text-muted-foreground uppercase">
                Phase: EXOSPHERE
              </span>
              <div className="size-1.5 rounded-full bg-success" />
            </div>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  ),
};
import { within, userEvent, expect, waitFor } from 'storybook/test';

/**
 * Automated interaction test: click trigger to open popover, verify content, close via ESC.
 */
export const InteractionTest: Story = {
  tags: ['!autodocs'],
  render: () => (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline">Open Popover</Button>
      </PopoverTrigger>
      <PopoverContent aria-label="Popover details" className="w-64 p-4">
        <p className="text-sm">Popover content is visible</p>
      </PopoverContent>
    </Popover>
  ),
  play: async ({ canvasElement }: any) => {
    const canvas = within(canvasElement);
    const trigger = canvas.getByRole('button', { name: /open popover/i });
    // Open popover
    await userEvent.click(trigger);
    // Popover portals to body — wait for entry animation to complete
    const content = await within(document.body).findByText('Popover content is visible');
    await waitFor(() => expect(content).toBeVisible(), { timeout: 2000 });
    // Close via ESC
    await userEvent.keyboard('{Escape}');
  },
};
