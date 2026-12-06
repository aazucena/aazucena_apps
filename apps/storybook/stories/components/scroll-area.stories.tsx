import type { Meta, StoryObj } from '@storybook/react-vite';
import { ScrollArea, ScrollBar, Badge } from '@aazucena/ui';
import { Separator } from '@aazucena/ui';
import { Database, Terminal, Shield, Zap, Activity } from '@aazucena/icons';

/**
 * ## Engineering Standards
 * - **Pattern:** Radix UI based primitive for custom scrollbars across all platforms.
 * - **Accessibility:** Built with standard ARIA roles; supports keyboard navigation and preserves native touch physics.
 * - **UX:** Features cross-browser consistent scrollbars that hide automatically when not in use.
 * - **Design:** Optimized for technical contexts like terminal outputs, metadata lists, and property sidebars.
 */
const meta = {
  title: 'Components/Primitives/ScrollArea',
  component: ScrollArea,
  subcomponents: { ScrollBar } as any,
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'A custom scroll area for providing consistent cross-browser scrolling behavior and high-fidelity technical styling.',
      },
    },
  },
  tags: ['autodocs'],
} satisfies Meta<typeof ScrollArea>;

export default meta;
type Story = StoryObj<typeof meta>;

const mockLogs = Array.from({ length: 50 }).map((_, i) => ({
  id: `0x7F${i.toString(16).padStart(2, '0')}`,
  status: i % 5 === 4 ? 'FAILED' : 'STABLE',
  message: `Synchronizing node telemetry unit ${i + 1}...`,
}));

// --- STORIES ---

/**
 * Standard implementation showing a list of version tags.
 */
export const Basic: Story = {
  render: () => (
    <ScrollArea className="h-72 w-64 rounded-card border bg-card">
      <div className="p-6">
        <h4 className="mb-6 text-[10px] font-black tracking-[0.2em] text-muted-foreground uppercase">
          System_Registry
        </h4>
        <div className="space-y-4">
          {Array.from({ length: 20 }).map((_, i) => (
            <div key={i} className="flex flex-col gap-1">
              <div className="text-sm font-bold">v1.2.0-beta.{20 - i}</div>
              <Separator className="opacity-50" />
            </div>
          ))}
        </div>
      </div>
    </ScrollArea>
  ),
};

/**
 * High-performance cyber variant for technical terminals and system logs.
 */
export const CyberTerminal: Story = {
  render: () => (
    <div className="rounded-card border border-signal/10 bg-background p-8">
      <ScrollArea className="h-80 w-[500px] font-mono">
        <div className="space-y-3 p-4">
          <div className="mb-6 flex items-center gap-3 text-signal">
            <Terminal className="size-4 animate-pulse" />
            <span className="text-xs font-black tracking-widest uppercase">
              // KERNEL_INGESTION_LOG
            </span>
          </div>
          {mockLogs.map((log, i) => (
            <div key={log.id} className="flex gap-4 text-[10px] tracking-tighter">
              <span className="text-muted-foreground">
                [14:35:{String(i % 60).padStart(2, '0')}]
              </span>
              <span className={log.status === 'FAILED' ? 'text-alert' : 'text-signal'}>
                {log.id}
              </span>
              <span className="text-muted-foreground uppercase">{log.status}</span>
              <span className="truncate text-muted-foreground">{log.message}</span>
            </div>
          ))}
        </div>
        <ScrollBar className="bg-signal/5" />
      </ScrollArea>
    </div>
  ),
};

/**
 * Demonstrates horizontal scrolling for carousels or wide data tables.
 */
export const Horizontal: Story = {
  render: () => (
    <div className="w-[600px] rounded-card border bg-muted/5 p-8">
      <ScrollArea className="w-full pb-4">
        <div className="flex w-max gap-6 px-2">
          {['Alpha', 'Beta', 'Gamma', 'Delta', 'Epsilon', 'Zeta', 'Eta', 'Theta'].map((name, i) => (
            <div
              key={i}
              className="flex h-32 w-48 flex-col justify-between rounded-card border bg-card p-6"
            >
              <div className="flex items-start justify-between">
                <Database className="size-5 text-primary" />
                <Badge variant="outline" size="xs">
                  UNIT_{i + 1}
                </Badge>
              </div>
              <span className="font-black tracking-tighter uppercase">{name}_Sector</span>
            </div>
          ))}
        </div>
        <ScrollBar orientation="horizontal" />
      </ScrollArea>
    </div>
  ),
};

/**
 * Immersive glass variant, ideal for overlays over animated backgrounds.
 */
export const GlassMonitor: Story = {
  render: () => (
    <div className="rounded-card p-20">
      <ScrollArea className="h-64 w-80 rounded-card border-rule glass text-foreground">
        <div className="space-y-6 p-6">
          <div className="flex items-center gap-3 opacity-60">
            <Activity className="size-4" />
            <span className="text-[10px] font-black tracking-[0.3em] uppercase">
              Active_Trajectories
            </span>
          </div>
          {Array.from({ length: 10 }).map((_, i) => (
            <div
              key={i}
              className="flex items-center justify-between border-b border-rule pb-4 last:border-0"
            >
              <span className="text-xs font-bold">Orbit_TRJ_{i + 1}</span>
              <div className="size-1.5 animate-pulse rounded-full bg-success" />
            </div>
          ))}
        </div>
      </ScrollArea>
    </div>
  ),
};
