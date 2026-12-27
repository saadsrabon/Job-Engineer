import {
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { verifyToken } from '@clerk/backend';
import { UsersService } from '../../modules/users/users.service';

function authorizedParties(): string[] | undefined {
  const parties = (process.env.CLERK_AUTHORIZED_PARTIES ?? '')
    .split(',')
    .map((party) => party.trim())
    .filter(Boolean);
  return parties.length > 0 ? parties : undefined;
}

@Injectable()
export class ClerkAuthGuard implements CanActivate {
  private readonly logger = new Logger(ClerkAuthGuard.name);

  constructor(@Inject(UsersService) private users: UsersService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const authHeader = request.headers.authorization;

    if (!authHeader?.startsWith('Bearer ')) {
      throw new UnauthorizedException('Missing authorization token');
    }

    const clerkId = await this.verify(authHeader.slice(7));
    // Outside the token check on purpose: a database failure is a 500, not "Invalid token".
    request.user = await this.users.resolveFromClerk(clerkId);
    return true;
  }

  private async verify(token: string): Promise<string> {
    try {
      const payload = await verifyToken(token, {
        secretKey: process.env.CLERK_SECRET_KEY!,
        authorizedParties: authorizedParties(),
      });
      return payload.sub;
    } catch (error) {
      this.logger.warn(
        `Token rejected: ${error instanceof Error ? error.message : 'unknown reason'}`,
      );
      throw new UnauthorizedException('Invalid token');
    }
  }
}
