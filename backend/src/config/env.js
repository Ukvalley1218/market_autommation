import { randomBytes } from 'node:crypto';
import { z } from 'zod';

const blankToUndefined = (v) => (v === '' ? undefined : v);
const optional = (schema) => z.preprocess(blankToUndefined, schema.optional());

const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().default(4000),
    MONGODB_URI: z.string().default('mongodb://127.0.0.1:27018/growth_valley?replicaSet=rs0'),
    JWT_SECRET: optional(z.string().min(32)),
    WEB_ORIGIN: z.string().url().default('http://localhost:5173'),
    TRUST_PROXY: z.coerce.number().int().min(0).default(0),
    ORG_NAME: z.string().default('Growth Valley'),
    ORG_TIME_ZONE: z.string().default('Asia/Kolkata'),
    SEED_ADMIN_EMAIL: z.string().default('admin@growthvalley.local'),
    SEED_ADMIN_PASSWORD: optional(z.string().min(10)),
    SEED_DEMO_PASSWORD: optional(z.string().min(10)),
    SMTP_HOST: optional(z.string()),
    SMTP_PORT: z.coerce.number().int().default(587),
    SMTP_USER: optional(z.string()),
    SMTP_PASSWORD: optional(z.string()),
    /** Encrypts integration secrets. Falls back to a key derived from JWT_SECRET. */
    ENCRYPTION_KEY: optional(z.string().min(32)),
    /** Blank runs scheduled jobs inside the API process; set it to run them through BullMQ. */
    REDIS_URL: optional(z.string()),
    /** Set to false when a separate worker process runs the jobs. */
    RUN_JOBS: z.enum(['true', 'false']).default('true'),
    STORAGE: z.enum(['local', 's3']).default('local'),
    STORAGE_DIR: z.string().default('.data/files'),
    /** Built web app to serve from this process, so one domain can serve both. Blank leaves the API alone. */
    STATIC_DIR: optional(z.string()),
    S3_ENDPOINT: optional(z.string()), S3_REGION: z.string().default('auto'), S3_BUCKET: optional(z.string()), S3_ACCESS_KEY: optional(z.string()), S3_SECRET_KEY: optional(z.string()),
    MAIL_FROM: z.string().default('Growth Valley <no-reply@growthvalley.local>'),
  })
  .superRefine((v, ctx) => {
    if (v.STORAGE === 's3') for (const key of ['S3_BUCKET', 'S3_ACCESS_KEY', 'S3_SECRET_KEY']) if (!v[key]) ctx.addIssue({ code: 'custom', path: [key], message: 'is required when STORAGE=s3' });
    if (v.NODE_ENV !== 'production') return;
    for (const key of ['JWT_SECRET', 'SMTP_HOST']) {
      if (!v[key]) ctx.addIssue({ code: 'custom', path: [key], message: 'is required in production' });
    }
  });

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  const lines = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`);
  throw new Error(`Invalid environment configuration\n${lines.join('\n')}`);
}

/** Mail servers refuse or junk a sender on a made-up domain, so the placeholder gives way to the account that signs in. */
export function senderFor({ MAIL_FROM, SMTP_USER, ORG_NAME }) {
  return /\.local>?$/.test(MAIL_FROM) && SMTP_USER?.includes('@') ? `"${ORG_NAME.replace(/["\\\r\n]/g, '')}" <${SMTP_USER}>` : MAIL_FROM;
}

export const env = {
  ...parsed.data,
  MAIL_FROM: senderFor(parsed.data),
  JWT_SECRET: parsed.data.JWT_SECRET ?? randomBytes(48).toString('hex'),
  isProduction: parsed.data.NODE_ENV === 'production',
  isTest: parsed.data.NODE_ENV === 'test',
};
