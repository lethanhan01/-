import { z } from 'zod';

const publicEnvSchema = z.object({
  supabaseUrl: z
    .string({ required_error: 'NEXT_PUBLIC_SUPABASE_URL is required' })
    .trim()
    .url('NEXT_PUBLIC_SUPABASE_URL must be a valid URL'),
  supabasePublishableKey: z
    .string({
      required_error:
        'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (or fallback NEXT_PUBLIC_SUPABASE_ANON_KEY) is required',
    })
    .trim()
    .min(
      1,
      'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (or fallback NEXT_PUBLIC_SUPABASE_ANON_KEY) is required'
    ),
  openMapVnApiKey: z.string().trim().min(1).optional(),
});

const serverEnvSchema = z.object({
  databaseUrl: z
    .string({ required_error: 'DATABASE_URL is required' })
    .trim()
    .min(1, 'DATABASE_URL is required')
    .refine(
      (val) => val.startsWith('postgres://') || val.startsWith('postgresql://'),
      'DATABASE_URL must be a valid PostgreSQL connection string'
    ),
  directUrl: z
    .string()
    .trim()
    .refine(
      (val) => val.startsWith('postgres://') || val.startsWith('postgresql://'),
      'DIRECT_URL must be a valid PostgreSQL connection string'
    )
    .optional(),
  supabaseServiceRoleKey: z.string().trim().min(1).optional(),
});

export type PublicEnv = z.infer<typeof publicEnvSchema>;
export type ServerEnv = z.infer<typeof serverEnvSchema>;

function normalizeOptional(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function readRawPublicEnv() {
  return {
    supabaseUrl: normalizeOptional(process.env.NEXT_PUBLIC_SUPABASE_URL),
    supabasePublishableKey:
      normalizeOptional(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) ??
      normalizeOptional(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
    openMapVnApiKey: normalizeOptional(process.env.NEXT_PUBLIC_OPENMAPVN_API_KEY),
  };
}

export function isSupabaseConfigured(): boolean {
  return publicEnvSchema.safeParse(readRawPublicEnv()).success;
}

export function getPublicEnv(): PublicEnv {
  const parsed = publicEnvSchema.safeParse(readRawPublicEnv());
  if (!parsed.success) {
    const details = parsed.error.issues.map((issue) => issue.message).join('; ');
    throw new Error(`Invalid public environment configuration: ${details}`);
  }
  return parsed.data;
}

export function getServerEnv(): ServerEnv {
  const parsed = serverEnvSchema.safeParse({
    databaseUrl: normalizeOptional(process.env.DATABASE_URL),
    directUrl: normalizeOptional(process.env.DIRECT_URL),
    supabaseServiceRoleKey: normalizeOptional(process.env.SUPABASE_SERVICE_ROLE_KEY),
  });
  if (!parsed.success) {
    const details = parsed.error.issues.map((issue) => issue.message).join('; ');
    throw new Error(`Invalid server environment configuration: ${details}`);
  }
  return parsed.data;
}
