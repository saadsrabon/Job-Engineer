import { PipelineStage as S } from '@jobos/database';
import { AnalyticsJob, buildOverview } from './analytics.service';

const job = (...steps: Array<[S, string]>): AnalyticsJob => ({
  stage: steps[steps.length - 1]![0],
  createdAt: new Date(steps[0]![1]),
  stageHistory: steps.map(([toStage, date]) => ({ toStage, createdAt: new Date(date) })),
});

describe('buildOverview', () => {
  const overview = buildOverview([
    job([S.Saved, '2026-01-04T12:00:00Z']),
    job([S.Applied, '2026-01-04T00:30:00Z']),
    job([S.Applied, '2026-01-05T00:00:00Z'], [S.Rejected, '2026-01-06T00:00:00Z']),
    job(
      [S.Saved, '2026-01-05T00:00:00Z'],
      [S.Applied, '2026-01-06T00:00:00Z'],
      [S.Interview, '2026-01-12T00:00:00Z'],
      [S.HR, '2026-01-13T00:00:00Z'],
      [S.Offer, '2026-01-14T00:00:00Z'],
    ),
  ]);

  it('keeps counting rejected jobs as applications', () => {
    expect(overview).toMatchObject({ totalJobs: 4, applied: 3, interviews: 1, offers: 1 });
  });

  it('measures rates against applications, not saved jobs', () => {
    expect(overview).toMatchObject({ responseRate: 67, interviewRate: 33, offerRate: 100 });
  });

  it('counts each job once per week bucket, on UTC week boundaries', () => {
    expect(overview.weeklyActivity).toEqual([
      { week: '2026-01-04', applications: 3, interviews: 0 },
      { week: '2026-01-11', applications: 0, interviews: 1 },
    ]);
  });

  it('handles an empty pipeline', () => {
    expect(buildOverview([])).toMatchObject({ responseRate: 0, weeklyActivity: [] });
  });
});
