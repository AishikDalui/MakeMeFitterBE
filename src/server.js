const http = require('http');
const app = require('./app');
const config = require('./config');
const db = require('./config/database');
const { getRedisClient } = require('./config/redis');
const { initWeeklyReportWorker, closeWeeklyReportQueue } = require('./queues/weeklyReportQueue');
const { initWorkoutSocket } = require('./sockets/workoutSocket');

const PORT = config.port;

const server = http.createServer(app);

// Initialize WebSockets
const io = initWorkoutSocket(server);

server.listen(PORT, () => {
  console.log(`🏋️ MakeMeFitter API running on port ${PORT}`);
  console.log(`📊 Environment: ${config.nodeEnv}`);
  console.log(`🔗 Health check: http://localhost:${PORT}/health`);
  console.log(`⚡ WebSocket Server initialized`);

  // Initialize BullMQ worker
  try {
    initWeeklyReportWorker();
    console.log('📬 Weekly Report BullMQ worker initialized');
  } catch (err) {
    console.warn('⚠️ BullMQ worker initialization deferred:', err.message);
  }
});

// ============================================
// Graceful Shutdown (SIGTERM / SIGINT for Docker & K8s)
// ============================================
let isShuttingDown = false;

async function gracefulShutdown(signal) {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.log(`\n🛑 Received ${signal}. Starting graceful shutdown...`);

  // Force exit if graceful shutdown exceeds 10s
  const forceTimeout = setTimeout(() => {
    console.error('❌ Graceful shutdown timed out. Forcing exit.');
    process.exit(1);
  }, 10000);
  forceTimeout.unref();

  try {
    // 1. Stop accepting new HTTP connections & close Socket.io
    await new Promise((resolve) => {
      io.close(() => resolve());
    });
    await new Promise((resolve) => {
      server.close(() => resolve());
    });
    console.log('✅ HTTP & WebSocket servers closed.');

    // 2. Close BullMQ queue & worker
    await closeWeeklyReportQueue();
    console.log('✅ BullMQ queue & worker closed.');

    // 3. Close Redis client
    const redis = getRedisClient();
    if (redis && redis.status !== 'end') {
      await redis.quit().catch(() => redis.disconnect());
      console.log('✅ Redis connection closed.');
    }

    // 4. Close PostgreSQL pool
    await db.pool.end();
    console.log('✅ PostgreSQL pool closed.');

    process.exit(0);
  } catch (err) {
    console.error('❌ Error during graceful shutdown:', err);
    process.exit(1);
  }
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

module.exports = server;
