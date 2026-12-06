import type { Meta, StoryObj } from '@storybook/react-vite';
import {
  Testimonial,
  TestimonialAuthor,
  TestimonialAvatar,
  TestimonialFooter,
  TestimonialName,
  TestimonialQuote,
  TestimonialTitle,
} from '@aazucena/ui';
import { MessageDots as Quote, Activity, Zap, Globe, Shield } from '@aazucena/icons';
import { Badge } from '@aazucena/ui';

/**
 * ## Engineering Standards
 * - **CDD Pattern:** Composite layout component for social proof and entity endorsements.
 * - **UX:** Features integrated avatar scaling and high-impact quote typography with leading-relaxed presets.
 * - **Aesthetics:** Aligned with site-wide themes (`glass`, `cyber`) featuring high-fidelity `` and decorative icons.
 * - **Composition:** Fully modular parts (Quote, Footer, Author, Name, Title, Avatar) for tailorable testimonial blocks.
 */
const meta = {
  title: 'Components/Content/Testimonial',
  component: Testimonial,
  subcomponents: {
    TestimonialQuote,
    TestimonialFooter,
    TestimonialAuthor,
    TestimonialName,
    TestimonialTitle,
    TestimonialAvatar,
  } as any,
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'A component for displaying client feedback or endorsements. Supports multiple visual themes and high-fidelity avatar integration.',
      },
    },
  },
  tags: ['autodocs'],
  argTypes: {
    variant: {
      control: 'select',
      options: ['default', 'glass', 'cyber'],
      description: 'The visual theme of the card',
      table: { category: 'Appearance' },
    },
  },
} satisfies Meta<typeof Testimonial>;

export default meta;
type Story = StoryObj<typeof meta>;

// --- STORIES ---

/**
 * Standard implementation showing a professional endorsement with an image avatar.
 */
export const Basic: Story = {
  args: {
    variant: 'default',
  },
  render: (args) => (
    <div className="w-[600px]">
      <Testimonial {...args} className="">
        <div className="mb-4 flex items-start justify-between">
          <Quote className="size-8 text-primary opacity-20" />
          <Badge variant="outline" size="xs">
            CLIENT_REVIEW
          </Badge>
        </div>
        <TestimonialQuote>
          "Aldrin's approach to engineering intelligence is truly unique. The level of fidelity and
          adaptive logic in his design systems has significantly optimized our workflow and
          increased signal gain by 42%."
        </TestimonialQuote>
        <TestimonialFooter>
          <TestimonialAuthor>
            <TestimonialName>Dr. Elias Vance</TestimonialName>
            <TestimonialTitle>Director of Research @ BlackMesa_Labs</TestimonialTitle>
          </TestimonialAuthor>
          <TestimonialAvatar
            src="https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?q=80&w=2070&auto=format&fit=crop"
            alt="Portrait of the reviewer"
          />
        </TestimonialFooter>
      </Testimonial>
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
    <div className="w-[600px] rounded-card border border-signal/10 bg-background p-12">
      <Testimonial {...args} className="border-signal/20 shadow-none">
        <div className="mb-6 flex items-center justify-between">
          <Activity className="size-5 animate-pulse text-signal" />
          <span className="font-mono text-[9px] tracking-[0.4em] text-signal uppercase">
            SOURCE: EXTERNAL_VALIDATOR
          </span>
        </div>
        <TestimonialQuote className="font-mono text-sm leading-relaxed text-signal italic">
          "PROTOCOL_SUCCESS: Integration with the AAZUCENA_OS core was seamless. Performance
          benchmarks exceeded all previous iterations across US_EAST sectors."
        </TestimonialQuote>
        <TestimonialFooter>
          <TestimonialAuthor className="font-mono">
            <TestimonialName className="tracking-tighter text-signal uppercase">
              UNIT_0x7F42
            </TestimonialName>
            <TestimonialTitle className="text-[10px] text-signal uppercase">
              Security_Enclave_V4
            </TestimonialTitle>
          </TestimonialAuthor>
          <TestimonialAvatar variant="cyber">CY</TestimonialAvatar>
        </TestimonialFooter>
      </Testimonial>
    </div>
  ),
};

/**
 * Immersive glass variant, ideal for placement over animated atmospheric backgrounds.
 */
export const GlassAtmospheric: Story = {
  args: {
    variant: 'glass',
  },
  render: (args) => (
    <div className="relative flex items-center justify-center overflow-hidden rounded-card p-40">
      <div className="absolute inset-0 bg-scrim" />
      <div className="relative z-10 w-[500px]">
        <Testimonial {...args} className="border-rule text-foreground">
          <TestimonialQuote className="text-lg font-medium tracking-tight text-foreground">
            "The crystal-clear interface and responsiveness of the glass-mode components are
            world-class. A paradigm shift in high-fidelity application architecture."
          </TestimonialQuote>
          <TestimonialFooter className="border-t border-rule pt-8">
            <TestimonialAuthor>
              <TestimonialName className="text-foreground">Sarah Connor</TestimonialName>
              <TestimonialTitle className="text-[10px] font-bold tracking-widest text-muted-foreground uppercase">
                Lead_UX_Unit
              </TestimonialTitle>
            </TestimonialAuthor>
            <TestimonialAvatar variant="glass" className="border-rule bg-state">
              SC
            </TestimonialAvatar>
          </TestimonialFooter>
        </Testimonial>
      </div>
    </div>
  ),
};
