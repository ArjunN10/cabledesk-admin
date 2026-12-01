import http from 'http';
import { app } from './app.js';
import { env } from './config/env.js';
import { connectDb, disconnectDb } from './config/db.js';
import { logger } from './config/logger.js';
import { startAllJobs } from './jobs/index.js';

const server = http.createServer(app);

async function start(): Promise<void> {
  try {
    await connectDb(env.MONGODB_URI);

    server.listen(env.PORT, '0.0.0.0', () => {
      logger.info({
        msg: `${env.APP_NAME} API running`,
        port: env.PORT,
        env: env.NODE_ENV,
      });

      if (env.NODE_ENV !== 'test') {
        startAllJobs();
      }
    });
  } catch (err) {
    logger.error({ err, msg: 'Failed to start server' });
    process.exit(1);
  }
}

function shutdown(signal: string): void {
  logger.info({ msg: 'Shutdown signal received', signal });

  server.close((err) => {
    if (err) {
      logger.error({ err, msg: 'Error closing HTTP server' });
    } else {
      logger.info('HTTP server closed');
    }

    void disconnectDb()
      .catch((dbErr: unknown) => {
        logger.error({ err: dbErr, msg: 'Error disconnecting from MongoDB' });
      })
      .finally(() => {
        process.exit(err ? 1 : 0);
      });
  });

  // Force close after 30 seconds
  setTimeout(() => {
    logger.error('Forced shutdown after timeout');
    process.exit(1);
  }, 30_000).unref();
}

process.on('SIGTERM', () => {
  shutdown('SIGTERM');
});
process.on('SIGINT', () => {
  shutdown('SIGINT');
});

process.on('uncaughtException', (err) => {
  logger.fatal({ err, msg: 'Uncaught exception' });
  process.exit(1);
});

process.on('unhandledRejection', (reason) => {
  logger.fatal({ reason, msg: 'Unhandled rejection' });
  process.exit(1);
});

void start();
