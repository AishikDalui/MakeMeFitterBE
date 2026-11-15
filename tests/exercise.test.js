const request = require('supertest');
const app = require('../src/app');
const db = require('../src/config/database');

afterAll(async () => {
  await db.pool.end();
});

describe('Normalized Exercise Database & Search API - BE-103', () => {
  // =========================================
  // GET /api/v1/exercises (Search & Filters)
  // =========================================
  describe('GET /api/v1/exercises', () => {
    it('should return paginated exercises with default limit of 20', async () => {
      const res = await request(app).get('/api/v1/exercises');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.exercises).toBeInstanceOf(Array);
      expect(res.body.data.exercises.length).toBeLessThanOrEqual(20);
      expect(res.body.data.pagination).toBeDefined();
      expect(res.body.data.pagination.page).toBe(1);
      expect(res.body.data.pagination.limit).toBe(20);
      expect(res.body.data.pagination.total).toBeGreaterThanOrEqual(300);

      // Verify schema of exercise item
      const item = res.body.data.exercises[0];
      expect(item).toHaveProperty('id');
      expect(item).toHaveProperty('name');
      expect(item).toHaveProperty('equipment_type');
      expect(item).toHaveProperty('primary_muscle_group');
      expect(item).toHaveProperty('secondary_muscle_groups');
      expect(item).toHaveProperty('is_unilateral');
    });

    it('should filter exercises by search term', async () => {
      const res = await request(app).get('/api/v1/exercises?search=Bench');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.exercises.length).toBeGreaterThan(0);
      res.body.data.exercises.forEach((ex) => {
        expect(ex.name.toLowerCase()).toContain('bench');
      });
    });

    it('should filter exercises by primary muscle group', async () => {
      const res = await request(app).get('/api/v1/exercises?muscle=chest');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.exercises.length).toBeGreaterThan(0);
      res.body.data.exercises.forEach((ex) => {
        expect(ex.primary_muscle_group).toBe('chest');
      });
    });

    it('should filter exercises by equipment type', async () => {
      const res = await request(app).get('/api/v1/exercises?equipment=barbell');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.exercises.length).toBeGreaterThan(0);
      res.body.data.exercises.forEach((ex) => {
        expect(ex.equipment_type).toBe('barbell');
      });
    });

    it('should combine search, muscle, and equipment filters', async () => {
      const res = await request(app).get(
        '/api/v1/exercises?muscle=chest&equipment=barbell&search=Incline'
      );

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.exercises.length).toBeGreaterThan(0);
      res.body.data.exercises.forEach((ex) => {
        expect(ex.primary_muscle_group).toBe('chest');
        expect(ex.equipment_type).toBe('barbell');
        expect(ex.name.toLowerCase()).toContain('incline');
      });
    });

    it('should filter by unilateral exercises', async () => {
      const res = await request(app).get('/api/v1/exercises?is_unilateral=true');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.exercises.length).toBeGreaterThan(0);
      res.body.data.exercises.forEach((ex) => {
        expect(ex.is_unilateral).toBe(true);
      });
    });

    it('should support pagination (page and limit)', async () => {
      const page1Res = await request(app).get('/api/v1/exercises?page=1&limit=5');
      const page2Res = await request(app).get('/api/v1/exercises?page=2&limit=5');

      expect(page1Res.status).toBe(200);
      expect(page2Res.status).toBe(200);
      expect(page1Res.body.data.exercises.length).toBe(5);
      expect(page2Res.body.data.exercises.length).toBe(5);

      // Verify no duplicate IDs across page 1 and page 2
      const page1Ids = page1Res.body.data.exercises.map((e) => e.id);
      const page2Ids = page2Res.body.data.exercises.map((e) => e.id);
      const overlap = page1Ids.filter((id) => page2Ids.includes(id));
      expect(overlap.length).toBe(0);
    });

    it('should reject invalid page parameter', async () => {
      const res = await request(app).get('/api/v1/exercises?page=0');

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.errors[0].field).toBe('page');
    });

    it('should reject limit exceeding 100', async () => {
      const res = await request(app).get('/api/v1/exercises?limit=150');

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.errors[0].field).toBe('limit');
    });
  });

  // =========================================
  // Metadata Endpoints
  // =========================================
  describe('GET /api/v1/exercises/meta', () => {
    it('should return list of all distinct muscle groups', async () => {
      const res = await request(app).get('/api/v1/exercises/meta/muscle-groups');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.muscleGroups).toBeInstanceOf(Array);
      expect(res.body.data.muscleGroups).toEqual(
        expect.arrayContaining(['chest', 'back', 'shoulders', 'biceps', 'triceps', 'quadriceps'])
      );
    });

    it('should return list of all distinct equipment types', async () => {
      const res = await request(app).get('/api/v1/exercises/meta/equipment-types');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.equipmentTypes).toBeInstanceOf(Array);
      expect(res.body.data.equipmentTypes).toEqual(
        expect.arrayContaining(['barbell', 'dumbbell', 'cable', 'machine', 'bodyweight'])
      );
    });
  });

  // =========================================
  // GET /api/v1/exercises/:id
  // =========================================
  describe('GET /api/v1/exercises/:id', () => {
    it('should return a single exercise by ID', async () => {
      // First get an exercise to obtain a valid ID
      const listRes = await request(app).get('/api/v1/exercises?limit=1');
      const testId = listRes.body.data.exercises[0].id;

      const res = await request(app).get(`/api/v1/exercises/${testId}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.exercise.id).toBe(testId);
      expect(res.body.data.exercise.name).toBeDefined();
    });

    it('should return 404 for non-existent exercise ID', async () => {
      const res = await request(app).get('/api/v1/exercises/9999999');

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toBe('Exercise not found.');
    });
  });
});
