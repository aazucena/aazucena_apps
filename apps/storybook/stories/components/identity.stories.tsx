import type { Meta, StoryObj } from '@storybook/react-vite';
import {
  Identity,
  IdentityContent,
  IdentityFirst,
  IdentityName,
  IdentityOccupation,
  IdentityProfile,
} from '@aazucena/ui';
import { Badge, Button } from '@aazucena/ui';
import { Github, Linkedin, Twitter, Globe, Activity } from '@aazucena/icons';

/**
 * ## Engineering Standards
 * - **CDD Pattern:** Orchestral layout suite for managing primary brand or profile identity.
 * - **UX:** Features integrated profile image scaling.
 * - **Aesthetics:** Aligned with site-wide themes (`glass`, `cyber`) with support for gradients and high-impact typography.
 * - **Architecture:** Fully atomic parts (Profile, Content, Name, Occupation) for assembling flexible identity sections.
 */
const meta = {
  title: 'Components/Identity/Identity',
  component: Identity,
  subcomponents: {
    IdentityProfile,
    IdentityContent,
    IdentityName,
    IdentityFirst,
    IdentityOccupation,
  } as any,
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'A comprehensive layout system for site identity, user profiles, or entity representations. Features large typography and branded visual depth.',
      },
    },
  },
  tags: ['autodocs'],
  argTypes: {
    variant: {
      control: 'select',
      options: ['default', 'glass', 'cyber'],
      description: 'The visual theme of the identity section',
      table: { category: 'Appearance' },
    },
  },
} satisfies Meta<typeof Identity>;

export default meta;
type Story = StoryObj<typeof meta>;

// --- STORIES ---

/**
 * Standard implementation showing the full profile identity with description and social links.
 */
export const Basic: Story = {
  args: {
    variant: 'default',
  },
  render: (args) => (
    <div className="w-[1000px] p-12">
      <Identity {...args}>
        <IdentityProfile src="https://avatars.githubusercontent.com/u/1234567?v=4" alt="Aldrin" />
        <IdentityContent>
          <div className="mb-4 flex items-center justify-center gap-3 md:justify-start">
            <Badge variant="outline" animated>
              AVAILABLE_FOR_PROTOCOL
            </Badge>
          </div>
          <IdentityName>
            <IdentityFirst>Aldrin</IdentityFirst> Azucena
          </IdentityName>
          <IdentityOccupation>Engineering Intelligence Lead</IdentityOccupation>
          <p className="max-w-xl text-xl leading-relaxed text-muted-foreground">
            Architecting high-fidelity decentralized interfaces and neural-adaptive telemetry
            systems for the next generation of computing.
          </p>
          <div className="flex justify-center gap-4 pt-4 md:justify-start">
            <Button aria-label="GitHub" variant="outline" size="icon" className="rounded-full">
              <Github size={18} />
            </Button>
            <Button aria-label="LinkedIn" variant="outline" size="icon" className="rounded-full">
              <Linkedin size={18} />
            </Button>
            <Button aria-label="Twitter" variant="outline" size="icon" className="rounded-full">
              <Twitter size={18} />
            </Button>
          </div>
        </IdentityContent>
      </Identity>
    </div>
  ),
};

/**
 * Cyber variant: signal rule and Fira Code labels.
 */
export const CyberTerminal: Story = {
  args: {
    variant: 'cyber',
  },
  render: (args) => (
    <div className="relative w-[1000px] overflow-hidden rounded-card border border-signal/20 bg-background p-20">
      <div className="absolute top-0 right-0 p-8">
        <div className="flex items-center gap-2">
          <Activity size={12} className="animate-pulse text-signal" />
          <span className="font-mono text-[9px] text-signal uppercase">NODE_STATUS: STABLE</span>
        </div>
      </div>
      <Identity {...args}>
        <IdentityProfile
          src="https://avatars.githubusercontent.com/u/1234567?v=4"
          alt="Aldrin"
          className="border-signal/40"
        />
        <IdentityContent className="space-y-8">
          <IdentityName variant="cyber" className="font-mono italic">
            <span className="text-signal">ALDRIN</span>_AZUCENA
          </IdentityName>
          <IdentityOccupation className="font-mono text-lg tracking-[0.3em] text-signal uppercase">
            LEAD_SYSTEMS_ARCHITECT // UNIT_0x7F42
          </IdentityOccupation>
          <div className="max-w-lg rounded-card border border-signal/10 bg-signal/5 p-6">
            <p className="font-mono text-sm leading-relaxed text-signal italic">
              "Establishing high-bandwidth knowledge ingestion layers across distributed node
              clusters."
            </p>
          </div>
          <Button
            variant="cyber"
            className="h-14 rounded-control px-12 font-black tracking-widest uppercase"
          >
            Execute_Link_Sequence
          </Button>
        </IdentityContent>
      </Identity>
    </div>
  ),
};

/**
 * Immersive glass variant, ideal for placement over complex animated backgrounds.
 */
export const StatusGlass: Story = {
  args: {
    variant: 'glass',
  },
  render: (args) => (
    <div className="relative overflow-hidden rounded-card p-40">
      <Identity {...args} className="relative z-10 text-foreground">
        <IdentityProfile
          src="https://avatars.githubusercontent.com/u/1234567?v=4"
          className="border-rule bg-state"
        />
        <IdentityContent>
          <IdentityName className="text-foreground">
            <span className="text-muted-foreground">Aldrin</span> Azucena
          </IdentityName>
          <IdentityOccupation className="text-lg tracking-widest text-muted-foreground uppercase">
            Atmospheric_Designer
          </IdentityOccupation>
          <div className="flex items-center gap-4 pt-8">
            <div className="flex items-center gap-3 rounded-card border border-rule bg-state p-4">
              <Globe size={20} className="text-signal" />
              <div className="flex flex-col">
                <span className="text-[9px] font-bold text-muted-foreground uppercase">
                  Current_Zone
                </span>
                <span className="text-xs font-bold">Orbit_US_East</span>
              </div>
            </div>
          </div>
        </IdentityContent>
      </Identity>
    </div>
  ),
};
