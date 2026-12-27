#!/usr/bin/env node
/**
 * Print Vercel env var blocks for job-engineer-api from root .env (stdout only — do not commit).
 * Usage: node scripts/sync-vercel-api-env.mjs
 */
import { readFileSync, existsSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const envPath = resolve(root, '.env');

if (!existsSync(envPath)) {
  console.error('Missing root .env');
  process.exit(1);
}

const env = Object.fromEntries(
  readFileSync(envPath, 'utf8')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#') && line.includes('='))
    .map((line) => {
      const i = line.indexOf('=');
      return [line.slice(0, i).trim(), line.slice(i + 1).trim()];
    }),
);

const keys = [
  'CLERK_SECRET_KEY',
  'CLERK_WEBHOOK_SECRET',
  'DATABASE_URL',
  'REDIS_URL',
  'AI_PROVIDER',
  'AI_API_KEY',
  'AI_BASE_URL',
  'AI_DEFAULT_MODEL',
  'AI_MAX_CONCURRENCY',
  'AI_MAX_TOKENS_RESUME_PARSER',
  'AI_MAX_TOKENS_COVER_LETTER',
  'AI_MAX_TOKENS_ATS_SCORER',
  'AI_MAX_TOKENS_JOB_ANALYZER',
  'AI_MAX_TOKENS_EMAIL_WRITER',
  'OPENROUTER_API_KEY',
  'OPENROUTER_RESUME_PARSER_MODEL',
  'ADMIN_EMAILS',
  'CORS_ORIGINS',
  'EXTENSION_IDS',
  'CLERK_AUTHORIZED_PARTIES',
  'AI_RATE_LIMIT_PER_HOUR',
];

const defaults = {
  NEXT_PUBLIC_WEB_URL: 'https://job-engineer-web.vercel.app',
  NEXT_PUBLIC_LANDING_URL: 'https://job-engineer-landing-7mxt.vercel.app',
  NODE_ENV: 'production',
};

console.log('# Set these on Vercel project: job-engineer-api (Production + Preview)\n');
for (const [k, v] of Object.entries(defaults)) {
  console.log(`${k}=${v}`);
}
for (const k of keys) {
  if (env[k]) console.log(`${k}=${env[k]}`);
}

if (!env.DATABASE_URL?.includes('neon') && !env.DATABASE_URL?.includes('supabase')) {
  console.error(
    '\n# WARNING: DATABASE_URL looks local. Add Neon Postgres from Vercel Storage → Marketplace, then replace DATABASE_URL.',
  );
}
if (!env.REDIS_URL?.includes('upstash') && env.REDIS_URL?.includes('localhost')) {
  console.error(
    '# WARNING: REDIS_URL is local. Add Upstash Redis from Vercel Marketplace, then replace REDIS_URL.',
  );
}
