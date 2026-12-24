import type { z } from 'zod';

export type FieldErrors<T> = Partial<Record<keyof T, string>>;

/**
 * Validate a form with a zod schema. Returns the parsed data, or the first
 * message per field. The server validates again; this is for fast feedback only.
 */
export function validateForm<T extends z.ZodType>(
  schema: T,
  values: unknown
): { data: z.infer<T>; errors: null } | { data: null; errors: FieldErrors<z.infer<T>> } {
  const result = schema.safeParse(values);
  if (result.success) return { data: result.data, errors: null };

  const errors: Record<string, string> = {};
  for (const issue of result.error.issues) {
    const field = String(issue.path[0] ?? '');
    if (field && !errors[field]) errors[field] = issue.message;
  }

  return { data: null, errors: errors as FieldErrors<z.infer<T>> };
}

/** Same rule everywhere an email is typed. */
export const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
