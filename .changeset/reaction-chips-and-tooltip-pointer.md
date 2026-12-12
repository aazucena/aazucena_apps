---
'@aazucena/ui': minor
---

Adds `ReactionChip`, `ReactionBar` (with `ReactionAdd`) and `ChoicePrompt`. `TooltipContent` gains an optional `arrow` pointer, and its default fill is now the panel look (`bg-panel-raised`, rule border) instead of solid `bg-primary`.

Adds `EmojiPicker` (default and compact `bubble` sizes, optional skin tones; wraps `frimousse`, now a dependency) and `ChatBubble variant="emoji"` for a single big emoji. The `ReactionBar` picker popover is named "Add a reaction".

`ReactionBar` takes an optional `describeChip` that opens a tooltip on each chip it returns text for.

`ChoicePrompt`'s `text` is now optional; without it no lead line renders and the group is named by `label` or `aria-label`.

`ChoicePrompt` gains `variant="bubble"`: no box, a `YOU CHOOSE` / `YOU CHOSE` label, and small buttons side by side with a check on the pick.

`ReactionBar` takes `popoverProps` (`collisionBoundary`, `collisionPadding`, `align`) for its picker popover, which now opens end-aligned on an end-aligned bar.

`ChoicePrompt` takes `disabled`, which makes every choice inert without choosing one.
