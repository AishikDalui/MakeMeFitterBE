const request = require('supertest');
const app = require('../src/app');
const db = require('../src/config/database');

const userA = {
  email: 'workout.usera@makemefitter.com',
  password: 'Password123',
  firstName: 'Arnold',
  lastName: 'Schwarzenegger',
};

const userB = {
  email: 'workout.userb@makemefitter.com',
  password: 'Password123',
  firstName: 'Franco',
  lastName: 'Columbu',
};

let tokenA;
let tokenB;
let benchPressId;
let dumbbellRowId;
let createdSessionId;

beforeAll(async () => {
  // Clean up any existing records for test users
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

  // Find exercise IDs for Barbell Flat Bench Press and a Back exercise
  const benchRes = await request(app).get('/api/v1/exercises?search=Barbell Flat Bench Press&limit=1');
  benchPressId = benchRes.body.data.exercises[0].id;

  const rowRes = await request(app).get('/api/v1/exercises?search=Barbell Bent-Over Row&limit=1');
  dumbbellRowId = rowRes.body.data.exercises[0].id;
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

describe('Workout Logging & Deterministic Metrics API - BE-202, BE-203, BE-301', () => {
  // =========================================
  // Auth Protection
  // =========================================
  describe('Authentication protection', () => {
    it('should reject POST /api/v1/workouts without token', async () => {
      const res = await request(app).post('/api/v1/workouts').send({});
      expect(res.status).toBe(401);
    });

    it('should reject GET /api/v1/workouts without token', async () => {
      const res = await request(app).get('/api/v1/workouts');
      expect(res.status).toBe(401);
    });

    it('should reject GET /api/v1/exercises/:id/history without token', async () => {
      const res = await request(app).get(`/api/v1/exercises/${benchPressId}/history`);
      expect(res.status).toBe(401);
    });
  });

  // =========================================
  // POST /api/v1/workouts (Log Workout)
  // =========================================
  describe('POST /api/v1/workouts', () => {
    it('should log a completed workout in a single transaction and return computed deterministic metrics', async () => {
      const payload = {
        name: 'Chest & Back Hypertrophy',
        startedAt: new Date(Date.now() - 3600000).toISOString(),
        completedAt: new Date().toISOString(),
        overallMood: 5,
        sessionRpe: 8,
        notes: 'Great pump, felt strong on bench',
        sets: [
          // Bench Press: Warmup
          {
            exerciseId: benchPressId,
            setOrder: 1,
            weightKg: 60,
            reps: 10,
            isWarmup: true,
            rpe: 6,
          },
          // Bench Press: Working set 1
          {
            exerciseId: benchPressId,
            setOrder: 2,
            weightKg: 100,
            reps: 8,
            isWarmup: false,
            rpe: 8.0,
            rir: 2,
          },
          // Bench Press: Working set 2 with pain flag (BE-203)
          {
            exerciseId: benchPressId,
            setOrder: 3,
            weightKg: 102.5,
            reps: 6,
            isWarmup: false,
            rpe: 9.0,
            rir: 1,
            painReported: true, // User reported shoulder discomfort!
          },
          // Dumbbell Row: Working set
          {
            exerciseId: dumbbellRowId,
            setOrder: 4,
            weightKg: 36,
            reps: 10,
            isWarmup: false,
            rpe: 7.5,
            rir: 2,
          },
        ],
      };

      const res = await request(app)
        .post('/api/v1/workouts')
        .set('Authorization', `Bearer ${tokenA}`)
        .send(payload);

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.workout).toBeDefined();

      const workout = res.body.data.workout;
      createdSessionId = workout.id;

      // Verify Session Fields
      expect(workout.name).toBe('Chest & Back Hypertrophy');
      expect(workout.overall_mood).toBe(5);
      expect(workout.session_rpe).toBe(8);
      expect(workout.sets).toHaveLength(4);

      // Verify Joined Exercise Fields on Sets
      expect(workout.sets[0].exercise_name).toBeDefined();
      expect(workout.sets[0].primary_muscle_group).toBe('chest');

      // Verify Deterministic Metrics (BE-301)
      const metrics = workout.deterministic_metrics;
      expect(metrics).toBeDefined();
      expect(metrics.totalVolumeKg).toBeGreaterThan(0);
      expect(metrics.workingVolumeKg).toBeGreaterThan(0);
      expect(metrics.muscleGroupTonnage.chest).toBeDefined();
      expect(metrics.muscleGroupTonnage.back).toBeDefined();

      // Verify Safety Guardrails (BE-203)
      expect(metrics.safetyGuardrails.painFlag).toBe(true);
      expect(metrics.safetyGuardrails.overloadBlocked).toBe(true);
      expect(metrics.safetyGuardrails.painExercises[0].exerciseId).toBe(benchPressId);
    });

    it('should reject workout creation with empty sets array', async () => {
      const res = await request(app)
        .post('/api/v1/workouts')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          name: 'Empty Session',
          sets: [],
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.errors[0].field).toBe('sets');
    });

    it('should reject workout creation with invalid RPE (>10)', async () => {
      const res = await request(app)
        .post('/api/v1/workouts')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          sets: [{ exerciseId: benchPressId, weightKg: 100, reps: 5, rpe: 12 }],
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });
  });

  // =========================================
  // GET /api/v1/exercises/:id/history (Pre-fill Ghost Values - BE-202)
  // =========================================
  describe('GET /api/v1/exercises/:id/history', () => {
    it('should return recent session history and all-time PR for an exercise', async () => {
      const res = await request(app)
        .get(`/api/v1/exercises/${benchPressId}/history`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.exerciseId).toBe(benchPressId);
      expect(res.body.data.sessionsCount).toBeGreaterThanOrEqual(1);
      expect(res.body.data.history).toHaveLength(1);

      // Verify sets inside the previous session
      const previousSets = res.body.data.history[0].sets;
      expect(previousSets.length).toBeGreaterThanOrEqual(2);
      expect(previousSets[0].weightKg).toBe(60);
      expect(previousSets[1].weightKg).toBe(100);

      // Verify Personal Record tracking
      expect(res.body.data.personalRecord.maxWeightKg).toBe(102.5);
      expect(res.body.data.personalRecord.estimated1RM).toBeGreaterThan(120);
    });

    it('should return empty history for a user who has never logged that exercise', async () => {
      const res = await request(app)
        .get(`/api/v1/exercises/${benchPressId}/history`)
        .set('Authorization', `Bearer ${tokenB}`);

      expect(res.status).toBe(200);
      expect(res.body.data.sessionsCount).toBe(0);
      expect(res.body.data.history).toEqual([]);
      expect(res.body.data.personalRecord).toBeNull();
    });
  });

  // =========================================
  // GET /api/v1/workouts/safety/flags (Safety & Pain Flags - BE-203)
  // =========================================
  describe('GET /api/v1/workouts/safety/flags', () => {
    it('should return active pain flags and safety recommendations for User A', async () => {
      const res = await request(app)
        .get('/api/v1/workouts/safety/flags')
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.hasActivePainFlags).toBe(true);
      expect(res.body.data.activePainCount).toBeGreaterThanOrEqual(1);
      expect(res.body.data.affectedExercises).toContain(benchPressId);
      expect(res.body.data.safetyRecommendations.length).toBeGreaterThan(0);
    });

    it('should return clean safety status for User B with no reported pain', async () => {
      const res = await request(app)
        .get('/api/v1/workouts/safety/flags')
        .set('Authorization', `Bearer ${tokenB}`);

      expect(res.status).toBe(200);
      expect(res.body.data.hasActivePainFlags).toBe(false);
      expect(res.body.data.activePainCount).toBe(0);
    });
  });

  // =========================================
  // GET /api/v1/workouts (List Workouts)
  // =========================================
  describe('GET /api/v1/workouts', () => {
    it('should list workouts for authenticated user with set aggregates', async () => {
      const res = await request(app)
        .get('/api/v1/workouts')
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.workouts).toHaveLength(1);
      expect(res.body.data.workouts[0].total_sets).toBe(4);
      expect(res.body.data.workouts[0].working_sets).toBe(3);
      expect(res.body.data.pagination.total).toBe(1);
    });

    it('should isolate workouts between users', async () => {
      const res = await request(app)
        .get('/api/v1/workouts')
        .set('Authorization', `Bearer ${tokenB}`);

      expect(res.status).toBe(200);
      expect(res.body.data.workouts).toHaveLength(0);
    });
  });

  // =========================================
  // GET /api/v1/workouts/:id (Workout Details)
  // =========================================
  describe('GET /api/v1/workouts/:id', () => {
    it('should retrieve full workout details with all sets', async () => {
      const res = await request(app)
        .get(`/api/v1/workouts/${createdSessionId}`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(200);
      expect(res.body.data.workout.id).toBe(createdSessionId);
      expect(res.body.data.workout.sets).toHaveLength(4);
      expect(res.body.data.workout.deterministic_metrics).toBeDefined();
    });

    it('should return 404 if User B attempts to access User A workout', async () => {
      const res = await request(app)
        .get(`/api/v1/workouts/${createdSessionId}`)
        .set('Authorization', `Bearer ${tokenB}`);

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
    });

    it('should return 404 for non-existent workout UUID', async () => {
      const res = await request(app)
        .get('/api/v1/workouts/00000000-0000-4000-8000-000000000000')
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(404);
    });
  });

  // =========================================
  // DELETE /api/v1/workouts/:id
  // =========================================
  describe('DELETE /api/v1/workouts/:id', () => {
    it('should prevent User B from deleting User A workout', async () => {
      const res = await request(app)
        .delete(`/api/v1/workouts/${createdSessionId}`)
        .set('Authorization', `Bearer ${tokenB}`);

      expect(res.status).toBe(404);
    });

    it('should delete workout session and cascade its sets for User A', async () => {
      const res = await request(app)
        .delete(`/api/v1/workouts/${createdSessionId}`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      // Verify it no longer exists
      const checkRes = await request(app)
        .get(`/api/v1/workouts/${createdSessionId}`)
        .set('Authorization', `Bearer ${tokenA}`);
      expect(checkRes.status).toBe(404);
    });
  });
});
