const { Pool } = require('pg');
const config = require('./index');

// L2 FIX: Explicit connection pool configuration with limits
const pool = new Pool({
  connectionString: config.database.url,
  max: config.database.poolMax,                           // Maximum connections (default 20)
  idleTimeoutMillis: config.database.poolIdleTimeout,     // Close idle connections after 30s
  connectionTimeoutMillis: config.database.poolConnectionTimeout, // Fail after 5s if no connection
  allowExitOnIdle: false,
});

// Graceful shutdown
pool.on('error', (err) => {
  console.error('[DATABASE] Unexpected error on idle client', err.message);
  // Don't exit process — let health checks detect and restart
});

module.exports = {
  query: (text, params) => pool.query(text, params),
  getClient: () => pool.connect(),
  pool,
};
