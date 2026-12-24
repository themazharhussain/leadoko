import { getQueueToken } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import type { Queue } from 'bullmq';
import { AppError } from '../errors/error-codes.js';
import { QUEUES, type QueueName } from '../queues/queue-names.js';
import { type FailureGroup, groupFailures, type QueueStats } from './admin-jobs.js';

export type AdminJobs = { queues: QueueStats[]; failures: FailureGroup[] };

// Enough failed jobs per queue to see every root cause, few enough to answer in one go.
const FAILED_SAMPLE = 200;

/** What the engine is working through, and what broke (docs/security.md, Jobs). */
@Injectable()
export class AdminJobsService {
  constructor(private readonly moduleRef: ModuleRef) {}

  async describe(): Promise<AdminJobs> {
    const queues = await Promise.all(Object.values(QUEUES).map((name) => this.stats(name)));
    const failures = await Promise.all(
      queues.filter((queue) => queue.failed > 0).map((queue) => this.failures(queue.name))
    );
    return { queues, failures: failures.flat().sort((a, b) => b.count - a.count) };
  }

  /** Puts every failed job in the queue back to waiting; the engine runs it again with its original data. */
  async retryFailed(name: string): Promise<{ queue: QueueName; retried: number }> {
    const queue = this.queue(name);
    const retried = await queue.getFailedCount();
    await queue.retryJobs({ state: 'failed' });
    return { queue: name as QueueName, retried };
  }

  private async stats(name: QueueName): Promise<QueueStats> {
    const counts = await this.queue(name).getJobCounts('waiting', 'active', 'delayed', 'completed', 'failed');
    return {
      name,
      waiting: counts.waiting ?? 0,
      active: counts.active ?? 0,
      delayed: counts.delayed ?? 0,
      completed: counts.completed ?? 0,
      failed: counts.failed ?? 0,
    };
  }

  private async failures(name: QueueName): Promise<FailureGroup[]> {
    const jobs = await this.queue(name).getFailed(0, FAILED_SAMPLE - 1);
    return groupFailures(
      name,
      jobs.map((job) => ({
        name: job.name,
        failedReason: job.failedReason,
        finishedOn: job.finishedOn,
        timestamp: job.timestamp,
      }))
    );
  }

  // Only a queue we registered can be looked up, so a made-up name is a 404 and never reaches Valkey.
  private queue(name: string): Queue {
    if (!isQueueName(name)) throw new AppError('NOT_FOUND');
    return this.moduleRef.get<Queue>(getQueueToken(name), { strict: false });
  }
}

function isQueueName(name: string): name is QueueName {
  return (Object.values(QUEUES) as string[]).includes(name);
}
