const request = require('supertest');
const app = require('../src/app');
const db = require('../src/config/database');

const userA = {
  email: 'milestone.usera@makemefitter.com',
  password: 'Password123',
  firstName: 'Franco',
  lastName: 'Columbu',
};

const userB = {
  email: 'milestone.userb@makemefitter.com',
  password: 'Password123',
  firstName: 'Lou',
  lastName: 'Ferrigno',
};

let tokenA;
let tokenB;
let benchPressId;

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

  // Signup
  const resA = await request(app).post('/api/v1/auth/signup').send(userA);
  tokenA = resA.body.data.accessToken;

  const resB = await request(app).post('/api/v1/auth/signup').send(userB);
  tokenB = resB.body.data.accessToken;

  // Exercise ID
  const benchRes = await request(app).get('/api/v1/exercises?search=Barbell Flat Bench Press&limit=1');
  benchPressId = benchRes.body.data.exercises[0].id;

  // Session 1: Baseline PR (100kg x 6 = 120kg 1RM)
  await request(app)
    .post('/api/v1/workouts')
    .set('Authorization', `Bearer ${tokenA}`)
    .send({
      name: 'Chest Heavy 1',
      startedAt: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString(),
      sessionRpe: 8,
      sets: [
        {
          exerciseId: benchPressId,
          setOrder: 1,
          weightKg: 100,
          reps: 6,
          rpe: 8.0,
          rir: 2,
          isWarmup: false,
        },
      ],
    });

  // Session 2: New PR (110kg x 6 = 132kg 1RM)
  await request(app)
    .post('/api/v1/workouts')
    .set('Authorization', `Bearer ${tokenA}`)
    .send({
      name: 'Chest Heavy 2 (PR)',
      startedAt: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000).toISOString(),
      sessionRpe: 9,
      sets: [
        {
          exerciseId: benchPressId,
          setOrder: 1,
          weightKg: 110,
          reps: 6,
          rpe: 9.0,
          rir: 1,
          isWarmup: false,
        },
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

describe('Shareable Milestone Payload Generator API (BE-503)', () => {
  describe('Authentication Protection', () => {
    it('should reject unauthenticated GET /api/v1/milestones', async () => {
      const res = await request(app).get('/api/v1/milestones');
      expect(res.status).toBe(401);
    });

    it('should reject unauthenticated GET /api/v1/milestones/streak', async () => {
      const res = await request(app).get('/api/v1/milestones/streak');
      expect(res.status).toBe(401);
    });

    it('should reject unauthenticated GET /api/v1/milestones/pr/:exerciseId', async () => {
      const res = await request(app).get(`/api/v1/milestones/pr/${benchPressId}`);
      expect(res.status).toBe(401);
    });
  });

  describe('GET /api/v1/milestones (Overview)', () => {
    it('should return complete milestone package with streaks, transformation, PRs, and badges', async () => {
      const res = await request(app)
        .get('/api/v1/milestones')
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      const { data } = res.body;
      expect(data.athlete).toBeDefined();
      expect(data.athlete.name).toContain('Franco');

      expect(data.consistencyStreak).toBeDefined();
      expect(data.consistencyStreak.totalWorkoutsLogged).toBe(2);

      expect(data.thirtyDayTransformation).toBeDefined();
      expect(data.thirtyDayTransformation.workoutsLogged30d).toBe(2);

      expect(data.topPersonalRecords).toBeDefined();
      expect(data.topPersonalRecords.length).toBeGreaterThanOrEqual(1);
      expect(data.topPersonalRecords[0].exerciseName).toContain('Bench Press');
      expect(data.topPersonalRecords[0].weightKg).toBe('110.00');

      expect(data.milestoneBadges).toBeDefined();
      expect(data.milestoneBadges.length).toBeGreaterThanOrEqual(1);
      expect(data.milestoneBadges.some((b) => b.id === 'FIRST_SESSION')).toBe(true);
      expect(data.milestoneBadges.some((b) => b.id === 'CENTURY_CLUB')).toBe(true);
    });
  });

  describe('GET /api/v1/milestones/streak', () => {
    it('should return streak metrics', async () => {
      const res = await request(app)
        .get('/api/v1/milestones/streak')
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.totalWorkoutsLogged).toBe(2);
      expect(res.body.data.weeklyConsistencyScore).toBeGreaterThan(0);
    });
  });

  describe('GET /api/v1/milestones/pr/:exerciseId', () => {
    it('should generate social celebration card metadata for Bench Press PR', async () => {
      const res = await request(app)
        .get(`/api/v1/milestones/pr/${benchPressId}`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      const { data } = res.body;
      expect(data.exercise.name).toContain('Bench Press');
      expect(parseFloat(data.personalRecord.weight)).toBe(110);
      expect(data.personalRecord.reps).toBe(6);
      expect(data.personalRecord.badgeText).toContain('110 kg × 6 reps');

      expect(data.previousRecord).toBeDefined();
      expect(parseFloat(data.previousRecord.weight)).toBe(100);

      expect(data.improvementPercent).toBeGreaterThan(0);

      expect(data.shareableCard).toBeDefined();
      expect(data.shareableCard.headline).toContain('PERSONAL RECORD');
      expect(data.shareableCard.aspectRatio).toBe('9:16_story');
    });

    it('should return 404 for exercise with no logged sets for User B', async () => {
      const res = await request(app)
        .get(`/api/v1/milestones/pr/${benchPressId}`)
        .set('Authorization', `Bearer ${tokenB}`);

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
    });

    it('should reject invalid exerciseId format', async () => {
      const res = await request(app)
        .get('/api/v1/milestones/pr/invalid-id')
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });
  });
});
