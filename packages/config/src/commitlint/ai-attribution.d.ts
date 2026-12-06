export interface AiTool {
  name: string;
  pattern: RegExp;
}

export interface AiAttributionFinding {
  line: number;
  text: string;
  reason: string;
}

export const AI_TOOLS: readonly AiTool[];
export function findAiAttribution(message: string): AiAttributionFinding[];
