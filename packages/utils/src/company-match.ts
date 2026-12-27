/**
 * Company name → interview data slug aliases.
 * Used to match Job CRM company names to Interview BD slugs.
 */
export const COMPANY_ALIASES: Record<string, string> = {
  bkash: 'bkash',
  'b kash': 'bkash',
  pathao: 'pathao',
  chaldal: 'chaldal',
  'brain station 23': 'bs23',
  'brainstation 23': 'bs23',
  bs23: 'bs23',
  enosis: 'enosis',
  'reve systems': 'revesystems',
  revesystems: 'revesystems',
  rokomari: 'rokomari',
  shopup: 'shopup',
  wedevs: 'wedevs',
  optimizely: 'optimizely',
  kite: 'kite',
  synesis: 'synesis',
  welldev: 'welldev',
  exabyting: 'exabyting',
  fringecore: 'fringecore',
  relisource: 'relisource',
  orbitax: 'orbitax',
  iqvia: 'iqvia',
  priyo: 'priyo',
  shellbeehaken: 'shellbeehaken',
  appscode: 'appscode',
  inverseai: 'inverseai',
  appifylab: 'appifylab',
};

export function normalizeCompanyName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Shorter names ("X", "IT", "AI") would otherwise match inside unrelated company names. */
const MIN_PARTIAL_MATCH_LENGTH = 4;

export function resolveCompanySlug(companyName: string, knownSlugs: string[]): string | null {
  const normalized = normalizeCompanyName(companyName);
  if (!normalized) return null;

  const known = new Set(knownSlugs);
  const compact = normalized.replace(/\s/g, '');

  const exactAlias = COMPANY_ALIASES[normalized];
  if (exactAlias && known.has(exactAlias)) return exactAlias;
  if (known.has(compact)) return compact;

  // "bKash Limited" contains the whole words "bkash".
  const padded = ` ${normalized} `;
  for (const [alias, slug] of Object.entries(COMPANY_ALIASES)) {
    if (known.has(slug) && padded.includes(` ${alias} `)) return slug;
  }
  for (const slug of knownSlugs) {
    if (padded.includes(` ${slug} `)) return slug;
  }

  // "Brain Station" is the start of "brainstation23".
  if (compact.length >= MIN_PARTIAL_MATCH_LENGTH) {
    for (const [alias, slug] of Object.entries(COMPANY_ALIASES)) {
      if (known.has(slug) && alias.replace(/\s/g, '').startsWith(compact)) return slug;
    }
    for (const slug of knownSlugs) {
      if (slug.startsWith(compact)) return slug;
    }
  }

  return null;
}
