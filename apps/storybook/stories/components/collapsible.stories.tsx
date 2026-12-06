import type { Meta, StoryObj } from '@storybook/react-vite';
import type React from 'react';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@aazucena/ui';
import { Button } from '@aazucena/ui';
import { ChevronDown, CogFour as Cog, InfoCircle as Info } from '@aazucena/icons';
import { useState } from 'react';
import { within, userEvent, expect } from 'storybook/test';

/**
 * ## Engineering Standards
 * - **Pattern:** Radix UI primitive for progressive disclosure.
 * - **UX:** Smooth height transitions (requires `data-[state=open]:animate-collapsible-down`).
 * - **Accessibility:** Uses standard ARIA attributes for expanding/collapsing content.
 * - **Design:** Optimized for technical settings, logs, and metadata inspection panels.
 */
const meta = {
  title: 'Components/Primitives/Collapsible',
  component: Collapsible,
  subcomponents: { CollapsibleTrigger, CollapsibleContent } as any,
  parameters: {
    design: {
      type: 'figma',
      url: 'https://www.figma.com/design/KIKPyhRdGbeBhj8dS0km2G/Avra-Design-System?node-id=22-95',
    },
    layout: 'centered',
    docs: {
      description: {
        component:
          'An interactive component which can be expanded or collapsed. Useful for secondary information or high-density technical interfaces.',
      },
    },
  },
  tags: ['autodocs', 'interaction-test'],
  argTypes: {
    open: {
      control: 'boolean',
      description: 'The controlled open state',
      table: { category: 'State' },
    },
    disabled: {
      control: 'boolean',
      description: 'Prevents interaction',
      table: { category: 'State' },
    },
  },
} satisfies Meta<React.ComponentPropsWithoutRef<typeof Collapsible>>;

export default meta;
type Story = StoryObj<typeof meta>;

// --- STORIES ---

/**
 * Standard implementation showing a system initialization log.
 */
export const Basic: Story = {
  render: () => {
    const [isOpen, setIsOpen] = useState(false);

    return (
      <Collapsible open={isOpen} onOpenChange={setIsOpen} className="w-[400px] space-y-2">
        <div className="flex items-center justify-between space-x-4 rounded-card border bg-muted/30 px-4 py-2">
          <div className="flex items-center gap-3">
            <Cog className="animate-spin-slow size-4 opacity-40" />
            <h4 className="text-[10px] font-black tracking-[0.3em] text-muted-foreground uppercase italic">
              SYSTEM_BOOT_LOG
            </h4>
          </div>
          <CollapsibleTrigger asChild>
            <Button variant="ghost" size="icon" className="size-8">
              <ChevronDown
                className={`transition-transform duration-300 ${isOpen ? 'rotate-180' : ''}`}
              />
              <span className="sr-only">Toggle</span>
            </Button>
          </CollapsibleTrigger>
        </div>

        <div className="rounded-card border border-border bg-muted/10 px-4 py-3 font-mono text-[10px] opacity-80">
          {'>'} INITIALIZING_KERNEL... [OK]
        </div>

        <CollapsibleContent className="space-y-2 overflow-hidden duration-300 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95">
          <div className="rounded-card border border-border bg-muted/10 px-4 py-3 font-mono text-[10px] opacity-80">
            {'>'} MOUNTING_VIRTUAL_VOLUMES... [OK]
          </div>
          <div className="rounded-card border border-border bg-muted/10 px-4 py-3 font-mono text-[10px] opacity-80">
            {'>'} ESTABLISHING_ENCRYPTED_TUNNEL... [OK]
          </div>
        </CollapsibleContent>
      </Collapsible>
    );
  },
};

/**
 * Used for expanding technical details within a specification card.
 */
export const DetailInspection: Story = {
  render: () => {
    const [isOpen, setIsOpen] = useState(false);

    return (
      <div className="w-[450px] rounded-card border bg-card p-8">
        <div className="mb-6 flex items-start justify-between">
          <div>
            <h3 className="text-lg font-black tracking-tighter">NODE_TRANSCEIVER</h3>
            <p className="text-xs text-muted-foreground">Standard Signal Processor v4</p>
          </div>
          <div className="rounded-control bg-success/10 p-2">
            <div className="size-2 animate-pulse rounded-full bg-success" />
          </div>
        </div>

        <Collapsible open={isOpen} onOpenChange={setIsOpen}>
          <div className="mb-4 flex items-center justify-between px-1 text-[10px] font-bold tracking-widest text-muted-foreground uppercase">
            <span>Core_Metrics</span>
            <CollapsibleTrigger asChild>
              <button className="flex items-center gap-1 transition-colors hover:text-primary">
                {isOpen ? 'Hide' : 'Inspect'} <Info size={12} />
              </button>
            </CollapsibleTrigger>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="rounded-card border bg-muted p-3">
              <p className="text-[9px] text-muted-foreground uppercase">Bandwidth</p>
              <p className="text-lg font-black">1.2 Gbps</p>
            </div>
            <div className="rounded-card border bg-muted p-3">
              <p className="text-[9px] text-muted-foreground uppercase">Latency</p>
              <p className="text-lg font-black text-signal">12ms</p>
            </div>
          </div>

          <CollapsibleContent className="overflow-hidden pt-4 duration-300 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0">
            <div className="space-y-3 rounded-card border-2 border-dashed bg-muted/20 p-4">
              <div className="flex justify-between font-mono text-[10px]">
                <span className="text-muted-foreground uppercase">Packet_Loss</span>
                <span className="text-success">0.0001%</span>
              </div>
              <div className="flex justify-between font-mono text-[10px]">
                <span className="text-muted-foreground uppercase">Signal_Jitter</span>
                <span className="text-signal">0.42ms</span>
              </div>
              <div className="flex justify-between font-mono text-[10px]">
                <span className="text-muted-foreground uppercase">Auth_Status</span>
                <span className="font-bold text-primary">VERIFIED</span>
              </div>
            </div>
          </CollapsibleContent>
        </Collapsible>
      </div>
    );
  },
};

/**
 * Automated interaction test: click to expand, verify content visible, click to collapse.
 */
export const InteractionTest: Story = {
  tags: ['!autodocs'],
  render: () => {
    const [isOpen, setIsOpen] = useState(false);
    return (
      <Collapsible open={isOpen} onOpenChange={setIsOpen} className="w-[400px] space-y-2">
        <div className="flex items-center justify-between space-x-4 rounded-card border bg-muted/30 px-4 py-2">
          <h4 className="text-sm font-semibold">System Log</h4>
          <CollapsibleTrigger asChild>
            <Button variant="ghost" size="icon" className="size-8" aria-label="Toggle system log">
              <ChevronDown
                className={`transition-transform duration-300 ${isOpen ? 'rotate-180' : ''}`}
              />
            </Button>
          </CollapsibleTrigger>
        </div>
        <CollapsibleContent>
          <div className="rounded-card border px-4 py-3 font-mono text-sm">
            Hidden content revealed
          </div>
        </CollapsibleContent>
      </Collapsible>
    );
  },
  play: async ({ canvasElement }: any) => {
    const canvas = within(canvasElement);
    const trigger = canvas.getByRole('button', { name: /toggle system log/i });
    // Content should not be visible initially
    await expect(canvas.queryByText('Hidden content revealed')).not.toBeInTheDocument();
    // Click to expand
    await userEvent.click(trigger);
    await expect(canvas.getByText('Hidden content revealed')).toBeVisible();
    // Click to collapse
    await userEvent.click(trigger);
  },
};
