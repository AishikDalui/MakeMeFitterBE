const request = require('supertest');
const app = require('../src/app');
const db = require('../src/config/database');

const userA = {
  email: 'recovery.usera@makemefitter.com',
  password: 'Password123',
  firstName: 'Eugene',
  lastName: 'Sandow',
};

const userB = {
  email: 'recovery.userb@makemefitter.com',
  password: 'Password123',
  firstName: 'Steve',
  lastName: 'Reeves',
};

let tokenA;
let tokenB;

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
  await db.query('DELETE FROM users WHERE LOWER(email) IN ($1, $2)', [userA.email, userB.email]);

  // Signup User A
  const resA = await request(app).post('/api/v1/auth/signup').send(userA);
  tokenA = resA.body.data.accessToken;

  // Signup User B
  const resB = await request(app).post('/api/v1/auth/signup').send(userB);
  tokenB = resB.body.data.accessToken;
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
  await db.query('DELETE FROM users WHERE LOWER(email) IN ($1, $2)', [userA.email, userB.email]);
  await db.pool.end();
});

describe('Daily Recovery & Readiness API (BE-501)', () => {
  describe('Authentication Protection', () => {
    it('should reject unauthenticated POST /api/v1/recovery', async () => {
      const res = await request(app).post('/api/v1/recovery').send({ sleepHours: 8 });
      expect(res.status).toBe(401);
    });

    it('should reject unauthenticated GET /api/v1/recovery', async () => {
      const res = await request(app).get('/api/v1/recovery');
      expect(res.status).toBe(401);
    });

    it('should reject unauthenticated GET /api/v1/recovery/readiness', async () => {
      const res = await request(app).get('/api/v1/recovery/readiness');
      expect(res.status).toBe(401);
    });
  });

  describe('POST /api/v1/recovery (Log Daily Check-in)', () => {
    it('should log daily recovery metrics and return computed readiness score', async () => {
      const today = new Date().toISOString().split('T')[0];
      const res = await request(app)
        .post('/api/v1/recovery')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          logDate: today,
          sleepHours: 8.5,
          sorenessScore: 2, // Mild
          energyLevel: 4,  // High
          bodyWeightKg: 82.5,
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toBeDefined();

      const { data } = res.body;
      expect(parseFloat(data.sleep_hours)).toBe(8.5);
      expect(data.soreness_score).toBe(2);
      expect(data.energy_level).toBe(4);
      expect(parseFloat(data.body_weight_kg)).toBe(82.5);

      expect(data.readiness).toBeDefined();
      expect(data.readiness.score).toBeGreaterThanOrEqual(80);
      expect(data.readiness.tier).toBe('Optimal');
      expect(data.readiness.breakdown.sleepPoints).toBe(40);
      expect(data.readiness.breakdown.sorenessPoints).toBe(25);
      expect(data.readiness.breakdown.energyPoints).toBe(24);
    });

    it('should upsert when logging again for the same date', async () => {
      const today = new Date().toISOString().split('T')[0];
      const res = await request(app)
        .post('/api/v1/recovery')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          logDate: today,
          sleepHours: 7.0, // Updated sleep
          sorenessScore: 3,
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(parseFloat(res.body.data.sleep_hours)).toBe(7.0);
      expect(res.body.data.soreness_score).toBe(3);
      // Retains existing weight
      expect(parseFloat(res.body.data.body_weight_kg)).toBe(82.5);
    });

    it('should reject invalid metrics (sleep > 24)', async () => {
      const res = await request(app)
        .post('/api/v1/recovery')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ sleepHours: 26 });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it('should reject invalid soreness score (> 5)', async () => {
      const res = await request(app)
        .post('/api/v1/recovery')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ sorenessScore: 6 });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it('should reject empty payload with no metrics', async () => {
      const res = await request(app)
        .post('/api/v1/recovery')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({});

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });
  });

  describe('GET /api/v1/recovery/readiness & /today', () => {
    it('should return readiness score for User A', async () => {
      const res = await request(app)
        .get('/api/v1/recovery/readiness')
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.readiness).toBeDefined();
      expect(res.body.data.readiness.score).toBeGreaterThan(0);
      expect(res.body.data.hasCheckedInToday).toBe(true);
    });

    it('should return baseline fallback readiness for User B who has not checked in', async () => {
      const res = await request(app)
        .get('/api/v1/recovery/readiness')
        .set('Authorization', `Bearer ${tokenB}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.hasCheckedInToday).toBe(false);
      expect(res.body.data.readiness.score).toBe(75);
    });

    it('should fetch today check-in details', async () => {
      const res = await request(app)
        .get('/api/v1/recovery/today')
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toBeDefined();
      expect(res.body.data.soreness_score).toBe(3);
    });

    it('should list historical recovery logs', async () => {
      const res = await request(app)
        .get('/api/v1/recovery?limit=10')
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.count).toBeGreaterThanOrEqual(1);
      expect(Array.isArray(res.body.data)).toBe(true);
    });
  });
});
