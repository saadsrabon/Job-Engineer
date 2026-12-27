import './load-env';
import { PrismaClient, PipelineStage } from '@prisma/client';
import { seedInterviews } from './seed-interviews';

const DEFAULT_MODELS: Record<string, string> = {
  'resume-parser': 'openai/gpt-4.1-mini',
  'cover-letter': 'openai/gpt-4.1-mini',
  'job-analyzer': 'openai/gpt-4.1-mini',
  'ats-scorer': 'openai/gpt-4.1-mini',
  'interview-coach': 'openai/gpt-4.1-mini',
  'email-writer': 'openai/gpt-4.1-mini',
};

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding database...');

  for (const [agent, modelId] of Object.entries(DEFAULT_MODELS)) {
    await prisma.aiModelConfig.upsert({
      where: { agent },
      update: { modelId },
      create: {
        agent,
        modelId,
        provider: 'openrouter',
        enabled: true,
      },
    });
  }

  console.log('AI model configs seeded.');

  // Demo user (for local dev without Clerk)
  const demoUser = await prisma.user.upsert({
    where: { clerkId: 'demo_clerk_id' },
    update: {},
    create: {
      clerkId: 'demo_clerk_id',
      email: 'demo@jobos.app',
      name: 'Demo User',
      onboardingComplete: true,
    },
  });

  // Jobs have no natural key, so only seed them once per database.
  const demoJobCount = await prisma.job.count({ where: { userId: demoUser.id } });
  if (demoJobCount === 0)
    await prisma.job.createMany({
      data: [
        {
          userId: demoUser.id,
          title: 'Senior Software Engineer',
          company: 'Linear',
          location: 'Remote',
          stage: PipelineStage.Applied,
          source: 'LinkedIn',
        },
        {
          userId: demoUser.id,
          title: 'Full Stack Developer',
          company: 'Stripe',
          location: 'San Francisco, CA',
          stage: PipelineStage.Interview,
          source: 'Company Site',
        },
        {
          userId: demoUser.id,
          title: 'Frontend Engineer',
          company: 'Vercel',
          location: 'Remote',
          stage: PipelineStage.Saved,
          source: 'Indeed',
        },
      ],
    });

  console.log('Demo data seeded.');

  await seedInterviews(prisma);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
