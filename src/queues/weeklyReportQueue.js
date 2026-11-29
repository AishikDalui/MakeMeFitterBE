const { Queue, Worker } = require('bullmq');
const { getRedisClient } = require('../config/redis');
const config = require('../config');
const { WeeklyReportModel } = require('../models/weeklyReport.model');
const db = require('../config/database');

const QUEUE_NAME = 'weekly-reports';

let queueInstance = null;
let workerInstance = null;

function getWeeklyReportQueue() {
  if (!queueInstance) {
    const connection = getRedisClient();
    queueInstance = new Queue(QUEUE_NAME, { connection });
  }
  return queueInstance;
}

/**
 * Worker processor for weekly report generation
 */
async function processWeeklyReportJob(job) {
  // M2 FIX: Handle token cleanup jobs
  if (job.data.isTokenCleanup) {
    const { RefreshTokenModel } = require('../models/user.model');
    const deletedCount = await RefreshTokenModel.cleanupExpired();
    console.log(`[TOKEN CLEANUP] Cleaned up ${deletedCount} expired/revoked refresh tokens.`);
    return { deletedCount };
  }

  const { userId, weekStartDate } = job.data;
  if (!userId) {
    throw new Error('User ID is required to generate weekly report');
  }

  const report = await WeeklyReportModel.generateForUser(userId, weekStartDate);
  return {
    reportId: report.id,
    userId: report.user_id,
    weekStartDate: report.week_start_date,
  };
}

/**
 * Initialize BullMQ Worker
 */
function initWeeklyReportWorker() {
  if (!workerInstance && config.nodeEnv !== 'test') {
    const connection = getRedisClient();
    workerInstance = new Worker(QUEUE_NAME, processWeeklyReportJob, {
      connection,
      concurrency: 5,
    });

    workerInstance.on('completed', (job, returnvalue) => {
      // Job completed
    });

    workerInstance.on('failed', (job, err) => {
      console.warn(`[WEEKLY REPORT JOB FAILED] Job ${job?.id}:`, err.message);
    });
  }
  return workerInstance;
}

/**
 * Add an on-demand report generation job to queue
 */
async function addWeeklyReportJob(userId, weekStartDate = null) {
  const queue = getWeeklyReportQueue();
  const job = await queue.add('generate-weekly-report', {
    userId,
    weekStartDate,
  }, {
    attempts: 3,
    backoff: {
      type: 'exponential',
      delay: 5000,
    },
    removeOnComplete: true,
    removeOnFail: false,
  });
  return job;
}

/**
 * Schedule repeatable Sunday cron job (Every Sunday at 00:00)
 */
async function scheduleSundayReportsCron() {
  const queue = getWeeklyReportQueue();
  // BullMQ repeatable job definition
  await queue.add(
    'sunday-cron-dispatch',
    { isCronDispatcher: true },
    {
      repeat: {
        pattern: '0 0 * * 0', // Every Sunday at midnight
      },
      removeOnComplete: true,
    }
  );
}

/**
 * Dispatch reports for all users with logged workouts in the last 14 days
 */
async function dispatchReportsForAllActiveUsers() {
  const query = `
    SELECT DISTINCT user_id 
    FROM workout_sessions 
    WHERE started_at >= NOW() - INTERVAL '14 days'
  `;
  const res = await db.query(query);
  const userIds = res.rows.map((r) => r.user_id);
  const queue = getWeeklyReportQueue();

  const jobs = userIds.map((userId) => ({
    name: 'generate-weekly-report',
    data: { userId, weekStartDate: null },
    opts: { attempts: 3, removeOnComplete: true },
  }));

  if (jobs.length > 0) {
    await queue.addBulk(jobs);
  }

  return { dispatchedCount: jobs.length };
}

/**
 * Gracefully close queue and worker (useful in tests & process shutdown)
 */
async function closeWeeklyReportQueue() {
  if (workerInstance) {
    await workerInstance.close();
    workerInstance = null;
  }
  if (queueInstance) {
    await queueInstance.close();
    queueInstance = null;
  }
}

/**
 * M2 FIX: Schedule daily refresh token cleanup via BullMQ repeatable job
 */
async function scheduleTokenCleanupCron() {
  const queue = getWeeklyReportQueue();
  await queue.add(
    'daily-token-cleanup',
    { isTokenCleanup: true },
    {
      repeat: {
        pattern: '0 3 * * *', // Every day at 3:00 AM
      },
      removeOnComplete: true,
    }
  );
}

module.exports = {
  QUEUE_NAME,
  getWeeklyReportQueue,
  initWeeklyReportWorker,
  addWeeklyReportJob,
  scheduleSundayReportsCron,
  scheduleTokenCleanupCron,
  dispatchReportsForAllActiveUsers,
  processWeeklyReportJob,
  closeWeeklyReportQueue,
};
