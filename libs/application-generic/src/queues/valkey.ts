import { Redis } from 'ioredis';

/** A Valkey connection suitable for BullMQ workers, locks and rate limits. */
export function createValkeyConnection(url: string): Redis {
  return new Redis(url, {
    // BullMQ workers block on Valkey for new jobs; a per-request retry limit would make them give up and stop.
    maxRetriesPerRequest: null,
  });
}
