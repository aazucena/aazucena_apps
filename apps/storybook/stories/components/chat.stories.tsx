import type { Meta, StoryObj } from '@storybook/react-vite';
import {
  Chat,
  ChatFeed,
  ChatMessage,
  ChatAvatar,
  ChatContent,
  ChatBubble,
  ChatReasoning,
  ChatInputContainer,
  ChatInputWrapper,
  ChatInputArea,
  ChatInputSubmit,
  ChatInputFooter,
  ChatThread,
  ChatThreadTitle,
  ChatThreadMeta,
  ChatThreadAction,
  ChatThreadIcon,
  ChatThreadContent,
  ChatHeader,
  ChatActions,
} from '@aazucena/ui';
import { Badge, Button, EmojiPicker, ReactionBar, reactionChipVariants } from '@aazucena/ui';
import { expect, fn, userEvent, within } from 'storybook/test';
import { FIXTURE_URL, stubEmojiFetch } from '../fixtures/emoji-fetch';
import { Trash, Message, Copy, Refresh, Sparkles } from '@aazucena/icons';

/**
 * ## Engineering Standards
 * - **CDD Pattern:** Deeply atomic system for building high-fidelity AI interfaces.
 * - **Variants:** Supports `glass`, `cyber`, `ai`, and `muted` themes.
 * - **UX:** Integrated `ChatReasoning` for "Chain of Thought" visibility and `ChatActions` for message-level utilities.
 * - **Responsiveness:** Fluid input system with `ChatInputArea` (Textarea auto-expand ready) and sticky footer.
 */
const meta = {
  title: 'Components/AI/Chat',
  component: Chat,
  subcomponents: {
    ChatFeed,
    ChatMessage,
    ChatAvatar,
    ChatContent,
    ChatBubble,
    ChatReasoning,
    ChatInputContainer,
    ChatInputWrapper,
    ChatInputArea,
    ChatInputSubmit,
    ChatInputFooter,
    ChatThread,
    ChatHeader,
    ChatActions,
  } as any,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'A comprehensive suite of components for building AI-driven conversational interfaces. Includes message feeds, inputs, and thread management.',
      },
    },
  },
  tags: ['autodocs'],
} satisfies Meta<typeof Chat>;

export default meta;
type Story = StoryObj<typeof meta>;

// --- STORIES ---

/**
 * The standard conversational interface with mixed message roles and internal reasoning.
 */
export const FullInterface: Story = {
  render: () => (
    <div className="m-10 flex h-[600px] flex-col overflow-hidden rounded-card border bg-background">
      <Chat>
        <div className="flex items-center justify-between border-b bg-muted/30 p-4 px-6">
          <div className="flex items-center gap-3">
            <div className="size-2 animate-pulse rounded-full bg-success" />
            <span className="text-[10px] font-black tracking-widest uppercase">
              AZUCENA_AI // AGENT_01
            </span>
          </div>
          <Badge variant="outline" size="xs">
            v3.5_SONNET
          </Badge>
        </div>

        <ChatFeed>
          <ChatMessage role="assistant">
            <ChatAvatar variant="ai" />
            <ChatContent role="assistant">
              <ChatBubble>
                Hello! I am Azucena_AI. I've finished indexing your latest telemetry stream. How can
                I help you analyze the results?
              </ChatBubble>
              <ChatActions>
                <Button aria-label="Copy" variant="ghost" size="icon" className="size-6">
                  <Copy size={12} />
                </Button>
                <Button aria-label="Refresh" variant="ghost" size="icon" className="size-6">
                  <Refresh size={12} />
                </Button>
              </ChatActions>
            </ChatContent>
          </ChatMessage>

          <ChatMessage role="user">
            <ChatAvatar variant="default" />
            <ChatContent role="user">
              <ChatBubble variant="muted" role="user">
                What is the current stability index for the Mesosphere layer?
              </ChatBubble>
            </ChatContent>
          </ChatMessage>

          <ChatMessage role="assistant">
            <ChatAvatar variant="cyber" />
            <ChatContent role="assistant">
              <ChatReasoning>
                Querying database: stability_metrics.mesosphere... Normalizing data over 60m
                window... Result: 0.99984
              </ChatReasoning>
              <ChatBubble variant="cyber">
                Stability is at **99.98%**. Signal gain is consistent at 85dBm with zero dropped
                packets in the last 15 minutes.
              </ChatBubble>
            </ChatContent>
          </ChatMessage>
        </ChatFeed>

        <ChatInputContainer>
          <ChatInputWrapper>
            <ChatInputArea placeholder="Command input..." />
            <ChatInputSubmit />
          </ChatInputWrapper>
          <ChatInputFooter>
            <div className="flex gap-4">
              <span>Latency: 42ms</span>
              <span>Tokens: 1.2K</span>
            </div>
            <span className="tracking-tighter text-primary">ENCRYPTION_ACTIVE</span>
          </ChatInputFooter>
        </ChatInputContainer>
      </Chat>
    </div>
  ),
};

/**
 * Showcase of message bubble themes for assistant responses.
 */
export const MessageVariants: Story = {
  render: () => (
    <div className="mx-auto max-w-2xl space-y-12 p-10">
      <div className="space-y-4">
        <p className="text-center text-[10px] font-black tracking-[0.3em] text-muted-foreground uppercase">
          DEFAULT_THEME
        </p>
        <ChatMessage role="assistant">
          <ChatAvatar variant="default" />
          <ChatContent role="assistant">
            <ChatBubble variant="default">
              Standard typography and contrast for high readability.
            </ChatBubble>
          </ChatContent>
        </ChatMessage>
      </div>

      <div className="space-y-4">
        <p className="text-center text-[10px] font-black tracking-[0.3em] text-muted-foreground uppercase">
          CYBER_THEME
        </p>
        <ChatMessage role="assistant">
          <ChatAvatar variant="cyber" />
          <ChatContent role="assistant">
            <ChatBubble variant="cyber">
              High-contrast borders and mono font for technical outputs.
            </ChatBubble>
          </ChatContent>
        </ChatMessage>
      </div>

      <div className="space-y-4">
        <p className="text-center text-[10px] font-black tracking-[0.3em] text-muted-foreground uppercase">
          GLASS_THEME
        </p>
        <div className="rounded-card p-10">
          <ChatMessage role="assistant">
            <ChatAvatar variant="glass" />
            <ChatContent role="assistant">
              <ChatBubble variant="glass">
                Subtle transparency for atmospheric UI layers.
              </ChatBubble>
            </ChatContent>
          </ChatMessage>
        </div>
      </div>
    </div>
  ),
};

/**
 * Thread management components for sidebar or history navigation.
 */
export const ThreadList: Story = {
  render: () => (
    <div className="mx-auto max-w-md space-y-4 p-10">
      <h3 className="mb-6 text-xs font-black tracking-widest text-muted-foreground uppercase">
        Archive_Threads
      </h3>

      <ChatThread isActive>
        <ChatThreadIcon>
          <Sparkles size={18} className="text-primary" />
        </ChatThreadIcon>
        <ChatThreadContent>
          <ChatThreadTitle>Mesosphere Stability Analysis</ChatThreadTitle>
          <ChatThreadMeta>ACTIVE_SESSION</ChatThreadMeta>
        </ChatThreadContent>
        <ChatThreadAction aria-label="Delete chat">
          <Trash size={14} />
        </ChatThreadAction>
      </ChatThread>

      <ChatThread>
        <ChatThreadIcon>
          <Message size={18} />
        </ChatThreadIcon>
        <ChatThreadContent>
          <ChatThreadTitle>Database Migration Protocol</ChatThreadTitle>
          <ChatThreadMeta>2h ago</ChatThreadMeta>
        </ChatThreadContent>
        <ChatThreadAction aria-label="Delete chat">
          <Trash size={14} />
        </ChatThreadAction>
      </ChatThread>

      <ChatThread variant="cyber">
        <ChatThreadIcon>
          <Message size={18} className="text-signal" />
        </ChatThreadIcon>
        <ChatThreadContent>
          <ChatThreadTitle>// SIGNAL_LOCK_0x7F</ChatThreadTitle>
          <ChatThreadMeta>TERMINATED</ChatThreadMeta>
        </ChatThreadContent>
        <ChatThreadAction variant="cyber" aria-label="Copy chat">
          <Copy size={14} />
        </ChatThreadAction>
      </ChatThread>
    </div>
  ),
};

/**
 * A visitor message of exactly one emoji shows as the big emoji (`variant="emoji"`, no
 * bubble), named with `aria-label`. Rin's reaction sits under it, right-aligned.
 */
export const BigEmoji: Story = {
  tags: ['interaction-test'],
  parameters: { layout: 'padded' },
  render: () => (
    <div className="mx-auto max-w-sm p-6">
      <ChatMessage role="user">
        <ChatContent role="user">
          <ChatBubble variant="emoji" role="user">
            <span role="img" aria-label="Sent 😂">
              😂
            </span>
          </ChatBubble>
          <div className="mt-1 flex items-center justify-end gap-2">
            <span className="text-xs text-muted-foreground">Rin reacted</span>
            <span
              role="img"
              aria-label="Rin reacted 👍"
              className={reactionChipVariants({ selected: false, size: 'sm' })}
            >
              <span aria-hidden="true">👍</span>
            </span>
          </div>
        </ChatContent>
      </ChatMessage>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const bubble = canvas.getByLabelText('Sent 😂').parentElement!;
    const style = getComputedStyle(bubble);
    await expect(style.borderTopWidth).toBe('0px');
    await expect(style.paddingTop).toBe('0px');
    await expect(style.paddingLeft).toBe('0px');
    await expect(style.backgroundColor).toBe('rgba(0, 0, 0, 0)');
    await expect(canvas.getByText('Rin reacted')).toBeVisible();
  },
};

/** Two emojis stay in a normal visitor bubble; only a single emoji expands. */
export const TwoEmojis: Story = {
  tags: ['interaction-test'],
  parameters: { layout: 'padded' },
  render: () => (
    <div className="mx-auto max-w-sm p-6">
      <ChatMessage role="user">
        <ChatContent role="user">
          <ChatBubble variant="default" role="user">
            🤔😂
          </ChatBubble>
        </ChatContent>
      </ChatMessage>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const bubble = within(canvasElement).getByText('🤔😂');
    await expect(bubble).toBeVisible();
    const style = getComputedStyle(bubble);
    await expect(parseFloat(style.borderTopWidth)).toBeGreaterThan(0);
    await expect(parseFloat(style.paddingTop)).toBeGreaterThan(0);
    await expect(parseFloat(style.paddingLeft)).toBeGreaterThan(0);
  },
};

/**
 * Rin's answer with the visitor's reactions under it. The add button opens the compact
 * picker upward; the canvas leaves room above for it.
 */
export const AIMessageWithReactions: Story = {
  tags: ['interaction-test'],
  parameters: { layout: 'padded' },
  beforeEach: stubEmojiFetch,
  render: () => (
    <div className="mx-auto flex min-h-[680px] max-w-sm flex-col justify-end p-6">
      <ChatMessage role="assistant">
        <ChatAvatar variant="ai" />
        <ChatContent role="assistant">
          <ChatBubble variant="default" role="assistant">
            I built this with Astro and React. Ask me about any part of it.
          </ChatBubble>
          <ReactionBar
            variant="bubble"
            align="end"
            quick={['👍', '👎', '😂', '😮', '❤️']}
            reactions={[{ emoji: '😂', selected: true }]}
            onToggle={fn()}
            renderPicker={({ onSelect }) => (
              <EmojiPicker variant="bubble" emojibaseUrl={FIXTURE_URL} onSelect={onSelect} />
            )}
          />
        </ChatContent>
      </ChatMessage>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Add reaction' }));
    const body = within(document.body);
    await expect(await body.findByText('Smileys & emotion')).toBeVisible();
    await expect(body.getByText('Activities')).toBeInTheDocument();
  },
};
