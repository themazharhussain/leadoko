import { isId } from '@leadoko/dal/ids';
import { z } from 'zod';
import { AppError } from '../errors/error-codes.js';

/** Checks a request body against a zod schema. Every @Body() goes through this or a pipe that calls it. */
export function parseBody<T extends z.ZodType>(schema: T, body: unknown): z.infer<T> {
  const result = schema.safeParse(body);
  if (!result.success) throw new AppError('VALIDATION_FAILED');
  return result.data;
}

/** A record id in a body, query or job payload. A route param is checked with `idParam` instead. */
export const idSchema = z.string().refine(isId, 'must be an id');

/** A record id from the URL. A malformed one answers 404, the same as an id that is not the caller's. */
export function idParam(value: string): string {
  if (!isId(value)) throw new AppError('NOT_FOUND');
  return value;
}
