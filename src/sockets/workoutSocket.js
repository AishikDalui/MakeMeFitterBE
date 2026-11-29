const { Server } = require('socket.io');
const { verifyAccessToken } = require('../utils/jwt.utils');
const { calculateEpley1RM, calculateVolumeLoad } = require('../services/deterministicEngine');
const db = require('../config/database');
const config = require('../config');

let ioInstance = null;

function initWorkoutSocket(server) {
  // H2 FIX: Restrict WebSocket CORS to configured origins (no more wildcard)
  const io = new Server(server, {
    cors: {
      origin: config.nodeEnv === 'production'
        ? config.corsOrigins
        : '*',
      methods: ['GET', 'POST'],
      credentials: true,
    },
    // Additional security: limit payload size
    maxHttpBufferSize: 1e6, // 1MB max per message
  });

  // JWT Authentication Middleware for Socket.io
  io.use((socket, next) => {
    try {
      const auth = socket.handshake.auth || {};
      const headers = socket.handshake.headers || {};
      let token = auth.token || headers.authorization;

      if (token && token.startsWith('Bearer ')) {
        token = token.slice(7);
      }

      if (!token) {
        return next(new Error('Authentication error: Token required'));
      }

      const decoded = verifyAccessToken(token);
      socket.user = decoded;
      next();
    } catch (err) {
      return next(new Error('Authentication error: Invalid or expired token'));
    }
  });

  io.on('connection', (socket) => {
    const userId = socket.user.sub;
    socket.join(`user:${userId}`);

    // H4 FIX: Join workout room WITH ownership verification
    socket.on('workout:join', async (data) => {
      const sessionId = data?.sessionId;
      if (!sessionId) {
        return socket.emit('error', { message: 'sessionId is required' });
      }

      try {
        // Verify the workout session belongs to the authenticated user
        const result = await db.query(
          'SELECT id FROM workout_sessions WHERE id = $1 AND user_id = $2',
          [sessionId, userId]
        );

        if (result.rows.length === 0) {
          return socket.emit('error', {
            message: 'Workout session not found or access denied.',
            code: 'UNAUTHORIZED_SESSION',
          });
        }

        socket.join(`workout:${sessionId}`);
        socket.emit('workout:joined', {
          sessionId,
          userId,
          timestamp: new Date().toISOString(),
        });
      } catch (err) {
        socket.emit('error', { message: 'Failed to join workout room.' });
      }
    });

    // Leave workout room
    socket.on('workout:leave', (data) => {
      const sessionId = data?.sessionId;
      if (sessionId) {
        socket.leave(`workout:${sessionId}`);
        socket.emit('workout:left', { sessionId });
      }
    });

    // Live Set Logged — validate data before broadcasting
    socket.on('set:logged', (data) => {
      const { sessionId, exerciseId, exerciseName, weightKg, reps, rpe, rir, isWarmup, painReported } = data;

      // Basic input validation on WebSocket data
      const weight = parseFloat(weightKg) || 0;
      const repsCount = parseInt(reps, 10) || 0;

      if (weight < 0 || weight > 2000 || repsCount < 0 || repsCount > 500) {
        return socket.emit('error', { message: 'Invalid set data: weight or reps out of range.' });
      }

      if (!sessionId) {
        return socket.emit('error', { message: 'sessionId is required for set logging.' });
      }

      const estimated1RM = calculateEpley1RM(weight, repsCount);
      const volumeLoad = calculateVolumeLoad(weight, repsCount);

      const payload = {
        sessionId,
        exerciseId,
        exerciseName: typeof exerciseName === 'string' ? exerciseName.slice(0, 200) : '',
        weightKg: weight,
        reps: repsCount,
        rpe: rpe || null,
        rir: rir !== undefined ? rir : null,
        isWarmup: Boolean(isWarmup),
        painReported: Boolean(painReported),
        estimated1RM,
        volumeLoad,
        userId, // Tag with authenticated user
        timestamp: new Date().toISOString(),
      };

      // Broadcast to all active clients in this workout room
      io.to(`workout:${sessionId}`).emit('set:broadcast', payload);

      // Trigger safety alert if pain is reported mid-session
      if (painReported) {
        io.to(`workout:${sessionId}`).emit('safety:alert', {
          sessionId,
          exerciseId,
          exerciseName: payload.exerciseName,
          alertType: 'PAIN_REPORTED',
          message: `Discomfort reported on ${payload.exerciseName || 'movement'}. Progressive overload is automatically suppressed. Consider joint-friendly alternatives or reducing load.`,
        });
      }
    });

    // Synchronized Rest Timer: Start
    socket.on('rest_timer:start', (data) => {
      const { sessionId, durationSeconds = 90, exerciseId } = data;
      if (!sessionId) return;
      const duration = Math.min(Math.max(parseInt(durationSeconds, 10) || 90, 10), 600); // 10s–10min
      io.to(`workout:${sessionId}`).emit('rest_timer:started', {
        sessionId,
        exerciseId,
        durationSeconds: duration,
        startedAt: Date.now(),
        endsAt: Date.now() + duration * 1000,
      });
    });

    // Synchronized Rest Timer: Cancel
    socket.on('rest_timer:cancel', (data) => {
      const { sessionId } = data;
      if (!sessionId) return;
      io.to(`workout:${sessionId}`).emit('rest_timer:cancelled', {
        sessionId,
        cancelledAt: Date.now(),
      });
    });

    // Session Completion Broadcast
    socket.on('workout:complete', (data) => {
      const { sessionId, totalSets, totalVolumeKg } = data;
      if (!sessionId) return;
      io.to(`workout:${sessionId}`).emit('workout:completed', {
        sessionId,
        totalSets,
        totalVolumeKg,
        completedAt: new Date().toISOString(),
      });
    });
  });

  ioInstance = io;
  return io;
}

function getIO() {
  return ioInstance;
}

module.exports = {
  initWorkoutSocket,
  getIO,
};
