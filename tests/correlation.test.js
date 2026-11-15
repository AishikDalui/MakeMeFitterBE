const request = require('supertest');
const app = require('../src/app');
const db = require('../src/config/database');

const userA = {
  email: 'correlation.usera@makemefitter.com',
  password: 'Password123',
  firstName: 'Tom',
  lastName: 'Platz',
};

const userB = {
  email: 'correlation.userb@makemefitter.com',
  password: 'Password123',
  firstName: 'Frank',
  lastName: 'Zane',
};

let tokenA;
let tokenB;
let squatId;

beforeAll(async () => {
  // Clean up
  await db.query(
    'DELETE FROM recovery_logs WHERE user_id IN (SELECT id FROM users WHERE LOWER(email) IN ($1, $2))',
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

  // Signup
  const resA = await request(app).post('/api/v1/auth/signup').send(userA);
  tokenA = resA.body.data.accessToken;

  const resB = await request(app).post('/api/v1/auth/signup').send(userB);
  tokenB = resB.body.data.accessToken;

  // Exercise ID
  const exRes = await request(app).get('/api/v1/exercises?search=Barbell Back Squat (High Bar)&limit=1');
  squatId = exRes.body.data.exercises[0].id;

  // Session 1: Preceded by 5h sleep -> RPE 9.5
  const date1 = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000);
  const date1Str = date1.toISOString().split('T')[0];

  await request(app)
    .post('/api/v1/recovery')
    .set('Authorization', `Bearer ${tokenA}`)
    .send({
      logDate: date1Str,
      sleepHours: 5.0,
      sorenessScore: 4,
      energyLevel: 2,
    });

  await request(app)
    .post('/api/v1/workouts')
    .set('Authorization', `Bearer ${tokenA}`)
    .send({
      name: 'Squat Heavy Day (Fatigued)',
      startedAt: new Date(date1.getTime() + 10 * 3600000).toISOString(),
      sessionRpe: 9,
      sets: [
        {
          exerciseId: squatId,
          setOrder: 1,
          weightKg: 140,
          reps: 5,
          rpe: 9.5,
          rir: 0,
          isWarmup: false,
        },
      ],
    });

  // Session 2: Preceded by 8h sleep -> RPE 7.5
  const date2 = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
  const date2Str = date2.toISOString().split('T')[0];

  await request(app)
    .post('/api/v1/recovery')
    .set('Authorization', `Bearer ${tokenA}`)
    .send({
      logDate: date2Str,
      sleepHours: 8.0,
      sorenessScore: 1,
      energyLevel: 5,
    });

  await request(app)
    .post('/api/v1/workouts')
    .set('Authorization', `Bearer ${tokenA}`)
    .send({
      name: 'Squat Heavy Day (Fresh)',
      startedAt: new Date(date2.getTime() + 10 * 3600000).toISOString(),
      sessionRpe: 7,
      sets: [
        {
          exerciseId: squatId,
          setOrder: 1,
          weightKg: 140,
          reps: 5,
          rpe: 7.5,
          rir: 3,
          isWarmup: false,
        },
      ],
    });
});

afterAll(async () => {
  await db.query(
    'DELETE FROM recovery_logs WHERE user_id IN (SELECT id FROM users WHERE LOWER(email) IN ($1, $2))',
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
  await db.pool.end();
});

describe('Subjective-Objective Correlation Engine API (BE-502)', () => {
  it('should reject unauthenticated request to /recovery/correlations', async () => {
    const res = await request(app).get('/api/v1/recovery/correlations');
    expect(res.status).toBe(401);
  });

  it('should compute sleep vs RPE correlations and flag sleep debt fatigue spike', async () => {
    const res = await request(app)
      .get('/api/v1/recovery/correlations?lookbackDays=30')
      .set('Authorization', `Bearer ${tokenA}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    const { data } = res.body;
    expect(data.sampleSize).toBeDefined();
    expect(data.sampleSize.matchedPairsCount).toBeGreaterThanOrEqual(2);

    expect(data.metrics).toBeDefined();
    expect(data.metrics.sleepVsRpe).toBeDefined();
    expect(data.metrics.sleepVsRpe.lowSleepAvgRpe).toBeGreaterThanOrEqual(8.0);
    expect(data.metrics.sleepVsRpe.goodSleepAvgRpe).toBeLessThanOrEqual(8.0);
    expect(data.metrics.sleepVsRpe.rpeDelta).toBeGreaterThanOrEqual(1.0);

    expect(data.correlationFlags).toContain('SLEEP_DEBT_FATIGUE_SPIKE');
    expect(data.insights.length).toBeGreaterThanOrEqual(1);

    const sleepInsight = data.insights.find((i) => i.type === 'SLEEP_IMPACT');
    expect(sleepInsight).toBeDefined();
    expect(sleepInsight.observation).toContain('Sessions following <6.5h sleep');
    expect(sleepInsight.hypothesis).toBeDefined();
    expect(sleepInsight.action).toBeDefined();
  });

  it('should isolate correlations between users (User B has 0 matched pairs)', async () => {
    const res = await request(app)
      .get('/api/v1/recovery/correlations')
      .set('Authorization', `Bearer ${tokenB}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.sampleSize.matchedPairsCount).toBe(0);
    expect(res.body.data.correlationFlags).toHaveLength(0);
  });
});
