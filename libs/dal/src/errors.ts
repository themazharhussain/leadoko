import { Prisma } from './generated/prisma/client.js';

/** True when a write broke a unique index: another attempt already holds the key (the reserve-first pattern). */
export function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

/** True when an update or delete by a unique key found no row. */
export function isNotFound(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025';
}
