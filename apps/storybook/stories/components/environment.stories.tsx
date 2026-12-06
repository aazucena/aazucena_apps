import type { Meta, StoryObj } from '@storybook/react-vite';
import {
  Environment,
  EnvironmentAtmosphere,
  EnvironmentGlow,
  EnvironmentGrid,
  EnvironmentNoise,
  EnvironmentShell,
  EnvironmentHeader,
  EnvironmentMain,
  EnvironmentFooter,
} from '@aazucena/ui';

/**
 * ## Engineering Standards
 * - **CDD Pattern:** Orchestral layout suite for managing global site "Atmosphere" and page shells.
 * - **UX:** Features pointer-event transparent layers for background depth effects (Grids, Glows, Noise).
 * - **Atmosphere:** Uses `EnvironmentAtmosphere` to sync visual gradients with the site's scrolling phases (Troposphere to Exosphere).
 * - **Design:** Optimized for high-fidelity technical depth with grain overlays and signal-tinted grids.
 * - **Architecture:** Fully atomic parts for assembling complex, layered backgrounds.
 */
const meta = {
  title: 'Components/Layout/Environment',
  component: Environment,
  subcomponents: {
    EnvironmentShell,
    EnvironmentHeader,
    EnvironmentMain,
    EnvironmentFooter,
    EnvironmentGrid,
    EnvironmentGlow,
    EnvironmentAtmosphere,
    EnvironmentNoise,
  } as any,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'A global layout system used to create immersive, multi-layered background environments and standard page structures.',
      },
    },
  },
  tags: ['autodocs'],
} satisfies Meta<typeof Environment>;

export default meta;
type Story = StoryObj<typeof meta>;

// --- STORIES ---

/**
 * Standard implementation showing the full page shell with a troposphere (entry-level) atmosphere.
 */
export const BasicShell: Story = {
  render: () => (
    <EnvironmentShell className="min-h-[600px] bg-background">
      <Environment>
        <EnvironmentAtmosphere phase="troposphere" />
        <EnvironmentGrid variant="dots" className="opacity-40" />
        <EnvironmentGlow color="blue" size="lg" position="top-left" />
        <EnvironmentGlow color="emerald" size="sm" position="bottom-right" delay="2s" />
        <EnvironmentNoise />
      </Environment>

      <EnvironmentHeader className="border-b border-current/10 bg-state p-8">
        <div className="flex items-center justify-between">
          <span className="text-xs font-black tracking-widest uppercase">Environment_Protocol</span>
          <div className="size-2 animate-pulse rounded-full bg-success" />
        </div>
      </EnvironmentHeader>

      <EnvironmentMain className="flex items-center justify-center p-20">
        <div className="space-y-4 text-center">
          <h1 className="text-6xl font-black tracking-tighter uppercase">Surface_Layer</h1>
          <p className="text-[10px] font-medium tracking-[0.3em] text-muted-foreground uppercase">
            Altitude: 0km - 12km [TROPOSPHERE]
          </p>
        </div>
      </EnvironmentMain>

      <EnvironmentFooter className="border-t border-current/10 bg-state p-8 text-center">
        <p className="font-mono text-[10px] text-muted-foreground italic">
          // SYSTEM_ACTIVE_ID: 0x7F42
        </p>
      </EnvironmentFooter>
    </EnvironmentShell>
  ),
};

/**
 * Cyber variant: signal rule and Fira Code labels.
 */
export const CyberSpace: Story = {
  render: () => (
    <EnvironmentShell className="h-screen overflow-hidden bg-background">
      <Environment>
        <EnvironmentAtmosphere phase="exosphere" />
        <EnvironmentGrid variant="cyber" className="opacity-60" />
        <EnvironmentGlow color="cyan" size="xl" position="center" />
        <EnvironmentNoise className="opacity-[0.05]" />
      </Environment>
      <div className="relative z-10 flex h-full flex-col items-center justify-center text-signal">
        <div className="mb-8 animate-pulse rounded-full border border-signal/30 p-4">
          <div className="size-4 rounded-full bg-signal" />
        </div>
        <h1 className="font-mono text-5xl font-black tracking-[0.4em] uppercase italic">
          SIGNAL_ENCLAVE
        </h1>
        <p className="mt-4 font-mono text-[10px] tracking-widest text-muted-foreground">
          ENCRYPTED_UPLINK_STABLE // ALTITUDE: 10,000KM+
        </p>
      </div>
    </EnvironmentShell>
  ),
};

/**
 * Demonstrates the multi-layer glow composition for atmospheric depth.
 */
export const GlowComposition: Story = {
  render: () => (
    <EnvironmentShell className="h-screen overflow-hidden bg-background">
      <Environment>
        <EnvironmentGlow color="indigo" size="xl" position="top-left" delay="0s" />
        <EnvironmentGlow color="purple" size="lg" position="bottom-right" delay="1s" />
        <EnvironmentGlow color="blue" size="md" position="center" delay="2s" />
        <EnvironmentGrid variant="dots" className="opacity-20" />
        <EnvironmentNoise />
      </Environment>
      <div className="relative z-10 flex h-full items-center justify-center">
        <div className="rounded-card border-rule glass p-12 text-center">
          <h2 className="text-3xl font-black tracking-tighter text-foreground">
            Compositional_Depth
          </h2>
          <p className="mt-2 text-[10px] font-bold tracking-widest text-muted-foreground uppercase">
            Stacked Glow Layers
          </p>
        </div>
      </div>
    </EnvironmentShell>
  ),
};

/**
 * Mid-altitude atmosphere showing the mesosphere phase.
 */
export const MesospherePhase: Story = {
  render: () => (
    <EnvironmentShell className="h-screen bg-background">
      <Environment>
        <EnvironmentAtmosphere phase="mesosphere" />
        <EnvironmentGrid variant="default" className="opacity-30" />
        <EnvironmentGlow color="indigo" size="lg" position="bottom-left" />
        <EnvironmentNoise />
      </Environment>
      <div className="relative z-10 flex h-full flex-col items-center justify-center">
        <h1 className="text-4xl font-black tracking-tighter uppercase">Node_Processing_Zone</h1>
        <p className="mt-4 font-mono text-[10px] tracking-[0.3em] text-primary uppercase">
          Phase: MESOSPHERE // ALT: 50KM - 85KM
        </p>
      </div>
    </EnvironmentShell>
  ),
};
