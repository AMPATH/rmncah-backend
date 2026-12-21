import Joi from 'joi';

export const envValidationSchema = Joi.object({
  NODE_ENV: Joi.string()
    .valid('development', 'production', 'test')
    .default('development'),

  PORT: Joi.number().port().default(3000),

  DB_HOST: Joi.string().hostname().default('localhost'),

  DB_PORT: Joi.number().port().default(3306),

  DB_USERNAME: Joi.string().trim().required(),

  DB_PASSWORD: Joi.string().required(),

  DB_NAME: Joi.string().trim().required(),

  JWT_SECRET: Joi.string().min(32).required(),

  // Email / SMTP configuration
  SMTP_HOST: Joi.string().trim().required(),

  SMTP_PORT: Joi.number().port().required(),

  SMTP_SECURE: Joi.boolean().required(),

  SMTP_USER: Joi.string().email().required(),

  SMTP_PASSWORD: Joi.string().required(),

  SMTP_FROM: Joi.string().required(),

  FRONTEND_URL: Joi.string().uri().required(),

  // SeaweedFS S3-compatible object storage
  STORAGE_BUCKET: Joi.string().trim().required(),

  STORAGE_REGION: Joi.string().trim().default('us-east-1'),

  STORAGE_ENDPOINT: Joi.string().uri().required(),

  STORAGE_ACCESS_KEY_ID: Joi.string().trim().required(),

  STORAGE_SECRET_ACCESS_KEY: Joi.string().required(),

  STORAGE_FORCE_PATH_STYLE: Joi.boolean().default(true),

  STORAGE_PRESIGNED_URL_EXPIRES_IN: Joi.number()
    .integer()
    .min(60)
    .max(604800)
    .default(300),

  // Authentication security
  LOGIN_MAX_FAILED_ATTEMPTS: Joi.number().integer().min(1).default(5),
  LOGIN_ATTEMPT_WINDOW_MINUTES: Joi.number().integer().min(1).default(15),
  LOGIN_LOCKOUT_MINUTES: Joi.number().integer().min(1).default(15),

  SESSION_IDLE_MINUTES: Joi.number().integer().min(16).default(30),
  SESSION_MAX_HOURS: Joi.number().integer().min(1).default(12),

  // HTTP security
  TRUST_PROXY: Joi.number().integer().min(0).default(0),
  CORS_ORIGINS: Joi.string().optional(),
  SWAGGER_ENABLED: Joi.boolean().optional(),
  BODY_LIMIT: Joi.string()
    .pattern(/^\d+(b|kb|mb)$/i)
    .default('100kb'),
}).unknown(true);
