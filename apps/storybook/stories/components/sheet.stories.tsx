import type { Meta, StoryObj } from '@storybook/react-vite';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@aazucena/ui';
import { Button, Input, Label, Badge, Avatar, AvatarFallback } from '@aazucena/ui';
import { Shield, Zap, Activity, Globe, CogFour as Settings, Terminal } from '@aazucena/icons';

/**
 * ## Engineering Standards
 * - **CDD Pattern:** Radix UI based side-drawer primitive for supplemental task flows and navigation.
 * - **UX:** Slides in from any side (Top, Bottom, Left, Right) over a scrim overlay.
 * - **Accessibility:** Traps focus and supports keyboard ESC to close; semantic title and description required.
 * - **Variants:** Supports high-fidelity `glass` and `cyber` themes with specialized `floating` and `inset` layouts.
 */
const meta = {
  title: 'Components/Primitives/Sheet',
  component: Sheet,
  subcomponents: {
    SheetTrigger,
    SheetContent,
    SheetHeader,
    SheetTitle,
    SheetDescription,
    SheetFooter,
  } as any,
  parameters: {
    design: {
      type: 'figma',
      url: 'https://www.figma.com/design/KIKPyhRdGbeBhj8dS0km2G/Avra-Design-System?node-id=23-19',
    },
    layout: 'centered',
    docs: {
      description: {
        component:
          'A content panel that slides in from the edge of the screen. Also known as a side drawer.',
      },
    },
  },
  tags: ['autodocs', 'interaction-test'],
  argTypes: {
    // Sheet root is a controlled primitive
  },
} satisfies Meta<typeof Sheet>;

export default meta;
type Story = StoryObj<typeof meta>;

// --- STORIES ---

/**
 * Standard implementation showing a user profile editor.
 */
export const Basic: Story = {
  render: () => (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="outline">Update_Profile_Metadata</Button>
      </SheetTrigger>
      <SheetContent side="right">
        <SheetHeader>
          <SheetTitle>Identity_Configuration</SheetTitle>
          <SheetDescription>
            Update your node identifiers and public encryption tokens.
          </SheetDescription>
        </SheetHeader>
        <div className="grid gap-6 py-10">
          <div className="space-y-2">
            <Label htmlFor="node-alias">NODE_ALIAS</Label>
            <Input id="node-alias" defaultValue="Aldrin_Azucena" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="uplink-id">UPLINK_ID</Label>
            <Input id="uplink-id" defaultValue="0x7F42" />
          </div>
        </div>
        <SheetFooter>
          <Button className="h-12 w-full rounded-full font-black tracking-widest uppercase">
            Commit_Changes
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  ),
};

/**
 * High-performance cyber variant with mono typography and technical status indicators.
 */
export const CyberTerminal: Story = {
  render: () => (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="cyber">
          <Activity className="mr-2 animate-pulse" /> ACCESS_NODE_CONTROLS
        </Button>
      </SheetTrigger>
      <SheetContent variant="cyber" side="left" className="font-mono">
        <SheetHeader className="mb-6 border-b border-signal/10 pb-6">
          <div className="mb-2 flex items-center gap-3 text-signal">
            <Terminal size={18} />
            <SheetTitle className="font-mono text-2xl tracking-tighter text-signal uppercase italic">
              // CORE_SHELL_V4
            </SheetTitle>
          </div>
          <SheetDescription className="text-[10px] text-signal uppercase">
            Enclave_Authorization: LEVEL_01
          </SheetDescription>
        </SheetHeader>

        <div className="space-y-8">
          <div className="space-y-4 rounded-card border border-signal/10 bg-signal/5 p-4">
            <div className="flex items-center justify-between">
              <span className="text-[10px] text-muted-foreground uppercase">Ingestion_Pulse</span>
              <Badge variant="cyber" size="xs">
                NOMINAL
              </Badge>
            </div>
            <div className="h-1 w-full overflow-hidden rounded-full bg-signal/10">
              <div className="h-full w-2/3 bg-signal" />
            </div>
          </div>

          <div className="space-y-4">
            <h4 className="text-[10px] font-black tracking-[0.3em] text-muted-foreground uppercase">
              Quick_Actions
            </h4>
            <div className="flex flex-col gap-2">
              <Button
                variant="ghost"
                size="sm"
                className="justify-start font-mono italic hover:text-signal"
              >
                {'>'} FLUSH_BUFFER
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="justify-start font-mono italic hover:text-signal"
              >
                {'>'} ROTATE_KEYS
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="justify-start font-mono italic hover:text-alert"
              >
                {'>'} EMERGENCY_REBOOT
              </Button>
            </div>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  ),
};

/**
 * Immersive glass variant using the "floating" layout preset.
 */
export const GlassFloating: Story = {
  render: () => (
    <div className="relative flex items-center justify-center overflow-hidden rounded-card p-40">
      <Sheet>
        <SheetTrigger asChild>
          <Button
            variant="glass"
            className="h-14 rounded-control border-rule bg-state px-10 font-black tracking-widest text-foreground uppercase hover:bg-panel-raised"
          >
            Inspect_Environment
          </Button>
        </SheetTrigger>
        <SheetContent
          variant="glass"
          side="right"
          layout="floating"
          className="w-[400px] border-rule text-foreground"
        >
          <SheetHeader>
            <SheetTitle className="text-3xl font-black tracking-tighter text-foreground">
              Atmospheric_Unit
            </SheetTitle>
            <SheetDescription className="text-muted-foreground">
              Real-time refraction metrics
            </SheetDescription>
          </SheetHeader>
          <div className="space-y-8 py-12">
            <div className="flex items-center gap-4">
              <div className="rounded-card border border-rule bg-state p-3">
                <Globe size={24} />
              </div>
              <div className="flex flex-col">
                <span className="text-[9px] font-black text-muted-foreground uppercase">
                  Current_Phase
                </span>
                <span className="text-sm font-bold">Mesosphere // Altitude: 62km</span>
              </div>
            </div>
            <div className="rounded-card border border-rule bg-state p-6">
              <p className="text-xs leading-relaxed text-foreground/80">
                Adaptive glass surfacing is performing within optimal parameters. Backdrop blur
                constant set to **32px**.
              </p>
            </div>
          </div>
          <SheetFooter className="mt-auto border-t border-rule pt-8">
            <Button
              variant="outline"
              className="h-12 w-full rounded-full border-rule text-[10px] font-bold tracking-widest text-foreground uppercase hover:bg-state"
            >
              Sync_Atmosphere
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </div>
  ),
};
import { within, userEvent, expect, waitFor } from 'storybook/test';

/**
 * Automated interaction test: open sheet, verify visible, close via ESC.
 */
export const InteractionTest: Story = {
  tags: ['!autodocs'],
  render: () => (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="outline">Open Sheet</Button>
      </SheetTrigger>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>Test Sheet</SheetTitle>
          <SheetDescription>Sheet interaction test</SheetDescription>
        </SheetHeader>
        <p className="mt-4 text-sm">Sheet content is visible</p>
      </SheetContent>
    </Sheet>
  ),
  play: async ({ canvasElement }: any) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: /open sheet/i }));
    // Sheet portals to body — wait for entry animation to complete
    const sheet = await within(document.body).findByRole('dialog');
    await waitFor(() => expect(sheet).toBeVisible(), { timeout: 2000 });
    // Close via ESC — Radix plays exit animation before unmounting
    await userEvent.keyboard('{Escape}');
    await waitFor(
      () => expect(within(document.body).queryByRole('dialog')).not.toBeInTheDocument(),
      { timeout: 2000 },
    );
  },
};
