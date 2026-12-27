import { identityFromWebhook } from './clerk-user';

const email = (id: string, address: string, status: string) => ({
  id,
  email_address: address,
  verification: { status },
});

describe('identityFromWebhook', () => {
  it('uses the primary address, not the first one', () => {
    const identity = identityFromWebhook({
      id: 'user_1',
      primary_email_address_id: 'b',
      email_addresses: [email('a', 'old@x.io', 'verified'), email('b', 'me@x.io', 'verified')],
      first_name: 'A',
      last_name: null,
    });
    expect(identity).toMatchObject({ email: 'me@x.io', name: 'A' });
  });

  it('does not trust an unverified address, which could be an admin email', () => {
    const identity = identityFromWebhook({
      id: 'user_1',
      primary_email_address_id: 'a',
      email_addresses: [email('a', 'admin@x.io', 'unverified')],
    });
    expect(identity.email).toBe('user_1@clerk.user');
  });
});
