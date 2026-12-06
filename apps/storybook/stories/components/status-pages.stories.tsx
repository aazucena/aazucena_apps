import type { Meta, StoryObj } from '@storybook/react-vite';
import {
  ErrorPage,
  ErrorPageContent,
  ErrorPageVisual,
  ErrorPageHeader,
  ErrorPageTitle,
  ErrorPageDescription,
  ErrorPageActions,
  ErrorPageFooter,
  ErrorPageBeacon,
} from '@aazucena/ui';
import {
  Maintenance,
  MaintenanceIcon,
  MaintenanceTitle,
  MaintenanceMessage,
  MaintenanceFooter,
} from '@aazucena/ui';
import { Button, Badge } from '@aazucena/ui';
import {
  Home,
  Refresh as RefreshCw,
  Wrench,
  Shield,
  Globe,
  ClockCircle,
  Lock,
} from '@aazucena/icons';

/**
 * ## Engineering Standards
 * - **CDD Pattern:** Orchestral layout suite for full-page status and error handling.
 * - **Aesthetics:** Features large-scale impact typography and high-fidelity background effects (Radial gradients, Neon borders).
 * - **UX:** Prioritizes clear recovery actions (Home, Reboot, Retry) and provides technical context via Error Beacons.
 * - **Variants:** Aligned with site-wide themes (`glass`, `cyber`) for consistent technical depth during failures.
 */
const meta = {
  title: 'Components/Layout/StatusPages',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'A collection of components for building full-page error (404, 500) and maintenance states. Features high-impact visuals and standard ShadCN-aligned structures.',
      },
    },
  },
  tags: ['autodocs'],
} satisfies Meta;

export default meta;
type Story = StoryObj;

// --- STORIES ---

/**
 * Standard implementation for 404 Not Found errors.
 */
export const Error404: Story = {
  render: () => (
    <ErrorPage>
      <ErrorPageContent>
        <ErrorPageVisual status={404} />
        <ErrorPageHeader>
          <ErrorPageTitle>Sector_Not_Found</ErrorPageTitle>
          <ErrorPageDescription>
            The requested coordinates could not be located in the current node topology. It may have
            been relocated or purged.
          </ErrorPageDescription>
        </ErrorPageHeader>
        <ErrorPageActions>
          <Button size="lg" className="h-14 rounded-control px-10 font-black tracking-widest">
            <Home className="mr-2 size-5" /> Return_to_Root
          </Button>
          <Button
            variant="outline"
            size="lg"
            className="h-14 rounded-control border-rule px-10 font-black tracking-widest"
          >
            Report_Anomaly
          </Button>
        </ErrorPageActions>
        <ErrorPageFooter>
          <ErrorPageBeacon label="Diagnostic_Sequence_Running" />
        </ErrorPageFooter>
      </ErrorPageContent>
    </ErrorPage>
  ),
};

/**
 * High-performance cyber variant for 500 Critical Server errors.
 */
export const Error500Cyber: Story = {
  render: () => (
    <ErrorPage variant="cyber">
      <ErrorPageContent>
        <ErrorPageVisual status={500} />
        <ErrorPageHeader className="space-y-4">
          <ErrorPageTitle className="font-mono text-4xl tracking-tighter text-signal italic md:text-6xl">
            // SYSTEM_CORRUPTION
          </ErrorPageTitle>
          <ErrorPageDescription className="font-mono text-[10px] tracking-[0.2em] text-signal">
            IDENT_FAILED // BUFFER_OVERFLOW // STACK_TRACE_ENABLED
          </ErrorPageDescription>
        </ErrorPageHeader>
        <ErrorPageActions className="mt-12">
          <Button variant="cyber" size="lg" className="h-14 px-12">
            <RefreshCw className="animate-spin-slow mr-2" /> INITIATE_REBOOT
          </Button>
        </ErrorPageActions>
        <div className="mx-auto mt-20 max-w-md rounded-card border-2 border-dashed border-signal/10 bg-signal/5 p-6">
          <p className="font-mono text-[10px] leading-relaxed text-signal">
            Incident ID: 7F42A1C9
            <br />
            Timestamp: 2026-11-11T14:35:00.000Z
            <br />
            Status: LISTENING_FOR_ADMIN_OVERRIDE
          </p>
        </div>
      </ErrorPageContent>
    </ErrorPage>
  ),
};

/**
 * Standard maintenance mode implementation.
 */
export const MaintenanceMode: Story = {
  render: () => (
    <div className="flex h-screen items-center justify-center bg-panel dark:bg-background">
      <Maintenance>
        <MaintenanceIcon className="animate-pulse text-primary" />
        <MaintenanceTitle className="text-4xl font-black tracking-tighter uppercase">
          Scheduled_Calibration
        </MaintenanceTitle>
        <MaintenanceMessage className="mx-auto max-w-md text-[10px] font-medium tracking-widest text-muted-foreground uppercase">
          We're currently optimizing the global telemetry engines to improve ingestion latency.
          Synchronization will resume shortly.
        </MaintenanceMessage>
        <MaintenanceFooter className="mt-12">
          <div className="flex justify-center gap-4">
            <Button variant="outline" className="h-12 rounded-control px-8">
              System Status
            </Button>
            <Button variant="ghost" className="h-12 rounded-control px-8">
              Contact Uplink
            </Button>
          </div>
        </MaintenanceFooter>
      </Maintenance>
    </div>
  ),
};

/**
 * Immersive glass variant for status pages, ideal for placement over animated backgrounds.
 */
export const StatusGlass: Story = {
  render: () => (
    <div className="flex h-screen items-center justify-center overflow-hidden p-10">
      <ErrorPage variant="glass" className="min-h-[70vh] w-full max-w-4xl border-rule bg-state">
        <ErrorPageContent>
          <div className="mb-12 flex justify-center">
            <Badge
              variant="cyber"
              className="scale-125 rounded-control border-rule bg-state px-6 py-2 text-foreground"
            >
              MAINTENANCE_IN_PROGRESS
            </Badge>
          </div>
          <ErrorPageTitle className="mb-6 text-5xl text-foreground">
            Cloud_Layer_Sync
          </ErrorPageTitle>
          <ErrorPageDescription className="mb-12 text-muted-foreground">
            Atmospheric data points are being re-indexed across all orbital nodes.
          </ErrorPageDescription>
          <ErrorPageActions>
            <Button
              variant="glass"
              className="h-14 rounded-control bg-panel px-12 text-foreground hover:bg-panel-raised"
            >
              <Globe className="mr-2" /> View Global Map
            </Button>
          </ErrorPageActions>
        </ErrorPageContent>
      </ErrorPage>
    </div>
  ),
};

// --- HTTP STATUS PRESET STORIES ---

/** 400 Bad Request — malformed input with retry action. */
export const Error400: Story = {
  render: () => (
    <ErrorPage>
      <ErrorPageContent>
        <ErrorPageVisual status={400} />
        <ErrorPageHeader>
          <ErrorPageTitle>Malformed_Request</ErrorPageTitle>
          <ErrorPageDescription>
            The submitted payload could not be parsed. Validate your input schema and retry the
            transmission.
          </ErrorPageDescription>
        </ErrorPageHeader>
        <ErrorPageActions>
          <Button size="lg" className="h-14 rounded-control px-10 font-black tracking-widest">
            <RefreshCw className="mr-2 size-5" /> Retry_Request
          </Button>
        </ErrorPageActions>
        <ErrorPageFooter>
          <ErrorPageBeacon label="Validation_Engine_Active" />
        </ErrorPageFooter>
      </ErrorPageContent>
    </ErrorPage>
  ),
};

/** 401 Unauthorized — authentication required with login CTA. */
export const Error401: Story = {
  render: () => (
    <ErrorPage>
      <ErrorPageContent>
        <ErrorPageVisual status={401} />
        <ErrorPageHeader>
          <ErrorPageTitle>Authentication_Required</ErrorPageTitle>
          <ErrorPageDescription>
            Your session token has expired or is missing. Re-authenticate to regain access to this
            node.
          </ErrorPageDescription>
        </ErrorPageHeader>
        <ErrorPageActions>
          <Button size="lg" className="h-14 rounded-control px-10 font-black tracking-widest">
            <Lock className="mr-2 size-5" /> Authenticate
          </Button>
          <Button
            variant="outline"
            size="lg"
            className="h-14 rounded-control border-rule px-10 font-black tracking-widest"
          >
            <Home className="mr-2 size-5" /> Return_to_Root
          </Button>
        </ErrorPageActions>
        <ErrorPageFooter>
          <ErrorPageBeacon label="Auth_Protocol_Standby" />
        </ErrorPageFooter>
      </ErrorPageContent>
    </ErrorPage>
  ),
};

/** 403 Access Denied — insufficient permissions. */
export const Error403: Story = {
  render: () => (
    <ErrorPage>
      <ErrorPageContent>
        <ErrorPageVisual status={403} />
        <ErrorPageHeader>
          <ErrorPageTitle>Clearance_Insufficient</ErrorPageTitle>
          <ErrorPageDescription>
            Your credentials lack the required privilege level for this restricted sector. Contact
            an administrator for escalation.
          </ErrorPageDescription>
        </ErrorPageHeader>
        <ErrorPageActions>
          <Button size="lg" className="h-14 rounded-control px-10 font-black tracking-widest">
            <Shield className="mr-2 size-5" /> Request_Clearance
          </Button>
        </ErrorPageActions>
        <ErrorPageFooter>
          <ErrorPageBeacon label="Security_Layer_Enforced" />
        </ErrorPageFooter>
      </ErrorPageContent>
    </ErrorPage>
  ),
};

/** 408 Request Timeout — connection stalled with refresh action. */
export const Error408: Story = {
  render: () => (
    <ErrorPage>
      <ErrorPageContent>
        <ErrorPageVisual status={408} />
        <ErrorPageHeader>
          <ErrorPageTitle>Connection_Stalled</ErrorPageTitle>
          <ErrorPageDescription>
            The upstream node did not respond within the allocated time window. Network congestion
            or server overload may be the cause.
          </ErrorPageDescription>
        </ErrorPageHeader>
        <ErrorPageActions>
          <Button size="lg" className="h-14 rounded-control px-10 font-black tracking-widest">
            <RefreshCw className="mr-2 size-5" /> Retry_Connection
          </Button>
        </ErrorPageActions>
        <ErrorPageFooter>
          <ErrorPageBeacon label="Latency_Monitor_Active" />
        </ErrorPageFooter>
      </ErrorPageContent>
    </ErrorPage>
  ),
};

/** 429 Rate Limited — throttled with cooldown narrative. */
export const Error429: Story = {
  render: () => (
    <ErrorPage>
      <ErrorPageContent>
        <ErrorPageVisual status={429} />
        <ErrorPageHeader>
          <ErrorPageTitle>Throughput_Throttled</ErrorPageTitle>
          <ErrorPageDescription>
            Request frequency has exceeded the permitted threshold. The rate limiter will reset
            shortly. Reduce request cadence and retry.
          </ErrorPageDescription>
        </ErrorPageHeader>
        <ErrorPageActions>
          <Button size="lg" className="h-14 rounded-control px-10 font-black tracking-widest">
            <ClockCircle className="mr-2 size-5" /> Wait_and_Retry
          </Button>
        </ErrorPageActions>
        <ErrorPageFooter>
          <ErrorPageBeacon label="Rate_Limiter_Engaged" />
        </ErrorPageFooter>
      </ErrorPageContent>
    </ErrorPage>
  ),
};

/** 502 Bad Gateway — upstream failure. */
export const Error502: Story = {
  render: () => (
    <ErrorPage>
      <ErrorPageContent>
        <ErrorPageVisual status={502} />
        <ErrorPageHeader>
          <ErrorPageTitle>Upstream_Failure</ErrorPageTitle>
          <ErrorPageDescription>
            The gateway received an invalid response from the upstream service. Infrastructure teams
            have been alerted automatically.
          </ErrorPageDescription>
        </ErrorPageHeader>
        <ErrorPageActions>
          <Button size="lg" className="h-14 rounded-control px-10 font-black tracking-widest">
            <RefreshCw className="mr-2 size-5" /> Retry_Gateway
          </Button>
        </ErrorPageActions>
        <ErrorPageFooter>
          <ErrorPageBeacon label="Gateway_Recovery_Pending" />
        </ErrorPageFooter>
      </ErrorPageContent>
    </ErrorPage>
  ),
};

/** 503 Service Unavailable — maintenance or overload. */
export const Error503: Story = {
  render: () => (
    <ErrorPage>
      <ErrorPageContent>
        <ErrorPageVisual status={503} />
        <ErrorPageHeader>
          <ErrorPageTitle>Node_Offline</ErrorPageTitle>
          <ErrorPageDescription>
            This service node is temporarily unavailable due to scheduled maintenance or capacity
            overflow. Normal operations will resume shortly.
          </ErrorPageDescription>
        </ErrorPageHeader>
        <ErrorPageActions>
          <Button size="lg" className="h-14 rounded-control px-10 font-black tracking-widest">
            <Wrench className="mr-2 size-5" /> View_Status
          </Button>
        </ErrorPageActions>
        <ErrorPageFooter>
          <ErrorPageBeacon label="Maintenance_Window_Active" />
        </ErrorPageFooter>
      </ErrorPageContent>
    </ErrorPage>
  ),
};
