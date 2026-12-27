import { Injectable, Inject } from '@nestjs/common';
import { PRISMA } from '../../database/prisma.module';
import { PrismaClient, PipelineStage } from '@jobos/database';

@Injectable()
export class AnalyticsRepository {
  constructor(@Inject(PRISMA) private prisma: PrismaClient) {}

  getJobs(userId: string) {
    return this.prisma.job.findMany({
      where: { userId },
      select: {
        stage: true,
        createdAt: true,
        stageHistory: {
          select: { toStage: true, createdAt: true },
          orderBy: { createdAt: 'asc' },
        },
      },
      orderBy: { createdAt: 'asc' },
    });
  }
}

export const APPLIED_STAGES: PipelineStage[] = [
  PipelineStage.Applied,
  PipelineStage.Assessment,
  PipelineStage.Interview,
  PipelineStage.HR,
  PipelineStage.Negotiation,
  PipelineStage.Offer,
  PipelineStage.Accepted,
];

export const INTERVIEW_STAGES: PipelineStage[] = [
  PipelineStage.Interview,
  PipelineStage.HR,
  PipelineStage.Negotiation,
  PipelineStage.Offer,
  PipelineStage.Accepted,
];

export const OFFER_STAGES: PipelineStage[] = [PipelineStage.Offer, PipelineStage.Accepted];

/** Any answer from the employer, including a rejection. */
export const RESPONSE_STAGES: PipelineStage[] = [
  PipelineStage.Assessment,
  ...INTERVIEW_STAGES,
  PipelineStage.Rejected,
];
