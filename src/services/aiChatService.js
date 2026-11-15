const db = require('../config/database');
const { UserModel } = require('../models/user.model');
const { WorkoutModel } = require('../models/workout.model');
const { AnalyticsModel } = require('../models/analytics.model');
const AICoachService = require('./aiCoachService');

class AIChatService {
  /**
   * Retrieve structured fitness context for 30–90 days and synthesize RAG answer
   */
  static async askFitnessData(userId, query, timeframeDays = 30) {
    // 1. Fetch user profile
    const user = await UserModel.findById(userId);
    if (!user) {
      throw new Error('User not found');
    }

    // 2. Fetch past sessions in timeframe
    const sessionsQuery = `
      SELECT 
        ws.id, ws.name, ws.started_at, ws.completed_at, ws.session_rpe, ws.deterministic_metrics
      FROM workout_sessions ws
      WHERE ws.user_id = $1 
        AND ws.started_at >= NOW() - ($2 || ' days')::INTERVAL
      ORDER BY ws.started_at DESC
    `;
    const sessionsRes = await db.query(sessionsQuery, [userId, timeframeDays]);
    const workoutHistory = sessionsRes.rows;

    // 3. Fetch key strength progression curves (e.g. compound exercises)
    const strengthQuery = `
      SELECT 
        e.id as "exerciseId",
        e.name as "exerciseName",
        e.primary_muscle_group as "muscleGroup",
        MAX(es.weight_kg * (1 + es.reps / 30.0)) as "maxEstimated1RM",
        COUNT(DISTINCT ws.id) as "sessionsCount"
      FROM exercise_sets es
      JOIN workout_sessions ws ON es.session_id = ws.id
      JOIN exercises e ON es.exercise_id = e.id
      WHERE ws.user_id = $1 
        AND ws.started_at >= NOW() - ($2 || ' days')::INTERVAL
        AND es.is_warmup = false
      GROUP BY e.id, e.name, e.primary_muscle_group
      ORDER BY "sessionsCount" DESC
      LIMIT 10
    `;
    const strengthRes = await db.query(strengthQuery, [userId, timeframeDays]);
    const strengthTrends = strengthRes.rows.map((r) => ({
      exerciseId: r.exerciseId,
      exerciseName: r.exerciseName,
      muscleGroup: r.muscleGroup,
      currentEstimated1RM: Math.round(parseFloat(r.maxEstimated1RM) * 10) / 10,
      sessionsCount: parseInt(r.sessionsCount, 10),
    }));

    // 4. Fetch safety flags
    const safetyFlags = await WorkoutModel.getSafetyFlags(userId, timeframeDays);

    // 5. Synthesize answer using AI Coach Service
    const synthesis = AICoachService.synthesizeChatResponse({
      query,
      userProfile: user,
      workoutHistory,
      strengthTrends,
      safetyFlags,
    });

    return synthesis;
  }

  /**
   * Return pre-built prompt chips for frontend discovery
   */
  static getPromptChips() {
    return [
      {
        id: 'bench-stall',
        category: 'Plateau & Strength',
        title: 'Why has my bench stalled?',
        prompt: 'Why has my bench press stalled over recent sessions, and what should I change?',
      },
      {
        id: 'volume-balance',
        category: 'Volume & Balance',
        title: 'Which muscle group am I neglecting?',
        prompt: 'Which muscle group am I neglecting based on my logged volume over the last 30 days?',
      },
      {
        id: 'weekly-comparison',
        category: 'Progress & Trends',
        title: 'Volume vs Monthly Average',
        prompt: 'How does my weekly volume load compare to my monthly average?',
      },
      {
        id: 'squat-target',
        category: 'Target & Overload',
        title: 'Next Target for Squats',
        prompt: 'What should my target weight and rep range be for Squats next session?',
      },
      {
        id: 'pain-safety',
        category: 'Safety & Recovery',
        title: 'Pain & Fatigue Check',
        prompt: 'Are there any movements where I flagged joint pain or excessive fatigue recently?',
      },
    ];
  }
}

module.exports = AIChatService;
