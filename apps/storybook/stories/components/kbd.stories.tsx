import type { Meta, StoryObj } from '@storybook/react-vite';
import { Kbd, KbdGroup } from '@aazucena/ui';

/**
 * ## Engineering Standards
 * - **Pattern:** Semantic primitive for keyboard shortcuts and hardware key representations.
 * - **Accessibility:** Built with the standard `<kbd>` HTML element for proper screen reader recognition.
 * - **UX:** Features `pointer-events-none` and `select-none` to prevent interference with interactive parent components.
 * - **Design:** Optimized for high-density UI contexts (Tooltips, Menus, Command Palettes).
 */
const meta = {
  title: 'Components/Primitives/Kbd',
  component: Kbd,
  subcomponents: { KbdGroup } as any,
  parameters: {
    design: {
      type: 'figma',
      url: 'https://www.figma.com/design/KIKPyhRdGbeBhj8dS0km2G/Avra-Design-System?node-id=23-120',
    },
    layout: 'centered',
    docs: {
      description: {
        component: 'A component used to display keyboard shortcuts and command triggers.',
      },
    },
  },
  tags: ['autodocs'],
} satisfies Meta<typeof Kbd>;

export default meta;
type Story = StoryObj<typeof meta>;

// --- STORIES ---

/**
 * Standard implementation for a single key or short combo.
 */
export const Basic: Story = {
  args: {
    children: '⌘K',
  },
};

/**
 * Demonstrates the grouping pattern for multi-step or multi-key shortcuts.
 */
export const ShortcutCombo: Story = {
  render: () => (
    <div className="flex flex-col items-center gap-6">
      <div className="flex items-center gap-4">
        <span className="text-xs font-black tracking-widest text-muted-foreground uppercase">
          Open_Command_Palette
        </span>
        <KbdGroup>
          <Kbd>⌘</Kbd>
          <Kbd>K</Kbd>
        </KbdGroup>
      </div>

      <div className="flex items-center gap-4">
        <span className="text-xs font-black tracking-widest text-muted-foreground uppercase">
          Hard_Refresh
        </span>
        <KbdGroup>
          <Kbd>⇧</Kbd>
          <Kbd>⌘</Kbd>
          <Kbd>R</Kbd>
        </KbdGroup>
      </div>
    </div>
  ),
};

/**
 * Showcases the specific styling when nested within technical context like tooltips.
 */
export const TechnicalContext: Story = {
  render: () => (
    <div className="flex flex-col items-center gap-4 rounded-card border-2 border-dashed bg-muted/5 p-8">
      <div className="flex items-center gap-4 rounded-card border border-rule bg-background p-4 text-foreground">
        <span className="font-mono text-[10px] tracking-tighter text-muted-foreground uppercase">
          Terminal_Toggle
        </span>
        <Kbd className="h-6 min-w-6 rounded-control border-rule bg-state px-2 text-foreground">
          F12
        </Kbd>
      </div>
      <p className="font-mono text-[9px] text-muted-foreground italic">// AUTO_LINKING_DETECTED</p>
    </div>
  ),
};
