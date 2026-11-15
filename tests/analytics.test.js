const request = require('supertest');
const app = require('../src/app');
const db = require('../src/config/database');

const userA = {
  email: 'analytics.usera@makemefitter.com',
  password: 'Password123',
  firstName: 'Ronnie',
  lastName: 'Coleman',
};

const userB = {
  email: 'analytics.userb@makemefitter.com',
  password: 'Password123',
  firstName: 'Jay',
  lastName: 'Cutler',
};

let tokenA;
let tokenB;
let benchPressId;
let squatId;

beforeAll(async () => {
  // Clean up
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

  // Signup User B
  const resB = await request(app).post('/api/v1/auth/signup').send(userB);
  tokenB = resB.body.data.accessToken;

  // Fetch exercise IDs
  const benchRes = await request(app).get('/api/v1/exercises?search=Barbell Flat Bench Press&limit=1');
  benchPressId = benchRes.body.data.exercises[0].id;

  const squatRes = await request(app).get('/api/v1/exercises?search=Barbell Back Squat (High Bar)&limit=1');
  squatId = squatRes.body.data.exercises[0].id;

  // Log 2 workouts for User A:
  // Session 1: 5 days ago (Bench Press 100kg x 8, 8, 8 @ RPE 7.5 - hits target reps under RPE 8!)
  await request(app)
    .post('/api/v1/workouts')
    .set('Authorization', `Bearer ${tokenA}`)
    .send({
      name: 'Push Day 1',
      startedAt: new Date(Date.now() - 5 * 86400000).toISOString(),
      overallMood: 5,
      sessionRpe: 7,
      sets: [
        { exerciseId: benchPressId, setOrder: 1, weightKg: 100, reps: 8, isWarmup: false, rpe: 7.5 },
        { exerciseId: benchPressId, setOrder: 2, weightKg: 100, reps: 8, isWarmup: false, rpe: 8.0 },
      ],
    });

  // Session 2: 2 days ago (Squats 140kg x 5, 5, 5 @ RPE 8.0)
  await request(app)
    .post('/api/v1/workouts')
    .set('Authorization', `Bearer ${tokenA}`)
    .send({
      name: 'Leg Day 1',
      startedAt: new Date(Date.now() - 2 * 86400000).toISOString(),
      overallMood: 4,
      sessionRpe: 8,
      sets: [
        { exerciseId: squatId, setOrder: 1, weightKg: 140, reps: 5, isWarmup: false, rpe: 8.0 },
      ],
    });
});

afterAll(async () => {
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

describe('Analytics & Progressive Overload API - BE-302, BE-303', () => {
  // =========================================
  // Auth Protection
  // =========================================
  describe('Authentication protection', () => {
    it('should reject GET /api/v1/analytics/overview without token', async () => {
      const res = await request(app).get('/api/v1/analytics/overview');
      expect(res.status).toBe(401);
    });

    it('should reject GET /api/v1/analytics/overload/:exerciseId without token', async () => {
      const res = await request(app).get(`/api/v1/analytics/overload/${benchPressId}`);
      expect(res.status).toBe(401);
    });

    it('should reject GET /api/v1/analytics/strength/:exerciseId without token', async () => {
      const res = await request(app).get(`/api/v1/analytics/strength/${benchPressId}`);
      expect(res.status).toBe(401);
    });
  });

  // =========================================
  // GET /api/v1/analytics/overview (BE-303)
  // =========================================
  describe('GET /api/v1/analytics/overview', () => {
    it('should return overview analytics with summary, time-series, and muscle breakdown', async () => {
      const res = await request(app)
        .get('/api/v1/analytics/overview?timeframe=30d')
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.timeframe).toBe('30d');

      // Summary checks
      const summary = res.body.data.summary;
      expect(summary.totalWorkouts).toBe(2);
      expect(summary.totalVolumeKg).toBeGreaterThan(0);
      expect(summary.totalWorkingSets).toBe(3);
      expect(summary.averageWorkoutRpe).toBe(7.5);

      // Volume load time-series for line charts
      expect(res.body.data.volumeLoadTimeSeries).toHaveLength(2);
      expect(res.body.data.volumeLoadTimeSeries[0]).toHaveProperty('date');
      expect(res.body.data.volumeLoadTimeSeries[0]).toHaveProperty('volumeKg');

      // Muscle group distribution for radar/bar charts
      const muscleDist = res.body.data.muscleGroupDistribution;
      expect(muscleDist.length).toBeGreaterThanOrEqual(2);
      const chest = muscleDist.find((m) => m.muscleGroup === 'chest');
      expect(chest).toBeDefined();
      expect(chest.tonnageKg).toBe(1600); // 100*8 + 100*8
      expect(chest.workingSets).toBe(2);

      // Weekly consistency
      expect(res.body.data.weeklyConsistency.length).toBeGreaterThan(0);

      // Strength progression
      expect(res.body.data.strengthProgression.length).toBeGreaterThan(0);
    });

    it('should isolate analytics data between users', async () => {
      const res = await request(app)
        .get('/api/v1/analytics/overview')
        .set('Authorization', `Bearer ${tokenB}`);

      expect(res.status).toBe(200);
      expect(res.body.data.summary.totalWorkouts).toBe(0);
      expect(res.body.data.volumeLoadTimeSeries).toHaveLength(0);
      expect(res.body.data.muscleGroupDistribution).toHaveLength(0);
    });

    it('should reject invalid timeframe parameter', async () => {
      const res = await request(app)
        .get('/api/v1/analytics/overview?timeframe=1year')
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.errors[0].field).toBe('timeframe');
    });
  });

  // =========================================
  // GET /api/v1/analytics/overload/:exerciseId (BE-302)
  // =========================================
  describe('GET /api/v1/analytics/overload/:exerciseId', () => {
    it('should recommend progressive overload (+2.5kg) via Rule A when target reps are hit at RPE <= 8', async () => {
      const res = await request(app)
        .get(`/api/v1/analytics/overload/${benchPressId}?targetReps=8`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      const rec = res.body.data;
      expect(rec.exerciseId).toBe(benchPressId);
      expect(rec.status).toBe('INCREASE');
      expect(rec.action).toBe('PROGRESSIVE_OVERLOAD');
      expect(rec.targetWeight).toBe(102.5); // 100kg + 2.5kg
      expect(rec.weightIncrement).toBe(2.5);
      expect(rec.badgeText).toContain('102.5kg x 8 reps');
      expect(rec.badgeText).toContain('+2.5kg');
      expect(rec.plateauDetected).toBe(false);
      expect(rec.safetyBlockActive).toBe(false);
    });

    it('should return INITIAL status for User B with no history', async () => {
      const res = await request(app)
        .get(`/api/v1/analytics/overload/${benchPressId}`)
        .set('Authorization', `Bearer ${tokenB}`);

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('INITIAL');
      expect(res.body.data.badgeText).toContain('baseline');
    });

    it('should return 404 for non-existent exercise ID', async () => {
      const res = await request(app)
        .get('/api/v1/analytics/overload/999999')
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
    });
  });

  // =========================================
  // GET /api/v1/analytics/strength/:exerciseId (BE-303)
  // =========================================
  describe('GET /api/v1/analytics/strength/:exerciseId', () => {
    it('should return strength curve data and personal records for an exercise', async () => {
      const res = await request(app)
        .get(`/api/v1/analytics/strength/${benchPressId}?timeframe=30d`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.exerciseId).toBe(benchPressId);
      expect(res.body.data.personalRecord.maxWeightKg).toBe(100);
      expect(res.body.data.personalRecord.maxEstimated1RM).toBeGreaterThan(120);
      expect(res.body.data.curveData).toHaveLength(1);
      expect(res.body.data.curveData[0].bestWeightKg).toBe(100);
    });

    it('should return 404 for non-existent exercise in strength curve', async () => {
      const res = await request(app)
        .get('/api/v1/analytics/strength/999999')
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(404);
    });
  });
});
