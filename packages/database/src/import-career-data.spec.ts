import { describe, expect, it, vi } from 'vitest';
import { importParsedCareerData, sanitizeParsedCareerData } from './import-career-data';

describe('sanitizeParsedCareerData', () => {
  it('drops fields a model or a hostile PDF should not control', () => {
    const { skills } = sanitizeParsedCareerData({
      skills: [{ name: 'Go', id: 'x', userId: 'victim', createdAt: 'now', extra: 1 }],
    });
    expect(skills).toEqual([{ name: 'Go', category: null, level: null }]);
  });

  it('fills required columns when the model returns null', () => {
    const { experiences } = sanitizeParsedCareerData({
      experiences: [{ title: 'Dev', company: null, startDate: null, bullets: null }, null, {}],
    });
    expect(experiences).toHaveLength(1);
    expect(experiences[0]).toMatchObject({
      company: 'Unknown company',
      startDate: '',
      bullets: [],
    });
  });

  it('tolerates non-object input', () => {
    expect(sanitizeParsedCareerData('nope').skills).toEqual([]);
    expect(sanitizeParsedCareerData({ skills: 'Go' }).skills).toEqual([]);
  });
});

describe('importParsedCareerData', () => {
  it('leaves existing sections alone when the resume has nothing for them', async () => {
    const model = () => ({
      deleteMany: vi.fn(async () => ({ count: 9 })),
      createMany: vi.fn(async ({ data }) => ({ count: data.length })),
    });
    const tx = { skill: model(), project: model() };
    const count = await importParsedCareerData(tx as never, 'u1', {
      skills: [{ name: 'Go' }],
      projects: [{ name: '' }],
    });
    expect(count).toBe(1);
    expect(tx.project.deleteMany).not.toHaveBeenCalled();
    expect(tx.skill.createMany).toHaveBeenCalledWith({
      data: [{ name: 'Go', category: null, level: null, userId: 'u1', order: 0 }],
    });
  });
});
