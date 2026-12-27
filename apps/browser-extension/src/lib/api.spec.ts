import { afterEach, describe, expect, it, vi } from 'vitest';
import { runJobAssistant } from './api';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('runJobAssistant', () => {
  it('gets a fresh token for every step', async () => {
    vi.useFakeTimers();
    const tokens: string[] = [];
    vi.stubGlobal('fetch', async (_url: string, init: { headers: Record<string, string> }) => {
      tokens.push(init.headers.Authorization!);
      return new Response(JSON.stringify({ data: { letter: 'Dear' } }));
    });
    let issued = 0;
    const run = runJobAssistant(
      { id: '1', title: 'Dev', company: 'Acme' },
      async () => `t${++issued}`,
      'http://localhost',
    );
    await vi.runAllTimersAsync();
    const result = await run;
    expect(tokens).toEqual([1, 2, 3, 4, 5].map((n) => `Bearer t${n}`));
    expect(result.errors).toBeUndefined();
    expect(result.coverLetter).toBe('Dear');
  });
});
