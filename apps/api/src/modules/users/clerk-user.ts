import { createClerkClient } from '@clerk/backend';

export interface ClerkIdentity {
  clerkId: string;
  email: string;
  name: string | null;
  avatar: string | null;
}

const PLACEHOLDER_DOMAIN = '@clerk.user';

export const placeholderEmail = (clerkId: string) => `${clerkId}${PLACEHOLDER_DOMAIN}`;
export const isPlaceholderEmail = (email: string) => email.endsWith(PLACEHOLDER_DOMAIN);

interface ClerkEmail {
  id: string;
  address: string;
  verified: boolean;
}

/**
 * Only the verified primary address is trusted: ADMIN_EMAILS grants access by email, so an
 * address someone merely typed into their profile must never be stored as theirs.
 */
export function pickEmail(clerkId: string, primaryId: string | null, emails: ClerkEmail[]): string {
  const primary = emails.find((email) => email.id === primaryId);
  return primary?.verified ? primary.address : placeholderEmail(clerkId);
}

const fullName = (first?: string | null, last?: string | null) =>
  [first, last].filter(Boolean).join(' ') || null;

/** Shape of `data` in Clerk user.created / user.updated webhooks. */
export function identityFromWebhook(data: Record<string, unknown>): ClerkIdentity {
  const clerkId = data.id as string;
  const emails = (data.email_addresses ?? []) as Array<{
    id: string;
    email_address: string;
    verification?: { status?: string } | null;
  }>;
  return {
    clerkId,
    email: pickEmail(
      clerkId,
      (data.primary_email_address_id as string) ?? null,
      emails.map((e) => ({
        id: e.id,
        address: e.email_address,
        verified: e.verification?.status === 'verified',
      })),
    ),
    name: fullName(data.first_name as string, data.last_name as string),
    avatar: (data.image_url as string) || null,
  };
}

/** Session tokens carry only the user id, so profile data comes from Clerk's API. */
export async function fetchClerkIdentity(clerkId: string): Promise<ClerkIdentity | null> {
  try {
    const user = await createClerkClient({
      secretKey: process.env.CLERK_SECRET_KEY,
    }).users.getUser(clerkId);
    return {
      clerkId,
      email: pickEmail(
        clerkId,
        user.primaryEmailAddressId,
        user.emailAddresses.map((e) => ({
          id: e.id,
          address: e.emailAddress,
          verified: e.verification?.status === 'verified',
        })),
      ),
      name: fullName(user.firstName, user.lastName),
      avatar: user.imageUrl || null,
    };
  } catch {
    return null;
  }
}
