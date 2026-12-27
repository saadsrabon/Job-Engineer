import { Injectable, Inject } from '@nestjs/common';
import type { User } from '@jobos/database';
import { UsersRepository } from './users.repository';
import { fetchClerkIdentity, isPlaceholderEmail, placeholderEmail } from './clerk-user';

const PROFILE_SYNC_RETRY_MS = 10 * 60 * 1000;

@Injectable()
export class UsersService {
  private lastProfileSync = new Map<string, number>();

  constructor(@Inject(UsersRepository) private repository: UsersRepository) {}

  /** Finds the local user for a verified Clerk id, creating or completing it when needed. */
  async resolveFromClerk(clerkId: string): Promise<User> {
    const existing = await this.repository.findByClerkId(clerkId);
    if (existing && !isPlaceholderEmail(existing.email)) return existing;
    if (existing && !this.shouldSyncProfile(clerkId)) return existing;

    const identity = await fetchClerkIdentity(clerkId);
    if (existing && (!identity || isPlaceholderEmail(identity.email))) return existing;

    return this.repository.upsertFromClerk({
      clerkId,
      email: identity?.email ?? placeholderEmail(clerkId),
      // Keep a name the user already set in JobOS.
      name: existing?.name ?? identity?.name ?? null,
      avatar: identity?.avatar ?? null,
    });
  }

  completeOnboarding(userId: string) {
    return this.repository.updateProfile(userId, { onboardingComplete: true });
  }

  updateProfile(userId: string, data: { name?: string }) {
    return this.repository.updateProfile(userId, data);
  }

  private shouldSyncProfile(clerkId: string): boolean {
    const now = Date.now();
    if (now - (this.lastProfileSync.get(clerkId) ?? 0) < PROFILE_SYNC_RETRY_MS) return false;
    this.lastProfileSync.set(clerkId, now);
    return true;
  }
}
