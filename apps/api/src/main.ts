import 'reflect-metadata';

import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Logger } from 'nestjs-pino';

import { AppModule } from './app.module';
import { ProblemDetailsFilter } from './common/http/problem-details.filter';
import { ExactValuesInterceptor } from './common/serialization/exact-values.interceptor';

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

  const swaggerConfig = new DocumentBuilder()
    .setTitle('Karaoke Webapp API')
    .setDescription('Internal REST API for Karaoke Webapp')
    .setVersion('1.0.0')
    .addCookieAuth('karaoke_session')
    .addServer('/api/v1', 'Same-origin API through Caddy')
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('docs', app, document);

  await app.listen({
    host: '0.0.0.0',
    port: configService.getOrThrow<number>('API_PORT'),
  });
}

void bootstrap();
