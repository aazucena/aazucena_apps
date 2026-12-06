import type { Meta, StoryObj } from '@storybook/react-vite';
import { Hero, HeroActions, HeroContent, HeroHeader, HeroSubtitle, HeroTitle } from '@aazucena/ui';
import { Button, Badge } from '@aazucena/ui';
import { Activity, Play, Globe, Zap, ArrowRight } from '@aazucena/icons';

/**
 * ## Engineering Standards
 * - **CDD Pattern:** Orchestral layout suite for primary landing and section entry headers.
 * - **UX:** Features high-impact typography with built-in decorative elements (dots/underscores) aligned with brand variants.
 * - **Aesthetics:** Supports `glass` (translucent panel) and `cyber` (signal rule, mono labels) presets.
 * - **Scalability:** Uses standard size presets from `default` to `full` (screen-height).
 * - **Composition:** Fully modular parts (Header, Content, Actions) for flexible landing page assembly.
 */
const meta = {
  title: 'Components/Layout/Hero',
  component: Hero,
  subcomponents: {
    HeroHeader,
    HeroContent,
    HeroTitle,
    HeroSubtitle,
    HeroActions,
  } as any,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'A high-impact header section for landing pages and major site modules. Supports multiple visual themes and responsive sizing.',
      },
    },
  },
  tags: ['autodocs'],
  argTypes: {
    variant: {
      control: 'select',
      options: ['default', 'glass', 'cyber'],
      description: 'The visual theme of the hero section',
      table: { category: 'Appearance' },
    },
    size: {
      control: 'select',
      options: ['default', 'lg', 'xl', 'full'],
      description: 'The physical height of the hero section',
      table: { category: 'Layout' },
    },
  },
} satisfies Meta<typeof Hero>;

export default meta;
type Story = StoryObj<typeof meta>;

// --- STORIES ---

/**
 * Standard implementation showing the full page shell with high-impact typography.
 */
export const Basic: Story = {
  args: {
    variant: 'default',
    size: 'lg',
  },
  render: (args) => (
    <Hero {...args}>
      <HeroContent>
        <HeroHeader>
          <div className="mb-8 flex justify-center">
            <Badge variant="outline" className="rounded-control border-rule px-6 py-1.5">
              v2.4.0_STABLE
            </Badge>
          </div>
          <HeroTitle>Engineering_Intelligence</HeroTitle>
          <HeroSubtitle>
            Building the next generation of high-fidelity adaptive interfaces and neural-ready
            design systems.
          </HeroSubtitle>
          <HeroActions>
            <Button
              size="lg"
              className="h-14 rounded-control px-10 font-black tracking-widest uppercase"
            >
              View_Projects <ArrowRight className="ml-2 size-5" />
            </Button>
            <Button
              variant="outline"
              size="lg"
              className="h-14 rounded-control border-rule px-10 font-black tracking-widest uppercase"
            >
              Get_in_Touch
            </Button>
          </HeroActions>
        </HeroHeader>
      </HeroContent>
    </Hero>
  ),
};

/**
 * Cyber variant: signal rule and Fira Code labels.
 */
export const CyberTerminal: Story = {
  args: {
    variant: 'cyber',
    size: 'xl',
  },
  render: (args) => (
    <div className="bg-background">
      <Hero {...args} className="border-signal/10">
        <HeroContent>
          <HeroHeader>
            <div className="mb-12 flex flex-col items-center gap-4">
              <div className="animate-pulse rounded-full border border-signal/30 p-4">
                <Zap className="size-8 text-signal" />
              </div>
              <span className="font-mono text-[10px] tracking-[0.4em] text-signal uppercase">
                UPLINK_STATUS: SECURE_ENCLAVE
              </span>
            </div>
            <HeroTitle variant="cyber" size="lg" className="text-signal uppercase italic">
              CORE_PROTOCOL
            </HeroTitle>
            <HeroSubtitle className="mx-auto max-w-2xl font-mono text-sm tracking-[0.2em] text-signal uppercase md:text-base">
              INITIALIZING_SECURE_EXTRACTION_SEQUENCE... // ALL_NODES_ONLINE
            </HeroSubtitle>
            <HeroActions className="mt-16">
              <Button variant="cyber" size="lg" className="h-14 px-12 text-lg">
                <Play className="mr-2 animate-pulse" /> EXECUTE_INIT
              </Button>
            </HeroActions>
          </HeroHeader>
        </HeroContent>
      </Hero>
    </div>
  ),
};

/**
 * Immersive glass variant, ideal for placement over cinematic imagery.
 */
export const GlassAtmospheric: Story = {
  args: {
    variant: 'glass',
    size: 'full',
  },
  render: (args) => (
    <div className="relative h-screen overflow-hidden bg-[url('https://images.unsplash.com/photo-1451187580459-43490279c0fa?q=80&w=2072&auto=format&fit=crop')] bg-cover bg-center">
      <div className="absolute inset-0 bg-scrim" />
      <Hero {...args} className="h-full border-none bg-transparent">
        <HeroContent>
          <HeroHeader>
            <HeroTitle variant="glass" size="lg" className="text-foreground">
              Crystal_Flow
            </HeroTitle>
            <HeroSubtitle className="max-w-3xl text-2xl leading-relaxed font-light tracking-tight text-foreground/80 md:text-3xl">
              Adaptive layered surfaces with real-time backdrop blur and environmental projection.
            </HeroSubtitle>
            <HeroActions className="mt-16">
              <Button
                variant="glass"
                className="h-16 rounded-control border-rule bg-state px-12 text-xl text-foreground hover:bg-panel-raised"
              >
                <Globe className="mr-2 size-6" /> Explore_Enclave
              </Button>
            </HeroActions>
          </HeroHeader>
        </HeroContent>
      </Hero>
    </div>
  ),
};

/**
 * Specialized technical hero for analytics and telemetry views.
 */
export const IntelDashboard: Story = {
  args: {
    variant: 'cyber',
    size: 'default',
  },
  render: (args) => (
    <div className="w-[1000px] overflow-hidden rounded-card border bg-background">
      <Hero {...args} className="border-none bg-transparent py-20">
        <HeroContent>
          <div className="flex items-end justify-between border-b border-rule pb-12">
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <Activity className="size-4 animate-pulse text-primary" />
                <span className="text-[10px] font-black tracking-widest text-primary uppercase">
                  LIVE_TELEMETRY_STREAM
                </span>
              </div>
              <h1 className="text-5xl font-black tracking-tighter text-foreground uppercase">
                Neural_Stats
              </h1>
            </div>
            <div className="space-y-2 text-right">
              <p className="font-mono text-[10px] text-muted-foreground uppercase">Assigned_Node</p>
              <p className="font-mono text-xl font-black text-primary">0x7F42_ALPHA</p>
            </div>
          </div>
        </HeroContent>
      </Hero>
    </div>
  ),
};
