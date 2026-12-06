import { Activity, Globe, Search } from '@aazucena/icons';
import {
  Button,
  Logo,
  Navbar,
  NavbarActions,
  NavbarBrand,
  NavbarContainer,
  NavbarContent,
  NavbarMobile,
  NavbarMobileTrigger,
} from '@aazucena/ui';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';

/**
 * ## Engineering Standards
 * - **CDD Pattern:** Orchestral layout suite for global site navigation.
 * - **UX:** Features `isScrolled` state handling for dynamic padding, background, and shadow transitions.
 * - **Mobile:** Integrated mobile drawer system with spring-based animations.
 * - **Aesthetics:** Aligned with site-wide themes (`glass`, `cyber`) featuring high-fidelity ``.
 * - **Composition:** Fully modular parts (Container, Brand, Content, Actions, Mobile) for flexible navigation assembly.
 */
const meta = {
  title: 'Components/Layout/Navbar',
  component: Navbar,
  subcomponents: {
    NavbarContainer,
    NavbarBrand,
    NavbarContent,
    NavbarActions,
    NavbarMobile,
    NavbarMobileTrigger,
  } as any,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The primary site navigation bar. Supports dynamic transparency on scroll, high-fidelity technical themes, and a complete mobile drawer system.',
      },
    },
  },
  tags: ['autodocs'],
  argTypes: {
    variant: {
      control: 'select',
      options: ['default', 'glass', 'cyber'],
      description: 'The visual theme of the navbar',
      table: { category: 'Appearance' },
    },
    isScrolled: {
      control: 'boolean',
      description: 'Simulates the page scrolled state',
      table: { category: 'State' },
    },
  },
} satisfies Meta<typeof Navbar>;

export default meta;
type Story = StoryObj<typeof meta>;

// --- STORIES ---

/**
 * Standard implementation showing the scrolled state with navigation links.
 */
export const Scrolled: Story = {
  args: {
    variant: 'default',
    isScrolled: true,
  },
  render: (args) => (
    <div className="relative h-[300px] overflow-hidden bg-muted/10">
      <Navbar {...args}>
        <NavbarContainer>
          <NavbarBrand href="/">
            <Logo size="sm" />
            <span className="text-xl font-black tracking-tighter uppercase">Aazucena</span>
          </NavbarBrand>
          <NavbarContent>
            <Button variant="ghost" size="sm" className="rounded-control px-6">
              Projects
            </Button>
            <Button variant="ghost" size="sm" className="rounded-control px-6">
              Journey
            </Button>
            <Button variant="ghost" size="sm" className="rounded-control px-6">
              Intel
            </Button>
          </NavbarContent>
          <NavbarActions>
            <Button aria-label="Search" variant="ghost" size="icon" className="rounded-full">
              <Search size={18} />
            </Button>
            <Button size="sm" className="rounded-control px-8">
              Contact
            </Button>
          </NavbarActions>
        </NavbarContainer>
      </Navbar>
      <div className="flex h-full items-center justify-center pt-20">
        <p className="text-xs tracking-widest text-muted-foreground uppercase">
          Main_Page_Content_Area
        </p>
      </div>
    </div>
  ),
};

/**
 * Initial transparent state, usually seen at the top of a hero section.
 */
export const TransparentTop: Story = {
  args: {
    variant: 'default',
    isScrolled: false,
  },
  render: (args) => (
    <div className="relative flex h-[400px] flex-col overflow-hidden bg-background">
      <Navbar {...args} className="text-foreground">
        <NavbarContainer>
          <NavbarBrand href="/">
            <Logo variant="white" size="sm" />
            <span className="text-xl font-black tracking-tighter uppercase">Aazucena</span>
          </NavbarBrand>
          <NavbarContent className="border-rule bg-state">
            <Button variant="ghost" size="sm" className="px-6 text-foreground hover:bg-state">
              Archive
            </Button>
            <Button variant="ghost" size="sm" className="px-6 text-foreground hover:bg-state">
              Terminal
            </Button>
          </NavbarContent>
          <NavbarActions>
            <Button
              variant="glass"
              size="sm"
              className="rounded-control border-rule bg-state px-8 text-foreground"
            >
              UPLINK
            </Button>
          </NavbarActions>
        </NavbarContainer>
      </Navbar>
      <div className="flex flex-1 items-center justify-center">
        <h1 className="text-4xl font-black tracking-tighter text-muted-foreground">
          HERO_BACKGROUND
        </h1>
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
    isScrolled: true,
  },
  render: (args) => (
    <div className="relative h-[300px] overflow-hidden bg-background">
      <Navbar {...args}>
        <NavbarContainer>
          <NavbarBrand href="/" className="gap-4">
            <Logo variant="cyber" size="sm" />
            <div className="flex flex-col leading-none">
              <span className="font-mono text-lg font-black tracking-tighter text-signal uppercase italic">
                AAZUCENA_LYTICS
              </span>
              <span className="font-mono text-[8px] tracking-widest text-signal uppercase">
                v1.4.2 // Node_Active
              </span>
            </div>
          </NavbarBrand>
          <NavbarContent variant="cyber">
            <Button
              variant="ghost"
              size="sm"
              className="px-4 font-mono text-[10px] text-signal italic hover:text-signal"
            >
              {'>'} SCAN_GEO
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="px-4 font-mono text-[10px] text-signal italic hover:text-signal"
            >
              {'>'} TRACE_SIGNAL
            </Button>
          </NavbarContent>
          <NavbarActions>
            <div className="mr-4 hidden items-center gap-2 border-r border-rule pr-6 lg:flex">
              <Activity size={14} className="animate-pulse text-signal" />
              <span className="font-mono text-[10px] text-signal uppercase">Pulse: 12ms</span>
            </div>
            <Button variant="cyber" size="sm" className="h-10 rounded-control px-8">
              LOGIN_ENCLAVE
            </Button>
          </NavbarActions>
        </NavbarContainer>
      </Navbar>
    </div>
  ),
};

/**
 * Demonstrates the mobile drawer system functionality.
 */
export const MobileDrawer: Story = {
  render: () => {
    const [isOpen, setIsOpen] = useState(true);
    return (
      <div className="relative h-[600px] overflow-hidden bg-muted/10">
        <Navbar isScrolled={true}>
          <NavbarContainer>
            <NavbarBrand href="/">
              <Logo size="sm" />
              <span className="font-bold">Aazucena</span>
            </NavbarBrand>
            <NavbarActions>
              <NavbarMobileTrigger onClick={() => setIsOpen(true)} />
            </NavbarActions>
          </NavbarContainer>
        </Navbar>

        <NavbarMobile isOpen={isOpen} onClose={() => setIsOpen(false)} variant="default">
          <div className="space-y-8">
            <div className="flex flex-col gap-4">
              <Button
                variant="ghost"
                className="h-12 justify-start text-xl font-black tracking-tighter uppercase"
              >
                Projects
              </Button>
              <Button
                variant="ghost"
                className="h-12 justify-start text-xl font-black tracking-tighter uppercase"
              >
                Journey
              </Button>
              <Button
                variant="ghost"
                className="h-12 justify-start text-xl font-black tracking-tighter uppercase"
              >
                Blog
              </Button>
            </div>
            <div className="space-y-6 border-t pt-8">
              <div className="flex items-center gap-3 px-4">
                <Globe className="size-5 text-primary" />
                <span className="text-xs font-bold tracking-widest uppercase">Select Node</span>
              </div>
              <Button className="h-14 w-full rounded-full font-black tracking-widest uppercase">
                Connect_Uplink
              </Button>
            </div>
          </div>
        </NavbarMobile>
      </div>
    );
  },
};
