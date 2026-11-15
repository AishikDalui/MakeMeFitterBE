const request = require('supertest');
const app = require('../src/app');
const db = require('../src/config/database');
const { closeWeeklyReportQueue } = require('../src/queues/weeklyReportQueue');

const userA = {
  email: 'report.usera@makemefitter.com',
  password: 'Password123',
  firstName: 'Dorian',
  lastName: 'Yates',
};

const userB = {
  email: 'report.userb@makemefitter.com',
  password: 'Password123',
  firstName: 'Lee',
  lastName: 'Haney',
};

let tokenA;
let tokenB;
let userIdA;
let benchPressId;
let generatedReportId;

beforeAll(async () => {
  // Clean up existing data
  await db.query(
    'DELETE FROM weekly_reports WHERE user_id IN (SELECT id FROM users WHERE LOWER(email) IN ($1, $2))',
    [userA.email, userB.email]
  );
  await db.query(
    'DELETE FROM refresh_tokens WHERE user_id IN (SELECT id FROM users WHERE LOWER(email) IN ($1, $2))',
    [userA.email, userB.email]
  );
  await db.query(
    'DELETE FROM workout_sessions WHERE user_id IN (SELECT id FROM users WHERE LOWER(email) IN ($1, $2))',
    [userA.email, userB.email]
  );
  await db.query('DELETE FROM users WHERE LOWER(email) IN ($1, $2)', [userA.email, userB.email]);

  // Signup User A
  const resA = await request(app).post('/api/v1/auth/signup').send(userA);
  tokenA = resA.body.data.accessToken;
  userIdA = resA.body.data.user.id;

  // Signup User B
  const resB = await request(app).post('/api/v1/auth/signup').send(userB);
  tokenB = resB.body.data.accessToken;

  // Fetch Bench Press ID
  const benchRes = await request(app).get('/api/v1/exercises?search=Barbell Flat Bench Press&limit=1');
  benchPressId = benchRes.body.data.exercises[0].id;

  // Seed sample workout for User A
  await request(app)
    .post('/api/v1/workouts')
    .set('Authorization', `Bearer ${tokenA}`)
    .send({
      name: 'Chest & Back Hypertrophy',
      startedAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
      completedAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000 + 3600000).toISOString(),
      sessionRpe: 8,
      notes: 'Strong session',
      sets: [
        {
          exerciseId: benchPressId,
          setOrder: 1,
          weightKg: 100,
          reps: 8,
          rpe: 8.0,
          rir: 2,
          isWarmup: false,
          isFailure: false,
          painReported: false,
        },
        {
          exerciseId: benchPressId,
          setOrder: 2,
          weightKg: 100,
          reps: 8,
          rpe: 8.5,
          rir: 1,
          isWarmup: false,
          isFailure: false,
          painReported: false,
        },
      ],
    });
});

afterAll(async () => {
  // Clean up
  await db.query(
    'DELETE FROM weekly_reports WHERE user_id IN (SELECT id FROM users WHERE LOWER(email) IN ($1, $2))',
    [userA.email, userB.email]
  );
  await db.query(
    'DELETE FROM refresh_tokens WHERE user_id IN (SELECT id FROM users WHERE LOWER(email) IN ($1, $2))',
    [userA.email, userB.email]
  );
  await db.query(
    'DELETE FROM workout_sessions WHERE user_id IN (SELECT id FROM users WHERE LOWER(email) IN ($1, $2))',
    [userA.email, userB.email]
  );
  await db.query('DELETE FROM users WHERE LOWER(email) IN ($1, $2)', [userA.email, userB.email]);

  await closeWeeklyReportQueue();
  await db.pool.end();
});

describe('Weekly AI Report Cron Pipeline API (BE-401)', () => {
  describe('Authentication and Security', () => {
    it('should reject unauthenticated request to /weekly', async () => {
      const res = await request(app).get('/api/v1/reports/weekly');
      expect(res.status).toBe(401);
    });

    it('should reject unauthenticated request to /weekly/latest', async () => {
      const res = await request(app).get('/api/v1/reports/weekly/latest');
      expect(res.status).toBe(401);
    });

    it('should reject unauthenticated request to /weekly/generate', async () => {
      const res = await request(app).post('/api/v1/reports/weekly/generate');
      expect(res.status).toBe(401);
    });
  });

  describe('Report Generation', () => {
    it('should return 404 when no reports exist yet for user', async () => {
      const res = await request(app)
        .get('/api/v1/reports/weekly/latest')
        .set('Authorization', `Bearer ${tokenB}`);

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
    });

    it('should generate weekly report on-demand synchronously', async () => {
      const res = await request(app)
        .post('/api/v1/reports/weekly/generate')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({});

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.report).toBeDefined();

      const report = res.body.report;
      generatedReportId = report.id;

      expect(report.id).toBeDefined();
      expect(report.user_id).toBe(userIdA);
      expect(report.week_start_date).toBeDefined();
      expect(report.deterministic_metrics_json).toBeDefined();
      expect(report.ai_summary_markdown).toContain('# 📊 Weekly Fitness Intelligence Report');
      expect(report.ai_summary_markdown).toContain('Executive Highlights');
      expect(report.ai_summary_markdown).toContain('Observations vs. Hypotheses');
      expect(report.ai_summary_markdown).toContain('Safety & Joint Health');
      expect(report.ai_summary_markdown).toContain('4-Point Action Plan for Next Week');
      expect(report.recommendations_json).toBeDefined();
      expect(report.recommendations_json.actionPlan).toHaveLength(4);
    });

    it('should queue weekly report generation asynchronously with async=true', async () => {
      const res = await request(app)
        .post('/api/v1/reports/weekly/generate')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ async: true });

      expect(res.status).toBe(202);
      expect(res.body.success).toBe(true);
      expect(res.body.status).toBe('queued');
      expect(res.body.jobId).toBeDefined();
    });
  });

  describe('Report Retrieval & User Isolation', () => {
    it('should fetch the latest weekly report for User A', async () => {
      const res = await request(app)
        .get('/api/v1/reports/weekly/latest')
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.report.id).toBe(generatedReportId);
    });

    it('should list weekly reports for User A', async () => {
      const res = await request(app)
        .get('/api/v1/reports/weekly?limit=5')
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.count).toBeGreaterThanOrEqual(1);
      expect(Array.isArray(res.body.reports)).toBe(true);
    });

    it('should fetch a single weekly report by ID', async () => {
      const res = await request(app)
        .get(`/api/v1/reports/weekly/${generatedReportId}`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.report.id).toBe(generatedReportId);
    });

    it('should prevent User B from reading User A report (User Isolation)', async () => {
      const res = await request(app)
        .get(`/api/v1/reports/weekly/${generatedReportId}`)
        .set('Authorization', `Bearer ${tokenB}`);

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
    });

    it('should return 400 for invalid UUID format', async () => {
      const res = await request(app)
        .get('/api/v1/reports/weekly/not-a-valid-uuid')
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });
  });
});
