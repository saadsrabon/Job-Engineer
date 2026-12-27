import { describe, expect, it } from 'vitest';
import { resolveCompanySlug } from './company-match';

const known = ['bkash', 'bs23', 'kite', 'inverseai', 'exabyting', 'dsi'];

describe('resolveCompanySlug', () => {
  it.each([
    ['bKash', 'bkash'],
    ['bKash Limited', 'bkash'],
    ['Brain Station 23', 'bs23'],
    ['Brain Station', 'bs23'],
    ['Inverse AI', 'inverseai'],
    ['DSi', 'dsi'],
  ])('matches %s', (name, slug) => {
    expect(resolveCompanySlug(name, known)).toBe(slug);
  });

  it.each(['X', 'IT', 'AI', 'Linear', 'Architekite', '株式会社', ''])(
    'does not match %s',
    (name) => {
      expect(resolveCompanySlug(name, known)).toBeNull();
    },
  );

  it('never returns a company that has no question data', () => {
    expect(resolveCompanySlug('Pathao', known)).toBeNull();
  });
});
