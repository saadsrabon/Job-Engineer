import { Injectable, Inject } from '@nestjs/common';
import { PRISMA } from '../../database/prisma.module';
import { PrismaClient, ParseJobStatus } from '@jobos/database';

/** Keeps extracted resume text and storage paths out of API responses. */
const PARSE_JOB_FIELDS = {
  id: true,
  fileName: true,
  fileSize: true,
  status: true,
  error: true,
  createdAt: true,
  completedAt: true,
} as const;

@Injectable()
export class ResumeRepository {
  constructor(@Inject(PRISMA) private prisma: PrismaClient) {}

  createParseJob(data: {
    userId: string;
    fileName: string;
    fileSize: number;
    extractedText: string;
  }) {
    return this.prisma.resumeParseJob.create({
      data: { ...data, filePath: '' },
      select: PARSE_JOB_FIELDS,
    });
  }

  findParseJob(userId: string, id: string) {
    return this.prisma.resumeParseJob.findFirst({
      where: { id, userId },
      select: PARSE_JOB_FIELDS,
    });
  }

  /** Stored path ('' when nothing is on disk), or null when the job does not exist. */
  async findParseJobFile(userId: string, id: string): Promise<string | null> {
    const job = await this.prisma.resumeParseJob.findFirst({
      where: { id, userId },
      select: { filePath: true },
    });
    return job?.filePath ?? null;
  }

  listParseJobs(userId: string) {
    return this.prisma.resumeParseJob.findMany({
      where: { userId },
      select: PARSE_JOB_FIELDS,
      orderBy: { createdAt: 'desc' },
    });
  }

  updateParseJob(id: string, data: { status: ParseJobStatus; error: string }) {
    return this.prisma.resumeParseJob.update({ where: { id }, data });
  }

  listVersions(userId: string) {
    return this.prisma.resumeVersion.findMany({
      where: { userId },
      select: { id: true, name: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  findVersionByName(userId: string, name: string) {
    return this.prisma.resumeVersion.findFirst({ where: { userId, name } });
  }

  deleteParseJob(userId: string, id: string) {
    return this.prisma.resumeParseJob.deleteMany({ where: { id, userId } });
  }

  deleteVersion(userId: string, id: string) {
    return this.prisma.resumeVersion.deleteMany({ where: { id, userId } });
  }

  createVersion(userId: string, data: { name: string; snapshot: Record<string, unknown> }) {
    return this.prisma.resumeVersion.create({
      data: {
        userId,
        name: data.name,
        snapshot: data.snapshot as never,
      },
    });
  }
}
