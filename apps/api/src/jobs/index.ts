import type cron from 'node-cron';
import { startBillingCron } from './billing.job.js';
import { startReconcileCron } from './reconcile.job.js';
import { startOverdueCron } from './overdue.job.js';
import { startReinstateCron } from './reinstate.job.js';
import { startBackupCron } from './backup.job.js';
import { logger } from '../config/logger.js';

export function startAllJobs(): cron.ScheduledTask[] {
  logger.info('Initializing automated background cron schedulers...');
  const tasks = [
    startBillingCron(),
    startReconcileCron(),
    startOverdueCron(),
    startReinstateCron(),
    startBackupCron(),
  ];
  logger.info('All background cron schedulers initialized successfully.');
  return tasks;
}

