import { Injectable, Inject } from '@nestjs/common';
import { PRISMA } from '../../database/prisma.module';
import { Prisma, PrismaClient } from '@jobos/database';
import { ClerkIdentity, placeholderEmail } from './clerk-user';

@Injectable()
export class UsersRepository {
  constructor(@Inject(PRISMA) private prisma: PrismaClient) {}

  findById(id: string) {
    return this.prisma.user.findUnique({ where: { id } });
  }

  findByClerkId(clerkId: string) {
    return this.prisma.user.findUnique({ where: { clerkId } });
  }

  updateProfile(id: string, data: { name?: string; onboardingComplete?: boolean }) {
    return this.prisma.user.update({ where: { id }, data });
  }

  async upsertFromClerk(data: ClerkIdentity) {
    const upsert = () =>
      this.prisma.$transaction(async (tx) => {
        // Clerk guarantees one owner per verified address. If a different account still holds
        // it (deleted or changed in Clerk while a webhook was missed), release the address.
        // Accounts are never merged: that would hand one person's data to another.
        const holder = await tx.user.findUnique({ where: { email: data.email } });
        if (holder && holder.clerkId !== data.clerkId) {
          await tx.user.update({
            where: { id: holder.id },
            data: { email: placeholderEmail(holder.clerkId) },
          });
        }
        return tx.user.upsert({
          where: { clerkId: data.clerkId },
          update: { email: data.email, name: data.name, avatar: data.avatar },
          create: data,
        });
      });

    try {
      return await upsert();
    } catch (error) {
      // A first page load fires several requests at once; the loser of that race retries.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return upsert();
      }
      throw error;
    }
  }

  async deleteByClerkId(clerkId: string) {
    const user = await this.prisma.user.findUnique({ where: { clerkId } });
    if (!user) return null;

    // These tables have no foreign key to users, so they do not cascade.
    const where = { userId: user.id };
    await this.prisma.$transaction([
      this.prisma.activityLog.deleteMany({ where }),
      this.prisma.aiGeneration.deleteMany({ where }),
      this.prisma.userQuestionProgress.deleteMany({ where }),
      this.prisma.interviewRound.deleteMany({ where }),
      this.prisma.user.delete({ where: { id: user.id } }),
    ]);
    return user;
  }
}
