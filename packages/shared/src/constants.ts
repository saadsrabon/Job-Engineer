export const QUEUE_NAMES = {
  RESUME_PARSE: 'resume-parse',
  HEALTH_CHECK: 'health-check',
} as const;

export const API_VERSION = 'v1';

export const DEFAULT_PAGE_SIZE = 20;

export const OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1';

export const DEFAULT_RESUME_PARSER_MAX_TOKENS = 4096;

/**
 * A structured resume never fits in fewer tokens than this. Smaller configured values
 * (older .env files shipped with 128) guarantee truncated JSON, so they are ignored.
 */
export const MIN_RESUME_PARSER_MAX_TOKENS = 1024;

export const DEFAULT_MAX_TOKENS: Record<string, number> = {
  'resume-parser': 4096,
  'cover-letter': 2048,
  'job-analyzer': 2048,
  'ats-scorer': 2048,
  'interview-coach': 2048,
  'email-writer': 2048,
};

export const DEFAULT_MODELS: Record<string, string> = {
  'resume-parser': 'openai/gpt-4.1-mini',
  'cover-letter': 'openai/gpt-4.1-mini',
  'job-analyzer': 'openai/gpt-4.1-mini',
  'ats-scorer': 'openai/gpt-4.1-mini',
  'interview-coach': 'openai/gpt-4.1-mini',
  'email-writer': 'openai/gpt-4.1-mini',
  'answer-generator': 'openai/gpt-4.1-mini',
  'profile-improver': 'openai/gpt-4.1-mini',
  'skill-gap-analyzer': 'openai/gpt-4.1-mini',
  'career-advisor': 'openai/gpt-4.1-mini',
};
