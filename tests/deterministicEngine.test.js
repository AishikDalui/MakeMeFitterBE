const DeterministicEngine = require('../src/services/deterministicEngine');

describe('Deterministic Engine Service - BE-301', () => {
  // =========================================
  // Epley 1RM Calculations
  // =========================================
  describe('calculateEpley1RM', () => {
    it('should return weight lifted when reps is 1', () => {
      expect(DeterministicEngine.calculateEpley1RM(100, 1)).toBe(100);
      expect(DeterministicEngine.calculateEpley1RM(142.5, 1)).toBe(142.5);
    });

    it('should correctly calculate Epley 1RM for standard rep ranges', () => {
      // 100kg for 10 reps = 100 * (1 + 10/30) = 133.33 kg
      expect(DeterministicEngine.calculateEpley1RM(100, 10)).toBe(133.33);

      // 80kg for 5 reps = 80 * (1 + 5/30) = 80 * 1.16666... = 93.33 kg
      expect(DeterministicEngine.calculateEpley1RM(80, 5)).toBe(93.33);

      // 60kg for 8 reps = 60 * (1 + 8/30) = 60 * 1.26666... = 76.00 kg
      expect(DeterministicEngine.calculateEpley1RM(60, 8)).toBe(76);
    });

    it('should handle zero or negative weights gracefully', () => {
      expect(DeterministicEngine.calculateEpley1RM(0, 10)).toBe(0);
      expect(DeterministicEngine.calculateEpley1RM(-50, 5)).toBe(0);
      expect(DeterministicEngine.calculateEpley1RM(100, 0)).toBe(0);
      expect(DeterministicEngine.calculateEpley1RM(NaN, 5)).toBe(0);
    });
  });

  // =========================================
  // Volume Load (Tonnage)
  // =========================================
  describe('calculateVolumeLoad', () => {
    it('should compute Weight * Reps', () => {
      expect(DeterministicEngine.calculateVolumeLoad(100, 5)).toBe(500);
      expect(DeterministicEngine.calculateVolumeLoad(82.5, 8)).toBe(660);
    });

    it('should return 0 for non-positive values', () => {
      expect(DeterministicEngine.calculateVolumeLoad(0, 10)).toBe(0);
      expect(DeterministicEngine.calculateVolumeLoad(100, 0)).toBe(0);
    });
  });

  // =========================================
  // Fatigue Analysis & RPE Drift
  // =========================================
  describe('analyzeExerciseFatigue', () => {
    it('should calculate positive RPE drift across working sets', () => {
      const sets = [
        { is_warmup: true, rpe: 6, reps: 10 },
        { is_warmup: false, rpe: 7.5, reps: 8 },
        { is_warmup: false, rpe: 8.5, reps: 8 },
        { is_warmup: false, rpe: 9.0, reps: 8 },
      ];

      const res = DeterministicEngine.analyzeExerciseFatigue(sets);
      expect(res.rpeDrift).toBe(1.5); // 9.0 - 7.5
      expect(res.decliningRepsUnderHighFatigue).toBe(false);
    });

    it('should detect declining reps under high fatigue (RPE >= 9.5)', () => {
      const sets = [
        { is_warmup: false, rpe: 8.0, reps: 10 },
        { is_warmup: false, rpe: 9.5, reps: 7 }, // Reps dropped from 10 to 7 under RPE 9.5!
      ];

      const res = DeterministicEngine.analyzeExerciseFatigue(sets);
      expect(res.decliningRepsUnderHighFatigue).toBe(true);
      expect(res.safetyWarning).toContain('High fatigue detected');
    });
  });

  // =========================================
  // Session Metrics Breakdown
  // =========================================
  describe('computeSessionMetrics', () => {
    const sampleSets = [
      // Bench Press (Chest)
      {
        exerciseId: 1,
        exerciseName: 'Barbell Flat Bench Press',
        primaryMuscleGroup: 'chest',
        setOrder: 1,
        weightKg: 60,
        reps: 10,
        isWarmup: true,
        rpe: 6,
      },
      {
        exerciseId: 1,
        exerciseName: 'Barbell Flat Bench Press',
        primaryMuscleGroup: 'chest',
        setOrder: 2,
        weightKg: 100,
        reps: 8,
        isWarmup: false,
        rpe: 8,
      },
      {
        exerciseId: 1,
        exerciseName: 'Barbell Flat Bench Press',
        primaryMuscleGroup: 'chest',
        setOrder: 3,
        weightKg: 100,
        reps: 7,
        isWarmup: false,
        rpe: 9,
      },
      // Dumbbell Row (Back)
      {
        exerciseId: 42,
        exerciseName: 'Single-Arm Dumbbell Row',
        primaryMuscleGroup: 'back',
        setOrder: 4,
        weightKg: 36,
        reps: 10,
        isWarmup: false,
        rpe: 8,
      },
    ];

    it('should accurately calculate total tonnage, working volume, and muscle distribution', () => {
      const metrics = DeterministicEngine.computeSessionMetrics(sampleSets, {
        previousWeekVolume: 2000,
      });

      // Warmup: 60*10 = 600
      // Set 2: 100*8 = 800
      // Set 3: 100*7 = 700
      // Set 4: 36*10 = 360
      // Total volume = 600 + 800 + 700 + 360 = 2460
      expect(metrics.totalVolumeKg).toBe(2460);
      // Working volume = 800 + 700 + 360 = 1860
      expect(metrics.workingVolumeKg).toBe(1860);
      expect(metrics.totalSetsCount).toBe(4);
      expect(metrics.workingSetsCount).toBe(3);
      expect(metrics.totalReps).toBe(35);

      // Muscle group tonnage (working sets only)
      expect(metrics.muscleGroupTonnage.chest).toBe(1500); // 800 + 700
      expect(metrics.muscleGroupTonnage.back).toBe(360);
      expect(metrics.muscleGroupSets.chest).toBe(2);
      expect(metrics.muscleGroupSets.back).toBe(1);

      // Average RPE across working sets: (8 + 9 + 8) / 3 = 8.3
      expect(metrics.averageRPE).toBe(8.3);

      // Week over week delta: (2460 - 2000) / 2000 = +23%
      expect(metrics.weekOverWeek.deltaKg).toBe(460);
      expect(metrics.weekOverWeek.deltaPercent).toBe(23);

      // Estimated 1RM for bench: 100kg for 8 reps = 100 * (1 + 8/30) = 126.67
      const bench = metrics.exerciseSummaries.find((e) => e.exerciseId === 1);
      expect(bench.maxEstimated1RM).toBe(126.67);
      expect(bench.maxWeightKg).toBe(100);
    });

    it('should trigger safety guardrail and block overload if pain is reported', () => {
      const setsWithPain = [
        ...sampleSets,
        {
          exerciseId: 1,
          exerciseName: 'Barbell Flat Bench Press',
          primaryMuscleGroup: 'chest',
          setOrder: 5,
          weightKg: 100,
          reps: 5,
          isWarmup: false,
          painReported: true, // Pain flag!
          rpe: 8.5,
        },
      ];

      const metrics = DeterministicEngine.computeSessionMetrics(setsWithPain);
      expect(metrics.safetyGuardrails.painFlag).toBe(true);
      expect(metrics.safetyGuardrails.overloadBlocked).toBe(true);
      expect(metrics.safetyGuardrails.painExercises[0].exerciseId).toBe(1);
    });
  });
});
