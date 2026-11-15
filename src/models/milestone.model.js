const db = require('../config/database');
const { UserModel } = require('./user.model');

class MilestoneModel {
  /**
   * Calculate consistency streaks for a user
   */
  static async getConsistencyStreak(userId) {
    // 1. Get all workout session dates
    const query = `
      SELECT DISTINCT DATE_TRUNC('day', started_at) as session_date
      FROM workout_sessions
      WHERE user_id = $1
      ORDER BY session_date DESC
    `;
    const res = await db.query(query, [userId]);
    const dates = res.rows.map((r) => new Date(r.session_date));

    const totalWorkouts = dates.length;
    if (totalWorkouts === 0) {
      return {
        currentStreakDays: 0,
        longestStreakDays: 0,
        currentStreakWeeks: 0,
        longestStreakWeeks: 0,
        totalWorkoutsLogged: 0,
        weeklyConsistencyScore: 0,
      };
    }

    // 2. Day-level streaks
    let currentStreakDays = 0;
    let longestStreakDays = 0;
    let tempStreakDays = 0;

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    // Calculate active days streak
    let prevDate = null;
    for (let i = 0; i < dates.length; i++) {
      const d = new Date(dates[i]);
      d.setHours(0, 0, 0, 0);

      if (i === 0) {
        const diffDays = Math.round((today - d) / (1000 * 60 * 60 * 24));
        if (diffDays <= 2) { // Allow up to 2 rest days between sessions to keep active streak
          currentStreakDays = 1;
          tempStreakDays = 1;
        } else {
          currentStreakDays = 0;
          tempStreakDays = 1;
        }
      } else {
        const diffDays = Math.round((prevDate - d) / (1000 * 60 * 60 * 24));
        if (diffDays <= 3) {
          tempStreakDays++;
          if (currentStreakDays > 0) currentStreakDays++;
        } else {
          if (tempStreakDays > longestStreakDays) longestStreakDays = tempStreakDays;
          tempStreakDays = 1;
        }
      }
      prevDate = d;
    }
    if (tempStreakDays > longestStreakDays) longestStreakDays = tempStreakDays;
    if (currentStreakDays > longestStreakDays) longestStreakDays = currentStreakDays;

    // 3. Weekly streak (at least 2 workouts in a calendar week)
    const weekQuery = `
      SELECT 
        DATE_TRUNC('week', started_at) as week_start,
        COUNT(id) as sessions_count
      FROM workout_sessions
      WHERE user_id = $1
      GROUP BY DATE_TRUNC('week', started_at)
      ORDER BY week_start DESC
    `;
    const weekRes = await db.query(weekQuery, [userId]);
    const activeWeeks = weekRes.rows;

    let currentStreakWeeks = 0;
    let longestStreakWeeks = 0;
    let tempStreakWeeks = 0;

    for (let i = 0; i < activeWeeks.length; i++) {
      const count = parseInt(activeWeeks[i].sessions_count, 10);
      if (count >= 1) {
        tempStreakWeeks++;
        if (i === 0) currentStreakWeeks = 1;
        else if (currentStreakWeeks > 0) currentStreakWeeks++;
      } else {
        if (tempStreakWeeks > longestStreakWeeks) longestStreakWeeks = tempStreakWeeks;
        tempStreakWeeks = 0;
      }
    }
    if (tempStreakWeeks > longestStreakWeeks) longestStreakWeeks = tempStreakWeeks;
    if (currentStreakWeeks > longestStreakWeeks) longestStreakWeeks = currentStreakWeeks;

    const consistencyScore = activeWeeks.length > 0
      ? Math.round((activeWeeks.filter((w) => parseInt(w.sessions_count, 10) >= 1).length / activeWeeks.length) * 100)
      : 100;

    return {
      currentStreakDays,
      longestStreakDays: Math.max(longestStreakDays, currentStreakDays),
      currentStreakWeeks,
      longestStreakWeeks: Math.max(longestStreakWeeks, currentStreakWeeks),
      totalWorkoutsLogged: totalWorkouts,
      weeklyConsistencyScore: consistencyScore,
    };
  }

  /**
   * Fetch all-time Personal Records across compound movements
   */
  static async getPersonalRecords(userId, limit = 5) {
    const query = `
      WITH RankedSets AS (
        SELECT 
          e.id as exercise_id,
          e.name as exercise_name,
          e.primary_muscle_group,
          es.weight_kg,
          es.reps,
          (es.weight_kg * (1 + es.reps / 30.0)) as estimated_1rm,
          ws.started_at as achieved_at,
          ROW_NUMBER() OVER(
            PARTITION BY e.id 
            ORDER BY (es.weight_kg * (1 + es.reps / 30.0)) DESC, es.weight_kg DESC, ws.started_at DESC
          ) as rank
        FROM exercise_sets es
        JOIN workout_sessions ws ON es.session_id = ws.id
        JOIN exercises e ON es.exercise_id = e.id
        WHERE ws.user_id = $1 
          AND es.is_warmup = false
          AND es.weight_kg > 0
      )
      SELECT 
        exercise_id as "exerciseId",
        exercise_name as "exerciseName",
        primary_muscle_group as "muscleGroup",
        weight_kg as "weightKg",
        reps,
        ROUND(estimated_1rm::numeric, 1) as "estimated1RM",
        achieved_at as "achievedAt"
      FROM RankedSets
      WHERE rank = 1
      ORDER BY estimated_1rm DESC
      LIMIT $2
    `;
    const res = await db.query(query, [userId, limit]);
    return res.rows;
  }

  /**
   * Fetch single PR milestone for export card
   */
  static async getExercisePRMilestone(userId, exerciseId) {
    const user = await UserModel.findById(userId);
    if (!user) throw new Error('User not found');
    const unit = user.unitPref || 'kg';

    const exerciseRes = await db.query('SELECT id, name, primary_muscle_group FROM exercises WHERE id = $1', [exerciseId]);
    if (!exerciseRes.rows[0]) return null;
    const exercise = exerciseRes.rows[0];

    // Find all top sets for this exercise sorted by 1RM
    const topSetsQuery = `
      SELECT 
        es.weight_kg as "weightKg",
        es.reps,
        ROUND((es.weight_kg * (1 + es.reps / 30.0))::numeric, 1) as "estimated1RM",
        ws.started_at as "achievedAt"
      FROM exercise_sets es
      JOIN workout_sessions ws ON es.session_id = ws.id
      WHERE ws.user_id = $1 
        AND es.exercise_id = $2
        AND es.is_warmup = false
        AND es.weight_kg > 0
      ORDER BY (es.weight_kg * (1 + es.reps / 30.0)) DESC, ws.started_at DESC
      LIMIT 2
    `;
    const setsRes = await db.query(topSetsQuery, [userId, exerciseId]);
    if (setsRes.rows.length === 0) return null;

    const currentPR = setsRes.rows[0];
    const previousPR = setsRes.rows[1] || null;

    let improvementPercent = null;
    if (previousPR && previousPR.estimated1RM > 0) {
      improvementPercent = Math.round(
        ((currentPR.estimated1RM - previousPR.estimated1RM) / previousPR.estimated1RM) * 1000
      ) / 10;
    }

    return {
      exercise: {
        id: exercise.id,
        name: exercise.name,
        muscleGroup: exercise.primary_muscle_group,
      },
      personalRecord: {
        weight: parseFloat(currentPR.weightKg),
        reps: currentPR.reps,
        estimated1RM: parseFloat(currentPR.estimated1RM),
        unit,
        achievedAt: currentPR.achievedAt,
        badgeText: `${parseFloat(currentPR.weightKg)} ${unit} × ${currentPR.reps} reps (Est 1RM: ${parseFloat(currentPR.estimated1RM)} ${unit})`,
      },
      previousRecord: previousPR ? {
        weight: parseFloat(previousPR.weightKg),
        reps: previousPR.reps,
        estimated1RM: parseFloat(previousPR.estimated1RM),
      } : null,
      improvementPercent,
      shareableCard: {
        headline: `NEW PERSONAL RECORD! 🚀`,
        subheadline: `${exercise.name}: +${improvementPercent ? improvementPercent + '%' : 'First Benchmark'}`,
        athleteName: `${user.first_name || user.firstName || 'Athlete'} ${user.last_name || user.lastName || ''}`.trim(),
        aspectRatio: '9:16_story',
        accentColor: '#10B981',
      },
    };
  }

  /**
   * Generate comprehensive milestone package
   */
  static async getMilestonesOverview(userId) {
    const user = await UserModel.findById(userId);
    const unit = user?.unitPref || 'kg';

    // 1. Consistency streaks
    const streak = await this.getConsistencyStreak(userId);

    // 2. Personal records
    const prs = await this.getPersonalRecords(userId, 5);

    // 3. 30-Day transformation volume
    const volQuery = `
      SELECT 
        COALESCE(SUM(CASE WHEN started_at >= NOW() - INTERVAL '30 days' THEN (deterministic_metrics->>'totalVolumeKg')::numeric ELSE 0 END), 0) as current_30d_vol,
        COALESCE(SUM(CASE WHEN started_at >= NOW() - INTERVAL '60 days' AND started_at < NOW() - INTERVAL '30 days' THEN (deterministic_metrics->>'totalVolumeKg')::numeric ELSE 0 END), 0) as prev_30d_vol,
        COUNT(CASE WHEN started_at >= NOW() - INTERVAL '30 days' THEN 1 END) as workouts_30d
      FROM workout_sessions
      WHERE user_id = $1
    `;
    const volRes = await db.query(volQuery, [userId]);
    const current30d = Math.round(parseFloat(volRes.rows[0].current_30d_vol));
    const prev30d = Math.round(parseFloat(volRes.rows[0].prev_30d_vol));
    const workouts30d = parseInt(volRes.rows[0].workouts_30d, 10);

    const volumeDeltaPercent = prev30d > 0
      ? Math.round(((current30d - prev30d) / prev30d) * 1000) / 10
      : 0;

    // 4. Milestone Badges earned
    const badges = [];
    if (streak.totalWorkoutsLogged >= 1) {
      badges.push({ id: 'FIRST_SESSION', name: 'First Session Logged', icon: '🎯', description: 'Started the fitness journey' });
    }
    if (streak.totalWorkoutsLogged >= 10) {
      badges.push({ id: 'CLUB_10', name: '10 Workouts Club', icon: '🔥', description: 'Logged 10 complete workout sessions' });
    }
    if (streak.currentStreakWeeks >= 4) {
      badges.push({ id: 'CONSISTENCY_4WEEKS', name: '4-Week Iron Streak', icon: '⚡', description: '4 consecutive weeks of consistent training' });
    }
    if (current30d >= 50000) {
      badges.push({ id: '50_TON_TITAN', name: '50-Ton Lifter', icon: '🦾', description: 'Moved over 50,000 kg in the last 30 days' });
    }
    if (prs.some((p) => p.estimated1RM >= 100)) {
      badges.push({ id: 'CENTURY_CLUB', name: 'Century Club (100kg+ 1RM)', icon: '🏆', description: 'Surpassed 100kg estimated 1RM on a major lift' });
    }

    return {
      athlete: {
        name: `${user?.first_name || user?.firstName || 'Athlete'} ${user?.last_name || user?.lastName || ''}`.trim(),
        experienceLevel: user?.experience_level || user?.experienceLevel || 'Intermediate',
        unit,
      },
      consistencyStreak: streak,
      thirtyDayTransformation: {
        current30dVolume: current30d,
        prev30dVolume: prev30d,
        volumeDeltaPercent,
        workoutsLogged30d: workouts30d,
        unit,
      },
      topPersonalRecords: prs,
      milestoneBadges: badges,
    };
  }
}

module.exports = { MilestoneModel };
