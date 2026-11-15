/**
 * Overload Engine — MakeMeFitter Progressive Overload & Plateau Detection Pipeline
 *
 * Implements deterministic algorithmic rules:
 * - Rule A (Increase): Target reps hit across all working sets at RPE <= 8 -> Recommend +2.5 kg
 * - Rule B (Maintain / Plateau): Weight static or reps declining over 2 sessions with RPE >= 8.5 -> Flag plateau & maintain load
 * - Rule C (Safety Block): pain_reported == true -> Suppress overload & recommend regression or substitution
 */

class OverloadEngine {
  /**
   * Evaluate progressive overload recommendations based on past session data
   *
   * @param {Object} params
   * @param {number} params.exerciseId
   * @param {string} params.exerciseName
   * @param {Array<Object>} params.recentSessions - Array of sessions ordered newest to oldest, containing sets
   * @param {number} [params.targetReps=8] - Target rep goal (e.g. 8)
   * @param {string} [params.unitPref='kg'] - User unit preference ('kg' or 'lbs')
   * @returns {Object} Overload recommendation result
   */
  static evaluateOverload({
    exerciseId,
    exerciseName = 'Exercise',
    recentSessions = [],
    targetReps = 8,
    unitPref = 'kg',
  }) {
    const increment = unitPref === 'lbs' ? 5 : 2.5;

    // 0. No history available
    if (!recentSessions || recentSessions.length === 0) {
      return {
        exerciseId,
        exerciseName,
        status: 'INITIAL',
        action: 'ESTABLISH_BASELINE',
        targetWeight: null,
        targetReps,
        weightIncrement: 0,
        unit: unitPref,
        badgeText: `Coach Target: Choose a comfortable working weight for ${targetReps} reps to establish baseline`,
        reason: 'No previous workout history found for this exercise. Establish a baseline load.',
        plateauDetected: false,
        safetyBlockActive: false,
        metrics: null,
      };
    }

    const latestSession = recentSessions[0];
    const latestWorkingSets = (latestSession.sets || []).filter((s) => !s.isWarmup && !s.is_warmup);

    if (latestWorkingSets.length === 0) {
      return {
        exerciseId,
        exerciseName,
        status: 'INITIAL',
        action: 'ESTABLISH_BASELINE',
        targetWeight: null,
        targetReps,
        weightIncrement: 0,
        unit: unitPref,
        badgeText: `Coach Target: Log working sets to activate coach recommendations`,
        reason: 'Only warmup sets logged in latest session.',
        plateauDetected: false,
        safetyBlockActive: false,
        metrics: null,
      };
    }

    // Extract latest session stats
    const latestMaxWeight = Math.max(...latestWorkingSets.map((s) => parseFloat(s.weightKg !== undefined ? s.weightKg : s.weight_kg) || 0));
    const latestAvgWeight = latestWorkingSets.reduce((sum, s) => sum + (parseFloat(s.weightKg !== undefined ? s.weightKg : s.weight_kg) || 0), 0) / latestWorkingSets.length;
    const latestAvgReps = latestWorkingSets.reduce((sum, s) => sum + (parseInt(s.reps, 10) || 0), 0) / latestWorkingSets.length;
    const latestMinReps = Math.min(...latestWorkingSets.map((s) => parseInt(s.reps, 10) || 0));
    const latestMaxRpe = Math.max(...latestWorkingSets.map((s) => (s.rpe !== null && s.rpe !== undefined ? parseFloat(s.rpe) : 0)));
    const latestAvgRpe = latestWorkingSets.reduce((sum, s) => sum + (parseFloat(s.rpe) || 7), 0) / latestWorkingSets.length;
    const latestPainReported = latestWorkingSets.some((s) => Boolean(s.painReported !== undefined ? s.painReported : s.pain_reported));

    // ========================================================
    // RULE C: Safety Block (Pain Reported)
    // ========================================================
    if (latestPainReported) {
      return {
        exerciseId,
        exerciseName,
        status: 'SAFETY_BLOCK',
        action: 'SUPPRESS_OVERLOAD',
        targetWeight: latestMaxWeight,
        targetReps,
        weightIncrement: 0,
        unit: unitPref,
        badgeText: `Coach Target: ${latestMaxWeight}${unitPref} x ${targetReps} reps (Safety Block - Pain reported last session, do not increase)`,
        reason: `Discomfort or pain was reported during the last session. Progressive overload suppressed. Maintain load or reduce by 10-20% if discomfort continues.`,
        plateauDetected: false,
        safetyBlockActive: true,
        metrics: {
          lastMaxWeight: latestMaxWeight,
          lastMinReps: latestMinReps,
          lastMaxRpe: latestMaxRpe,
        },
      };
    }

    // ========================================================
    // RULE B: Maintain / Plateau Detection (Over 2 Sessions)
    // ========================================================
    if (recentSessions.length >= 2) {
      const prevSession = recentSessions[1];
      const prevWorkingSets = (prevSession.sets || []).filter((s) => !s.isWarmup && !s.is_warmup);

      if (prevWorkingSets.length > 0) {
        const prevMaxWeight = Math.max(...prevWorkingSets.map((s) => parseFloat(s.weightKg !== undefined ? s.weightKg : s.weight_kg) || 0));
        const prevAvgReps = prevWorkingSets.reduce((sum, s) => sum + (parseInt(s.reps, 10) || 0), 0) / prevWorkingSets.length;
        const prevAvgRpe = prevWorkingSets.reduce((sum, s) => sum + (parseFloat(s.rpe) || 7), 0) / prevWorkingSets.length;

        // Condition for Rule B: Weight static or declining AND reps static or declining AND RPE >= 8.5
        const isWeightStaticOrLower = latestMaxWeight <= prevMaxWeight;
        const isRepsStaticOrDeclining = latestAvgReps <= prevAvgReps;
        const isHighExertion = latestAvgRpe >= 8.5 || latestMaxRpe >= 9.0;

        if (isWeightStaticOrLower && isRepsStaticOrDeclining && isHighExertion) {
          return {
            exerciseId,
            exerciseName,
            status: 'PLATEAU_DETECTED',
            action: 'MAINTAIN_LOAD',
            targetWeight: latestMaxWeight,
            targetReps,
            weightIncrement: 0,
            unit: unitPref,
            badgeText: `Coach Target: ${latestMaxWeight}${unitPref} x ${targetReps} reps (Maintain Load - Plateau detected over 2 sessions)`,
            reason: `Weight remained at ${latestMaxWeight}${unitPref} and reps stalled/declined under high exertion (RPE >= 8.5) over the last 2 sessions. Maintain load to consolidate technique.`,
            plateauDetected: true,
            safetyBlockActive: false,
            metrics: {
              lastMaxWeight: latestMaxWeight,
              prevMaxWeight,
              lastAvgReps: Math.round(latestAvgReps * 10) / 10,
              prevAvgReps: Math.round(prevAvgReps * 10) / 10,
              lastAvgRpe: Math.round(latestAvgRpe * 10) / 10,
            },
          };
        }
      }
    }

    // ========================================================
    // RULE A: Increase (Target Reps Hit Across All Sets at RPE <= 8)
    // ========================================================
    const allSetsHitTargetReps = latestMinReps >= targetReps;
    const rpeUnderThreshold = latestMaxRpe > 0 ? latestMaxRpe <= 8.0 : latestAvgRpe <= 8.0;

    if (allSetsHitTargetReps && rpeUnderThreshold) {
      const newTargetWeight = Math.round((latestMaxWeight + increment) * 10) / 10;
      return {
        exerciseId,
        exerciseName,
        status: 'INCREASE',
        action: 'PROGRESSIVE_OVERLOAD',
        targetWeight: newTargetWeight,
        targetReps,
        weightIncrement: increment,
        unit: unitPref,
        badgeText: `Coach Target: ${newTargetWeight}${unitPref} x ${targetReps} reps (+${increment}${unitPref} - Target reps achieved at RPE <= 8)`,
        reason: `Target reps (${targetReps}) hit on all working sets at RPE <= 8 last session. Ready for progressive overload (+${increment}${unitPref}).`,
        plateauDetected: false,
        safetyBlockActive: false,
        metrics: {
          lastMaxWeight: latestMaxWeight,
          newTargetWeight,
          lastMinReps: latestMinReps,
          lastMaxRpe: latestMaxRpe,
        },
      };
    }

    // ========================================================
    // DEFAULT: Maintain / Build Volume
    // ========================================================
    return {
      exerciseId,
      exerciseName,
      status: 'MAINTAIN',
      action: 'BUILD_VOLUME',
      targetWeight: latestMaxWeight,
      targetReps,
      weightIncrement: 0,
      unit: unitPref,
      badgeText: `Coach Target: ${latestMaxWeight}${unitPref} x ${targetReps} reps (Maintain load - Build volume until RPE <= 8)`,
      reason: `Working weight is challenging (${latestMaxRpe > 0 ? `RPE ${latestMaxRpe}` : 'moderate effort'}). Continue with ${latestMaxWeight}${unitPref} until all sets hit target reps with RPE <= 8.`,
      plateauDetected: false,
      safetyBlockActive: false,
      metrics: {
        lastMaxWeight: latestMaxWeight,
        lastMinReps: latestMinReps,
        lastAvgRpe: Math.round(latestAvgRpe * 10) / 10,
      },
    };
  }
}

module.exports = OverloadEngine;
