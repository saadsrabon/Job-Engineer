import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClient } from './api-client';

const client = new ApiClient({ baseUrl: 'http://api', getToken: async () => 't' });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function stubSlowFetch(ms: number) {
  vi.useFakeTimers();
  vi.stubGlobal(
    'fetch',
    vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise((resolve, reject) => {
          const timer = setTimeout(() => resolve(Response.json({ data: 'ok' })), ms);
          init.signal!.addEventListener('abort', () => {
            clearTimeout(timer);
            reject(new DOMException('aborted', 'AbortError'));
          });
        }),
    ),
  );
}

describe('ApiClient', () => {
  it('waits for AI endpoints that take longer than 15 seconds', async () => {
    stubSlowFetch(60_000);
    const promise = client.post('/ai/cover-letter', { jobId: 'x' });
    await vi.runAllTimersAsync();
    await expect(promise).resolves.toBe('ok');
  });

  it('still times out ordinary requests', async () => {
    stubSlowFetch(60_000);
    const assertion = expect(client.get('/jobs')).rejects.toThrow('timed out after 15 seconds');
    await vi.runAllTimersAsync();
    await assertion;
  });

  it('shows the API reason when an upload is rejected', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ message: 'Only PDF files are allowed.' }, { status: 400 })),
    );
    await expect(client.upload('/resume/upload', new File(['x'], 'a.txt'))).rejects.toThrow(
      'Only PDF files are allowed.',
    );
  });
});
