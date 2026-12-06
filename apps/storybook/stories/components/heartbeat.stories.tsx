import type { Meta, StoryObj } from '@storybook/react-vite';
import {
  Status,
  StatusDot,
  StatusLabel,
  HeartbeatItem,
  HeartbeatHeader,
  HeartbeatFooter,
  HeartbeatDetail,
  HeartbeatDetailLabel,
  HeartbeatDetailValue,
} from '@aazucena/ui';
import { IconBox } from '@aazucena/ui';
import { Activity, Database, Globe } from '@aazucena/icons';

/**
 * ## Engineering Standards
 * - **CDD Pattern:** Composite layout system for service-level status tracking.
 * - **UX:** Features high-contrast semantic signals (Nominal, Warning, Critical) using pulsing dots.
 * - **Design:** Optimized for high-density analytical dashboards with mono-typography and mini-trend visualizations.
 * - **Composition:** Fully modular parts (Header, Footer, Detail, Label, Value) for flexible status reporting.
 */
const meta = {
  title: 'Components/Data/Heartbeat',
  component: HeartbeatItem,
  subcomponents: {
    HeartbeatHeader,
    HeartbeatFooter,
    HeartbeatDetail,
    HeartbeatDetailLabel,
    HeartbeatDetailValue,
    Status,
    StatusDot,
    StatusLabel,
  } as any,
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'A service health monitoring component. Provides detailed uptime, stability, and pulse metrics for individual edge nodes or backend services.',
      },
    },
  },
  tags: ['autodocs', 'no-visual'],
} satisfies Meta<typeof HeartbeatItem>;

export default meta;
type Story = StoryObj<typeof meta>;

// --- STORIES ---

/**
 * Standard implementation for monitoring a core cluster node.
 */
export const ServiceCard: Story = {
  render: () => (
    <div className="w-[450px]">
      <HeartbeatItem>
        <HeartbeatHeader>
          <div className="flex items-center gap-4">
            <IconBox variant="primary" size="md">
              <Database size={20} />
            </IconBox>
            <div className="flex flex-col">
              <span className="text-xs font-black tracking-widest uppercase">CLUSTER_MAIN_01</span>
              <div className="mt-1 flex items-center gap-2">
                <StatusDot state="nominal" pulse />
                <StatusLabel variant="cyber" className="text-success">
                  CONNECTED
                </StatusLabel>
              </div>
            </div>
          </div>
          <span className="font-mono text-[10px] font-bold tracking-tighter text-muted-foreground uppercase">
            Latency: 12ms
          </span>
        </HeartbeatHeader>

        {/* Trend Mock */}
        <div className="flex h-16 items-end gap-1 px-2 opacity-30">
          {[...Array(24)].map((_, i) => (
            <div
              key={i}
              className="flex-1 rounded-t-sm bg-primary"
              style={{ height: `${20 + Math.random() * 80}%` }}
            />
          ))}
        </div>

        <HeartbeatFooter>
          <HeartbeatDetail>
            <HeartbeatDetailLabel>Stability</HeartbeatDetailLabel>
            <HeartbeatDetailValue>99.98% UPTIME</HeartbeatDetailValue>
          </HeartbeatDetail>
          <HeartbeatDetail align="right">
            <HeartbeatDetailLabel>Last Pulse</HeartbeatDetailLabel>
            <HeartbeatDetailValue>2s_AGO</HeartbeatDetailValue>
          </HeartbeatDetail>
        </HeartbeatFooter>
      </HeartbeatItem>
    </div>
  ),
};

/**
 * High-urgency state representing a degraded or failing service.
 */
export const DegradedState: Story = {
  render: () => (
    <div className="w-[450px]">
      <HeartbeatItem className="border-alert/20 bg-alert/5">
        <HeartbeatHeader>
          <div className="flex items-center gap-4">
            <IconBox variant="cyber" size="md" className="border-alert/20 bg-alert/10 text-alert">
              <Activity size={20} />
            </IconBox>
            <div className="flex flex-col">
              <span className="text-xs font-black tracking-widest text-alert uppercase">
                INGESTION_RELAY
              </span>
              <div className="mt-1 flex items-center gap-2">
                <StatusDot state="warning" animated />
                <StatusLabel variant="cyber" className="text-warning">
                  JITTER_DETECTED
                </StatusLabel>
              </div>
            </div>
          </div>
          <span className="font-mono text-[10px] font-black text-alert uppercase">
            HIGH_LATENCY
          </span>
        </HeartbeatHeader>

        <div className="flex h-16 items-end gap-1 px-2 opacity-20">
          {[...Array(24)].map((_, i) => (
            <div
              key={i}
              className="flex-1 rounded-t-sm bg-alert"
              style={{ height: `${Math.random() * 100}%` }}
            />
          ))}
        </div>

        <HeartbeatFooter className="border-alert/10">
          <HeartbeatDetail>
            <HeartbeatDetailLabel className="text-alert">Packet_Loss</HeartbeatDetailLabel>
            <HeartbeatDetailValue className="text-alert">12.4% FAIL</HeartbeatDetailValue>
          </HeartbeatDetail>
          <HeartbeatDetail align="right">
            <HeartbeatDetailLabel className="text-alert">Incident_ID</HeartbeatDetailLabel>
            <HeartbeatDetailValue className="text-alert">0x7F42</HeartbeatDetailValue>
          </HeartbeatDetail>
        </HeartbeatFooter>
      </HeartbeatItem>
    </div>
  ),
};

/**
 * Gallery of standalone status indicators used within larger components.
 */
export const IndicatorGallery: Story = {
  render: () => (
    <div className="w-[500px] space-y-12 rounded-card border bg-card p-12">
      <div className="space-y-4">
        <p className="text-center text-[10px] font-black tracking-[0.3em] text-muted-foreground uppercase">
          SYSTEM_SIGNALS
        </p>
        <div className="flex justify-center gap-12">
          <Status variant="pill" className="px-4 py-1.5">
            <StatusDot state="nominal" pulse />
            <StatusLabel variant="bright">OPERATIONAL</StatusLabel>
          </Status>
          <Status variant="pill" className="border-alert/20 bg-alert/5 px-4 py-1.5">
            <StatusDot state="critical" animated />
            <StatusLabel variant="bright" className="text-alert">
              OFFLINE
            </StatusLabel>
          </Status>
        </div>
      </div>

      <div className="space-y-4">
        <p className="text-center text-[10px] font-black tracking-[0.3em] text-muted-foreground uppercase">
          AGENT_STATUS
        </p>
        <div className="flex justify-center gap-12">
          <div className="flex items-center gap-2">
            <StatusDot state="intel" size="lg" pulse />
            <StatusLabel variant="cyber">ACTIVE_INFERENCE</StatusLabel>
          </div>
          <div className="flex items-center gap-2">
            <StatusDot state="loading" size="lg" animated />
            <StatusLabel variant="cyber">INGESTING_SIGNAL</StatusLabel>
          </div>
        </div>
      </div>
    </div>
  ),
};
