import {
  Controller,
  Post,
  Req,
  Headers,
  BadRequestException,
  Inject,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { Webhook } from 'svix';
import { UsersRepository } from '../users/users.repository';
import { identityFromWebhook } from '../users/clerk-user';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(@Inject(UsersRepository) private usersRepository: UsersRepository) {}

  @Post('webhook')
  async handleWebhook(
    @Req() req: RawBodyRequest<Request>,
    @Headers('svix-id') svixId: string,
    @Headers('svix-timestamp') svixTimestamp: string,
    @Headers('svix-signature') svixSignature: string,
  ) {
    const webhookSecret = process.env.CLERK_WEBHOOK_SECRET;
    if (!webhookSecret) {
      throw new BadRequestException('Webhook secret not configured');
    }

    const wh = new Webhook(webhookSecret);
    let evt: { type: string; data: Record<string, unknown> };

    const payload = req.rawBody?.toString('utf8');
    if (!payload) {
      throw new BadRequestException('Missing webhook payload');
    }

    try {
      evt = wh.verify(payload, {
        'svix-id': svixId,
        'svix-timestamp': svixTimestamp,
        'svix-signature': svixSignature,
      }) as typeof evt;
    } catch {
      throw new BadRequestException('Invalid webhook signature');
    }

    if (evt.type === 'user.created' || evt.type === 'user.updated' || evt.type === 'user.deleted') {
      const data = evt.data;

      if (evt.type === 'user.deleted') {
        await this.usersRepository.deleteByClerkId(data.id as string);
        return { data: { received: true } };
      }

      await this.usersRepository.upsertFromClerk(identityFromWebhook(data));
    }

    return { data: { received: true } };
  }
}
