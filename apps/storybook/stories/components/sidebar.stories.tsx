import type { Meta, StoryObj } from '@storybook/react-vite';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarProvider,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarGroupContent,
  SidebarTrigger,
  SidebarInset,
  SidebarBlock,
  SidebarBlockHeader,
  SidebarBlockTitle,
  SidebarBlockContent,
  SidebarBlockItem,
  SidebarMenuAction,
  SidebarMenuBadge,
  SidebarMenuSub,
  SidebarMenuSubItem,
  SidebarMenuSubButton,
} from '@aazucena/ui';
import {
  Activity,
  Layout,
  User,
  CogFour as Cog,
  Database,
  Shield,
  Globe,
  PlusCircle as Plus,
  Sparkles,
  Search,
  Zap,
  Terminal,
  MoveHorizontal,
} from '@aazucena/icons';
import { Badge, Button, Avatar, AvatarImage, AvatarFallback } from '@aazucena/ui';

/**
 * ## Engineering Standards
 * - **CDD Pattern:** Orchestral layout system for high-complexity application navigation.
 * - **UX:** Features collapsible states (`offcanvas`, `icon`), mobile-responsive drawers, and persistence.
 * - **Aesthetics:** Aligned with site-wide themes (`glass`, `cyber`) featuring high-fidelity ``.
 * - **Composition:** Extremely modular parts (Menu, Group, Block, Action, Badge) for technical dashboard assembly.
 */
const meta = {
  title: 'Components/Layout/Sidebar',
  component: Sidebar,
  subcomponents: {
    SidebarProvider,
    SidebarHeader,
    SidebarContent,
    SidebarFooter,
    SidebarGroup,
    SidebarMenu,
    SidebarMenuItem,
    SidebarMenuButton,
    SidebarBlock,
    SidebarTrigger,
    SidebarInset,
  } as any,
  parameters: {
    layout: 'fullscreen',
  },
  tags: ['autodocs'],
  decorators: [
    (Story) => (
      <SidebarProvider>
        <div className="m-10 flex h-[600px] w-full overflow-hidden rounded-card border bg-background">
          <Story />
          <SidebarInset className="flex flex-1 flex-col">
            <header className="flex h-14 items-center gap-4 border-b bg-card px-6">
              <SidebarTrigger />
              <div className="h-4 w-px bg-border" />
              <span className="text-[10px] font-black tracking-widest text-muted-foreground uppercase">
                Stage_Environment // Unit_0x7F42
              </span>
            </header>
            <div className="flex-1 overflow-auto p-8">
              <div className="space-y-8">
                <div className="flex h-32 items-center justify-center rounded-card border-2 border-dashed bg-muted/5 text-xs tracking-[0.4em] text-muted-foreground uppercase italic">
                  Viewport_Content_Area
                </div>
                <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                  {[1, 2, 3].map((i) => (
                    <div
                      key={i}
                      className="aspect-video animate-pulse rounded-card border border-border/50 bg-muted/10"
                    />
                  ))}
                </div>
              </div>
            </div>
          </SidebarInset>
        </div>
      </SidebarProvider>
    ),
  ],
} satisfies Meta<typeof Sidebar>;

export default meta;
type Story = StoryObj<typeof meta>;

// --- STORIES ---

/**
 * Standard implementation showing a multi-group navigation sidebar.
 */
export const BasicDashboard: Story = {
  render: () => (
    <Sidebar>
      <SidebarHeader className="p-6">
        <div className="flex items-center gap-3 px-2">
          <MoveHorizontal size="sm" />
          <div className="flex flex-col leading-none">
            <span className="text-sm font-black tracking-tighter uppercase">Aazucena</span>
            <span className="text-[9px] font-bold tracking-widest text-muted-foreground uppercase">
              Intelligence_Unit
            </span>
          </div>
        </div>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Core_Engineering</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton isActive tooltip="Real-time Node Dashboard">
                  <Layout />
                  <span>Overview</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton tooltip="Global Ingestion Stats">
                  <Globe />
                  <span>Telemetry</span>
                </SidebarMenuButton>
                <SidebarMenuBadge>14.2K</SidebarMenuBadge>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton tooltip="Database Clusters">
                  <Database />
                  <span>Clusters</span>
                </SidebarMenuButton>
                <SidebarMenuAction aria-label="Add project">
                  <Plus />
                </SidebarMenuAction>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup>
          <SidebarGroupLabel>Security_Enclave</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton>
                  <Shield />
                  <span>Firewall_Logs</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton>
                  <User />
                  <span>Identity_Store</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="mt-auto border-t p-6">
        <div className="mb-6 flex items-center gap-4 px-2">
          <Avatar className="size-8">
            <AvatarFallback>AA</AvatarFallback>
          </Avatar>
          <div className="flex flex-col">
            <span className="text-xs font-bold">Aldrin_A</span>
            <span className="text-[9px] text-muted-foreground">Admin_L1</span>
          </div>
        </div>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton>
              <Cog />
              <span>Settings</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  ),
};

/**
 * High-performance cyber variant featuring data blocks and technical status.
 */
export const CyberTerminal: Story = {
  args: {
    variant: 'cyber',
  },
  render: (args) => (
    <Sidebar {...args}>
      <SidebarHeader className="border-b border-signal/10 bg-signal/5 p-6">
        <div className="flex items-center gap-3 text-signal">
          <Terminal size={18} />
          <span className="font-mono text-xs font-black tracking-tighter uppercase italic">
            // SYSTEM_SHELL_V4
          </span>
        </div>
      </SidebarHeader>
      <SidebarContent className="space-y-8 p-4">
        <SidebarBlock variant="cyber">
          <SidebarBlockHeader>
            <SidebarBlockTitle className="font-mono text-[9px] tracking-[0.2em] text-signal uppercase">
              # NODE_PULSE
            </SidebarBlockTitle>
          </SidebarBlockHeader>
          <SidebarBlockContent className="space-y-3">
            <SidebarBlockItem className="border-signal/10 bg-signal/5">
              <Activity className="size-4 animate-pulse text-signal" />
              <div className="flex flex-col font-mono">
                <span className="text-[10px] font-bold text-foreground">UPLINK_US_EAST</span>
                <span className="text-[8px] text-success">STABLE // 12ms</span>
              </div>
            </SidebarBlockItem>
            <SidebarBlockItem className="border-alert/10 bg-alert/5">
              <Zap className="size-4 text-alert" />
              <div className="flex flex-col font-mono">
                <span className="text-[10px] font-bold text-alert">BUFFER_OVERFLOW</span>
                <span className="text-[8px] text-alert">CRITICAL // 0x7F</span>
              </div>
            </SidebarBlockItem>
          </SidebarBlockContent>
        </SidebarBlock>

        <SidebarGroup>
          <SidebarGroupLabel className="font-mono text-[9px] text-signal uppercase">
            # CONTROL_PLANE
          </SidebarGroupLabel>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton className="font-mono text-xs text-signal italic hover:text-signal">
                {'>'} TRACE_SIGNAL
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton className="font-mono text-xs text-signal italic hover:text-signal">
                {'>'} FLUSH_KERNEL
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="border-t border-signal/10 p-6">
        <Badge variant="cyber" animated className="w-full justify-center">
          SECURE_ENCLAVE_ACTIVE
        </Badge>
      </SidebarFooter>
    </Sidebar>
  ),
};

/**
 * Immersive glass variant, ideal for sidebars over complex atmospheric layers.
 */
export const GlassMonitor: Story = {
  args: {
    variant: 'glass',
  },
  render: (args) => (
    <Sidebar {...args} className="border-rule bg-transparent">
      <SidebarHeader className="p-8">
        <span className="text-[10px] font-black tracking-[0.4em] text-foreground uppercase">
          Environment_Intel
        </span>
      </SidebarHeader>
      <SidebarContent className="space-y-12 p-4">
        <div className="space-y-4 px-4">
          <div className="flex items-center justify-between text-[9px] font-bold tracking-widest text-muted-foreground uppercase">
            <span>Atmosphere</span>
            <span>98%</span>
          </div>
          <div className="h-1 w-full overflow-hidden rounded-full bg-state">
            <div className="h-full w-[98%] bg-panel" />
          </div>
        </div>

        <SidebarMenu className="px-2">
          {['Troposphere', 'Mesosphere', 'Exosphere'].map((layer) => (
            <SidebarMenuItem key={layer}>
              <SidebarMenuButton className="h-12 gap-4 rounded-card px-4 text-foreground transition-all hover:bg-state">
                <Globe className="size-4 opacity-40" />
                <span className="font-bold tracking-tight">{layer}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </SidebarContent>
      <SidebarFooter className="border-t border-rule p-8">
        <div className="flex items-center gap-3 text-muted-foreground">
          <div className="size-1.5 animate-pulse rounded-full bg-success" />
          <span className="font-mono text-[9px] uppercase">Status: Nominal</span>
        </div>
      </SidebarFooter>
    </Sidebar>
  ),
};
