import { ExecutionContext } from '@nestjs/common';
import { AdminGuard } from './admin.guard';

const as = (email: string) =>
  ({ switchToHttp: () => ({ getRequest: () => ({ user: { email } }) }) }) as ExecutionContext;

describe('AdminGuard', () => {
  const env = { ...process.env };
  afterEach(() => {
    process.env = { ...env };
  });

  it('allows configured admins only', () => {
    process.env.ADMIN_EMAILS = ' Boss@x.io, ';
    expect(new AdminGuard().canActivate(as('boss@x.io'))).toBe(true);
    expect(() => new AdminGuard().canActivate(as('demo@jobos.app'))).toThrow();
  });

  it('has no default admin in production', () => {
    process.env.ADMIN_EMAILS = '';
    expect(new AdminGuard().canActivate(as('demo@jobos.app'))).toBe(true);
    process.env.NODE_ENV = 'production';
    expect(() => new AdminGuard().canActivate(as('demo@jobos.app'))).toThrow();
  });
});
