import { randomUUID } from 'node:crypto';

import { MiddlewareConsumer, Module, RequestMethod } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { LoggerModule } from 'nestjs-pino';

import { validateEnvironment } from './config/environment';
import { PrismaModule } from './database/prisma.module';
import { HealthModule } from './health/health.module';
import { CommonModule } from './common/common.module';
import { securityHeadersMiddleware } from './common/http/security-headers.middleware';
import { LOG_REDACTION_PATHS } from './common/logging/redaction';
import { AuthModule } from './modules/auth/auth.module';
import { AuditModule } from './modules/audit/audit.module';
import { BillingModule } from './modules/billing/billing.module';
import { CatalogModule } from './modules/catalog/catalog.module';
import { ConfigurationModule } from './modules/config/config.module';
import { InfrastructureModule } from './modules/infrastructure/infrastructure.module';
import { InventoryModule } from './modules/inventory/inventory.module';
import { InvoicesModule } from './modules/invoices/invoices.module';
import { EventsModule } from './modules/events/events.module';
import { ReportsModule } from './modules/reports/reports.module';
import { RoomsModule } from './modules/rooms/rooms.module';
import { SessionsModule } from './modules/sessions/sessions.module';
import { SettingsModule } from './modules/settings/settings.module';
import { ShiftsModule } from './modules/shifts/shifts.module';
import { UsersModule } from './modules/users/users.module';
import { TestOnlyModule } from './testing/test-only.module';
import { shouldEnableTestOnlyRoutes } from './testing/test-only-routes';

const testOnlyImports = shouldEnableTestOnlyRoutes() ? [TestOnlyModule] : [];

@Module({
  imports: [
    ConfigModule.forRoot({
      cache: true,
      envFilePath: ['../../.env', '.env'],
      isGlobal: true,
      validate: validateEnvironment,
    }),
    LoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const isDevelopment = configService.get<string>('NODE_ENV') === 'development';

        return {
          forRoutes: [{ path: '{*splat}', method: RequestMethod.ALL }],
          pinoHttp: {
            level: configService.get<string>('LOG_LEVEL', 'info'),
            genReqId: (request: { headers: Record<string, string | string[] | undefined> }) => {
              const supplied = request.headers['x-request-id'];
              return (Array.isArray(supplied) ? supplied[0] : supplied) ?? randomUUID();
            },
            redact: {
              paths: [...LOG_REDACTION_PATHS],
              censor: '[Redacted]',
            },
            ...(isDevelopment
              ? {
                  transport: {
                    target: 'pino-pretty',
                    options: { colorize: true, singleLine: true },
                  },
                }
              : {}),
          },
        };
      },
    }),
    PrismaModule,
    HealthModule,
    CommonModule,
    InfrastructureModule,
    AuthModule,
    UsersModule,
    ConfigurationModule,
    SettingsModule,
    RoomsModule,
    ShiftsModule,
    CatalogModule,
    SessionsModule,
    InventoryModule,
    BillingModule,
    InvoicesModule,
    ReportsModule,
    AuditModule,
    EventsModule,
    ...testOnlyImports,
  ],
})
export class AppModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(securityHeadersMiddleware).forRoutes({ path: '*', method: RequestMethod.ALL });
  }
}
