import {
  CHAT_MODELS,
  CLAUDE_MODELS,
  DEFAULT_CHAT_MODEL,
  SAVINGS_BASELINE_MODEL,
  isChatModel,
  isPriced,
  priceFor,
} from '@aazucena/constants';
import { describe, expect, it } from 'vitest';
import { calculateAiCost, calculateAiSavings } from '../math';

describe('Chat model catalogue', () => {
  it('keeps one Claude model per role, in role order', () => {
    const claude = CHAT_MODELS.filter((m) => m.provider === 'anthropic');
    expect(claude.map((m) => m.role)).toEqual(['deep', 'default', 'fast']);
  });

  it('offers Kimi and Qwen through the gateway', () => {
    expect(CHAT_MODELS.find((m) => m.id === 'moonshotai/kimi-k3.1-pro')).toMatchObject({
      role: 'default',
      price: { in: 2.0, out: 10.0 },
    });
    expect(CHAT_MODELS.find((m) => m.id === 'alibaba/qwen3.8-flash')).toMatchObject({
      role: 'fast',
      price: { in: 0.15, out: 0.47 },
    });
  });

  it('lists the models in role order, Claude first within a role', () => {
    expect(CHAT_MODELS.map((m) => m.name)).toEqual([
      'Claude Opus 5.5',
      'Claude Sonnet 5.5',
      'Kimi K3.1 Pro',
      'Claude Haiku 5.5',
      'Qwen 3.8 Flash',
    ]);
  });

  it('derives each provider from the gateway id', () => {
    for (const m of CHAT_MODELS) expect(m.id.startsWith(`${m.provider}/`)).toBe(true);
  });

  it('keeps Claude Sonnet as the default chat model', () => {
    expect(DEFAULT_CHAT_MODEL).toBe('anthropic/claude-sonnet-5.5');
  });

  it('prices the qwen embedding model', () => {
    expect(priceFor('alibaba/qwen3-embedding-0.6b')).toEqual({ in: 0.01, out: 0 });
  });

  it('keeps CLAUDE_MODELS as a deprecated alias', () => {
    expect(CLAUDE_MODELS).toBe(CHAT_MODELS);
  });

  it('prices every catalogue model', () => {
    for (const m of CHAT_MODELS) {
      expect(isPriced(m.id)).toBe(true);
      expect(priceFor(m.id)).toEqual(m.price);
    }
  });

  it('keeps the default and the baseline in the catalogue', () => {
    expect(isChatModel(DEFAULT_CHAT_MODEL)).toBe(true);
    expect(isChatModel(SAVINGS_BASELINE_MODEL)).toBe(true);
  });

  it('rejects ids outside the catalogue', () => {
    expect(isChatModel('openai/gpt-4o')).toBe(false);
    expect(isChatModel('')).toBe(false);
    expect(isChatModel(42)).toBe(false);
  });

  it('prices ids case-insensitively', () => {
    expect(priceFor('Anthropic/Claude-Sonnet-5.5')).toEqual({ in: 2, out: 10 });
  });

  it('prices the retired picker id', () => {
    expect(priceFor('anthropic/claude-3-5-sonnet')).toEqual({ in: 3, out: 15 });
  });

  it('costs unknown models nothing', () => {
    expect(calculateAiCost('mystery/model', 1e6, 1e6)).toBe(0);
    expect(isPriced('mystery/model')).toBe(false);
  });

  it('treats object-prototype names as unknown models', () => {
    for (const id of ['constructor', '__proto__', 'toString', 'hasOwnProperty']) {
      expect(isPriced(id)).toBe(false);
      expect(priceFor(id)).toEqual({ in: 0, out: 0 });
      expect(calculateAiCost(id, 1e6, 1e6)).toBe(0);
    }
  });

  it('calculates cost per million tokens', () => {
    expect(calculateAiCost('anthropic/claude-sonnet-5.5', 1_000_000, 500_000)).toBe(7);
  });

  it('savings never go negative', () => {
    expect(calculateAiSavings('anthropic/claude-3-opus', 1e6, 1e6)).toBe(0);
    expect(calculateAiSavings('anthropic/claude-haiku-5.5', 1e6, 1e6)).toBeCloseTo(23.4);
  });
});
