import React, { useRef } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import {
  ChartContainer,
  ChartHeader,
  ChartTitle,
  ChartDescription,
  ChartContent,
  ChartFooter,
  ChartExportControl,
  categorical,
} from '@aazucena/visualizations';

/**
 * ## Engineering Standards
 * - **Composable slots:** `ChartContainer` → `ChartHeader` → `ChartContent` → `ChartFooter` follow the
 *   Radix/ShadCN composition pattern. Each sub-component is a styled `forwardRef` div.
 * - **ChartExportControl:** Standalone export button with SVG/PNG/CSV download support.
 *   Requires an `svgRef` pointing to the chart SVG — disabled gracefully when ref is null.
 * - **asChild:** Container and ExportControl support Radix `Slot` composition via `asChild` prop.
 */
const meta = {
  title: 'Charts & Graphs/Overview/Primitives',
  parameters: {
    design: {
      type: 'figma',
      url: 'https://www.figma.com/design/KIKPyhRdGbeBhj8dS0km2G/Avra-Design-System?node-id=194-247',
    },
    layout: 'padded',
    docs: {
      description: {
        component:
          'Composable building blocks that all chart components use internally. Use these to build custom chart layouts.',
      },
    },
  },
  tags: ['autodocs', 'no-vitest'],
  decorators: [
    (Story) => (
      <div className="w-full">
        <Story />
      </div>
    ),
  ],
} satisfies Meta;

export default meta;

// ---------------------------------------------------------------------------
// ChartContainer — empty
// ---------------------------------------------------------------------------

export const ContainerDefault: StoryObj = {
  render: () => (
    <ChartContainer className="h-48">
      <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
        Empty ChartContainer
      </div>
    </ChartContainer>
  ),
};

// ---------------------------------------------------------------------------
// Composed Layout — full anatomy
// ---------------------------------------------------------------------------

export const ComposedLayout: StoryObj = {
  render: () => (
    <ChartContainer>
      <ChartHeader>
        <div>
          <ChartTitle>System Metrics</ChartTitle>
          <ChartDescription>Real-time performance overview</ChartDescription>
        </div>
      </ChartHeader>
      <ChartContent className="h-48">
        <div className="flex h-full items-center justify-center rounded-control border-2 border-dashed border-border/30 text-sm text-muted-foreground">
          Chart SVG renders here
        </div>
      </ChartContent>
      <ChartFooter>
        <div className="flex items-center gap-4 text-xs text-muted-foreground">
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-signal" />
            Series A
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-success" />
            Series B
          </span>
        </div>
      </ChartFooter>
    </ChartContainer>
  ),
};

// ---------------------------------------------------------------------------
// ChartExportControl — standalone
// ---------------------------------------------------------------------------

function ExportControlDemo() {
  const svgRef = useRef<SVGSVGElement>(null);

  return (
    <div className="flex flex-col items-center gap-4 p-8">
      <svg ref={svgRef} width={200} height={100} className="rounded border border-border/50">
        <rect x={10} y={10} width={80} height={80} fill={categorical[0]} rx={8} />
        <rect x={110} y={30} width={80} height={60} fill={categorical[1]} rx={8} />
      </svg>
      <ChartExportControl svgRef={svgRef} fileName="demo-export" />
    </div>
  );
}

export const ExportControl: StoryObj = {
  render: () => <ExportControlDemo />,
};
