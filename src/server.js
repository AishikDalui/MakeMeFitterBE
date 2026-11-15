const http = require('http');
const app = require('./app');
const config = require('./config');
const { initWeeklyReportWorker } = require('./queues/weeklyReportQueue');
const { initWorkoutSocket } = require('./sockets/workoutSocket');

const PORT = config.port;

const server = http.createServer(app);

// Initialize WebSockets
initWorkoutSocket(server);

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

module.exports = server;
