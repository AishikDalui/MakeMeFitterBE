/**
 * Deterministic Engine — MakeMeFitter Core Mathematical Pipeline
 *
 * Core Principle: Deterministic First, AI Second.
 * LLMs must NEVER calculate math or training progression directly.
 * All volume load, Epley 1RM, tonnage per muscle group, fatigue thresholds,
 * and safety guardrails are computed strictly deterministically here.
 */

class DeterministicEngine {
  /**
   * Calculate Estimated 1RM using the Epley Formula:
   * 1RM = Weight * (1 + Reps / 30)
   *
   * @param {number} weight - Weight lifted in kg
   * @param {number} reps - Number of repetitions completed
   * @returns {number} Estimated 1RM rounded to 2 decimal places
   */
  static calculateEpley1RM(weight, reps) {
    const w = parseFloat(weight);
    const r = parseInt(reps, 10);

    if (isNaN(w) || isNaN(r) || w <= 0 || r <= 0) {
      return 0;
    }
    if (r === 1) {
      return Math.round(w * 100) / 100;
    }
    // Epley formula: w * (1 + r / 30)
    const epley = w * (1 + r / 30);
    return Math.round(epley * 100) / 100;
  }

  /**
   * Calculate Volume Load (Tonnage) for a single set: Weight * Reps
   *
   * @param {number} weight - Weight lifted in kg
   * @param {number} reps - Repetitions
   * @returns {number}
   */
  static calculateVolumeLoad(weight, reps) {
    const w = parseFloat(weight) || 0;
    const r = parseInt(reps, 10) || 0;
    if (w <= 0 || r <= 0) return 0;
    return Math.round(w * r * 100) / 100;
  }

  /**
   * Analyze fatigue thresholds, RPE drift, and safety guardrails across sets of an exercise
   *
   * @param {Array<Object>} sets - Ordered sets for a specific exercise
   * @returns {Object} { rpeDrift, decliningRepsUnderHighFatigue, safetyWarning }
   */
  static analyzeExerciseFatigue(sets) {
    const workingSets = sets.filter((s) => !s.is_warmup && !s.isWarmup);
    if (workingSets.length < 2) {
      return {
        rpeDrift: 0,
        decliningRepsUnderHighFatigue: false,
        safetyWarning: null,
      };
    }

    const firstRPE = parseFloat(workingSets[0].rpe) || null;
    const lastRPE = parseFloat(workingSets[workingSets.length - 1].rpe) || null;
    const rpeDrift = firstRPE !== null && lastRPE !== null ? Math.round((lastRPE - firstRPE) * 10) / 10 : 0;

    // Check for Rule: Declining reps with RPE >= 9.5
    let decliningRepsUnderHighFatigue = false;
    for (let i = 1; i < workingSets.length; i++) {
      const prev = workingSets[i - 1];
      const curr = workingSets[i];
      const prevReps = parseInt(prev.reps, 10) || 0;
      const currReps = parseInt(curr.reps, 10) || 0;
      const currRpe = parseFloat(curr.rpe) || 0;

      if (currRpe >= 9.5 && currReps < prevReps) {
        decliningRepsUnderHighFatigue = true;
        break;
      }
    }

    let safetyWarning = null;
    if (decliningRepsUnderHighFatigue) {
      safetyWarning = 'High fatigue detected: Reps declined under RPE >= 9.5. Overload should be capped.';
    }

    return {
      rpeDrift,
      decliningRepsUnderHighFatigue,
      safetyWarning,
    };
  }

  /**
   * Compute comprehensive deterministic metrics for a workout session
   *
   * @param {Array<Object>} sets - All sets logged in the session with exercise metadata
   * @param {Object} options - Optional parameters like previousWeekVolume
   * @returns {Object} Structured deterministic metrics JSON
   */
  static computeSessionMetrics(sets = [], options = {}) {
    let totalVolumeKg = 0;
    let workingVolumeKg = 0;
    let totalReps = 0;
    let workingSetsCount = 0;
    let painReportedCount = 0;
    const painExercises = [];
    const exerciseMap = {};
    const muscleGroupTonnage = {};
    const muscleGroupSets = {};

    let totalRpeSum = 0;
    let rpeCount = 0;

    for (const set of sets) {
      const weight = parseFloat(set.weight_kg !== undefined ? set.weight_kg : set.weightKg) || 0;
      const reps = parseInt(set.reps, 10) || 0;
      const isWarmup = Boolean(set.is_warmup !== undefined ? set.is_warmup : set.isWarmup);
      const isFailure = Boolean(set.is_failure !== undefined ? set.is_failure : set.isFailure);
      const painReported = Boolean(set.pain_reported !== undefined ? set.pain_reported : set.painReported);
      const rpe = set.rpe !== null && set.rpe !== undefined ? parseFloat(set.rpe) : null;
      const rir = set.rir !== null && set.rir !== undefined ? parseInt(set.rir, 10) : null;

      const exerciseId = set.exercise_id || set.exerciseId;
      const exerciseName = set.exercise_name || set.exerciseName || `Exercise #${exerciseId}`;
      const muscleGroup = set.primary_muscle_group || set.primaryMuscleGroup || 'other';

      const volume = this.calculateVolumeLoad(weight, reps);
      const e1rm = this.calculateEpley1RM(weight, reps);

      totalVolumeKg += volume;
      totalReps += reps;

      if (!isWarmup) {
        workingVolumeKg += volume;
        workingSetsCount += 1;
        if (rpe !== null) {
          totalRpeSum += rpe;
          rpeCount += 1;
        }

        // Muscle group aggregates
        muscleGroupTonnage[muscleGroup] = (muscleGroupTonnage[muscleGroup] || 0) + volume;
        muscleGroupSets[muscleGroup] = (muscleGroupSets[muscleGroup] || 0) + 1;
      }

      if (painReported) {
        painReportedCount += 1;
        if (!painExercises.some((e) => e.exerciseId === exerciseId)) {
          painExercises.push({ exerciseId, exerciseName });
        }
      }

      // Group per exercise
      if (!exerciseMap[exerciseId]) {
        exerciseMap[exerciseId] = {
          exerciseId,
          exerciseName,
          primaryMuscleGroup: muscleGroup,
          totalVolumeKg: 0,
          workingSetsCount: 0,
          maxEstimated1RM: 0,
          maxWeightKg: 0,
          painReported: false,
          sets: [],
        };
      }

      const ex = exerciseMap[exerciseId];
      ex.totalVolumeKg += volume;
      if (!isWarmup) {
        ex.workingSetsCount += 1;
      }
      if (e1rm > ex.maxEstimated1RM) {
        ex.maxEstimated1RM = e1rm;
      }
      if (weight > ex.maxWeightKg) {
        ex.maxWeightKg = weight;
      }
      if (painReported) {
        ex.painReported = true;
      }

      ex.sets.push({
        setOrder: set.set_order || set.setOrder,
        weightKg: weight,
        reps,
        rpe,
        rir,
        isWarmup,
        isFailure,
        painReported,
        volumeLoadKg: volume,
        estimated1RM: e1rm,
      });
    }

    // Process per-exercise fatigue & RPE drift
    const exerciseSummaries = Object.values(exerciseMap).map((ex) => {
      const fatigueAnalysis = this.analyzeExerciseFatigue(ex.sets);
      return {
        ...ex,
        totalVolumeKg: Math.round(ex.totalVolumeKg * 100) / 100,
        maxEstimated1RM: Math.round(ex.maxEstimated1RM * 100) / 100,
        rpeDrift: fatigueAnalysis.rpeDrift,
        safetyWarning: fatigueAnalysis.safetyWarning,
        decliningRepsUnderHighFatigue: fatigueAnalysis.decliningRepsUnderHighFatigue,
      };
    });

    const averageRPE = rpeCount > 0 ? Math.round((totalRpeSum / rpeCount) * 10) / 10 : null;

    // Safety checks
    const hasHighFatigue = exerciseSummaries.some((e) => e.decliningRepsUnderHighFatigue);
    const safetyGuardrails = {
      painFlag: painReportedCount > 0,
      painExercises,
      highFatigueFlag: hasHighFatigue,
      overloadBlocked: painReportedCount > 0 || hasHighFatigue,
      reasons: [],
    };

    if (painReportedCount > 0) {
      safetyGuardrails.reasons.push(
        `Pain reported in ${painExercises.map((e) => e.exerciseName).join(', ')}. Overload progression blocked.`
      );
    }
    if (hasHighFatigue) {
      safetyGuardrails.reasons.push('High fatigue / rep decline detected under maximal RPE. Maintain load.');
    }

    // Week-over-week deltas
    let weekOverWeek = null;
    if (options.previousWeekVolume !== undefined && options.previousWeekVolume !== null) {
      const prev = parseFloat(options.previousWeekVolume) || 0;
      const deltaKg = Math.round((totalVolumeKg - prev) * 100) / 100;
      const deltaPercent = prev > 0 ? Math.round(((totalVolumeKg - prev) / prev) * 1000) / 10 : 0;
      weekOverWeek = {
        previousWeekVolumeKg: prev,
        currentWeekVolumeKg: Math.round(totalVolumeKg * 100) / 100,
        deltaKg,
        deltaPercent,
      };
    }

    // Round muscle group tonnages
    for (const mg of Object.keys(muscleGroupTonnage)) {
      muscleGroupTonnage[mg] = Math.round(muscleGroupTonnage[mg] * 100) / 100;
    }

    return {
      totalVolumeKg: Math.round(totalVolumeKg * 100) / 100,
      workingVolumeKg: Math.round(workingVolumeKg * 100) / 100,
      totalSetsCount: sets.length,
      workingSetsCount,
      totalReps,
      averageRPE,
      muscleGroupTonnage,
      muscleGroupSets,
      safetyGuardrails,
      weekOverWeek,
      exerciseSummaries,
    };
  }
}

module.exports = DeterministicEngine;
