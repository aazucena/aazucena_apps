import type { Meta, StoryObj } from '@storybook/react-vite';
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@aazucena/ui';
import { Terminal, Layout, Activity, Database } from '@aazucena/icons';

/**
 * ## Engineering Standards
 * - **Pattern:** Fluid panel primitive built on `react-resizable-panels`.
 * - **UX:** Features click-and-drag handles with optional visual "Grip" indicators. Supports persistence via `autoSaveId`.
 * - **Design:** Optimized for complex technical layouts like IDEs, dashboard sidebars, and analytical monitors.
 * - **Composition:** Fully modular parts (Group, Panel, Handle) for tailorable layout distribution.
 */
const meta: Meta<typeof ResizablePanelGroup> = {
  title: 'Components/Layout/Resizable',
  component: ResizablePanelGroup,
  subcomponents: { ResizablePanel, ResizableHandle },
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'A robust layout system for creating resizable multi-panel interfaces. Supports horizontal and vertical orientations with high-fidelity technical styling.',
      },
    },
  },
  tags: ['autodocs', 'no-vitest'],
  argTypes: {
    orientation: {
      control: 'radio',
      options: ['horizontal', 'vertical'],
      description: 'The primary axis of the panel group',
      table: { category: 'Layout' },
    },
  },
};

export default meta;
type Story = StoryObj<typeof meta>;

// --- STORIES ---

/**
 * Standard horizontal implementation, ideal for sidebar + main content patterns.
 */
export const Basic: Story = {
  args: {
    orientation: 'horizontal',
  },
  render: (args) => (
    <div className="h-[400px] w-[800px] overflow-hidden rounded-card border bg-card">
      <ResizablePanelGroup {...args}>
        <ResizablePanel defaultSize={25} minSize={20}>
          <div className="flex h-full flex-col gap-4 bg-muted/20 p-6">
            <div className="flex items-center gap-2 text-muted-foreground">
              <Layout size={14} />
              <span className="text-[10px] font-black tracking-widest uppercase">Navigation</span>
            </div>
            <div className="space-y-2">
              <div className="h-2 w-2/3 rounded bg-current/10" />
              <div className="h-2 w-1/2 rounded bg-current/10" />
              <div className="h-2 w-3/4 rounded bg-current/10" />
            </div>
          </div>
        </ResizablePanel>
        <ResizableHandle withHandle />
        <ResizablePanel defaultSize={75}>
          <div className="flex h-full flex-col items-center justify-center space-y-4 p-12 text-center">
            <div className="rounded-full bg-primary/10 p-4">
              <Activity className="size-8 animate-pulse text-primary" />
            </div>
            <h3 className="text-xl font-black tracking-tighter uppercase">Main_Stage_Area</h3>
            <p className="max-w-xs text-xs text-muted-foreground">
              Primary visualization and telemetry processing environment.
            </p>
          </div>
        </ResizablePanel>
      </ResizablePanelGroup>
    </div>
  ),
};

/**
 * High-performance cyber variant for technical terminals and system monitors.
 */
export const TechnicalIDE: Story = {
  args: {
    orientation: 'horizontal',
  },
  render: () => (
    <div className="h-[500px] w-[900px] overflow-hidden rounded-card border border-signal/10 bg-background">
      <ResizablePanelGroup orientation="horizontal">
        <ResizablePanel defaultSize={20} minSize={15}>
          <div className="flex h-full flex-col border-r border-rule p-4">
            <span className="mb-4 font-mono text-[9px] text-signal uppercase">Files_Expl</span>
            <div className="space-y-2">
              {[1, 2, 3].map((i) => (
                <div key={i} className="flex items-center gap-2 font-mono text-[10px] text-signal">
                  <Database size={12} /> NODE_0{i}.LOG
                </div>
              ))}
            </div>
          </div>
        </ResizablePanel>
        <ResizableHandle className="bg-state" />
        <ResizablePanel defaultSize={80}>
          <ResizablePanelGroup orientation="vertical">
            <ResizablePanel defaultSize={70}>
              <div className="flex h-full items-center justify-center p-6 font-mono text-xs text-signal">
                <div className="flex items-center gap-3">
                  <Terminal className="animate-pulse" />
                  <span>// UPLINK_CORE_STABLE_0x7F42</span>
                </div>
              </div>
            </ResizablePanel>
            <ResizableHandle className="bg-state" withHandle />
            <ResizablePanel defaultSize={30}>
              <div className="flex h-full flex-col bg-signal/5 p-4">
                <span className="mb-2 font-mono text-[9px] text-signal uppercase">
                  Diagnostic_Console
                </span>
                <p className="font-mono text-[10px] text-success">{'>'} ALL_SYSTEMS_NOMINAL</p>
                <p className="mt-1 font-mono text-[10px] text-signal">
                  {'>'} Waiting for signal sync...
                </p>
              </div>
            </ResizablePanel>
          </ResizablePanelGroup>
        </ResizablePanel>
      </ResizablePanelGroup>
    </div>
  ),
};

/**
 * Demonstrates a complex three-column layout.
 */
export const ThreeColumn: Story = {
  args: {
    orientation: 'horizontal',
  },
  render: () => (
    <div className="h-[300px] w-[900px] overflow-hidden rounded-card border bg-card">
      <ResizablePanelGroup orientation="horizontal">
        <ResizablePanel defaultSize={20} className="bg-muted/30">
          <div className="flex h-full items-center justify-center p-4">
            <span className="text-[10px] font-bold text-muted-foreground uppercase">Sidebar_L</span>
          </div>
        </ResizablePanel>
        <ResizableHandle />
        <ResizablePanel defaultSize={60}>
          <div className="flex h-full items-center justify-center p-4">
            <span className="text-[10px] font-bold uppercase">Main_Center_Content</span>
          </div>
        </ResizablePanel>
        <ResizableHandle />
        <ResizablePanel defaultSize={20} className="bg-muted/30">
          <div className="flex h-full items-center justify-center p-4">
            <span className="text-[10px] font-bold text-muted-foreground uppercase">Sidebar_R</span>
          </div>
        </ResizablePanel>
      </ResizablePanelGroup>
    </div>
  ),
};
