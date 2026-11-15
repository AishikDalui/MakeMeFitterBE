const request = require('supertest');
const app = require('../src/app');
const db = require('../src/config/database');

const userA = {
  email: 'routine.usera@makemefitter.com',
  password: 'Password123',
  firstName: 'User',
  lastName: 'A',
};

const userB = {
  email: 'routine.userb@makemefitter.com',
  password: 'Password123',
  firstName: 'User',
  lastName: 'B',
};

let tokenA;
let tokenB;
let exercise1Id;
let exercise2Id;
let createdRoutineId;

beforeAll(async () => {
  // Clean up existing test users and related records using LOWER(email)
  await db.query(
    'DELETE FROM refresh_tokens WHERE user_id IN (SELECT id FROM users WHERE LOWER(email) IN ($1, $2))',
    [userA.email, userB.email]
  );
  await db.query(
    'DELETE FROM routines WHERE user_id IN (SELECT id FROM users WHERE LOWER(email) IN ($1, $2))',
    [userA.email, userB.email]
  );
  await db.query('DELETE FROM users WHERE LOWER(email) IN ($1, $2)', [userA.email, userB.email]);

  // Signup User A
  const resA = await request(app).post('/api/v1/auth/signup').send(userA);
  tokenA = resA.body.data.accessToken;

  // Signup User B
  const resB = await request(app).post('/api/v1/auth/signup').send(userB);
  tokenB = resB.body.data.accessToken;

  // Get sample exercises
  const exRes = await request(app).get('/api/v1/exercises?limit=2');
  exercise1Id = exRes.body.data.exercises[0].id;
  exercise2Id = exRes.body.data.exercises[1].id;
});

afterAll(async () => {
  await db.query(
    'DELETE FROM refresh_tokens WHERE user_id IN (SELECT id FROM users WHERE LOWER(email) IN ($1, $2))',
    [userA.email, userB.email]
  );
  await db.query(
    'DELETE FROM routines WHERE user_id IN (SELECT id FROM users WHERE LOWER(email) IN ($1, $2))',
    [userA.email, userB.email]
  );
  await db.query('DELETE FROM users WHERE LOWER(email) IN ($1, $2)', [userA.email, userB.email]);
  await db.pool.end();
});

describe('Custom Routine CRUD API - BE-201', () => {
  // =========================================
  // Auth Protection
  // =========================================
  describe('Authentication protection', () => {
    it('should reject GET /api/v1/routines without token', async () => {
      const res = await request(app).get('/api/v1/routines');
      expect(res.status).toBe(401);
    });

    it('should reject POST /api/v1/routines without token', async () => {
      const res = await request(app)
        .post('/api/v1/routines')
        .send({ name: 'Push Day' });
      expect(res.status).toBe(401);
    });
  });

  // =========================================
  // POST /api/v1/routines (Create)
  // =========================================
  describe('POST /api/v1/routines', () => {
    it('should create a routine with exercises and target metrics', async () => {
      const payload = {
        name: 'Push Day Hypertrophy',
        description: 'Focus on chest, front delts, and triceps',
        exercises: [
          {
            exerciseId: exercise1Id,
            orderInRoutine: 1,
            targetSets: 4,
            targetReps: '8-10',
            restSeconds: 120,
            notes: 'Heavy compound, keep 1-2 RIR',
          },
          {
            exerciseId: exercise2Id,
            orderInRoutine: 2,
            targetSets: 3,
            targetReps: '12-15',
            restSeconds: 60,
            notes: 'Squeeze at top',
          },
        ],
      };

      const res = await request(app)
        .post('/api/v1/routines')
        .set('Authorization', `Bearer ${tokenA}`)
        .send(payload);

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.routine).toBeDefined();
      expect(res.body.data.routine.name).toBe('Push Day Hypertrophy');
      expect(res.body.data.routine.description).toBe('Focus on chest, front delts, and triceps');
      expect(res.body.data.routine.exercises).toHaveLength(2);
      expect(res.body.data.routine.exercises[0].exercise_id).toBe(exercise1Id);
      expect(res.body.data.routine.exercises[0].target_sets).toBe(4);
      expect(res.body.data.routine.exercises[0].exercise_name).toBeDefined();

      createdRoutineId = res.body.data.routine.id;
    });

    it('should create an empty routine without exercises', async () => {
      const res = await request(app)
        .post('/api/v1/routines')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ name: 'Quick Conditioning' });

      expect(res.status).toBe(201);
      expect(res.body.data.routine.name).toBe('Quick Conditioning');
      expect(res.body.data.routine.exercises).toHaveLength(0);
    });

    it('should reject creation without a name', async () => {
      const res = await request(app)
        .post('/api/v1/routines')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ description: 'No name given' });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.errors[0].field).toBe('name');
    });

    it('should reject creation with invalid exerciseId', async () => {
      const res = await request(app)
        .post('/api/v1/routines')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          name: 'Invalid Routine',
          exercises: [{ exerciseId: 'invalid' }],
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });
  });

  // =========================================
  // GET /api/v1/routines (List)
  // =========================================
  describe('GET /api/v1/routines', () => {
    it('should list all routines for the authenticated user with exercise count', async () => {
      const res = await request(app)
        .get('/api/v1/routines')
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.routines).toBeInstanceOf(Array);
      expect(res.body.data.routines.length).toBeGreaterThanOrEqual(2);

      const pushRoutine = res.body.data.routines.find((r) => r.id === createdRoutineId);
      expect(pushRoutine).toBeDefined();
      expect(pushRoutine.exercise_count).toBe(2);
    });

    it('should isolate routines between users', async () => {
      // User B should have 0 routines initially
      const res = await request(app)
        .get('/api/v1/routines')
        .set('Authorization', `Bearer ${tokenB}`);

      expect(res.status).toBe(200);
      expect(res.body.data.routines).toHaveLength(0);
    });
  });

  // =========================================
  // GET /api/v1/routines/:id (Details)
  // =========================================
  describe('GET /api/v1/routines/:id', () => {
    it('should return routine details with ordered exercises', async () => {
      const res = await request(app)
        .get(`/api/v1/routines/${createdRoutineId}`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.routine.id).toBe(createdRoutineId);
      expect(res.body.data.routine.exercises).toHaveLength(2);
      expect(res.body.data.routine.exercises[0].order_in_routine).toBe(1);
      expect(res.body.data.routine.exercises[1].order_in_routine).toBe(2);
      expect(res.body.data.routine.exercises[0].exercise_name).toBeDefined();
      expect(res.body.data.routine.exercises[0].primary_muscle_group).toBeDefined();
    });

    it('should return 404 for non-existent routine UUID', async () => {
      const res = await request(app)
        .get('/api/v1/routines/00000000-0000-4000-8000-000000000000')
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toBe('Routine not found.');
    });

    it('should return 400 for invalid UUID format', async () => {
      const res = await request(app)
        .get('/api/v1/routines/invalid-uuid-format')
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.errors[0].field).toBe('id');
    });

    it('should return 404 if User B attempts to access User A routine', async () => {
      const res = await request(app)
        .get(`/api/v1/routines/${createdRoutineId}`)
        .set('Authorization', `Bearer ${tokenB}`);

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
    });
  });

  // =========================================
  // PUT /api/v1/routines/:id (Update)
  // =========================================
  describe('PUT /api/v1/routines/:id', () => {
    it('should update routine metadata and replace exercises', async () => {
      const updatePayload = {
        name: 'Push Day A (Updated)',
        description: 'Updated description',
        exercises: [
          {
            exerciseId: exercise2Id,
            orderInRoutine: 1,
            targetSets: 5,
            targetReps: '5',
            restSeconds: 180,
          },
        ],
      };

      const res = await request(app)
        .put(`/api/v1/routines/${createdRoutineId}`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send(updatePayload);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.routine.name).toBe('Push Day A (Updated)');
      expect(res.body.data.routine.description).toBe('Updated description');
      expect(res.body.data.routine.exercises).toHaveLength(1);
      expect(res.body.data.routine.exercises[0].exercise_id).toBe(exercise2Id);
      expect(res.body.data.routine.exercises[0].target_sets).toBe(5);
    });

    it('should reject empty update body', async () => {
      const res = await request(app)
        .put(`/api/v1/routines/${createdRoutineId}`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({});

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it('should reject update if User B tries to update User A routine', async () => {
      const res = await request(app)
        .put(`/api/v1/routines/${createdRoutineId}`)
        .set('Authorization', `Bearer ${tokenB}`)
        .send({ name: 'Hacked Name' });

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
    });
  });

  // =========================================
  // DELETE /api/v1/routines/:id (Delete)
  // =========================================
  describe('DELETE /api/v1/routines/:id', () => {
    it('should prevent User B from deleting User A routine', async () => {
      const res = await request(app)
        .delete(`/api/v1/routines/${createdRoutineId}`)
        .set('Authorization', `Bearer ${tokenB}`);

      expect(res.status).toBe(404);
    });

    it('should successfully delete routine for User A', async () => {
      const res = await request(app)
        .delete(`/api/v1/routines/${createdRoutineId}`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toBe('Routine deleted successfully.');

      // Verify it is gone
      const checkRes = await request(app)
        .get(`/api/v1/routines/${createdRoutineId}`)
        .set('Authorization', `Bearer ${tokenA}`);
      expect(checkRes.status).toBe(404);
    });
  });
});
