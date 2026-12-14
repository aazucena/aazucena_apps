import React, { forwardRef, useMemo } from 'react';
import { ArrowRight } from '@aazucena/icons';
import { cn } from '@aazucena/utils';
import { useTelemetryConfig } from '@aazucena/context';
import { NEURAL_MAP_FALLBACK_NODES } from '@aazucena/constants';
import { NeuralNode } from './NeuralNode';
import { useNeuralSchema } from '../hooks/useNeuralSchema';

export interface NeuralMapProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Array of trajectory steps with rewards */
  steps: any[];
  /** Current active step index */
  currentStepIndex: number;
  /** Optional graph structure (nodes/edges) override */
  graphData?: { nodes: any[]; edges: any[] };
}

export const NeuralMap = forwardRef<HTMLDivElement, NeuralMapProps>(
  ({ steps, currentStepIndex, graphData: initialGraphData, className, ...props }, ref) => {
    const { baseUrl, secretKey } = useTelemetryConfig();
    const graphData = useNeuralSchema({ baseUrl, secretKey, initialGraphData });

    const nodes = useMemo(() => {
      if (graphData.nodes.length > 0) return graphData.nodes;
      return NEURAL_MAP_FALLBACK_NODES;
    }, [graphData]);

    return (
      <div
        ref={ref}
        role="region"
        aria-label="Neural map"
        tabIndex={0}
        className={cn(
          'relative flex h-full w-full scrollbar-none items-center justify-start gap-4 overflow-x-auto overflow-y-hidden p-6 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--signal) sm:justify-center lg:gap-8',
          className,
        )}
        {...props}
      >
        <div
          className="pointer-events-none absolute sticky inset-0 left-0 opacity-[0.05] dark:opacity-[0.03]"
          style={{
            backgroundImage: 'radial-gradient(circle, currentColor 1px, transparent 1px)',
            backgroundSize: '32px 32px',
          }}
        />

        <div className="flex min-w-max items-center gap-4 px-4 lg:gap-8">
          {nodes.map((node, i) => {
            const isActive = i === currentStepIndex;
            const isCompleted = i < currentStepIndex;

            const stepData = steps[i];
            const isFailed = stepData && stepData.reward < 0;

            return (
              <React.Fragment key={node.id}>
                <NeuralNode
                  type={node.id}
                  label={node.label}
                  isActive={isActive}
                  isCompleted={isCompleted}
                  isFailed={isFailed}
                />
                {i < nodes.length - 1 && (
                  <div className="flex shrink-0 flex-col items-center">
                    <ArrowRight
                      size={16}
                      className={
                        isFailed
                          ? 'text-(--alert)'
                          : i < currentStepIndex
                            ? 'text-(--success)'
                            : 'text-(--rule-strong)'
                      }
                    />
                  </div>
                )}
              </React.Fragment>
            );
          })}
        </div>
      </div>
    );
  },
);

NeuralMap.displayName = 'NeuralMap';
