import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import type { User } from '@jobos/database';

const WINDOW_MS = 60 * 60 * 1000;
const DEFAULT_LIMIT = 60;

function hourlyLimit(): number {
  const parsed = parseInt(process.env.AI_RATE_LIMIT_PER_HOUR ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_LIMIT;
}

/**
 * Caps how many AI-backed requests one user can start per hour, since each one costs money.
 * Must run after ClerkAuthGuard. Counters are per process.
 */
const windows = new Map<string, { startedAt: number; count: number }>();

@Injectable()
export class UserRateLimitGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const { user, method } = context.switchToHttp().getRequest<{ user?: User; method: string }>();
    if (!user || method === 'GET') return true;

    const now = Date.now();
    const current = windows.get(user.id);

    if (!current || now - current.startedAt >= WINDOW_MS) {
      for (const [id, entry] of windows) {
        if (now - entry.startedAt >= WINDOW_MS) windows.delete(id);
      }
      windows.set(user.id, { startedAt: now, count: 1 });
      return true;
    }

    if (current.count >= hourlyLimit()) {
      const minutes = Math.ceil((current.startedAt + WINDOW_MS - now) / 60_000);
      throw new HttpException(
        `Hourly AI limit reached. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    current.count += 1;
    return true;
  }
}
