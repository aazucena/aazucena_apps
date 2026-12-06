import type { Meta, StoryObj } from '@storybook/react-vite';
import {
  Kanban,
  KanbanBoard,
  KanbanCard,
  KanbanContent,
  KanbanHeader,
  KanbanLane,
} from '@aazucena/ui';
import { Badge, Button, Avatar, AvatarFallback } from '@aazucena/ui';
import {
  Activity,
  CogFour as Settings,
  Plus,
  Dots as MoreHorizontal,
  Shield,
  Zap,
} from '@aazucena/icons';

/**
 * ## Engineering Standards
 * - **CDD Pattern:** Orchestral layout suite for project management and technical task tracking.
 * - **UX:** Features smooth horizontal "Board" scrolling with click-and-drag panning support.
 * - **Aesthetics:** Aligned with site-wide themes (`glass`, `cyber`) with support for high-impact card elevation.
 * - **Responsiveness:** Automatically adapts lane width for mobile vs desktop viewing.
 * - **Composition:** Fully modular parts (Board, Lane, Header, Content, Card) for flexible board assembly.
 */
const meta = {
  title: 'Components/Layout/Kanban',
  component: Kanban,
  subcomponents: {
    KanbanBoard,
    KanbanLane,
    KanbanHeader,
    KanbanContent,
    KanbanCard,
  } as any,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'A full-featured Kanban board system. Supports multiple lanes, drag-to-scroll, and high-fidelity technical task cards.',
      },
    },
  },
  tags: ['autodocs'],
  argTypes: {
    variant: {
      control: 'select',
      options: ['default', 'cyber'],
      description: 'The visual theme of the board',
      table: { category: 'Appearance' },
    },
  },
} satisfies Meta<typeof Kanban>;

export default meta;
type Story = StoryObj<typeof meta>;

// --- STORIES ---

/**
 * Standard project management implementation with multiple status lanes.
 */
export const Basic: Story = {
  render: () => (
    <div className="m-10 h-[600px] w-full overflow-hidden rounded-card border bg-panel dark:bg-background">
      <Kanban>
        <div className="flex items-center justify-between border-b bg-panel-raised p-8 dark:bg-panel">
          <h2 className="text-2xl font-black tracking-tighter uppercase">Project_Timeline</h2>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" className="rounded-full">
              Filter
            </Button>
            <Button size="sm" className="rounded-full">
              New_Task
            </Button>
          </div>
        </div>
        <KanbanBoard>
          <KanbanLane>
            <KanbanHeader>
              <div className="mb-4 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-black tracking-widest text-muted-foreground uppercase">
                    To_Do
                  </span>
                  <Badge variant="secondary" size="xs">
                    3
                  </Badge>
                </div>
                <Button aria-label="Add" variant="ghost" size="icon" className="size-6">
                  <Plus size={14} />
                </Button>
              </div>
            </KanbanHeader>
            <KanbanContent>
              <KanbanCard>
                <h3 className="mb-3 text-xs font-bold tracking-tight uppercase">
                  Optimize_ClickHouse_Ingestion
                </h3>
                <div className="flex items-center justify-between">
                  <Badge variant="outline" size="xs">
                    HIGH_PRIO
                  </Badge>
                  <Avatar className="size-5">
                    <AvatarFallback className="text-[8px]">AA</AvatarFallback>
                  </Avatar>
                </div>
              </KanbanCard>
              <KanbanCard>
                <h3 className="mb-3 text-xs font-bold tracking-tight uppercase">
                  Refactor_Design_Tokens
                </h3>
                <Badge variant="outline" size="xs">
                  PHASE_4
                </Badge>
              </KanbanCard>
            </KanbanContent>
          </KanbanLane>

          <KanbanLane className="border-primary/10 bg-primary/5">
            <KanbanHeader>
              <div className="mb-4 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-black tracking-widest text-primary uppercase">
                    In_Progress
                  </span>
                  <div className="size-1.5 animate-pulse rounded-full bg-primary" />
                </div>
              </div>
            </KanbanHeader>
            <KanbanContent>
              <KanbanCard className="border-primary/20 shadow-primary/5">
                <h3 className="mb-3 text-xs font-bold tracking-tight text-primary uppercase">
                  Establish_Uplink_Protocols
                </h3>
                <p className="mb-4 text-[10px] text-muted-foreground italic">
                  Defining secure node handshake sequence.
                </p>
                <div className="flex -space-x-2">
                  <Avatar className="size-5 border-2 border-background">
                    <AvatarFallback className="text-[8px]">U1</AvatarFallback>
                  </Avatar>
                  <Avatar className="size-5 border-2 border-background">
                    <AvatarFallback className="text-[8px]">U2</AvatarFallback>
                  </Avatar>
                </div>
              </KanbanCard>
            </KanbanContent>
          </KanbanLane>

          <KanbanLane>
            <KanbanHeader>
              <div className="mb-4 flex items-center gap-2">
                <span className="text-[10px] font-black tracking-widest text-muted-foreground uppercase">
                  Validation
                </span>
              </div>
            </KanbanHeader>
            <KanbanContent>
              <KanbanCard className="opacity-40 grayscale">
                <h3 className="text-xs font-bold tracking-tight uppercase line-through">
                  Fix_Preloader_Lag
                </h3>
              </KanbanCard>
            </KanbanContent>
          </KanbanLane>
        </KanbanBoard>
      </Kanban>
    </div>
  ),
};

/**
 * High-performance cyber variant for technical incident tracking.
 */
export const CyberTerminal: Story = {
  args: {
    variant: 'cyber',
  },
  render: (args) => (
    <div className="m-10 h-[500px] w-full overflow-hidden rounded-card border border-signal/10 bg-background">
      <Kanban {...args}>
        <div className="border-b border-signal/10 bg-signal/5 p-6">
          <div className="flex items-center gap-3">
            <Activity className="size-4 animate-pulse text-signal" />
            <span className="font-mono text-xs text-signal uppercase italic">
              // INCIDENT_TRACKER_v2
            </span>
          </div>
        </div>
        <KanbanBoard>
          <KanbanLane variant="cyber">
            <KanbanHeader>
              <h3 className="mb-4 font-mono text-[10px] tracking-[0.2em] text-signal uppercase">
                # SECTOR_0x7F
              </h3>
            </KanbanHeader>
            <KanbanContent>
              <KanbanCard className="group border-signal/20 bg-signal/5 text-signal hover:border-signal">
                <div className="mb-3 flex items-start justify-between">
                  <h4 className="font-mono text-[11px] font-black text-signal uppercase">
                    KERNEL_SYNC_ERROR
                  </h4>
                  <Shield size={14} className="text-alert" />
                </div>
                <p className="font-mono text-[9px] text-muted-foreground uppercase">
                  Trace: BUFFER_OVERFLOW_01
                </p>
              </KanbanCard>
              <KanbanCard className="group border-signal/20 bg-signal/5 text-signal hover:border-signal">
                <h4 className="font-mono text-[11px] font-black text-signal uppercase">
                  PULSE_LAG_DETECTION
                </h4>
                <div className="mt-4 flex items-center gap-2">
                  <Badge variant="cyber" size="xs">
                    MONITORING
                  </Badge>
                  <span className="font-mono text-[9px] text-signal">Lat: 142ms</span>
                </div>
              </KanbanCard>
            </KanbanContent>
          </KanbanLane>

          <KanbanLane variant="cyber" className="opacity-40">
            <KanbanHeader>
              <h3 className="mb-4 font-mono text-[10px] tracking-[0.2em] uppercase">
                # ARCHIVE_READ
              </h3>
            </KanbanHeader>
            <KanbanContent>
              <KanbanCard className="border-rule bg-state font-mono text-foreground">
                <h4 className="text-[11px] font-black uppercase line-through">AUTH_BYPASS_FIX</h4>
              </KanbanCard>
            </KanbanContent>
          </KanbanLane>
        </KanbanBoard>
      </Kanban>
    </div>
  ),
};

/**
 * Immersive glass variant, ideal for placement over animated atmospheric layers.
 */
export const GlassBoard: Story = {
  render: () => (
    <div className="relative h-[600px] w-full overflow-hidden p-10">
      <div className="absolute inset-0 bg-scrim" />
      <Kanban className="relative z-10 h-full">
        <KanbanBoard className="h-full">
          {['Alpha_Layer', 'Beta_Layer', 'Gamma_Layer'].map((layer, i) => (
            <KanbanLane key={i} variant="glass" className="h-full border-rule bg-state">
              <KanbanHeader className="mb-6 border-b border-rule pb-6">
                <div className="flex items-center justify-between">
                  <h3 className="text-xl font-black tracking-tighter text-foreground uppercase">
                    {layer}
                  </h3>
                  <Zap className="size-4 animate-pulse text-signal" />
                </div>
              </KanbanHeader>
              <KanbanContent>
                {Array.from({ length: 3 }).map((_, j) => (
                  <KanbanCard
                    key={j}
                    className="border-rule bg-state text-foreground shadow-none transition-colors hover:bg-panel-raised"
                  >
                    <h4 className="text-sm font-bold opacity-90">Telemetry_Unit_0{j + 1}</h4>
                    <p className="mt-2 font-mono text-[10px] tracking-widest text-muted-foreground uppercase">
                      Status: Syncing...
                    </p>
                  </KanbanCard>
                ))}
              </KanbanContent>
            </KanbanLane>
          ))}
        </KanbanBoard>
      </Kanban>
    </div>
  ),
};
