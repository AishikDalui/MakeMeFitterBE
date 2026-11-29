const Redis = require('ioredis');
const config = require('./index');

let redisClient = null;

function getRedisClient() {
  if (!redisClient) {
    // L3 FIX: Support Redis authentication via password
    const redisOptions = {
      maxRetriesPerRequest: null, // Required by BullMQ
      enableReadyCheck: false,
      lazyConnect: true,
    };

    // Add password if configured
    if (config.redis.password) {
      redisOptions.password = config.redis.password;
    }

    redisClient = new Redis(config.redis.url, redisOptions);

    redisClient.on('error', (err) => {
      // In test mode or when redis is unreachable, avoid unhandled process crashes
      if (config.nodeEnv !== 'test') {
        console.warn('[REDIS WARNING]', err.message);
      }
    });
  }
  return redisClient;
}

module.exports = {
  getRedisClient,
};
