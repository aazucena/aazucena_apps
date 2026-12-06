import type { Meta, StoryObj } from '@storybook/react-vite';
import {
  Menubar,
  MenubarCheckboxItem,
  MenubarContent,
  MenubarItem,
  MenubarLabel,
  MenubarMenu,
  MenubarRadioGroup,
  MenubarRadioItem,
  MenubarSeparator,
  MenubarShortcut,
  MenubarSub,
  MenubarSubContent,
  MenubarSubTrigger,
  MenubarTrigger,
  MenubarGroup,
  MenubarPortal,
} from '@aazucena/ui';
import {
  User,
  CogFour as Cog,
  Activity,
  Globe,
  Layout,
  PlusCircle as Plus,
  Shield,
  Zap,
  Trash,
  Copy,
  Database,
} from '@aazucena/icons';
import { useState } from 'react';

/**
 * ## Engineering Standards
 * - **Pattern:** Radix UI based horizontal menu system for primary application actions.
 * - **UX:** Features sequential menu activation; once open, hovering over other triggers activates their respective menus.
 * - **Accessibility:** Fully keyboard navigable with standard shortcut support and ARIA roles for hierarchical menus.
 * - **Variants:** Supports high-fidelity `glass` and `cyber` themes.
 */
const meta = {
  title: 'Components/Primitives/Menubar',
  component: Menubar,
  subcomponents: {
    MenubarMenu,
    MenubarTrigger,
    MenubarContent,
    MenubarItem,
    MenubarLabel,
    MenubarSeparator,
    MenubarShortcut,
    MenubarCheckboxItem,
    MenubarRadioGroup,
    MenubarRadioItem,
    MenubarSub,
    MenubarSubTrigger,
    MenubarSubContent,
    MenubarGroup,
    MenubarPortal,
  } as any,
  parameters: {
    design: {
      type: 'figma',
      url: 'https://www.figma.com/design/KIKPyhRdGbeBhj8dS0km2G/Avra-Design-System?node-id=22-28',
    },
    layout: 'centered',
    docs: {
      description: {
        component:
          'A persistent horizontal menu bar for complex application interfaces. Supports nested submenus, selection items, and keyboard shortcuts.',
      },
    },
  },
  tags: ['autodocs'],
} satisfies Meta<typeof Menubar>;

export default meta;
type Story = StoryObj<typeof meta>;

// --- STORIES ---

/**
 * Standard application-style menubar with File, Edit, and View menus.
 */
export const Basic: Story = {
  render: () => (
    <Menubar className="rounded-card border px-2">
      <MenubarMenu>
        <MenubarTrigger className="font-bold">Protocol</MenubarTrigger>
        <MenubarContent>
          <MenubarItem>
            New_Sync <MenubarShortcut>⌘N</MenubarShortcut>
          </MenubarItem>
          <MenubarItem>
            Open_Buffer <MenubarShortcut>⌘O</MenubarShortcut>
          </MenubarItem>
          <MenubarSeparator />
          <MenubarSub>
            <MenubarSubTrigger>Share_Intel</MenubarSubTrigger>
            <MenubarSubContent>
              <MenubarItem>Internal_Node</MenubarItem>
              <MenubarItem>Global_Relay</MenubarItem>
            </MenubarSubContent>
          </MenubarSub>
          <MenubarSeparator />
          <MenubarItem>Print_Report</MenubarItem>
        </MenubarContent>
      </MenubarMenu>

      <MenubarMenu>
        <MenubarTrigger className="font-bold">Edit</MenubarTrigger>
        <MenubarContent>
          <MenubarItem>
            Undo <MenubarShortcut>⌘Z</MenubarShortcut>
          </MenubarItem>
          <MenubarItem>
            Redo <MenubarShortcut>⇧⌘Z</MenubarShortcut>
          </MenubarItem>
          <MenubarSeparator />
          <MenubarItem>Reset_Session</MenubarItem>
        </MenubarContent>
      </MenubarMenu>

      <MenubarMenu>
        <MenubarTrigger className="font-bold">Security</MenubarTrigger>
        <MenubarContent>
          <MenubarCheckboxItem checked>Enable_Firewall</MenubarCheckboxItem>
          <MenubarCheckboxItem>Log_Inbound_Traffic</MenubarCheckboxItem>
          <MenubarSeparator />
          <MenubarLabel>Encryption_Level</MenubarLabel>
          <MenubarRadioGroup value="aes">
            <MenubarRadioItem value="aes">AES_256</MenubarRadioItem>
            <MenubarRadioItem value="chacha">CHACHA20</MenubarRadioItem>
          </MenubarRadioGroup>
        </MenubarContent>
      </MenubarMenu>
    </Menubar>
  ),
};

/**
 * Cyber variant: signal rule and Fira Code labels.
 */
export const CyberTerminal: Story = {
  render: () => (
    <div className="rounded-card border border-signal/10 bg-background p-10">
      <Menubar className="border-none bg-transparent font-mono">
        <MenubarMenu>
          <MenubarTrigger className="font-black tracking-tighter text-signal uppercase italic hover:bg-signal/10">
            // KERNEL
          </MenubarTrigger>
          <MenubarContent variant="cyber" className="w-64">
            <MenubarLabel className="text-[10px] text-signal uppercase">
              # CORE_OPERATIONS
            </MenubarLabel>
            <MenubarSeparator className="bg-signal/20" />
            <MenubarItem className="gap-3 focus:bg-signal/20 focus:text-signal">
              <Activity className="size-4" /> STATUS_REPORT
            </MenubarItem>
            <MenubarItem className="gap-3 focus:bg-signal/20 focus:text-signal">
              <Zap className="size-4" /> INITIALIZE_BOOT
            </MenubarItem>
            <MenubarSeparator className="bg-signal/20" />
            <MenubarItem className="text-alert focus:bg-alert/20">SHUTDOWN_NODE</MenubarItem>
          </MenubarContent>
        </MenubarMenu>

        <MenubarMenu>
          <MenubarTrigger className="font-black tracking-tighter text-signal uppercase italic hover:bg-signal/10">
            // NETWORK
          </MenubarTrigger>
          <MenubarContent variant="cyber" className="w-64">
            <MenubarItem className="gap-3 focus:bg-signal/20 focus:text-signal">
              <Globe className="size-4" /> SCAN_PORTS
            </MenubarItem>
            <MenubarItem className="gap-3 focus:bg-signal/20 focus:text-signal">
              <Database className="size-4" /> SYNC_CLUSTER
            </MenubarItem>
          </MenubarContent>
        </MenubarMenu>
      </Menubar>
    </div>
  ),
};

/**
 * Immersive glass variant, ideal for top-level toolbars over complex backgrounds.
 */
export const GlassToolbar: Story = {
  render: () => (
    <div className="relative overflow-hidden rounded-card p-40">
      <div className="absolute top-10 left-1/2 w-fit -translate-x-1/2">
        <Menubar className="h-12 rounded-control border-rule bg-state px-4 text-foreground">
          <MenubarMenu>
            <MenubarTrigger className="text-xs font-black tracking-widest uppercase focus:bg-state data-[state=open]:bg-state">
              Layers
            </MenubarTrigger>
            <MenubarContent variant="glass" className="border-rule text-foreground">
              <MenubarItem className="focus:bg-state">Troposphere</MenubarItem>
              <MenubarItem className="focus:bg-state">Mesosphere</MenubarItem>
              <MenubarItem className="focus:bg-state">Exosphere</MenubarItem>
            </MenubarContent>
          </MenubarMenu>
          <MenubarMenu>
            <MenubarTrigger className="text-xs font-black tracking-widest uppercase focus:bg-state data-[state=open]:bg-state">
              View
            </MenubarTrigger>
            <MenubarContent variant="glass" className="border-rule text-foreground">
              <MenubarCheckboxItem checked className="focus:bg-state">
                Show_Telemetry
              </MenubarCheckboxItem>
              <MenubarCheckboxItem className="focus:bg-state">Grid_Overlay</MenubarCheckboxItem>
            </MenubarContent>
          </MenubarMenu>
        </Menubar>
      </div>
    </div>
  ),
};
