const { Server } = require('socket.io');
const { verifyAccessToken } = require('../utils/jwt.utils');
const { calculateEpley1RM, calculateVolumeLoad } = require('../services/deterministicEngine');

let ioInstance = null;

function initWorkoutSocket(server) {
  const io = new Server(server, {
    cors: {
      origin: '*',
      methods: ['GET', 'POST'],
    },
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

    // Join workout room
    socket.on('workout:join', (data) => {
      const sessionId = data?.sessionId;
      if (sessionId) {
        socket.join(`workout:${sessionId}`);
        socket.emit('workout:joined', {
          sessionId,
          userId,
          timestamp: new Date().toISOString(),
        });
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

    // Live Set Logged
    socket.on('set:logged', (data) => {
      const { sessionId, exerciseId, exerciseName, weightKg, reps, rpe, rir, isWarmup, painReported } = data;
      const weight = parseFloat(weightKg) || 0;
      const repsCount = parseInt(reps, 10) || 0;

      const estimated1RM = calculateEpley1RM(weight, repsCount);
      const volumeLoad = calculateVolumeLoad(weight, repsCount);

      const payload = {
        sessionId,
        exerciseId,
        exerciseName,
        weightKg: weight,
        reps: repsCount,
        rpe: rpe || null,
        rir: rir !== undefined ? rir : null,
        isWarmup: Boolean(isWarmup),
        painReported: Boolean(painReported),
        estimated1RM,
        volumeLoad,
        timestamp: new Date().toISOString(),
      };

      // Broadcast to all active clients in this workout room
      io.to(`workout:${sessionId}`).emit('set:broadcast', payload);

      // Trigger safety alert if pain is reported mid-session (Rule C)
      if (painReported) {
        io.to(`workout:${sessionId}`).emit('safety:alert', {
          sessionId,
          exerciseId,
          exerciseName,
          alertType: 'PAIN_REPORTED',
          message: `Discomfort reported on ${exerciseName || 'movement'}. Progressive overload is automatically suppressed. Consider joint-friendly alternatives or reducing load.`,
        });
      }
    });

    // Synchronized Rest Timer: Start
    socket.on('rest_timer:start', (data) => {
      const { sessionId, durationSeconds = 90, exerciseId } = data;
      io.to(`workout:${sessionId}`).emit('rest_timer:started', {
        sessionId,
        exerciseId,
        durationSeconds,
        startedAt: Date.now(),
        endsAt: Date.now() + durationSeconds * 1000,
      });
    });

    // Synchronized Rest Timer: Cancel
    socket.on('rest_timer:cancel', (data) => {
      const { sessionId } = data;
      io.to(`workout:${sessionId}`).emit('rest_timer:cancelled', {
        sessionId,
        cancelledAt: Date.now(),
      });
    });

    // Session Completion Broadcast
    socket.on('workout:complete', (data) => {
      const { sessionId, totalSets, totalVolumeKg } = data;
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
