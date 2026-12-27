import type { AtsScoreResult, JobAnalyzerResult } from '@jobos/types';

/** Model output is untrusted JSON: coerce it to the shape clients render, or reject it. */
type Raw = Record<string, unknown>;

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

const list = (value: unknown) =>
  Array.isArray(value)
    ? value.map((item) => (typeof item === 'number' ? String(item) : text(item))).filter(Boolean)
    : [];

const asObject = (value: unknown): Raw =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Raw) : {};

function required(value: string, what: string): string {
  if (!value) throw new Error(`AI returned an incomplete ${what}. Please try again.`);
  return value;
}

export function toAtsScore(output: unknown): AtsScoreResult {
  const raw = asObject(output);
  const score = typeof raw.score === 'string' ? parseFloat(raw.score) : raw.score;
  if (typeof score !== 'number' || !Number.isFinite(score)) {
    throw new Error('AI returned an incomplete ATS score. Please try again.');
  }
  return {
    score: Math.round(Math.min(100, Math.max(0, score))),
    summary: text(raw.summary),
    matchedSkills: list(raw.matchedSkills),
    missingSkills: list(raw.missingSkills),
    matchedExperience: list(raw.matchedExperience),
    gaps: list(raw.gaps),
    recommendations: list(raw.recommendations),
  };
}

export function toJobAnalysis(output: unknown): JobAnalyzerResult {
  const raw = asObject(output);
  return {
    title: text(raw.title),
    seniority: text(raw.seniority),
    requiredSkills: list(raw.requiredSkills),
    preferredSkills: list(raw.preferredSkills),
    responsibilities: list(raw.responsibilities),
    qualifications: list(raw.qualifications),
    keywords: list(raw.keywords),
    summary: required(text(raw.summary), 'job analysis'),
  };
}

export function toCoachAnswer(output: unknown) {
  const raw = asObject(output);
  return {
    answer: required(text(raw.answer), 'answer'),
    keyPoints: list(raw.keyPoints),
    followUpTips: list(raw.followUpTips),
  };
}

export function toEmail(output: unknown) {
  const raw = asObject(output);
  return {
    subject: required(text(raw.subject), 'email'),
    body: required(text(raw.body), 'email'),
  };
}
