const Redis = require('ioredis');
const config = require('./index');

let redisClient = null;

function getRedisClient() {
  if (!redisClient) {
    redisClient = new Redis(config.redis.url, {
      maxRetriesPerRequest: null, // Required by BullMQ
      enableReadyCheck: false,
      lazyConnect: true,
    });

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
