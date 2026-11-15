const OverloadEngine = require('../src/services/overloadEngine');

describe('Overload Engine Service - BE-302 Rules', () => {
  // =========================================
  // Baseline / Initial State
  // =========================================
  describe('Initial baseline', () => {
    it('should return INITIAL status when no past sessions exist', () => {
      const res = OverloadEngine.evaluateOverload({
        exerciseId: 1,
        exerciseName: 'Barbell Flat Bench Press',
        recentSessions: [],
        targetReps: 8,
      });

      expect(res.status).toBe('INITIAL');
      expect(res.weightIncrement).toBe(0);
      expect(res.plateauDetected).toBe(false);
      expect(res.badgeText).toContain('baseline');
    });
  });

  // =========================================
  // Rule A: Progressive Overload Increase
  // =========================================
  describe('Rule A: Increase (+2.5kg)', () => {
    it('should recommend +2.5kg when target reps are hit across all sets with RPE <= 8', () => {
      const recentSessions = [
        {
          date: new Date().toISOString(),
          sets: [
            { isWarmup: false, weightKg: 80, reps: 8, rpe: 7.5, painReported: false },
            { isWarmup: false, weightKg: 80, reps: 8, rpe: 8.0, painReported: false },
            { isWarmup: false, weightKg: 80, reps: 8, rpe: 8.0, painReported: false },
          ],
        },
      ];

      const res = OverloadEngine.evaluateOverload({
        exerciseId: 1,
        exerciseName: 'Barbell Flat Bench Press',
        recentSessions,
        targetReps: 8,
        unitPref: 'kg',
      });

      expect(res.status).toBe('INCREASE');
      expect(res.action).toBe('PROGRESSIVE_OVERLOAD');
      expect(res.weightIncrement).toBe(2.5);
      expect(res.targetWeight).toBe(82.5);
      expect(res.plateauDetected).toBe(false);
      expect(res.safetyBlockActive).toBe(false);
      expect(res.badgeText).toContain('82.5kg x 8 reps');
      expect(res.badgeText).toContain('+2.5kg');
    });

    it('should recommend +5 lbs when user prefers lbs', () => {
      const recentSessions = [
        {
          date: new Date().toISOString(),
          sets: [
            { isWarmup: false, weightKg: 185, reps: 10, rpe: 7.5, painReported: false },
            { isWarmup: false, weightKg: 185, reps: 10, rpe: 8.0, painReported: false },
          ],
        },
      ];

      const res = OverloadEngine.evaluateOverload({
        exerciseId: 1,
        exerciseName: 'Barbell Flat Bench Press',
        recentSessions,
        targetReps: 10,
        unitPref: 'lbs',
      });

      expect(res.status).toBe('INCREASE');
      expect(res.weightIncrement).toBe(5);
      expect(res.targetWeight).toBe(190);
      expect(res.badgeText).toContain('190lbs x 10 reps');
    });
  });

  // =========================================
  // Rule B: Plateau Detection & Maintain Load
  // =========================================
  describe('Rule B: Plateau Detection across 2 sessions', () => {
    it('should flag plateau when weight is static and reps stalled/declined under RPE >= 8.5', () => {
      const recentSessions = [
        // Latest session: 100kg x 6, 5 reps @ RPE 9.0
        {
          date: new Date().toISOString(),
          sets: [
            { isWarmup: false, weightKg: 100, reps: 6, rpe: 9.0, painReported: false },
            { isWarmup: false, weightKg: 100, reps: 5, rpe: 9.5, painReported: false },
          ],
        },
        // Previous session: 100kg x 7, 6 reps @ RPE 8.5
        {
          date: new Date(Date.now() - 7 * 86400000).toISOString(),
          sets: [
            { isWarmup: false, weightKg: 100, reps: 7, rpe: 8.5, painReported: false },
            { isWarmup: false, weightKg: 100, reps: 6, rpe: 9.0, painReported: false },
          ],
        },
      ];

      const res = OverloadEngine.evaluateOverload({
        exerciseId: 1,
        exerciseName: 'Barbell Flat Bench Press',
        recentSessions,
        targetReps: 8,
      });

      expect(res.status).toBe('PLATEAU_DETECTED');
      expect(res.action).toBe('MAINTAIN_LOAD');
      expect(res.plateauDetected).toBe(true);
      expect(res.weightIncrement).toBe(0);
      expect(res.targetWeight).toBe(100);
      expect(res.badgeText).toContain('Plateau detected');
      expect(res.badgeText).toContain('Maintain Load');
    });
  });

  // =========================================
  // Rule C: Safety Block (Pain Reported)
  // =========================================
  describe('Rule C: Safety Block on Pain', () => {
    it('should suppress overload and trigger safety block if pain was reported', () => {
      const recentSessions = [
        {
          date: new Date().toISOString(),
          sets: [
            { isWarmup: false, weightKg: 100, reps: 8, rpe: 8.0, painReported: false },
            { isWarmup: false, weightKg: 100, reps: 8, rpe: 8.0, painReported: true }, // Pain!
          ],
        },
      ];

      const res = OverloadEngine.evaluateOverload({
        exerciseId: 1,
        exerciseName: 'Barbell Flat Bench Press',
        recentSessions,
        targetReps: 8,
      });

      expect(res.status).toBe('SAFETY_BLOCK');
      expect(res.action).toBe('SUPPRESS_OVERLOAD');
      expect(res.safetyBlockActive).toBe(true);
      expect(res.weightIncrement).toBe(0);
      expect(res.badgeText).toContain('Safety Block');
      expect(res.reason).toContain('Discomfort or pain was reported');
    });
  });

  // =========================================
  // Default: Maintain / Build Volume
  // =========================================
  describe('Default: Build Volume', () => {
    it('should recommend maintaining current load if reps are not yet completed at RPE <= 8', () => {
      const recentSessions = [
        {
          date: new Date().toISOString(),
          sets: [
            { isWarmup: false, weightKg: 100, reps: 7, rpe: 8.5, painReported: false }, // Only 7 reps, target is 8
            { isWarmup: false, weightKg: 100, reps: 6, rpe: 8.5, painReported: false },
          ],
        },
      ];

      const res = OverloadEngine.evaluateOverload({
        exerciseId: 1,
        exerciseName: 'Barbell Flat Bench Press',
        recentSessions,
        targetReps: 8,
      });

      expect(res.status).toBe('MAINTAIN');
      expect(res.action).toBe('BUILD_VOLUME');
      expect(res.weightIncrement).toBe(0);
      expect(res.targetWeight).toBe(100);
      expect(res.plateauDetected).toBe(false);
      expect(res.badgeText).toContain('Maintain load');
    });
  });
});
