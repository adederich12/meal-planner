import type Anthropic from '@anthropic-ai/sdk';
import { describe, expect, it } from 'vitest';
import { createClaudeRecipeAi, type AiUsage } from './recipe-ai.js';

/** Just enough of the SDK client for one parse() call; no network. */
function fakeClient(response: object): Anthropic {
  return { beta: { messages: { parse: async () => response } } } as unknown as Anthropic;
}

const usage = {
  input_tokens: 1200,
  output_tokens: 340,
  cache_creation_input_tokens: null,
  cache_read_input_tokens: 2500,
  iterations: null,
};

describe('Claude usage reporting', () => {
  it('reports token counts for every call', async () => {
    const seen: AiUsage[] = [];
    const ai = createClaudeRecipeAi(
      fakeClient({
        model: 'claude-opus-5-5',
        stop_reason: 'end_turn',
        usage,
        parsed_output: { lines: [] },
      }),
      { onUsage: (u) => seen.push(u) },
    );
    await ai.parseLines({ lines: ['1 onion'], catalog: [] });
    expect(seen).toEqual([
      expect.objectContaining({
        task: 'parseLines',
        model: 'claude-opus-5-5',
        fellBack: false,
        inputTokens: 1200,
        outputTokens: 340,
        cacheWriteTokens: 0,
        cacheReadTokens: 2500,
        stopReason: 'end_turn',
      }),
    ]);
  });

  it('still reports usage when the answer is unusable, and flags a fallback', async () => {
    const seen: AiUsage[] = [];
    const ai = createClaudeRecipeAi(
      fakeClient({
        model: 'claude-sonnet-5-5',
        stop_reason: 'max_tokens',
        usage: { ...usage, iterations: [{ type: 'fallback_message' }] },
        parsed_output: null,
      }),
      { onUsage: (u) => seen.push(u) },
    );
    await expect(ai.parseLines({ lines: ['1 onion'], catalog: [] })).rejects.toThrow(/incomplete/);
    expect(seen[0]).toMatchObject({ fellBack: true, stopReason: 'max_tokens' });
  });
});
