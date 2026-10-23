'use client';

import { useAuth } from '@clerk/nextjs';
import { ApiClient } from '@jobos/shared';
import { useMemo } from 'react';

const PRODUCTION_API_PREFIX = '/jobos-api';

/** Same-origin proxy in production (`/jobos-api` → VPS via next.config rewrites). */
function isRawIpHostname(hostname: string): boolean {
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(hostname) || /^\[.+\]$/.test(hostname);
}

function isUnsafePublicApiUrl(url: string): boolean {
  try {
    const parsed = new URL(url.includes('://') ? url : `https://${url}`);
    if (parsed.protocol === 'http:') return true;
    if (/^(localhost|127\.0\.0\.1|0\.0\.0\.0)$/i.test(parsed.hostname)) return true;
    if (isRawIpHostname(parsed.hostname)) return true;
    return false;
  } catch {
    return true;
  }
}

function resolveApiBaseUrl(): string {
  const fromEnv = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, '');

  if (typeof window !== 'undefined') {
    const { hostname } = window.location;
    const isLocalHost =
      hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';

    if (!isLocalHost) {
      if (fromEnv && !isUnsafePublicApiUrl(fromEnv)) return fromEnv;
      return PRODUCTION_API_PREFIX;
    }

    if (fromEnv) return fromEnv;
    return 'http://localhost:3001';
  }

  if (fromEnv && process.env.NODE_ENV === 'production' && isUnsafePublicApiUrl(fromEnv)) {
    return PRODUCTION_API_PREFIX;
  }
  if (fromEnv) return fromEnv;
  if (process.env.NODE_ENV === 'production') return PRODUCTION_API_PREFIX;
  return 'http://localhost:3001';
}

export function useApiClient() {
  const { getToken } = useAuth();

  return useMemo(
    () =>
      new ApiClient({
        baseUrl: resolveApiBaseUrl(),
        getToken: () => getToken(),
      }),
    [getToken],
  );
}
