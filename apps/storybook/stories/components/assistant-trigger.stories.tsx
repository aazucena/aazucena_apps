import type { Meta, StoryObj } from '@storybook/react-vite';
import { within, userEvent } from 'storybook/test';
import { AssistantTrigger } from '@aazucena/ui';
import {
  Chat,
  ChatFeed,
  ChatMessage,
  ChatAvatar,
  ChatContent,
  ChatBubble,
  ChatInputContainer,
  ChatInputWrapper,
  ChatInputArea,
  ChatInputSubmit,
  Card,
} from '@aazucena/ui';
import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';

/**
 * ## Engineering Standards
 * - **UX:** Floating Action Button (FAB) pattern for global AI access.
 * - **Accessibility:** Uses Tooltip for hover labels and ARIA labels for state transition.
 * - **Animation:** Framer Motion orchestrates the Icon toggle and Chat window presence.
 * - **Variants:** Supports `glass`, `cyber`, and `ai` (gradient) styles to match site context.
 */
const meta = {
  title: 'Components/AI/AssistantTrigger',
  component: AssistantTrigger,
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'A global floating trigger used to activate the AI assistant. Features state-aware icons, notification badges, and built-in tooltip support.',
      },
    },
  },
  tags: ['autodocs', 'interaction-test'],
  argTypes: {
    variant: {
      control: 'select',
      options: ['default', 'glass', 'cyber', 'ai'],
      description: 'The visual style of the trigger',
      table: { category: 'Appearance' },
    },
    size: {
      control: 'select',
      options: ['default', 'lg', 'xl'],
      description: 'The physical size of the trigger',
      table: { category: 'Appearance' },
    },
    isOpen: {
      control: 'boolean',
      description: 'Current toggle state',
      table: { category: 'State' },
    },
    hasNotification: {
      control: 'boolean',
      description: 'Displays a pulsing notification dot',
      table: { category: 'State' },
    },
    label: {
      control: 'text',
      description: 'Optional text label shown next to icon',
      table: { category: 'Content' },
    },
    tooltip: {
      control: 'text',
      description: 'Text shown in the hover tooltip',
      table: { category: 'Content' },
    },
  },
} satisfies Meta<typeof AssistantTrigger>;

export default meta;
type Story = StoryObj<typeof meta>;

// --- STORIES ---

/**
 * The standard AI-branded trigger with built-in tooltip.
 */
export const Basic: Story = {
  args: {
    variant: 'ai',
    tooltip: 'Ask AI Assistant',
    className: 'static', // Override fixed for demo
  },
};

/**
 * Full implementation example showing the transition to a chat window.
 */
export const FullInterface: Story = {
  render: (args) => {
    const [isOpen, setIsOpen] = useState(args.isOpen || false);
    return (
      <div className="relative flex h-[500px] w-[500px] items-center justify-center rounded-card border border-dashed bg-muted/5">
        <div className="space-y-2 text-center text-muted-foreground select-none">
          <p className="text-sm font-black tracking-widest uppercase">STAGE_ENVIRONMENT</p>
          <p className="font-mono text-[10px] italic">// TRIGGER_IS_BOTTOM_RIGHT</p>
        </div>

        <AnimatePresence>
          {isOpen && (
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20, filter: 'blur(10px)' }}
              animate={{ opacity: 1, scale: 1, y: 0, filter: 'blur(0px)' }}
              exit={{ opacity: 0, scale: 0.9, y: 20, filter: 'blur(10px)' }}
              className="absolute right-4 bottom-24 z-50 w-80"
            >
              <Card
                variant="cyber"
                className="flex h-[400px] flex-col overflow-hidden border-signal/30"
              >
                <Chat>
                  <div className="border-b border-signal/10 bg-signal/5 p-4">
                    <p className="font-mono text-[10px] tracking-tighter text-signal">
                      INTELLIGENCE_UPLINK_ESTABLISHED
                    </p>
                  </div>
                  <ChatFeed className="p-4">
                    <ChatMessage role="assistant">
                      <ChatAvatar variant="ai" />
                      <ChatContent role="assistant">
                        <ChatBubble variant="cyber">
                          Protocol 7 initiated. How can I assist with your engineering queries
                          today?
                        </ChatBubble>
                      </ChatContent>
                    </ChatMessage>
                  </ChatFeed>
                  <ChatInputContainer className="border-t border-signal/10 p-4">
                    <ChatInputWrapper>
                      <ChatInputArea
                        placeholder="Command input..."
                        className="min-h-[40px] text-xs"
                      />
                      <ChatInputSubmit className="h-8 w-8" />
                    </ChatInputWrapper>
                  </ChatInputContainer>
                </Chat>
              </Card>
            </motion.div>
          )}
        </AnimatePresence>

        <AssistantTrigger
          {...args}
          className="absolute right-4 bottom-4"
          isOpen={isOpen}
          onClick={() => setIsOpen(!isOpen)}
        />
      </div>
    );
  },
};

/**
 * High-urgency state with notification badge and cyber aesthetic.
 */
export const AlertState: Story = {
  args: {
    ...Basic.args,
    variant: 'cyber',
    label: 'UPLINK',
    hasNotification: true,
    tooltip: '1 Pending Transmission',
  },
};

/**
 * Minimalist glass variant, ideal for content-heavy pages.
 */
export const GlassVariant: Story = {
  args: {
    ...Basic.args,
    variant: 'glass',
    size: 'lg',
  },
};

/**
 * Automated test for opening the assistant interface.
 */
export const AutomatedToggle: Story = {
  ...FullInterface,
  play: async ({ canvasElement }: any) => {
    const canvas = within(canvasElement);
    const trigger = canvas.getByRole('button');

    // Initial state check
    await new Promise((r) => setTimeout(r, 1000));

    // Open
    await userEvent.click(trigger);

    // Wait for animation
    await new Promise((r) => setTimeout(r, 1500));

    // Close
    await userEvent.click(trigger);
  },
};
