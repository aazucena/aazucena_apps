import type { Meta, StoryObj } from '@storybook/react-vite';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@aazucena/ui';
import { Button, Badge, ReactionChip } from '@aazucena/ui';
import { Shield, Zap, Activity, Globe, Plus, InfoCircle as Info } from '@aazucena/icons';

/**
 * ## Engineering Standards
 * - **Pattern:** Radix UI based primitive for supplemental contextual information.
 * - **UX:** Features smooth `fade-in` and `zoom-in` animations with smart positioning via `sideOffset`.
 * - **Accessibility:** Uses standard ARIA attributes for managing visibility; non-interactive content by default.
 * - **Variants:** Supports high-fidelity `glass` and `cyber` themes.
 * - **Performance:** Lightweight portal-based implementation to avoid z-index and overflow issues.
 */
const meta = {
  title: 'Components/Primitives/Tooltip',
  component: Tooltip,
  subcomponents: { TooltipTrigger, TooltipContent, TooltipProvider } as any,
  parameters: {
    design: {
      type: 'figma',
      url: 'https://www.figma.com/design/KIKPyhRdGbeBhj8dS0km2G/Avra-Design-System?node-id=16-48',
    },
    layout: 'centered',
  },
  tags: ['autodocs', 'interaction-test'],
  argTypes: {
    delayDuration: {
      control: 'number',
      description: 'The duration from when the mouse enters the trigger until the tooltip opens.',
      table: { category: 'Behavior', defaultValue: { summary: '700' } },
    },
    disableHoverableContent: {
      control: 'boolean',
      description: 'Prevents content from being hoverable',
      table: { category: 'Behavior' },
    },
  },
  decorators: [
    (Story) => (
      <TooltipProvider delayDuration={200}>
        <Story />
      </TooltipProvider>
    ),
  ],
} satisfies Meta<typeof Tooltip>;

export default meta;
type Story = StoryObj<typeof meta>;

// --- STORIES ---

/**
 * Standard implementation for providing quick hints on icons.
 */
export const Basic: Story = {
  render: () => (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="outline" size="icon" className="rounded-card">
          <Plus size={18} />
          <span className="sr-only">New_Project</span>
        </Button>
      </TooltipTrigger>
      <TooltipContent>
        <p>Create_New_Node</p>
      </TooltipContent>
    </Tooltip>
  ),
};

/**
 * Cyber variant: signal rule and Fira Code labels.
 */
export const CyberTerminal: Story = {
  render: () => (
    <Tooltip>
      <TooltipTrigger asChild>
        <div className="group flex cursor-help items-center gap-3 rounded-card border border-signal/10 bg-background p-4">
          <Activity size={16} className="text-signal" />
          <span className="font-mono text-xs text-signal group-hover:text-signal">
            UPLINK_US_EAST
          </span>
        </div>
      </TooltipTrigger>
      <TooltipContent variant="cyber" side="top" className="p-4 font-mono">
        <div className="space-y-2">
          <div className="flex justify-between gap-8 text-[9px] font-black text-signal uppercase italic">
            <span># BUFFER_SYNC</span>
            <Badge variant="cyber" size="xs">
              NOMINAL
            </Badge>
          </div>
          <p className="text-[10px] text-signal">Ingestion rate: 450 packets/s</p>
        </div>
      </TooltipContent>
    </Tooltip>
  ),
};

/**
 * Immersive glass variant, ideal for placement over cinematic backgrounds.
 */
export const GlassAtmospheric: Story = {
  render: () => (
    <div className="relative flex items-center justify-center overflow-hidden rounded-card p-40">
      <div className="absolute inset-0 bg-scrim" />
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            aria-label="More info"
            className="text-foreground transition-opacity hover:opacity-80"
          >
            <Info size={24} />
          </button>
        </TooltipTrigger>
        <TooltipContent
          variant="glass"
          side="bottom"
          className="w-64 border-rule p-4 text-foreground"
        >
          <div className="flex flex-col gap-2">
            <h4 className="font-black tracking-tighter uppercase">Atmospheric_Unit</h4>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Real-time environmental monitoring with adaptive frosted surfaces and backdrop blur.
            </p>
          </div>
        </TooltipContent>
      </Tooltip>
    </div>
  ),
};

/**
 * Demonstrates various positioning options.
 */
export const Positioning: Story = {
  render: () => (
    <div className="grid grid-cols-2 gap-12">
      <Tooltip>
        <TooltipTrigger asChild>
          <Button variant="outline">Top</Button>
        </TooltipTrigger>
        <TooltipContent side="top">Tooltip_Top</TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button variant="outline">Bottom</Button>
        </TooltipTrigger>
        <TooltipContent side="bottom">Tooltip_Bottom</TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button variant="outline">Left</Button>
        </TooltipTrigger>
        <TooltipContent side="left">Tooltip_Left</TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button variant="outline">Right</Button>
        </TooltipTrigger>
        <TooltipContent side="right">Tooltip_Right</TooltipContent>
      </Tooltip>
    </div>
  ),
};
import { within, userEvent, expect, waitFor } from 'storybook/test';

/**
 * Automated interaction test: hover trigger to reveal tooltip.
 */
export const InteractionTest: Story = {
  tags: ['!autodocs'],
  render: () => (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="outline" aria-label="Help">
          Help
        </Button>
      </TooltipTrigger>
      <TooltipContent>
        <p>Tooltip is visible</p>
      </TooltipContent>
    </Tooltip>
  ),
  play: async ({ canvasElement }: any) => {
    const canvas = within(canvasElement);
    const trigger = canvas.getByRole('button', { name: /help/i });
    // Hover to show tooltip
    await userEvent.hover(trigger);
    // Use role="tooltip" to avoid matching multiple text nodes
    const tip = await within(document.body).findByRole('tooltip');
    await waitFor(() => expect(tip).toBeVisible(), { timeout: 2000 });
    // Move away
    await userEvent.unhover(trigger);
  },
};

const arrowStory = (side: 'top' | 'bottom'): Story => ({
  tags: ['!autodocs'],
  render: () => (
    <div className="px-40 py-32">
      <Tooltip>
        <TooltipTrigger asChild>
          <ReactionChip emoji="👍" />
        </TooltipTrigger>
        <TooltipContent side={side} arrow>
          Rates my answer. I won&apos;t ask about it.
        </TooltipContent>
      </Tooltip>
    </div>
  ),
  play: async ({ canvasElement }: any) => {
    const chip = within(canvasElement).getByRole('button', { name: '👍 reaction' });
    await userEvent.tab();
    await expect(chip).toHaveFocus();
    const tip = await within(document.body).findByRole('tooltip');
    await waitFor(() => expect(tip).toBeVisible(), { timeout: 2000 });
    const content = document.body.querySelector('[data-side]') as HTMLElement;
    await waitFor(() => expect(content.getAttribute('data-side')).toBe(side));
    const arrow = document.body.querySelector('[data-slot="tooltip-arrow"]') as SVGElement;
    await expect(arrow).not.toBeNull();
    // Let the enter animation settle before measuring
    await new Promise((r) => setTimeout(r, 400));
    const c = chip.getBoundingClientRect();
    const b = content.getBoundingClientRect();
    const a = arrow.getBoundingClientRect();
    const mid = a.left + a.width / 2;
    await expect(mid).toBeGreaterThanOrEqual(c.left);
    await expect(mid).toBeLessThanOrEqual(c.right);
    if (side === 'top') {
      await expect(b.bottom).toBeLessThanOrEqual(c.top);
      await expect(a.bottom).toBeLessThanOrEqual(c.top + 1);
      await expect(a.top).toBeGreaterThanOrEqual(b.bottom - 2);
    } else {
      await expect(b.top).toBeGreaterThanOrEqual(c.bottom);
      await expect(a.top).toBeGreaterThanOrEqual(c.bottom - 1);
      await expect(a.bottom).toBeLessThanOrEqual(b.top + 2);
    }
  },
});

/**
 * Optional pointer above the trigger: `arrow` draws a pointer filled like the box. The chip tooltips use it.
 */
export const WithArrow: Story = arrowStory('top');

/**
 * The mirror case: the box below the trigger, the pointer on its top edge.
 */
export const WithArrowBottom: Story = arrowStory('bottom');

/**
 * Without `arrow` the tooltip has no pointer (the default).
 */
export const WithoutArrow: Story = {
  tags: ['!autodocs'],
  render: () => (
    <div className="p-16">
      <Tooltip>
        <TooltipTrigger asChild>
          <ReactionChip emoji="😂" />
        </TooltipTrigger>
        <TooltipContent side="top">I&apos;ll ask what you meant in my next reply.</TooltipContent>
      </Tooltip>
    </div>
  ),
  play: async ({ canvasElement }: any) => {
    await userEvent.tab();
    const tip = await within(document.body).findByRole('tooltip');
    await waitFor(() => expect(tip).toBeVisible(), { timeout: 2000 });
    await expect(document.body.querySelector('[data-slot="tooltip-arrow"]')).toBeNull();
  },
};
