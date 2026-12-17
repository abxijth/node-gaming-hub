import { z } from 'zod';

export const phoneSchema = z
  .string()
  .trim()
  .min(10, 'Enter a valid 10-digit mobile number')
  .max(20)
  .transform((value) => {
    const digits = value.replace(/\D/g, '');
    if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
    if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
    return digits;
  })
  .refine((value) => /^[6-9][0-9]{9}$/.test(value), 'Enter a valid 10-digit mobile number');

export const nameSchema = z.string().trim().min(2, 'Please enter your name').max(80);

export const optionalEmail = z
  .union([z.string().trim().email('Enter a valid email address'), z.literal('')])
  .optional()
  .transform((value) => (value ? value : undefined));

export const startsAtSchema = z.string().datetime({ offset: true });
export const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date')
  .refine((value) => !Number.isNaN(Date.parse(`${value}T00:00:00Z`)), 'Invalid date');

export const turnstileSchema = z.object({
  turnstile_token: z.string().max(4096).optional(),
});

export const availabilitySchema = z.object({
  zone_id: z.string().uuid(),
  date: dateSchema,
  duration_minutes: z.number().int().min(10).max(720),
  players: z.number().int().min(1).max(100),
});
