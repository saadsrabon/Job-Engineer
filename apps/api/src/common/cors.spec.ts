import { isAllowedOrigin } from './cors';

describe('isAllowedOrigin', () => {
  const env = { ...process.env };
  beforeEach(() => {
    process.env.NEXT_PUBLIC_WEB_URL = 'https://jobs.vercel.app/';
    process.env.CORS_ORIGINS = 'https://preview.example.com';
  });
  afterEach(() => {
    process.env = { ...env };
  });

  it.each([
    undefined,
    'https://jobs.vercel.app',
    'https://preview.example.com',
    'chrome-extension://abcdefghijklmnopabcdefghijklmnop',
  ])('allows %s', (origin) => expect(isAllowedOrigin(origin)).toBe(true));

  it.each(['https://evil.vercel.app', 'https://jobs.vercel.app.evil.com', 'null'])(
    'blocks %s',
    (origin) => expect(isAllowedOrigin(origin)).toBe(false),
  );
});
