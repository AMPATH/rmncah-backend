import { setDefaultResultOrder } from 'node:dns';
import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';

import { NestFactory, Reflector } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import {
  ClassSerializerInterceptor,
  ConsoleLogger,
  Logger,
  ValidationPipe,
} from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

import { AppModule, ObserveInstrument } from './app.module.js';
import { HttpExceptionFilter } from './common/filters/http-exception.filter.js';
import { auditContextMiddleware } from './shared/audit/audit-context.js';
import { sanitizeUrl } from './common/utils/sanitize-url.js';
import { ApiResponseInterceptor } from './common/interceptors/api-response.interceptor.js';

// Prefer IPv4 to avoid SMTP connection timeouts caused by IPv6 routing.
setDefaultResultOrder('ipv4first');

function resolveAllowedOrigins(): string[] {
  const configured = process.env.CORS_ORIGINS?.trim();
  const rawList = configured
    ? configured.split(',')
    : [process.env.FRONTEND_URL ?? ''];

  return rawList
    .map((value) => value.trim())
    .filter((value) => value.length > 0)
    .map((value) => new URL(value).origin);
}

async function bootstrap() {
  const isProduction = process.env.NODE_ENV === 'production';

  // Swagger is on by default outside production; production must opt in.
  const swaggerEnabled =
    process.env.SWAGGER_ENABLED !== undefined
      ? process.env.SWAGGER_ENABLED === 'true'
      : !isProduction;

  // Number of trusted proxy hops in front of the app (0 = none).
  const trustProxyValue = Number(process.env.TRUST_PROXY ?? 0);
  const trustProxyHops =
    Number.isInteger(trustProxyValue) && trustProxyValue > 0
      ? trustProxyValue
      : 0;

  const bodyLimit = process.env.BODY_LIMIT ?? '100kb';
  const allowedOrigins = resolveAllowedOrigins();

  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    instrument: ObserveInstrument,
    logger: new ConsoleLogger({
      json: isProduction,
      logLevels: isProduction
        ? ['log', 'warn', 'error', 'fatal']
        : ['verbose', 'debug', 'log', 'warn', 'error', 'fatal'],
    }),
  });

  const httpLogger = new Logger('HTTP');
  app.set('trust proxy', trustProxyHops > 0 ? trustProxyHops : false);

  app.use(
    helmet({
      ...(swaggerEnabled ? { contentSecurityPolicy: false } : {}),
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );

  // Strict CORS allowlist. Auth uses Bearer tokens, not cookies, so
  // credentials are not enabled.
  app.enableCors({
    origin: allowedOrigins,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Request-ID',
      'X-Organization-Assignment-ID',
    ],
    exposedHeaders: ['X-Request-ID'],
    credentials: false,
    maxAge: 600,
  });

  app.useBodyParser('json', { limit: bodyLimit });
  app.useBodyParser('urlencoded', { limit: bodyLimit, extended: true });

  // Global API prefix
  app.setGlobalPrefix('api');

  // Lets AuditService attach request id, IP and user agent automatically.
  app.use(auditContextMiddleware);

  // Assign a unique ID to every request. Keep production HTTP logs
  // focused on security events; HttpExceptionFilter owns 5xx logging.
  app.use((request: Request, response: Response, next: NextFunction) => {
    const requestId = randomUUID();
    const startedAt = process.hrtime.bigint();

    request.headers['x-request-id'] = requestId;
    response.setHeader('X-Request-ID', requestId);

    response.on('finish', () => {
      const statusCode = response.statusCode;

      // Avoid duplicate server-error logs; the exception filter logs 5xx
      // responses with the exception stack trace.
      if (statusCode >= 500) {
        return;
      }

      const securityStatus = [401, 403, 429].includes(statusCode);

      // In production, suppress routine successful and client-error traffic.
      if (isProduction && !securityStatus) {
        return;
      }

      const durationMs =
        Number(process.hrtime.bigint() - startedAt) / 1_000_000;

      const logEntry = JSON.stringify({
        requestId,
        method: request.method,
        path: sanitizeUrl(request.originalUrl),
        statusCode,
        durationMs: Number(durationMs.toFixed(2)),
      });

      if (securityStatus) {
        httpLogger.warn(logEntry);
      } else {
        httpLogger.log(logEntry);
      }
    });

    next();
  });

  // Global validation
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  // Global exception filter
  app.useGlobalFilters(new HttpExceptionFilter());

  // Global interceptors
  app.useGlobalInterceptors(
    new ApiResponseInterceptor(),
    new ClassSerializerInterceptor(app.get(Reflector)),
  );

  // Swagger / OpenAPI (single document, development by default)
  if (swaggerEnabled) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('RMNCAH API')
      .setDescription('RMNCAH and EmONC Management System API')
      .setVersion('1.0')
      // Default scheme name ("bearer") for @ApiBearerAuth()
      .addBearerAuth()
      // Named scheme for @ApiBearerAuth('access-token')
      .addBearerAuth(
        {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
          in: 'header',
          name: 'Authorization',
          description: 'Enter your JWT access token.',
        },
        'access-token',
      )
      .build();

    const swaggerDocument = SwaggerModule.createDocument(app, swaggerConfig);

    SwaggerModule.setup('docs', app, swaggerDocument, {
      useGlobalPrefix: true,
      swaggerOptions: {
        persistAuthorization: true,
      },
    });
  }

  const port = Number(process.env.PORT ?? 3000);

  await app.listen(port);

  const startupLogger = new Logger('Bootstrap');

  startupLogger.log(`Application listening on port ${port}`);
  startupLogger.log(
    swaggerEnabled
      ? `Swagger documentation enabled at /api/docs`
      : 'Swagger documentation disabled',
  );
  startupLogger.log(`CORS allowed origins: ${allowedOrigins.join(', ')}`);
  startupLogger.log(`Trusted proxy hops: ${trustProxyHops}`);
}

await bootstrap();
