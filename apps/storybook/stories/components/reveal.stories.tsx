import type { Meta, StoryObj } from '@storybook/react-vite';
import { Reveal, RevealContent, RevealIndicator, RevealTrigger } from '@aazucena/ui';
import { Shield, Zap, Activity, Globe, InfoCircle as Info } from '@aazucena/icons';
import { useState } from 'react';
import { Badge, Button } from '@aazucena/ui';

/**
 * ## Engineering Standards
 * - **CDD Pattern:** Atomic primitive for progressive disclosure of text or small interactive blocks.
 * - **UX:** Features smooth Framer Motion height animations and state-aware chevron rotation.
 * - **Aesthetics:** Aligned with site-wide themes (`glass`, `cyber`) with support for technical typography.
 * - **Composition:** Fully modular parts (Trigger, Content, Indicator) for flexible disclosure modules.
 */
const meta = {
  title: 'Components/Primitives/Reveal',
  component: Reveal,
  subcomponents: {
    RevealTrigger,
    RevealContent,
    RevealIndicator,
  } as any,
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'A minimal disclosure component for showing and hiding content. Lighter than an Accordion, ideal for inline details or secondary information.',
      },
    },
  },
  tags: ['autodocs'],
  argTypes: {
    variant: {
      control: 'select',
      options: ['default', 'glass', 'cyber'],
      description: 'The visual theme of the bottom border and text',
      table: { category: 'Appearance' },
    },
    isOpen: {
      control: 'boolean',
      description: 'The controlled expansion state',
      table: { category: 'State' },
    },
  },
} satisfies Meta<typeof Reveal>;

export default meta;
type Story = StoryObj<typeof meta>;

// --- STORIES ---

/**
 * Standard implementation showing a basic info disclosure.
 */
export const Basic: Story = {
  render: () => {
    const [isOpen, setIsOpen] = useState(false);
    return (
      <div className="w-[500px]">
        <Reveal isOpen={isOpen}>
          <RevealTrigger onClick={() => setIsOpen(!isOpen)} className="group hover:no-underline">
            <span className="text-sm font-black tracking-widest text-muted-foreground uppercase transition-colors group-hover:text-foreground">
              Technical_Specifications
            </span>
            <RevealIndicator />
          </RevealTrigger>
          <RevealContent>
            <p className="py-2 leading-relaxed text-muted-foreground">
              All infrastructure components are built using React 19 and Tailwind CSS 4. Telemetry
              is processed via ClickHouse with real-time ingestion paths.
            </p>
          </RevealContent>
        </Reveal>
      </div>
    );
  },
};

/**
 * Cyber variant: signal rule and Fira Code labels.
 */
export const CyberTerminal: Story = {
  render: () => {
    const [isOpen, setIsOpen] = useState(true);
    return (
      <div className="w-[500px] rounded-card border border-signal/10 bg-background p-8">
        <Reveal variant="cyber" isOpen={isOpen}>
          <RevealTrigger
            onClick={() => setIsOpen(!isOpen)}
            className="gap-4 font-mono text-signal no-underline hover:text-signal"
          >
            <div className="flex items-center gap-3">
              <Activity className="size-4 animate-pulse" />
              <span>// ACCESS_LOG_STREAM</span>
            </div>
            <RevealIndicator />
          </RevealTrigger>
          <RevealContent className="space-y-1 py-4 font-mono text-[10px] text-signal">
            <p>[0x7F42] HANDSHAKE_INITIATED...</p>
            <p>[0x7F42] ENCLAVE_AUTH_SUCCESS [KEY: RSA-4096]</p>
            <p>[0x7F42] STREAM_ESTABLISHED // BUFFER: 1024MB</p>
          </RevealContent>
        </Reveal>
      </div>
    );
  },
};

/**
 * Immersive glass variant, ideal for placement over animated atmospheric layers.
 */
export const GlassAtmospheric: Story = {
  render: () => {
    const [isOpen, setIsOpen] = useState(false);
    return (
      <div className="rounded-card p-20">
        <div className="w-[450px]">
          <Reveal variant="glass" isOpen={isOpen}>
            <RevealTrigger
              onClick={() => setIsOpen(!isOpen)}
              className="text-foreground hover:no-underline"
            >
              <div className="flex items-center gap-3">
                <Globe className="size-4 opacity-60" />
                <span className="font-black tracking-tighter uppercase">Atmospheric_Unit</span>
              </div>
              <RevealIndicator className="text-foreground" />
            </RevealTrigger>
            <RevealContent className="pt-2 text-muted-foreground">
              <p className="text-xs">
                Real-time environmental monitoring with adaptive frosted surfaces and backdrop blur
                enabled across all continental nodes.
              </p>
            </RevealContent>
          </Reveal>
        </div>
      </div>
    );
  },
};

/**
 * Demonstrates a list of multiple reveal components (Accordion lite).
 */
export const DisclosureList: Story = {
  render: () => {
    const [openIndex, setOpenIndex] = useState<number | null>(0);
    const items = [
      {
        title: 'Project_Alpha',
        content: 'Core infrastructure module for real-time telemetry ingestion.',
      },
      {
        title: 'Project_Beta',
        content: 'Distributed node synchronization using neural-adaptive pathfinding.',
      },
      {
        title: 'Project_Gamma',
        content: 'High-fidelity glass surfacing for immersive analytical terminals.',
      },
    ];

    return (
      <div className="w-[500px] space-y-2">
        {items.map((item, index) => (
          <Reveal key={index} isOpen={openIndex === index}>
            <RevealTrigger
              onClick={() => setOpenIndex(openIndex === index ? null : index)}
              className="py-6 hover:no-underline"
            >
              <span className="font-bold tracking-tight">{item.title}</span>
              <RevealIndicator />
            </RevealTrigger>
            <RevealContent>
              <p className="text-sm text-muted-foreground">{item.content}</p>
            </RevealContent>
          </Reveal>
        ))}
      </div>
    );
  },
};
