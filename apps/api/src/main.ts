import 'reflect-metadata';

import { HttpStatus, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { SwaggerModule } from '@nestjs/swagger';
import type { OpenAPIObject } from '@nestjs/swagger';
import { Logger } from 'nestjs-pino';

import { AppModule } from './app.module';
import { ProblemDetailsFilter } from './common/http/problem-details.filter';
import { ExactValuesInterceptor } from './common/serialization/exact-values.interceptor';
import frozenOpenApi from './openapi/openapi-v1.json';

async function bootstrap() {
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    new FastifyAdapter({ logger: false }),
    { bufferLogs: true },
  );
  const configService = app.get(ConfigService);

  app.useLogger(app.get(Logger));
  app.enableShutdownHooks();
  app.setGlobalPrefix('api/v1');
  app.useGlobalFilters(new ProblemDetailsFilter());
  app.useGlobalInterceptors(new ExactValuesInterceptor());
  app.useGlobalPipes(
    new ValidationPipe({
      forbidNonWhitelisted: true,
      errorHttpStatusCode: HttpStatus.UNPROCESSABLE_ENTITY,
      transform: true,
      whitelist: true,
    }),
  );
  app.enableCors({
    credentials: true,
    origin: [
      configService.getOrThrow<string>('COUNTER_WEB_ORIGIN'),
      configService.getOrThrow<string>('PUBLIC_WEB_ORIGIN'),
    ],
  });

  SwaggerModule.setup('docs', app, frozenOpenApi as unknown as OpenAPIObject);

  await app.listen({
    host: '0.0.0.0',
    port: configService.getOrThrow<number>('API_PORT'),
  });
}

void bootstrap();
