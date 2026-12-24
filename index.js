require('dotenv').config();
const { Pool } = require('pg');
const { createApp } = require('./src/app');
const { loadConfig } = require('./src/config');

const config = loadConfig();
const pool = new Pool(config.database);
const app = createApp({ pool, authConfig: config.auth });
const port = config.port;
const server = app.listen(port, () => {
  console.log(`Server listening on port ${port}`);
});

async function shutdown(signal) {
  console.log(`${signal} received; shutting down`);
  server.close(async (error) => {
    if (error) {
      console.error(error);
      process.exitCode = 1;
    }
    try {
      await pool.end();
    } catch (poolError) {
      console.error(poolError);
      process.exitCode = 1;
    }
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
