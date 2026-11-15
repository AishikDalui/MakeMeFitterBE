const request = require('supertest');
const app = require('../src/app');
const db = require('../src/config/database');

const testUser = {
  email: 'profiletest@makemefitter.com',
  password: 'Password123',
  firstName: 'Sam',
  lastName: 'Fisher',
};

let accessToken;

beforeAll(async () => {
  // Clean up potential existing records
  await db.query('DELETE FROM refresh_tokens WHERE user_id IN (SELECT id FROM users WHERE email = $1)', [testUser.email]);
  await db.query('DELETE FROM users WHERE email = $1', [testUser.email]);

  // Register user and obtain access token
  const signupRes = await request(app)
    .post('/api/v1/auth/signup')
    .send(testUser);

  accessToken = signupRes.body.data.accessToken;
});

afterAll(async () => {
  await db.query('DELETE FROM refresh_tokens WHERE user_id IN (SELECT id FROM users WHERE email = $1)', [testUser.email]);
  await db.query('DELETE FROM users WHERE email = $1', [testUser.email]);
  await db.pool.end();
});

describe('User Profile & Fitness Goal API - BE-102', () => {
  // =========================================
  // Authentication Checks
  // =========================================
  describe('Authentication protection', () => {
    it('should reject GET /api/v1/profile without auth token', async () => {
      const res = await request(app).get('/api/v1/profile');
      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it('should reject POST /api/v1/profile without auth token', async () => {
      const res = await request(app)
        .post('/api/v1/profile')
        .send({ experienceLevel: 'intermediate' });
      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it('should reject PATCH /api/v1/profile without auth token', async () => {
      const res = await request(app)
        .patch('/api/v1/profile')
        .send({ unitPref: 'lbs' });
      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });
  });

  // =========================================
  // GET /api/v1/profile
  // =========================================
  describe('GET /api/v1/profile', () => {
    it('should retrieve the default profile for the authenticated user', async () => {
      const res = await request(app)
        .get('/api/v1/profile')
        .set('Authorization', `Bearer ${accessToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.profile).toBeDefined();
      expect(res.body.data.profile.email).toBe(testUser.email);
      expect(res.body.data.profile.firstName).toBe(testUser.firstName);
      expect(res.body.data.profile.lastName).toBe(testUser.lastName);
      expect(res.body.data.profile.unitPref).toBe('kg');
      expect(res.body.data.profile.experienceLevel).toBeNull();
      expect(res.body.data.profile.primaryGoal).toBeNull();
      expect(res.body.data.profile.trainingAgeMonths).toBeNull();
    });
  });

  // =========================================
  // POST /api/v1/profile (Onboarding setup)
  // =========================================
  describe('POST /api/v1/profile', () => {
    it('should successfully save full fitness profile & goals', async () => {
      const payload = {
        firstName: 'Samuel',
        lastName: 'Fisher',
        experienceLevel: 'intermediate',
        unitPref: 'lbs',
        primaryGoal: 'strength',
        trainingAgeMonths: 24,
      };

      const res = await request(app)
        .post('/api/v1/profile')
        .set('Authorization', `Bearer ${accessToken}`)
        .send(payload);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toBe('Profile saved successfully.');
      expect(res.body.data.profile.firstName).toBe('Samuel');
      expect(res.body.data.profile.experienceLevel).toBe('intermediate');
      expect(res.body.data.profile.unitPref).toBe('lbs');
      expect(res.body.data.profile.primaryGoal).toBe('strength');
      expect(res.body.data.profile.trainingAgeMonths).toBe(24);
    });

    it('should reject invalid experienceLevel', async () => {
      const res = await request(app)
        .post('/api/v1/profile')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ experienceLevel: 'olympian' });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.errors).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            field: 'experienceLevel',
            message: 'experienceLevel must be beginner, intermediate, or advanced',
          }),
        ])
      );
    });

    it('should reject invalid unitPref', async () => {
      const res = await request(app)
        .post('/api/v1/profile')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ unitPref: 'stone' });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.errors[0].field).toBe('unitPref');
    });

    it('should reject negative trainingAgeMonths', async () => {
      const res = await request(app)
        .post('/api/v1/profile')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ trainingAgeMonths: -10 });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.errors[0].field).toBe('trainingAgeMonths');
    });
  });

  // =========================================
  // PATCH /api/v1/profile (Partial updates)
  // =========================================
  describe('PATCH /api/v1/profile', () => {
    it('should partially update specific fields without wiping others', async () => {
      const res = await request(app)
        .patch('/api/v1/profile')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          primaryGoal: 'hypertrophy',
          trainingAgeMonths: 30,
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toBe('Profile updated successfully.');
      // Updated fields
      expect(res.body.data.profile.primaryGoal).toBe('hypertrophy');
      expect(res.body.data.profile.trainingAgeMonths).toBe(30);
      // Preserved fields
      expect(res.body.data.profile.experienceLevel).toBe('intermediate');
      expect(res.body.data.profile.unitPref).toBe('lbs');
      expect(res.body.data.profile.firstName).toBe('Samuel');
    });

    it('should update unit preference to kg', async () => {
      const res = await request(app)
        .patch('/api/v1/profile')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ unitPref: 'kg' });

      expect(res.status).toBe(200);
      expect(res.body.data.profile.unitPref).toBe('kg');
    });

    it('should reject PATCH request with no valid profile fields', async () => {
      const res = await request(app)
        .patch('/api/v1/profile')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({});

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toBe('No valid profile fields provided for update.');
    });

    it('should reject PATCH request with unknown non-profile fields only', async () => {
      const res = await request(app)
        .patch('/api/v1/profile')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ nonExistentField: 'someValue' });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toBe('No valid profile fields provided for update.');
    });
  });
});
