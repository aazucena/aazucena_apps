import type { Meta, StoryObj } from '@storybook/react-vite';
import { Shell, ShellSidebar, ShellView, ShellHeader, ShellMain, ShellContent } from '@aazucena/ui';
import { Button, IconBox, Logo, Badge, Avatar, AvatarFallback } from '@aazucena/ui';
import {
  Activity,
  Layout,
  CogFour as Settings,
  User,
  Search,
  Zap,
  Database,
  Shield,
} from '@aazucena/icons';

/**
 * ## Engineering Standards
 * - **CDD Pattern:** Orchestral root layout suite for assembling entire application interfaces.
 * - **Responsiveness:** Features a specialized sidebar-view split with integrated scroll-management for the main viewport.
 * - **Aesthetics:** Aligned with site-wide themes (`glass`, `cyber`) featuring high-fidelity `` and dynamic border tokens.
 * - **Composition:** Fully modular parts (Sidebar, View, Header, Main, Content) for tailorable app architecture.
 */
const meta = {
  title: 'Components/Layout/Shell',
  component: Shell,
  subcomponents: {
    ShellSidebar,
    ShellView,
    ShellHeader,
    ShellMain,
    ShellContent,
  } as any,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The root application layout system. Manages primary navigation sidebars, persistent headers, and the main scrollable content area.',
      },
    },
  },
  tags: ['autodocs'],
  argTypes: {
    variant: {
      control: 'select',
      options: ['default', 'glass', 'cyber'],
      description: 'The visual theme of the overall application shell',
      table: { category: 'Appearance' },
    },
  },
} satisfies Meta<typeof Shell>;

export default meta;
type Story = StoryObj<typeof meta>;

// --- STORIES ---

/**
 * Standard implementation showing a full sidebar-driven dashboard.
 */
export const BasicDashboard: Story = {
  args: {
    variant: 'default',
  },
  render: (args) => (
    <Shell {...args}>
      <ShellSidebar className="w-72 border-r border-border bg-card p-8">
        <div className="mb-16">
          <Logo size="lg" />
        </div>
        <nav className="space-y-3">
          <Button
            variant="ghost"
            className="h-12 w-full justify-start gap-4 rounded-card bg-accent/50"
          >
            <Layout size={20} /> <span className="font-bold tracking-tight">Overview</span>
          </Button>
          <Button
            variant="ghost"
            className="h-12 w-full justify-start gap-4 rounded-card opacity-60"
          >
            <Activity size={20} /> <span className="font-bold tracking-tight">Analytics</span>
          </Button>
          <Button
            variant="ghost"
            className="h-12 w-full justify-start gap-4 rounded-card opacity-60"
          >
            <Database size={20} /> <span className="font-bold tracking-tight">Node_Registry</span>
          </Button>
        </nav>
        <div className="mt-auto border-t pt-8">
          <div className="mb-8 flex items-center gap-4 px-2">
            <Avatar className="size-10">
              <AvatarFallback>AA</AvatarFallback>
            </Avatar>
            <div className="flex flex-col leading-none">
              <span className="text-sm font-bold">Aldrin_Azucena</span>
              <span className="text-[10px] font-black text-muted-foreground uppercase">
                Level_01_Admin
              </span>
            </div>
          </div>
          <Button
            variant="outline"
            className="h-12 w-full rounded-full text-[10px] font-black tracking-widest uppercase"
          >
            <Settings size={16} /> SYSTEM_SETTINGS
          </Button>
        </div>
      </ShellSidebar>
      <ShellView>
        <ShellHeader className="justify-between px-10">
          <div className="flex items-center gap-4">
            <Badge variant="outline" animated>
              UPLINK_STABLE
            </Badge>
            <span className="text-[10px] font-black tracking-widest text-muted-foreground uppercase">
              Primary_Cluster_US_East
            </span>
          </div>
          <div className="flex items-center gap-4">
            <Button aria-label="Search" variant="ghost" size="icon" className="rounded-full">
              <Search size={18} />
            </Button>
            <Button size="sm" className="rounded-control px-6">
              New_Deployment
            </Button>
          </div>
        </ShellHeader>
        <ShellMain>
          <ShellContent maxWidth="7xl">
            <div className="space-y-12">
              <div className="flex h-40 flex-col justify-center gap-2 rounded-card border border-primary/20 px-12">
                <h1 className="text-5xl font-black tracking-tighter uppercase">
                  Intelligence_Center
                </h1>
                <p className="text-xs font-medium tracking-widest text-primary uppercase">
                  Node Management & Telemetry Ingestion
                </p>
              </div>
              <div className="grid grid-cols-1 gap-8 pb-20 md:grid-cols-3">
                {[1, 2, 3, 4, 5, 6].map((i) => (
                  <div
                    key={i}
                    className="flex h-64 items-center justify-center rounded-card border border-dashed border-border/50 bg-card text-muted-foreground"
                  >
                    <span className="text-xs font-black tracking-widest uppercase">
                      Module_Slot_0{i}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </ShellContent>
        </ShellMain>
      </ShellView>
    </Shell>
  ),
};

/**
 * High-performance cyber variant for technical terminals and system monitors.
 */
export const CyberTerminal: Story = {
  args: {
    variant: 'cyber',
  },
  render: (args) => (
    <Shell {...args}>
      <ShellSidebar className="flex w-20 flex-col items-center gap-10 border-r border-signal/20 bg-background py-10">
        <IconBox variant="cyber" size="md">
          <Activity size={20} />
        </IconBox>
        <IconBox variant="default" size="md" className="opacity-20">
          <Shield size={20} />
        </IconBox>
        <IconBox variant="default" size="md" className="opacity-20">
          <Zap size={20} />
        </IconBox>
        <div className="mt-auto">
          <IconBox variant="default" size="md" className="opacity-20">
            <Settings size={20} />
          </IconBox>
        </div>
      </ShellSidebar>
      <ShellView>
        <ShellHeader variant="cyber" className="justify-between border-signal/10 px-8">
          <div className="flex items-center gap-4">
            <span className="font-mono text-[10px] tracking-widest text-signal uppercase italic">
              // AAZUCENA_LYTICS_v1.4
            </span>
            <div className="size-1.5 animate-pulse rounded-full bg-signal" />
          </div>
          <span className="font-mono text-[9px] text-signal uppercase">ENCLAVE_AUTH: VERIFIED</span>
        </ShellHeader>
        <ShellMain className="bg-background">
          <div className="p-12 font-mono text-[11px] leading-loose text-signal">
            <p className="mb-4 text-sm font-bold text-signal uppercase">
              {'>'} SYSTEM_INITIALIZATION_COMPLETE
            </p>
            <p className="text-muted-foreground italic">
              -- established node handshake US_EAST_01 --
            </p>
            <p className="text-muted-foreground italic">-- synchronized buffer [SIZE: 1024MB] --</p>
            <p className="text-muted-foreground italic">-- security keys rotated successfully --</p>
            <p className="mt-8 text-signal">{'>'} AWAITING_INGESTION_COMMAND_</p>
          </div>
        </ShellMain>
      </ShellView>
    </Shell>
  ),
};
