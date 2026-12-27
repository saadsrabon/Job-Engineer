import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import type { User } from '@jobos/database';

function adminEmails(): string[] {
  const fromEnv = (process.env.ADMIN_EMAILS ?? '')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
  if (fromEnv.length > 0) return fromEnv;
  // The demo account is a local convenience; production has no admins until configured.
  return process.env.NODE_ENV === 'production' ? [] : ['demo@jobos.app'];
}

@Injectable()
export class AdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<{ user?: User }>();
    const user = request.user;
    if (!user?.email) throw new ForbiddenException('Admin access required');
    if (!adminEmails().includes(user.email.toLowerCase())) {
      throw new ForbiddenException('Admin access required');
    }
    return true;
  }
}
