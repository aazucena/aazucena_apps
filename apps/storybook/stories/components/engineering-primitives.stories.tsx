import type { Meta, StoryObj } from '@storybook/react-vite';
import { Trend } from '@aazucena/ui';
import { ThoughtTrace, ThoughtStep } from '@aazucena/ui';
import { SegmentedControl, SegmentedItem } from '@aazucena/ui';
import {
  Playback,
  PlaybackCounter,
  PlaybackControls,
  PlaybackButton,
  PlaybackActions,
} from '@aazucena/ui';
import { Stepper, Step, StepIndicator, StepLabel, StepLine } from '@aazucena/ui';
import { Dropzone } from '@aazucena/ui';
import {
  Play,
  Pause,
  ChevronLeft,
  ChevronRight,
  Refresh,
  CogFour as Settings,
} from '@aazucena/icons';
import { Button } from '@aazucena/ui';

/**
 * ## Accessibility (A11y)
 * - **Interactive Elements:** Uses standard button and input behaviors.
 * - **Semantic Markers:** Steppers and indicators use status attributes for assistive tech.
 * - **Visual Contrast:** High-contrast indicators for critical engineering states (up/down/alert).
 *
 * ## Engineering Status
 * - **Design:** `Verified`
 * - **Maturity:** `Stable`
 * - **Theme Support:** `Avra_v1`
 */
const meta = {
  title: 'Components/Data/EngineeringPrimitives',
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'A collection of low-level dashboard components specialized for engineering telemetry and AI state visualization.',
      },
    },
  },
  tags: ['autodocs', 'stable', 'a11y-verified'],
} satisfies Meta;

export default meta;

type Story = StoryObj;

/**
 * Trend indicators for showing performance delta or status changes.
 */
export const TrendIndicators: Story = {
  render: () => (
    <div className="flex items-center gap-12 rounded-card border border-dashed bg-muted/5 p-10">
      <Trend direction="up" value="+24.5%" variant="default" />
      <Trend direction="down" value="-12.2%" variant="pill" />
      <Trend direction="neutral" value="STABLE" variant="ghost" />
    </div>
  ),
};

/**
 * Visualizes AI reasoning or internal system processes as a traceable sequence.
 */
export const AIThoughtTrace: Story = {
  render: () => (
    <div className="w-96 rounded-card border border-border bg-linear-to-br from-background to-muted/20 p-8">
      <ThoughtTrace variant="ai">
        <ThoughtStep status="completed">Querying kernel metrics</ThoughtStep>
        <ThoughtStep status="completed">Analyzing buffer lag</ThoughtStep>
        <ThoughtStep status="active">Generating inference report</ThoughtStep>
        <ThoughtStep status="pending">Optimizing response</ThoughtStep>
      </ThoughtTrace>
    </div>
  ),
};

/**
 * High-density selectors for switching between models, environments, or protocols.
 */
export const ModelSelector: Story = {
  render: () => (
    <div className="space-y-8 rounded-card border bg-panel p-10 dark:bg-background">
      <div className="space-y-2">
        <h4 className="ml-4 text-[10px] font-black tracking-widest text-muted-foreground uppercase">
          Primary_Engine
        </h4>
        <SegmentedControl variant="default">
          <SegmentedItem value="gpt4" isActive>
            GPT_4O
          </SegmentedItem>
          <SegmentedItem value="claude">CLAUDE_3.5</SegmentedItem>
          <SegmentedItem value="llama">LLAMA_3</SegmentedItem>
        </SegmentedControl>
      </div>

      <div className="space-y-2">
        <h4 className="ml-4 font-mono text-[10px] tracking-widest text-signal uppercase italic">
          // RUNTIME_ENVIRONMENT
        </h4>
        <SegmentedControl variant="cyber">
          <SegmentedItem value="stable" isActive variant="cyber">
            STABLE
          </SegmentedItem>
          <SegmentedItem value="experimental" variant="cyber">
            EXPERIMENTAL
          </SegmentedItem>
        </SegmentedControl>
      </div>
    </div>
  ),
};

/**
 * Standardized stepper for multi-stage system initializations or workflows.
 */
export const StepSequence: Story = {
  render: () => (
    <div className="w-[600px] space-y-12 rounded-card border bg-muted/10 p-10">
      <Stepper>
        <Step status="completed">
          <StepIndicator index={0} status="completed" />
          <StepLabel>Initialize</StepLabel>
          <StepLine status="completed" />
        </Step>
        <Step status="active">
          <StepIndicator index={1} status="active" />
          <StepLabel>Ingest</StepLabel>
          <StepLine status="active" />
        </Step>
        <Step status="pending">
          <StepIndicator index={2} status="pending" />
          <StepLabel>Complete</StepLabel>
        </Step>
      </Stepper>
    </div>
  ),
};

/**
 * Controller for playing back telemetry streams or simulated agent trajectories.
 */
export const PlaybackController: Story = {
  render: () => (
    <div className="w-[800px] rounded-card border bg-background p-10">
      <Playback variant="cyber">
        <PlaybackCounter current={42} total={120} />
        <PlaybackControls>
          <PlaybackButton aria-label="Previous">
            <ChevronLeft size={16} />
          </PlaybackButton>
          <PlaybackButton aria-label="Pause" active>
            <Pause size={16} />
          </PlaybackButton>
          <PlaybackButton aria-label="Next">
            <ChevronRight size={16} />
          </PlaybackButton>
        </PlaybackControls>
        <PlaybackActions>
          <Button aria-label="Refresh" variant="ghost" size="icon" className="text-signal">
            <Refresh size={16} />
          </Button>
          <Button aria-label="Settings" variant="ghost" size="icon" className="text-signal">
            <Settings size={16} />
          </Button>
        </PlaybackActions>
      </Playback>
    </div>
  ),
};

/**
 * File dropzone specialized for ingesting large telemetry datasets or logs.
 */
export const SignalIngestion: Story = {
  render: () => (
    <div className="w-[500px] p-10">
      <Dropzone />
    </div>
  ),
};
