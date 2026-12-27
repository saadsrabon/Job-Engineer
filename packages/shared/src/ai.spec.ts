import { afterEach, describe, expect, it, vi } from 'vitest';
import { AiChatClient, parseJsonFromAssistantText } from './ai-client';
import { resolveAgentMaxTokens, resolveResumeParserMaxTokens } from './ai-config';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('parseJsonFromAssistantText', () => {
  it('parses fenced JSON', () => {
    expect(parseJsonFromAssistantText('Sure:\n```json\n{"a":1}\n```')).toEqual({ a: 1 });
  });

  it('salvages nested output that was cut off mid-value', () => {
    const cut = '{"skills":[{"name":"Go"},{"name":"Ru';
    expect(parseJsonFromAssistantText(cut)).toEqual({ skills: [{ name: 'Go' }, {}] });
  });

  it('ignores brackets inside strings when repairing', () => {
    expect(parseJsonFromAssistantText('{"a":"x ] } [","b":["y","z')).toEqual({
      a: 'x ] } [',
      b: ['y'],
    });
  });

  it('reports truncation when repair is not allowed', () => {
    expect(() => parseJsonFromAssistantText('{"a":[1,2', 'length', false)).toThrow(/truncated/);
  });
});

describe('resume parser token limit', () => {
  it('ignores the legacy 128 token setting', () => {
    vi.stubEnv('AI_MAX_TOKENS_RESUME_PARSER', '');
    vi.stubEnv('OPENROUTER_RESUME_PARSER_MAX_TOKENS', '128');
    expect(resolveAgentMaxTokens('resume-parser')).toBe(4096);
    expect(resolveResumeParserMaxTokens('128')).toBe(4096);
  });

  it('honours a usable setting', () => {
    expect(resolveResumeParserMaxTokens('2048')).toBe(2048);
  });
});

describe('AiChatClient', () => {
  const reply = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
  const completion = (content: string, finish_reason = 'stop') =>
    reply({ choices: [{ message: { content }, finish_reason }] });

  it('retries truncated JSON with a larger token budget', async () => {
    vi.useFakeTimers();
    vi.stubEnv('AI_API_KEY', 'test');
    const fetchMock = vi
      .fn()
      .mockImplementationOnce(async () => completion('{"a":[1,2', 'length'))
      .mockImplementationOnce(async () => completion('{"a":[1,2', 'length'))
      .mockImplementation(async () => completion('{"a":[1,2,3]}'));
    vi.stubGlobal('fetch', fetchMock);

    const promise = new AiChatClient({ maxTokens: 1000 }).extractJson([]);
    await vi.runAllTimersAsync();

    await expect(promise).resolves.toEqual({ a: [1, 2, 3] });
    const budgets = fetchMock.mock.calls.map(([, init]) => JSON.parse(init.body).max_tokens);
    expect(budgets).toEqual([1000, 1000, 2000]);
  });

  it('surfaces errors sent with a 200 status', async () => {
    vi.stubEnv('AI_API_KEY', 'test');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => reply({ error: { message: 'model gone' } })),
    );
    await expect(new AiChatClient().chat([])).rejects.toThrow('model gone');
  });
});
