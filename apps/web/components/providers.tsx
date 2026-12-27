'use client';

import { useAuth } from '@clerk/nextjs';
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';

/** Picked at random by the API, so refetching would swap the questions while they are being used. */
const KEEP_AFTER_MUTATION = new Set<unknown>(['job-suggested-questions', 'interview-mock']);

const messageOf = (error: unknown) =>
  error instanceof Error && error.message ? error.message : 'Something went wrong';

/**
 * Failures that a page does not show itself (`onError`, or `meta.handlesError` on a query)
 * surface as a toast, and any successful change refreshes the data on screen.
 */
function createQueryClient(notify: (message: string) => void) {
  const client: QueryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: 30_000, retry: 1 } },
    queryCache: new QueryCache({
      onError: (error, query) => {
        if (!query.meta?.handlesError) notify(messageOf(error));
      },
    }),
    mutationCache: new MutationCache({
      onError: (error, _variables, _context, mutation) => {
        if (!mutation.options.onError) notify(messageOf(error));
      },
      onSuccess: () => {
        void client.invalidateQueries({
          predicate: (query) => !KEEP_AFTER_MUTATION.has(query.queryKey[0]),
        });
      },
    }),
  });
  return client;
}

export function Providers({ children }: { children: React.ReactNode }) {
  const { userId } = useAuth();
  const [message, setMessage] = useState<string | null>(null);
  const notify = useCallback((text: string) => setMessage(text), []);
  // One cache per account, so signing in as someone else never shows the previous user's data.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const queryClient = useMemo(() => createQueryClient(notify), [userId, notify]);

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(null), 8_000);
    return () => clearTimeout(timer);
  }, [message]);

  return (
    <QueryClientProvider client={queryClient}>
      {children}
      {message && (
        <div
          role="alert"
          className="fixed bottom-4 right-4 z-[100] flex max-w-sm items-start gap-3 rounded-xl border border-destructive/40 bg-card p-4 text-sm shadow-lg"
        >
          <p className="min-w-0 break-words">{message}</p>
          <button type="button" aria-label="Dismiss" onClick={() => setMessage(null)}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
    </QueryClientProvider>
  );
}
