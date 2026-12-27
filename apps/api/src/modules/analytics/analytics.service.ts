import { Injectable, Inject } from '@nestjs/common';
import { PipelineStage } from '@jobos/database';
import {
  AnalyticsRepository,
  APPLIED_STAGES,
  INTERVIEW_STAGES,
  OFFER_STAGES,
  RESPONSE_STAGES,
} from './analytics.repository';

export interface AnalyticsJob {
  stage: PipelineStage;
  createdAt: Date;
  stageHistory: Array<{ toStage: PipelineStage; createdAt: Date }>;
}

@Injectable()
export class AnalyticsService {
  constructor(@Inject(AnalyticsRepository) private repository: AnalyticsRepository) {}

  async getOverview(userId: string) {
    return buildOverview(await this.repository.getJobs(userId));
  }
}

const percent = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

/** First time the job entered any of the given stages, or null if it never did. */
function reachedAt(job: AnalyticsJob, stages: PipelineStage[]): Date | null {
  const event = job.stageHistory.find((h) => stages.includes(h.toStage));
  if (event) return event.createdAt;
  return stages.includes(job.stage) ? job.createdAt : null;
}

/** Counts how far each job got, so a rejected application still counts as an application. */
export function buildOverview(jobs: AnalyticsJob[]) {
  const appliedJobs = jobs.filter((job) => reachedAt(job, APPLIED_STAGES));
  const applied = appliedJobs.length;
  const responses = appliedJobs.filter((job) => reachedAt(job, RESPONSE_STAGES)).length;
  const interviews = jobs.filter((job) => reachedAt(job, INTERVIEW_STAGES)).length;
  const offers = jobs.filter((job) => reachedAt(job, OFFER_STAGES)).length;

  return {
    totalJobs: jobs.length,
    applied,
    interviews,
    offers,
    responseRate: percent(responses, applied),
    interviewRate: percent(interviews, applied),
    offerRate: percent(offers, interviews),
    funnel: Object.values(PipelineStage).map((stage) => ({
      stage,
      count: jobs.filter((job) => job.stage === stage).length,
    })),
    weeklyActivity: buildWeeklyActivity(jobs),
  };
}

function buildWeeklyActivity(jobs: AnalyticsJob[]) {
  const weeks = new Map<string, { applications: number; interviews: number }>();

  const add = (date: Date | null, key: 'applications' | 'interviews') => {
    if (!date) return;
    const week = weekKey(date);
    const entry = weeks.get(week) ?? { applications: 0, interviews: 0 };
    entry[key] += 1;
    weeks.set(week, entry);
  };

  for (const job of jobs) {
    add(reachedAt(job, APPLIED_STAGES), 'applications');
    add(reachedAt(job, INTERVIEW_STAGES), 'interviews');
  }

  return Array.from(weeks.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-8)
    .map(([week, stats]) => ({ week, ...stats }));
}

/** The Sunday starting the week, in UTC so the result does not depend on the server's zone. */
function weekKey(date: Date) {
  const day = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  day.setUTCDate(day.getUTCDate() - day.getUTCDay());
  return day.toISOString().slice(0, 10);
}
