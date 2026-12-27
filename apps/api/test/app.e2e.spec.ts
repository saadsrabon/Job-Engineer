/**
 * Drives the real API and worker against Postgres and Redis. Only Clerk and the AI provider
 * are faked. Needs TEST_DATABASE_URL (with the schema pushed) and TEST_REDIS_URL:
 *   pnpm --filter @jobos/api test:e2e
 */
import { ChildProcess, spawn } from 'child_process';
import { randomUUID } from 'crypto';
import { createServer, Server } from 'http';
import { AddressInfo } from 'net';
import { join } from 'path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import PDFDocument from 'pdfkit';
import request from 'supertest';
import { Webhook } from 'svix';

const run = randomUUID().slice(0, 8);
const emails = new Map<string, string>();

jest.mock('@clerk/backend', () => ({
  // A test token is simply "ok:<clerk id>".
  verifyToken: jest.fn(async (token: string) => {
    if (!token.startsWith('ok:')) throw new Error('bad token');
    return { sub: token.slice(3) };
  }),
  createClerkClient: () => ({
    users: {
      getUser: async (id: string) => ({
        firstName: 'Test',
        lastName: 'Person',
        imageUrl: '',
        primaryEmailAddressId: 'e',
        emailAddresses: [
          { id: 'e', emailAddress: emails.get(id), verification: { status: 'verified' } },
        ],
      }),
    },
  }),
}));

const { TEST_DATABASE_URL, TEST_REDIS_URL } = process.env;
if (!TEST_DATABASE_URL || !TEST_REDIS_URL) {
  throw new Error('Set TEST_DATABASE_URL and TEST_REDIS_URL to run the end-to-end tests.');
}

const WEBHOOK_SECRET = `whsec_${Buffer.from('e2e-test-secret-e2e-test').toString('base64')}`;

const RESUME = {
  experiences: [
    { title: 'Engineer', company: 'Acme', startDate: null, bullets: ['Built things'], id: 'evil' },
  ],
  skills: [{ name: 'TypeScript', userId: 'someone-else' }],
};

function aiReply(system: string): string {
  if (system.includes('resume parsing')) return JSON.stringify(RESUME);
  if (system.includes('ATS')) return '```json\n{"score": 82, "summary": "Good"}\n```';
  if (system.includes('job posting analyzer'))
    return '{"summary":"A role","requiredSkills":["Go"]}';
  if (system.includes('interview preparation')) return '{"answer":"Say this"}';
  if (system.includes('email writer')) return '{"subject":"Hello","body":"Following up"}';
  return 'Dear team, ...';
}

function makePdf(text: string): Promise<Buffer> {
  return new Promise((resolve) => {
    const doc = new PDFDocument();
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    if (text) doc.text(text);
    doc.end();
  });
}

describe('JobOS end to end', () => {
  let app: NestExpressApplication;
  let gateway: Server;
  let worker: ChildProcess;
  let prisma: typeof import('@jobos/database').prisma;

  const as = (user: string) => {
    const id = `user_${user}_${run}`;
    if (!emails.has(id)) emails.set(id, `${user}-${run}@example.com`);
    const call = (method: 'get' | 'post' | 'patch' | 'delete') => (path: string, body?: object) =>
      request(app.getHttpServer())
        [method](`/api/v1${path}`)
        .set('Authorization', `Bearer ok:${id}`)
        .send(body);
    return {
      id,
      get: call('get'),
      post: call('post'),
      patch: call('patch'),
      delete: call('delete'),
    };
  };
  const alice = as('alice');
  const mallory = as('mallory');

  beforeAll(async () => {
    gateway = createServer((req, res) => {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        const { messages } = JSON.parse(body);
        res.setHeader('Content-Type', 'application/json');
        res.end(
          JSON.stringify({
            choices: [
              { message: { content: aiReply(messages[0].content) }, finish_reason: 'stop' },
            ],
          }),
        );
      });
    });
    await new Promise<void>((resolve) => gateway.listen(0, '127.0.0.1', resolve));

    Object.assign(process.env, {
      DATABASE_URL: TEST_DATABASE_URL,
      REDIS_URL: TEST_REDIS_URL,
      NODE_ENV: 'production',
      CLERK_SECRET_KEY: 'sk_test_unused',
      CLERK_WEBHOOK_SECRET: WEBHOOK_SECRET,
      ADMIN_EMAILS: `alice-${run}@example.com`,
      AI_PROVIDER: 'custom',
      AI_API_KEY: 'test',
      AI_BASE_URL: `http://127.0.0.1:${(gateway.address() as AddressInfo).port}`,
      AI_RATE_LIMIT_PER_HOUR: '25',
      LOG_LEVEL: 'silent',
    });

    // Loaded after the environment is set, because the modules read it on import.
    const { Test } = await import('@nestjs/testing');
    const { AppModule } = await import('../src/app.module');
    const { configureApp } = await import('../src/configure-app');
    ({ prisma } = await import('@jobos/database'));

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>({ rawBody: true, logger: false });
    configureApp(app);
    await app.init();

    worker = spawn('node', [join(__dirname, '../../worker/dist/main.js')], {
      env: process.env,
      stdio: 'ignore',
    });
  }, 30_000);

  afterAll(async () => {
    worker?.kill('SIGTERM');
    await prisma?.user.deleteMany({ where: { clerkId: { endsWith: run } } });
    await app?.close();
    gateway?.close();
  });

  const createJob = async (body: object = {}) => {
    const res = await alice.post('/jobs', { title: 'Dev', company: 'bKash Ltd', ...body });
    expect(res.status).toBe(201);
    return res.body.data.id as string;
  };

  describe('authentication', () => {
    it('rejects missing and invalid tokens', async () => {
      const server = app.getHttpServer();
      await request(server).get('/api/v1/jobs').expect(401);
      await request(server).get('/api/v1/jobs').set('Authorization', 'Bearer nope').expect(401);
    });

    it('creates one complete profile when the first page fires parallel requests', async () => {
      const responses = await Promise.all(Array.from({ length: 8 }, () => alice.get('/users/me')));
      expect(responses.map((r) => r.status)).toEqual(Array(8).fill(200));
      expect(new Set(responses.map((r) => r.body.data.id)).size).toBe(1);
      expect(responses[0]!.body.data).toMatchObject({
        email: `alice-${run}@example.com`,
        name: 'Test Person',
        onboardingComplete: false,
      });
    });

    it('lets someone who re-registers with the same email in, without the old data', async () => {
      const old = as('old');
      const oldUser = (await old.get('/users/me')).body.data;
      const again = as('again');
      emails.set(again.id, emails.get(old.id)!);
      const res = await again.get('/users/me');
      expect(res.status).toBe(200);
      expect(res.body.data.email).toBe(oldUser.email);
      expect(res.body.data.id).not.toBe(oldUser.id);
    });

    it('completes onboarding', async () => {
      const res = await alice.patch('/users/me/onboarding');
      expect(res.body.data.onboardingComplete).toBe(true);
    });

    it('restricts the admin area', async () => {
      await alice.get('/admin/overview').expect(200);
      await mallory.get('/admin/overview').expect(403);
    });

    it('verifies webhook signatures and deletes all data of a removed user', async () => {
      const bob = as('bob');
      const { id } = (await bob.get('/users/me')).body.data;
      await prisma.aiGeneration.create({
        data: { userId: id, agent: 'x', input: {}, output: {} },
      });

      const payload = JSON.stringify({ type: 'user.deleted', data: { id: bob.id } });
      const send = (signature: string) =>
        request(app.getHttpServer())
          .post('/api/v1/auth/webhook')
          .set({
            'Content-Type': 'application/json',
            'svix-id': 'm1',
            'svix-timestamp': String(Math.floor(Date.now() / 1000)),
            'svix-signature': signature,
          })
          .send(payload);

      await send('v1,forged').expect(400);
      await send(new Webhook(WEBHOOK_SECRET).sign('m1', new Date(), payload)).expect(201);
      expect(await prisma.user.findUnique({ where: { id } })).toBeNull();
      expect(await prisma.aiGeneration.count({ where: { userId: id } })).toBe(0);
    });
  });

  describe('jobs and CRM', () => {
    it('tracks a job from creation to offer', async () => {
      const id = await createJob();
      await alice.patch(`/jobs/${id}/stage`, { stage: 'Applied' }).expect(200);
      await alice.patch(`/jobs/${id}/stage`, { stage: 'Applied' }).expect(200);
      await alice.patch(`/jobs/${id}`, { description: 'Long text', url: null }).expect(200);

      const job = (await alice.get(`/jobs/${id}`)).body.data;
      expect(job.title).toBe('Dev');
      expect(job.description).toBe('Long text');
      expect(job.stageHistory.map((h: { toStage: string }) => h.toStage)).toEqual([
        'Applied',
        'Saved',
      ]);

      const dashboard = (await alice.get('/jobs/dashboard')).body.data;
      expect(dashboard.activeApplications).toBe(1);
      expect(dashboard.recentActivity.map((a: { type: string }) => a.type)).toEqual(
        expect.arrayContaining(['job.created', 'job.stage.changed']),
      );
      expect((await alice.get('/analytics/overview')).body.data.applied).toBe(1);
    });

    it('manages notes and tags, including repeats', async () => {
      const id = await createJob();
      const note = (await alice.post(`/crm/jobs/${id}/notes`, { content: 'Call' })).body.data;
      const tag = (await alice.post('/crm/tags', { name: 'remote' })).body.data;
      expect((await alice.post('/crm/tags', { name: 'remote' })).body.data.id).toBe(tag.id);
      await alice.post(`/crm/jobs/${id}/tags/${tag.id}`).expect(201);
      await alice.post(`/crm/jobs/${id}/tags/${tag.id}`).expect(201);
      await alice.delete(`/crm/jobs/${id}/tags/${tag.id}`).expect(200);
      await alice.delete(`/crm/jobs/${id}/tags/${tag.id}`).expect(404);
      await alice.delete(`/crm/jobs/${id}/notes/${note.id}`).expect(200);
      await alice.delete(`/jobs/${id}`).expect(200);
      await alice.get(`/jobs/${id}`).expect(404);
    });

    it.each([
      [{ title: '', company: 'x' }],
      [{ title: 'x', company: 'x', url: 'javascript:alert(1)' }],
      [{ title: 'x', company: 'x', salaryMin: 1.5 }],
      [{ title: 'x', company: 'x', userId: 'other' }],
    ])('rejects invalid job %j', async (body) => {
      await alice.post('/jobs', body).expect(400);
    });

    it('manages reminders', async () => {
      const jobId = await createJob();
      const body = { jobId, title: 'Follow up', dueAt: new Date().toISOString() };
      const { id } = (await alice.post('/automation/reminders', body)).body.data;
      await alice.patch(`/automation/reminders/${id}/complete`, { completed: 'x' }).expect(400);
      await alice.patch(`/automation/reminders/${id}/complete`, { completed: true }).expect(200);
      await mallory.delete(`/automation/reminders/${id}`).expect(404);
      await alice.delete(`/automation/reminders/${id}`).expect(200);
    });
  });

  it('keeps every record private to its owner', async () => {
    const id = await createJob();
    const note = (await alice.post(`/crm/jobs/${id}/notes`, { content: 'secret' })).body.data;
    const round = (await alice.post(`/interviews/jobs/${id}/rounds`, { title: 'HR' })).body.data;
    const skill = (await alice.post('/career/skills', { name: 'Go' })).body.data;

    const attempts = await Promise.all([
      mallory.get(`/jobs/${id}`),
      mallory.patch(`/jobs/${id}`, { title: 'x' }),
      mallory.patch(`/jobs/${id}/stage`, { stage: 'Offer' }),
      mallory.delete(`/jobs/${id}`),
      mallory.post(`/crm/jobs/${id}/notes`, { content: 'x' }),
      mallory.delete(`/crm/jobs/${id}/notes/${note.id}`),
      mallory.get(`/interviews/jobs/${id}/rounds`),
      mallory.patch(`/interviews/jobs/${id}/rounds/${round.id}`, { status: 'x' }),
      mallory.patch(`/career/skills/${skill.id}`, { name: 'x' }),
      mallory.delete(`/career/skills/${skill.id}`),
      mallory.post('/automation/reminders', { jobId: id, title: 'xx', dueAt: '2030-01-01' }),
      mallory.post('/ai/ats-score', { jobId: id }),
      mallory.post('/email/generate', { jobId: id, templateId: 'follow-up' }),
    ]);
    expect(attempts.map((r) => r.status)).toEqual(Array(attempts.length).fill(404));
    expect((await mallory.get('/jobs')).body.data).toEqual([]);
  });

  it('creates, clears and deletes every Career Library section', async () => {
    const sections: Array<[string, object, object]> = [
      ['experiences', { title: 'A', company: 'B', startDate: '2020' }, { endDate: null }],
      ['projects', { name: 'P', technologies: ['Go'] }, { url: null, technologies: [] }],
      ['skills', { name: 'S', level: 'high' }, { level: null }],
      ['education', { degree: 'BSc', institution: 'BUET' }, { gpa: null }],
      ['certificates', { name: 'C', issuer: 'I' }, { url: null }],
      ['awards', { title: 'W' }, { issuer: null }],
      ['languages', { name: 'Bangla' }, { proficiency: 'Native' }],
      ['social-links', { platform: 'GitHub', url: 'https://github.com/x' }, {}],
    ];
    for (const [path, body, change] of sections) {
      const created = await alice.post(`/career/${path}`, body);
      expect([path, created.status]).toEqual([path, 201]);
      const url = `/career/${path}/${created.body.data.id}`;
      const updated = await alice.patch(url, { ...body, ...change });
      expect([path, updated.status]).toEqual([path, 200]);
      expect(updated.body.data).toMatchObject(change);
      await alice.delete(url).expect(200);
      await alice.delete(url).expect(404);
    }
  });

  it('serves interview preparation', async () => {
    const company = await prisma.interviewCompany.upsert({
      where: { slug: 'bkash' },
      update: {},
      create: { slug: 'bkash', name: 'bKash' },
    });
    const question = await prisma.interviewQuestion.create({
      data: { companyId: company.id, question: `What is ${run}?`, answer: 'x', topics: [run] },
    });

    const suggested = (await alice.get(`/interviews/jobs/${await createJob()}/suggested`)).body
      .data;
    expect(suggested.matchedCompany.slug).toBe('bkash');
    const other = await createJob({ company: 'X' });
    const general = (await alice.get(`/interviews/jobs/${other}/suggested`)).body.data;
    expect(general.matchedCompany).toBeNull();
    expect(general.questions.length).toBeGreaterThan(0);

    expect((await alice.get(`/interviews/questions/search?q=${run}`)).body.data).toHaveLength(1);
    expect((await alice.get(`/interviews/topics/${run}/questions`)).body.data).toHaveLength(1);
    expect((await alice.get('/interviews/mock/session')).body.data.length).toBeGreaterThan(0);
    await alice.post(`/interviews/practice/${question.id}`, { confidence: 4 }).expect(201);
    await alice.post('/interviews/practice/does-not-exist', {}).expect(404);
    expect((await alice.get('/interviews/progress')).body.data.practiced).toBe(1);
    expect(
      (await alice.post('/ai/coach-answer', { questionId: question.id })).body.data.answer,
    ).toBe('Say this');
    await prisma.interviewQuestion.delete({ where: { id: question.id } });
  });

  it('runs every AI assistant for a job', async () => {
    const jobId = await createJob({ description: 'Go developer' });
    expect((await alice.post('/ai/ats-score', { jobId })).body.data).toMatchObject({
      score: 82,
      recommendations: [],
    });
    expect((await alice.post('/ai/analyze-job', { jobId })).body.data.requiredSkills).toEqual([
      'Go',
    ]);
    expect((await alice.post('/ai/cover-letter', { jobId })).body.data.letter).toContain('Dear');
    const email = await alice.post('/email/generate', { jobId, templateId: 'thank-you' });
    expect(email.body.data).toMatchObject({ subject: 'Hello', body: 'Following up' });
  });

  describe('resume', () => {
    const upload = (file: Buffer, filename: string, contentType = 'application/pdf') =>
      request(app.getHttpServer())
        .post('/api/v1/resume/upload')
        .set('Authorization', `Bearer ok:${alice.id}`)
        .attach('file', file, { filename, contentType });

    it('rejects files that are not readable PDFs', async () => {
      await upload(Buffer.from('<script>'), 'x.pdf').expect(400);
      await upload(Buffer.from('%PDF-1.4 junk'), 'x.pdf').expect(400);
      await upload(await makePdf(''), 'scan.pdf').expect(400);
      await upload(await makePdf('hi'), 'x.html', 'text/html').expect(400);
      await upload(Buffer.alloc(11 * 1024 * 1024), 'big.pdf').expect(413);
    });

    it('goes from upload through the worker to an exported PDF', async () => {
      const res = await upload(await makePdf('Alice. Engineer at Acme.'), '../../জীবনবৃত্তান্ত.pdf');
      expect(res.status).toBe(202);
      expect(res.body.data).toMatchObject({ fileName: 'জীবনবৃত্তান্ত.pdf', status: 'Pending' });
      expect(res.body.data).not.toHaveProperty('extractedText');

      const url = `/resume/parse-jobs/${res.body.data.id}`;
      await mallory.get(url).expect(404);

      let job;
      for (let i = 0; i < 60; i++) {
        job = (await alice.get(url)).body.data;
        if (job.status === 'Completed' || job.status === 'Failed') break;
        await new Promise((r) => setTimeout(r, 250));
      }
      expect(job).toMatchObject({ status: 'Completed', error: null });

      const career = (await alice.get('/career')).body.data;
      expect(career.experiences[0]).toMatchObject({ company: 'Acme', startDate: '' });
      expect(career.skills.map((s: { name: string }) => s.name)).toEqual(['TypeScript']);

      const exported = (await alice.post('/resume/export')).body.data;
      const path = exported.downloadPath.replace('/api/v1', '');
      const pdf = await alice.get(path).buffer(true);
      expect(pdf.headers['content-type']).toBe('application/pdf');
      expect(pdf.body.subarray(0, 5).toString()).toBe('%PDF-');
      await mallory.get(path).expect(404);

      await alice.delete(url).expect(200);
      await alice.delete(`/resume/versions/${exported.id}`).expect(200);
      await alice.get(path).expect(404);
    }, 30_000);
  });

  it('limits AI requests per user', async () => {
    const jobId = await createJob();
    const statuses: number[] = [];
    for (let i = 0; i < 30; i++)
      statuses.push((await alice.post('/ai/ats-score', { jobId })).status);
    expect(statuses).toContain(429);
    await alice.get('/ai/provider').expect(200);
    expect((await mallory.post('/ai/ats-score', { jobId })).status).toBe(404);
  });

  it('is healthy and sends security headers', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/health')
      .set('Origin', 'https://evil.vercel.app');
    expect(res.status).toBe(200);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers).not.toHaveProperty('x-powered-by');
    expect(res.headers).not.toHaveProperty('access-control-allow-origin');
  });
});
