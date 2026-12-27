import type { Prisma, PrismaClient } from '@prisma/client';

type TransactionClient = Omit<
  PrismaClient,
  '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'
>;

type Row = Record<string, unknown>;

const MAX_ITEMS_PER_SECTION = 100;
const MAX_TEXT_LENGTH = 5000;

/*
 * The parsed data comes from a language model reading an untrusted PDF, so only known
 * fields are copied. Spreading it into Prisma let a stray key or null abort the import.
 */
function text(value: unknown): string | null {
  if (typeof value === 'number') return String(value);
  if (typeof value !== 'string') return null;
  // eslint-disable-next-line no-control-regex -- Postgres rejects NUL characters
  const trimmed = value.replace(/\u0000/g, '').trim().slice(0, MAX_TEXT_LENGTH);
  return trimmed && trimmed.toLowerCase() !== 'null' ? trimmed : null;
}

function textList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map(text).filter((item): item is string => item !== null);
}

function rows<T>(value: unknown, map: (row: Row) => T | null): T[] {
  if (!Array.isArray(value)) return [];
  return value
    .slice(0, MAX_ITEMS_PER_SECTION)
    .map((item) => (item && typeof item === 'object' ? map(item as Row) : null))
    .filter((item): item is T & NonNullable<unknown> => item !== null);
}

export function sanitizeParsedCareerData(input: unknown) {
  const data = (input && typeof input === 'object' ? input : {}) as Row;

  return {
    experiences: rows(data.experiences, (r) => {
      const title = text(r.title);
      const company = text(r.company);
      if (!title && !company) return null;
      const endDate = text(r.endDate);
      return {
        title: title ?? 'Untitled role',
        company: company ?? 'Unknown company',
        location: text(r.location),
        startDate: text(r.startDate) ?? '',
        endDate,
        current: r.current === true || endDate?.toLowerCase() === 'present',
        description: text(r.description),
        bullets: textList(r.bullets),
      };
    }),
    projects: rows(data.projects, (r) => {
      const name = text(r.name);
      return name
        ? {
            name,
            description: text(r.description),
            url: text(r.url),
            startDate: text(r.startDate),
            endDate: text(r.endDate),
            technologies: textList(r.technologies),
            bullets: textList(r.bullets),
          }
        : null;
    }),
    education: rows(data.education, (r) => {
      const institution = text(r.institution);
      const degree = text(r.degree);
      if (!institution && !degree) return null;
      return {
        institution: institution ?? 'Unknown institution',
        degree: degree ?? text(r.field) ?? 'Studies',
        field: text(r.field),
        startDate: text(r.startDate),
        endDate: text(r.endDate),
        gpa: text(r.gpa),
        description: text(r.description),
      };
    }),
    skills: rows(data.skills, (r) => {
      const name = text(r.name);
      return name ? { name, category: text(r.category), level: text(r.level) } : null;
    }),
    certificates: rows(data.certificates, (r) => {
      const name = text(r.name);
      return name
        ? {
            name,
            issuer: text(r.issuer) ?? 'Unknown issuer',
            issueDate: text(r.issueDate),
            expiryDate: text(r.expiryDate),
            url: text(r.url),
          }
        : null;
    }),
    awards: rows(data.awards, (r) => {
      const title = text(r.title);
      return title
        ? { title, issuer: text(r.issuer), date: text(r.date), description: text(r.description) }
        : null;
    }),
    languages: rows(data.languages, (r) => {
      const name = text(r.name);
      return name ? { name, proficiency: text(r.proficiency) } : null;
    }),
    socialLinks: rows(data.socialLinks, (r) => {
      const url = text(r.url);
      return url ? { platform: text(r.platform) ?? 'Website', url } : null;
    }),
  };
}

export type SanitizedCareerData = ReturnType<typeof sanitizeParsedCareerData>;

/**
 * Replaces each Career Library section the resume has content for; other sections are kept.
 * Returns the number of imported rows.
 */
export async function importParsedCareerData(
  tx: TransactionClient,
  userId: string,
  input: unknown,
): Promise<number> {
  const data = sanitizeParsedCareerData(input);
  const where = { userId };
  const own = <T extends object>(items: T[]) =>
    items.map((item, order) => ({ ...item, userId, order }));
  let imported = 0;

  const replace = async (
    items: object[],
    clear: () => Prisma.PrismaPromise<Prisma.BatchPayload>,
    insert: () => Prisma.PrismaPromise<Prisma.BatchPayload>,
  ) => {
    if (items.length === 0) return;
    await clear();
    imported += (await insert()).count;
  };

  await replace(
    data.experiences,
    () => tx.experience.deleteMany({ where }),
    () => tx.experience.createMany({ data: own(data.experiences) }),
  );
  await replace(
    data.projects,
    () => tx.project.deleteMany({ where }),
    () => tx.project.createMany({ data: own(data.projects) }),
  );
  await replace(
    data.education,
    () => tx.education.deleteMany({ where }),
    () => tx.education.createMany({ data: own(data.education) }),
  );
  await replace(
    data.skills,
    () => tx.skill.deleteMany({ where }),
    () => tx.skill.createMany({ data: own(data.skills) }),
  );
  await replace(
    data.certificates,
    () => tx.certificate.deleteMany({ where }),
    () => tx.certificate.createMany({ data: own(data.certificates) }),
  );
  await replace(
    data.awards,
    () => tx.award.deleteMany({ where }),
    () => tx.award.createMany({ data: own(data.awards) }),
  );
  await replace(
    data.languages,
    () => tx.language.deleteMany({ where }),
    () => tx.language.createMany({ data: own(data.languages) }),
  );
  await replace(
    data.socialLinks,
    () => tx.socialLink.deleteMany({ where }),
    () => tx.socialLink.createMany({ data: own(data.socialLinks) }),
  );

  return imported;
}
