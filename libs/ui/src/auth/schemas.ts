import { z } from 'zod';
import { EMAIL_PATTERN } from '../utils/validation';

const email = z
  .string()
  .trim()
  .regex(EMAIL_PATTERN, 'Please type your email address, for example you@yourcompany.com.');

export const signUpSchema = z.object({
  name: z.string().trim().min(1, 'Please type your name.'),
  email,
});

export const signInSchema = z.object({ email });

export type SignUpValues = z.infer<typeof signUpSchema>;
export type SignInValues = z.infer<typeof signInSchema>;
