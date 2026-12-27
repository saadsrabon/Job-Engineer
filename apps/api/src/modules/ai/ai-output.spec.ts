import { toAtsScore, toEmail, toJobAnalysis } from './ai-output';

describe('AI output', () => {
  it('fills missing lists so clients can render them', () => {
    expect(toAtsScore({ score: '141', missingSkills: ['Go', null, 3] })).toMatchObject({
      score: 100,
      missingSkills: ['Go', '3'],
      recommendations: [],
    });
    expect(toJobAnalysis({ summary: 'ok', keywords: 'x' }).keywords).toEqual([]);
  });

  it.each([[{}], [null], [[]], [{ score: 'n/a' }]])('rejects unusable output %j', (output) => {
    expect(() => toAtsScore(output)).toThrow(/incomplete/);
  });

  it('rejects an email without a body', () => {
    expect(() => toEmail({ subject: 'Hi' })).toThrow(/incomplete/);
  });
});
