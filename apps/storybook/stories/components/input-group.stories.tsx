import type { Meta, StoryObj } from '@storybook/react-vite';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupText,
  InputGroupInput,
  InputGroupButton,
  InputGroupTextarea,
} from '@aazucena/ui';
import { Button } from '@aazucena/ui';
import { Globe, Database, Search, Copy, Refresh, Shield, Send } from '@aazucena/icons';

/**
 * ## Engineering Standards
 * - **CDD Pattern:** Composite input container for grouping addons, buttons, and text prefixes/suffixes.
 * - **UX:** Automatically manages focus delegation; clicking an addon focuses the nested input.
 * - **Architecture:** Unifies internal borders and corner-radii to present a single cohesive module.
 * - **Accessibility:** Built with standard ARIA group roles and supports keyboard navigation for nested actions.
 */
const meta = {
  title: 'Components/Forms/InputGroup',
  component: InputGroup,
  subcomponents: {
    InputGroupAddon,
    InputGroupText,
    InputGroupInput,
    InputGroupButton,
    InputGroupTextarea,
  } as any,
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'A wrapper for clustering input elements with related actions, icons, or labels.',
      },
    },
  },
  tags: ['autodocs'],
} satisfies Meta<typeof InputGroup>;

export default meta;
type Story = StoryObj<typeof meta>;

// --- STORIES ---

/**
 * Standard implementation showing prefix icons and suffix text.
 */
export const Basic: Story = {
  render: () => (
    <div className="w-96 space-y-6">
      <InputGroup>
        <InputGroupAddon>
          <Globe size={14} />
        </InputGroupAddon>
        <InputGroupInput placeholder="https://aazucena.com" />
      </InputGroup>

      <InputGroup>
        <InputGroupInput placeholder="user_handle" />
        <InputGroupAddon align="inline-end">
          <InputGroupText>@node_alpha</InputGroupText>
        </InputGroupAddon>
      </InputGroup>
    </div>
  ),
};

/**
 * Cyber variant: signal rule and Fira Code labels.
 */
export const CyberTerminal: Story = {
  render: () => (
    <div className="w-96 rounded-card border border-signal/10 bg-background p-10">
      <InputGroup className="h-12 rounded-card border-signal/30 bg-signal/5">
        <InputGroupAddon className="pl-4 text-signal">
          <Database size={16} />
        </InputGroupAddon>
        <InputGroupInput
          className="font-mono tracking-widest text-signal uppercase placeholder:text-signal/20"
          placeholder="QUERY_ID"
        />
        <InputGroupAddon align="inline-end">
          <InputGroupButton
            aria-label="Refresh"
            variant="ghost"
            size="icon-sm"
            className="mr-1 text-signal hover:bg-signal/10"
          >
            <Refresh size={14} />
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
    </div>
  ),
};

/**
 * Demonstrates the block-start alignment for multiline technical comments.
 */
export const MultilineConfig: Story = {
  render: () => (
    <div className="w-[500px]">
      <InputGroup className="h-auto">
        <InputGroupAddon align="block-start" className="border-b bg-muted/30">
          <div className="flex items-center gap-2">
            <Shield size={14} className="text-primary" />
            <span className="text-[10px] font-black tracking-widest text-muted-foreground uppercase">
              Security_Protocol_Override
            </span>
          </div>
        </InputGroupAddon>
        <InputGroupTextarea
          placeholder="Paste RSA public key or PGP signature here..."
          className="min-h-[150px] p-4 font-mono text-xs"
        />
        <InputGroupAddon align="inline-end" className="absolute right-2 bottom-2 border-none">
          <InputGroupButton variant="default" size="sm" className="h-10 rounded-control px-6">
            Apply_Key
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
    </div>
  ),
};

/**
 * Integrated search pattern with primary action button.
 */
export const IntegratedSearch: Story = {
  render: () => (
    <div className="w-[500px]">
      <InputGroup className="h-14 overflow-hidden rounded-full border-rule pl-6">
        <Search className="mr-2 size-5 opacity-40" />
        <InputGroupInput placeholder="Search node registry..." className="text-base" />
        <InputGroupAddon align="inline-end" className="p-0">
          <Button className="h-14 rounded-none bg-primary px-8 font-black tracking-widest uppercase hover:bg-primary/90">
            Search
          </Button>
        </InputGroupAddon>
      </InputGroup>
    </div>
  ),
};
