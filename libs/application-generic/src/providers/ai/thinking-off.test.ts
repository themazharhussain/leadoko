import { describe, expect, it } from 'vitest';
import { thinkingOffFor, withThinkingOff } from './thinking-off.js';

const refusal = Object.assign(new Error('400 "thinking.type.between_tools" is not supported for this model.'), {
  status: 400,
});

describe('thinking off', () => {
  it('uses disabled for Haiku and between_tools for the others', () => {
    expect(thinkingOffFor('claude-haiku-5-5')).toEqual({ type: 'disabled' });
    expect(thinkingOffFor('claude-sonnet-5-5')).toEqual({ type: 'between_tools' });
  });

  it('tries the other setting once when the model refuses the first', async () => {
    const tried: string[] = [];
    const answer = await withThinkingOff('claude-sonnet-5-5', async (thinking) => {
      tried.push(thinking.type);
      if (thinking.type === 'between_tools') throw refusal;
      return 'ok';
    });
    expect(answer).toBe('ok');
    expect(tried).toEqual(['between_tools', 'disabled']);
  });

  it('never retries any other failure', async () => {
    let calls = 0;
    const timeout = Object.assign(new Error('Request timed out'), { status: 408 });
    await expect(
      withThinkingOff('claude-haiku-5-5', async () => {
        calls += 1;
        throw timeout;
      })
    ).rejects.toBe(timeout);
    expect(calls).toBe(1);
  });
});
