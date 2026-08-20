import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';

import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { CsrfGuard } from './csrf.guard';
import { RolesGuard } from './roles.guard';
import { SessionAuthGuard } from './session-auth.guard';
import { SessionAuthService } from './session-auth.service';
import { SseAuthGuard } from './sse-auth.guard';

@Module({
  controllers: [AuthController],
  providers: [
    AuthService,
    SessionAuthService,
    SseAuthGuard,
    { provide: APP_GUARD, useClass: SessionAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_GUARD, useClass: CsrfGuard },
  ],
  exports: [SseAuthGuard, SessionAuthService],
})
export class AuthModule {}
