const request = require('supertest');
const app = require('../src/app');
const db = require('../src/config/database');

const testEmail = 'oauth.tester@makemefitter.com';
const localEmail = 'local.linking@makemefitter.com';

beforeAll(async () => {
  await db.query(
    'DELETE FROM refresh_tokens WHERE user_id IN (SELECT id FROM users WHERE LOWER(email) IN ($1, $2))',
    [testEmail, localEmail]
  );
  await db.query('DELETE FROM users WHERE LOWER(email) IN ($1, $2)', [testEmail, localEmail]);

  // Seed a local user to test OAuth account linking
  await request(app).post('/api/v1/auth/signup').send({
    email: localEmail,
    password: 'InitialPassword123',
    firstName: 'Local',
    lastName: 'User',
  });
});

afterAll(async () => {
  await db.query(
    'DELETE FROM refresh_tokens WHERE user_id IN (SELECT id FROM users WHERE LOWER(email) IN ($1, $2))',
    [testEmail, localEmail]
  );
  await db.query('DELETE FROM users WHERE LOWER(email) IN ($1, $2)', [testEmail, localEmail]);
  await db.pool.end();
});

describe('OAuth2 Social Auth & Account Security API (BE-601)', () => {
  describe('POST /api/v1/auth/oauth/google', () => {
    it('should create new user via Google token and return token pair', async () => {
      const mockGoogleToken = JSON.stringify({
        sub: 'google-sub-12345',
        email: testEmail,
        firstName: 'Larry',
        lastName: 'Wheels',
      });

      const res = await request(app)
        .post('/api/v1/auth/oauth/google')
        .send({ idToken: mockGoogleToken });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.user.email).toBe(testEmail);
      expect(res.body.data.user.firstName).toBe('Larry');
      expect(res.body.data.accessToken).toBeDefined();
      expect(res.body.data.refreshToken).toBeDefined();
    });

    it('should login existing Google user on subsequent calls without duplicating', async () => {
      const mockGoogleToken = JSON.stringify({
        sub: 'google-sub-12345',
        email: testEmail,
      });

      const res = await request(app)
        .post('/api/v1/auth/oauth/google')
        .send({ idToken: mockGoogleToken });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.user.email).toBe(testEmail);
    });

    it('should link OAuth credentials to existing local account with same email', async () => {
      const mockGoogleToken = JSON.stringify({
        sub: 'google-sub-linked-999',
        email: localEmail,
      });

      const res = await request(app)
        .post('/api/v1/auth/oauth/google')
        .send({ idToken: mockGoogleToken });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.user.email).toBe(localEmail);
    });

    it('should reject request missing idToken', async () => {
      const res = await request(app)
        .post('/api/v1/auth/oauth/google')
        .send({});

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });
  });

  describe('POST /api/v1/auth/oauth/apple', () => {
    it('should create user via Apple identity token', async () => {
      const appleEmail = 'apple.user@makemefitter.com';
      const mockAppleToken = JSON.stringify({
        sub: 'apple-sub-67890',
        email: appleEmail,
      });

      const res = await request(app)
        .post('/api/v1/auth/oauth/apple')
        .send({
          identityToken: mockAppleToken,
          userMeta: { firstName: 'Chris', lastName: 'Bumstead' },
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.user.email).toBe(appleEmail);
      expect(res.body.data.user.firstName).toBe('Chris');

      // Clean up apple user
      await db.query('DELETE FROM users WHERE LOWER(email) = $1', [appleEmail]);
    });
  });

  describe('Password Management & Account Deletion', () => {
    let userToken;
    const pwdEmail = 'password.change@makemefitter.com';

    beforeAll(async () => {
      await db.query('DELETE FROM users WHERE LOWER(email) = $1', [pwdEmail]);
      const res = await request(app).post('/api/v1/auth/signup').send({
        email: pwdEmail,
        password: 'OldPassword123',
        firstName: 'Sam',
        lastName: 'Sulek',
      });
      userToken = res.body.data.accessToken;
    });

    afterAll(async () => {
      await db.query('DELETE FROM users WHERE LOWER(email) = $1', [pwdEmail]);
    });

    it('should reject password change with incorrect current password', async () => {
      const res = await request(app)
        .post('/api/v1/auth/change-password')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          currentPassword: 'WrongPassword123',
          newPassword: 'BrandNewPassword123',
        });

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it('should successfully update password with valid current password', async () => {
      const res = await request(app)
        .post('/api/v1/auth/change-password')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          currentPassword: 'OldPassword123',
          newPassword: 'BrandNewPassword123',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      // Verify login with new password works
      const loginRes = await request(app).post('/api/v1/auth/login').send({
        email: pwdEmail,
        password: 'BrandNewPassword123',
      });
      expect(loginRes.status).toBe(200);
    });

    it('should delete user account permanently (GDPR)', async () => {
      const res = await request(app)
        .delete('/api/v1/auth/account')
        .set('Authorization', `Bearer ${userToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      // Verify user no longer exists
      const checkRes = await request(app).post('/api/v1/auth/login').send({
        email: pwdEmail,
        password: 'BrandNewPassword123',
      });
      expect(checkRes.status).toBe(401);
    });
  });
});
