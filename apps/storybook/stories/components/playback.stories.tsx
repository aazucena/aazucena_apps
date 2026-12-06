import type { Meta, StoryObj } from '@storybook/react-vite';
import {
  Playback,
  PlaybackActions,
  PlaybackButton,
  PlaybackControls,
  PlaybackCounter,
} from '@aazucena/ui';
import {
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  CogFour as Cog,
  Refresh,
  Activity,
  Globe,
} from '@aazucena/icons';
import { Button, Badge } from '@aazucena/ui';
import { useState } from 'react';

/**
 * ## Engineering Standards
 * - **CDD Pattern:** Layout suite for temporal data control (Trajectory playback, System logs, Audio).
 * - **UX:** Features specialized counters with zero-padding and state-aware primary action buttons.
 * - **Aesthetics:** Aligned with site-wide themes (`glass`, `cyber`) with support for technical status indicators.
 * - **Composition:** Fully modular parts (Counter, Controls, Actions) for flexible sequential navigation.
 */
const meta = {
  title: 'Components/Actions/Playback',
  component: Playback,
  subcomponents: {
    PlaybackCounter,
    PlaybackControls,
    PlaybackButton,
    PlaybackActions,
  } as any,
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'A playback control bar for navigating sequential data or temporal streams. Optimized for analytical terminals and technical walkthroughs.',
      },
    },
  },
  tags: ['autodocs'],
  argTypes: {
    variant: {
      control: 'select',
      options: ['default', 'glass', 'cyber'],
      description: 'The visual theme of the control bar',
      table: { category: 'Appearance' },
    },
  },
} satisfies Meta<typeof Playback>;

export default meta;
type Story = StoryObj<typeof meta>;

// --- STORIES ---

/**
 * Standard implementation for navigating a sequence of steps or logs.
 */
export const Basic: Story = {
  render: () => {
    const [current, setCurrent] = useState(12);
    return (
      <div className="w-[800px] overflow-hidden rounded-card border">
        <Playback>
          <PlaybackCounter current={current} total={45} />
          <PlaybackControls>
            <PlaybackButton onClick={() => setCurrent(Math.max(0, current - 1))}>
              <ChevronLeft />
            </PlaybackButton>
            <PlaybackButton aria-label="Pause" active>
              <Pause />
            </PlaybackButton>
            <PlaybackButton onClick={() => setCurrent(Math.min(45, current + 1))}>
              <ChevronRight />
            </PlaybackButton>
          </PlaybackControls>
          <PlaybackActions>
            <div className="mr-4 flex items-center gap-2">
              <Activity size={14} className="text-success" />
              <span className="text-[10px] font-black text-muted-foreground uppercase">
                Uplink_Active
              </span>
            </div>
            <Button aria-label="Refresh" variant="ghost" size="icon" className="size-8">
              <Refresh size={14} />
            </Button>
            <Button aria-label="Settings" variant="ghost" size="icon" className="size-8">
              <Cog size={14} />
            </Button>
          </PlaybackActions>
        </Playback>
        <div className="flex h-40 items-center justify-center bg-muted/10 text-xs tracking-widest text-muted-foreground uppercase italic">
          Content_Sequence_Stage
        </div>
      </div>
    );
  },
};

/**
 * Cyber variant: signal rule and Fira Code labels.
 */
export const CyberTerminal: Story = {
  args: {
    variant: 'cyber',
  },
  render: (args) => (
    <div className="w-[800px] overflow-hidden rounded-card border border-signal/10 bg-background">
      <Playback {...args}>
        <PlaybackCounter current={1} total={10} className="text-signal" />
        <PlaybackControls>
          <PlaybackButton aria-label="Play" variant="cyber">
            <Play size={16} />
          </PlaybackButton>
        </PlaybackControls>
        <div className="ml-4 flex-1 animate-pulse font-mono text-[10px] tracking-widest text-signal uppercase">
          AWAITING_ROOT_ACCESS_
        </div>
        <PlaybackActions>
          <Badge variant="cyber" size="xs">
            NODE_0x7F
          </Badge>
        </PlaybackActions>
      </Playback>
      <div className="flex h-32 flex-col justify-center bg-signal/5 p-8">
        <div className="h-1 w-full overflow-hidden rounded-full bg-signal/10">
          <div className="h-full w-1/10 bg-signal" />
        </div>
      </div>
    </div>
  ),
};

/**
 * Immersive glass variant, ideal for floating overlays on top of animated layers.
 */
export const GlassMonitor: Story = {
  args: {
    variant: 'glass',
  },
  render: (args) => (
    <div className="relative overflow-hidden rounded-card p-20">
      <div className="absolute inset-0 bg-scrim" />
      <div className="relative z-10 w-[700px]">
        <Playback {...args} className="rounded-t-card border-rule">
          <PlaybackCounter current={42} total={100} className="text-foreground" />
          <PlaybackControls>
            <PlaybackButton aria-label="Previous" className="text-foreground hover:bg-state">
              <ChevronLeft />
            </PlaybackButton>
            <PlaybackButton
              aria-label="Play"
              active
              className="bg-panel text-foreground hover:bg-panel-raised"
            >
              <Play />
            </PlaybackButton>
            <PlaybackButton aria-label="Next" className="text-foreground hover:bg-state">
              <ChevronRight />
            </PlaybackButton>
          </PlaybackControls>
          <PlaybackActions>
            <Badge variant="outline" className="border-rule text-foreground">
              LIVE_TRACK
            </Badge>
          </PlaybackActions>
        </Playback>
        <div className="flex h-32 items-center justify-center rounded-b-card border-t-0 border-rule glass">
          <Globe className="animate-spin-slow size-12 text-muted-foreground" />
        </div>
      </div>
    </div>
  ),
};
