import type { Meta, StoryObj } from '@storybook/react-vite';
import { TableOfContents } from '@aazucena/ui';

/**
 * ## Engineering Standards
 * - **Pattern:** Scroll-synced navigational helper for long-form content.
 * - **UX:** Features automated header scanning and high-fidelity `IntersectionObserver` logic for active state tracking.
 * - **Hierarchy:** Supports nested tree structures (H2 -> H3) with automated indentation and parent tracking.
 * - **Aesthetics:** Aligned with site-wide themes (`glass`, `cyber`) featuring high-fidelity ``.
 * - **Responsiveness:** Automatically hidden on smaller viewports (`hidden xl:block`).
 */
const meta = {
  title: 'Components/Navigation/TableOfContents',
  component: TableOfContents,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'A dynamic navigation sidebar that automatically scans the page for headings and tracks the users scroll position.',
      },
    },
  },
  tags: ['autodocs'],
  argTypes: {
    variant: {
      control: 'select',
      options: ['default', 'glass', 'cyber'],
      description: 'The visual theme of the floating panel',
      table: { category: 'Appearance' },
    },
    position: {
      control: 'radio',
      options: ['top-right', 'top-left'],
      description: 'Fixed positioning on the screen',
      table: { category: 'Layout' },
    },
    containerSelector: {
      control: 'text',
      description: 'CSS selector for the content area to scan',
      table: { category: 'Behavior', defaultValue: { summary: 'main' } },
    },
  },
} satisfies Meta<typeof TableOfContents>;

export default meta;
type Story = StoryObj<typeof meta>;

// --- STORIES ---

/**
 * Standard implementation for documentation or blog posts. **Scroll the preview below.**
 */
export const Basic: Story = {
  args: {
    variant: 'default',
    position: 'top-right',
    containerSelector: '#basic-content',
  },
  render: (args) => (
    <div className="relative mx-auto min-h-[150vh] max-w-4xl p-20">
      <TableOfContents {...args} />
      <div id="basic-content" className="space-y-32">
        <section>
          <h2 id="intro" className="mb-8 text-4xl font-black tracking-tighter uppercase">
            Introduction
          </h2>
          <p className="text-lg leading-relaxed text-muted-foreground">
            Scroll down to see the Contents panel update its active state automatically.
          </p>
          <div className="mt-12 h-96 rounded-card border-2 border-dashed bg-muted/10" />
        </section>
        <section>
          <h2 id="arch" className="mb-8 text-4xl font-black tracking-tighter uppercase">
            System_Architecture
          </h2>
          <div className="space-y-12 border-l-2 pl-8">
            <h3 id="kernel" className="text-2xl font-bold uppercase">
              Kernel_Processing
            </h3>
            <div className="h-64 rounded-card bg-muted/10" />
            <h3 id="uplink" className="text-2xl font-bold uppercase">
              Global_Uplink
            </h3>
            <div className="h-64 rounded-card bg-muted/10" />
          </div>
        </section>
        <section>
          <h2 id="security" className="mb-8 text-4xl font-black tracking-tighter uppercase">
            Security_Enclave
          </h2>
          <div className="h-screen rounded-card border-2 border-dashed bg-muted/10" />
        </section>
      </div>
    </div>
  ),
};

/**
 * Cyber variant: signal rule and Fira Code labels.
 */
export const CyberTerminal: Story = {
  args: {
    variant: 'cyber',
    position: 'top-left',
    containerSelector: '#cyber-content',
  },
  render: (args) => (
    <div className="relative mx-auto min-h-[150vh] max-w-4xl border-x border-signal/10 bg-background p-20">
      <TableOfContents {...args} />
      <div id="cyber-content" className="space-y-32 font-mono">
        <section>
          <h2 id="init" className="mb-8 text-4xl tracking-tighter text-signal uppercase italic">
            // 01_INITIALIZATION
          </h2>
          <div className="h-96 rounded-card border border-signal/20 bg-signal/5" />
        </section>
        <section>
          <h2 id="sync" className="mb-8 text-4xl tracking-tighter text-signal uppercase italic">
            // 02_BUFFER_SYNC
          </h2>
          <div className="space-y-12">
            <h3 id="packets" className="text-xl text-signal uppercase">
              # PACKET_TRACE
            </h3>
            <div className="h-64 rounded-card border border-signal/20 bg-signal/5" />
          </div>
        </section>
      </div>
    </div>
  ),
};

/**
 * Immersive glass variant, ideal for placement over animated atmospheric backgrounds.
 */
export const GlassAtmospheric: Story = {
  args: {
    variant: 'glass',
    position: 'top-right',
    containerSelector: '#glass-content',
  },
  render: (args) => (
    <div className="relative min-h-[150vh] p-20">
      <div className="absolute inset-0 bg-scrim" />
      <div className="relative z-10 mx-auto max-w-4xl">
        <TableOfContents {...args} className="border-rule" />
        <div id="glass-content" className="space-y-32 text-foreground">
          <section>
            <h2 id="troposphere" className="mb-8 text-5xl font-black tracking-tighter uppercase">
              Troposphere_Layer
            </h2>
            <div className="h-96 rounded-card border-rule glass" />
          </section>
          <section>
            <h2 id="mesosphere" className="mb-8 text-5xl font-black tracking-tighter uppercase">
              Mesosphere_Layer
            </h2>
            <div className="h-screen rounded-card border-rule glass" />
          </section>
        </div>
      </div>
    </div>
  ),
};
