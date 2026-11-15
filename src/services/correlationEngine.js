const db = require('../config/database');

class CorrelationEngine {
  /**
   * Cross-reference workout performance against preceding 48 hours of recovery logs
   */
  static async analyzeUserCorrelations(userId, lookbackDays = 60) {
    // 1. Fetch workout sessions with deterministic metrics in lookback window
    const workoutsQuery = `
      SELECT 
        id, name, started_at, completed_at, overall_mood, session_rpe, deterministic_metrics
      FROM workout_sessions
      WHERE user_id = $1 
        AND started_at >= NOW() - ($2 || ' days')::INTERVAL
      ORDER BY started_at ASC
    `;
    const workoutsRes = await db.query(workoutsQuery, [userId, lookbackDays]);
    const workouts = workoutsRes.rows;

    // 2. Fetch recovery logs in lookback window (plus 2 extra days to catch 48h prior)
    const recoveryQuery = `
      SELECT 
        id, log_date, sleep_hours, soreness_score, energy_level, body_weight_kg
      FROM recovery_logs
      WHERE user_id = $1 
        AND log_date >= (CURRENT_DATE - ($2 + 2 || ' days')::INTERVAL)
      ORDER BY log_date ASC
    `;
    const recoveryRes = await db.query(recoveryQuery, [userId, lookbackDays]);
    const recoveryLogs = recoveryRes.rows;

    // 3. Map workouts with preceding 48 hours recovery logs
    const pairs = [];
    for (const w of workouts) {
      const workoutDate = new Date(w.started_at);
      // Preceding 48 hours
      const windowStart = new Date(workoutDate.getTime() - 48 * 60 * 60 * 1000);

      const relevantLogs = recoveryLogs.filter((r) => {
        const rDate = new Date(r.log_date);
        return rDate >= windowStart && rDate <= workoutDate;
      });

      if (relevantLogs.length > 0) {
        // Compute average recovery metrics in the 48h window
        let totalSleep = 0;
        let sleepCount = 0;
        let totalSoreness = 0;
        let sorenessCount = 0;
        let totalEnergy = 0;
        let energyCount = 0;

        for (const log of relevantLogs) {
          if (log.sleep_hours !== null) {
            totalSleep += parseFloat(log.sleep_hours);
            sleepCount++;
          }
          if (log.soreness_score !== null) {
            totalSoreness += parseInt(log.soreness_score, 10);
            sorenessCount++;
          }
          if (log.energy_level !== null) {
            totalEnergy += parseInt(log.energy_level, 10);
            energyCount++;
          }
        }

        const avgSleep = sleepCount > 0 ? Math.round((totalSleep / sleepCount) * 10) / 10 : null;
        const avgSoreness = sorenessCount > 0 ? Math.round((totalSoreness / sorenessCount) * 10) / 10 : null;
        const avgEnergy = energyCount > 0 ? Math.round((totalEnergy / energyCount) * 10) / 10 : null;

        const dm = w.deterministic_metrics || {};
        const volume = parseFloat(dm.totalVolumeKg) || 0;
        const rpe = w.session_rpe !== null ? parseFloat(w.session_rpe) : (parseFloat(dm.averageRPE) || null);

        pairs.push({
          workoutId: w.id,
          workoutDate: w.started_at,
          volume,
          rpe,
          avgSleep,
          avgSoreness,
          avgEnergy,
          mood: w.overall_mood,
        });
      }
    }

    // 4. Compute Statistical & Heuristic Correlations
    const lowSleepPairs = pairs.filter((p) => p.avgSleep !== null && p.avgSleep < 6.5);
    const goodSleepPairs = pairs.filter((p) => p.avgSleep !== null && p.avgSleep >= 7.0);

    const calcAvgRpe = (arr) => {
      const valid = arr.filter((x) => x.rpe !== null);
      if (valid.length === 0) return null;
      return Math.round((valid.reduce((sum, x) => sum + x.rpe, 0) / valid.length) * 10) / 10;
    };

    const calcAvgVolume = (arr) => {
      const valid = arr.filter((x) => x.volume > 0);
      if (valid.length === 0) return 0;
      return Math.round(valid.reduce((sum, x) => sum + x.volume, 0) / valid.length);
    };

    const lowSleepAvgRpe = calcAvgRpe(lowSleepPairs);
    const goodSleepAvgRpe = calcAvgRpe(goodSleepPairs);

    const highSorenessPairs = pairs.filter((p) => p.avgSoreness !== null && p.avgSoreness >= 4);
    const lowSorenessPairs = pairs.filter((p) => p.avgSoreness !== null && p.avgSoreness <= 2);

    const highSorenessAvgVolume = calcAvgVolume(highSorenessPairs);
    const lowSorenessAvgVolume = calcAvgVolume(lowSorenessPairs);

    // Insights & Correlation Flags
    const insights = [];
    const correlationFlags = [];

    // Sleep Debt Flag
    if (lowSleepAvgRpe !== null && goodSleepAvgRpe !== null && lowSleepAvgRpe >= goodSleepAvgRpe + 0.8) {
      correlationFlags.push('SLEEP_DEBT_FATIGUE_SPIKE');
      insights.push({
        type: 'SLEEP_IMPACT',
        title: 'Sleep Debt Drives Perceived Exertion',
        observation: `Sessions following <6.5h sleep averaged RPE ${lowSleepAvgRpe}, compared to RPE ${goodSleepAvgRpe} after >=7h of sleep.`,
        hypothesis: 'Insufficient sleep limits neurological recovery and amplifies perceived effort at identical loads.',
        action: 'Prioritize a 7.5+ hour sleep target preceding heavy compound training days.',
      });
    }

    // Soreness Impact Flag
    if (highSorenessAvgVolume > 0 && lowSorenessAvgVolume > 0 && highSorenessAvgVolume < lowSorenessAvgVolume * 0.85) {
      correlationFlags.push('HIGH_SORENESS_VOLUME_SUPPRESSION');
      insights.push({
        type: 'SORENESS_IMPACT',
        title: 'Elevated Soreness Suppresses Total Tonnage',
        observation: `Average session volume was ${Math.round(((lowSorenessAvgVolume - highSorenessAvgVolume) / lowSorenessAvgVolume) * 100)}% lower when entering training with soreness score >= 4.`,
        hypothesis: 'Residual peripheral muscle damage impairs motor unit recruitment and reduces rep capacity before failure.',
        action: 'Schedule light mobility or an active rest day when multi-joint soreness exceeds level 3.',
      });
    }

    // Baseline Default Insight if insufficient data or clean status
    if (insights.length === 0) {
      insights.push({
        type: 'STEADY_READINESS',
        title: 'Balanced Recovery Profile',
        observation: `Analyzed ${pairs.length} sessions cross-referenced with recovery logs. No acute sleep-fatigue spikes detected.`,
        hypothesis: 'Current training volume is well matched to lifestyle recovery factors.',
        action: 'Continue tracking daily readiness to catch overreaching before plateaus form.',
      });
    }

    return {
      sampleSize: {
        workoutSessionsCount: workouts.length,
        recoveryLogsCount: recoveryLogs.length,
        matchedPairsCount: pairs.length,
        lookbackDays,
      },
      metrics: {
        sleepVsRpe: {
          lowSleepAvgRpe,
          goodSleepAvgRpe,
          rpeDelta: lowSleepAvgRpe && goodSleepAvgRpe ? Math.round((lowSleepAvgRpe - goodSleepAvgRpe) * 10) / 10 : 0,
        },
        sorenessVsVolume: {
          highSorenessAvgVolume,
          lowSorenessAvgVolume,
          volumeDeltaPercent: lowSorenessAvgVolume > 0
            ? Math.round(((highSorenessAvgVolume - lowSorenessAvgVolume) / lowSorenessAvgVolume) * 100)
            : 0,
        },
      },
      correlationFlags,
      insights,
    };
  }
}

module.exports = CorrelationEngine;
