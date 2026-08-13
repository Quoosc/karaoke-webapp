import { Module } from '@nestjs/common';

import { SseAuthGuard } from './sse-auth.guard';

@Module({
  providers: [SseAuthGuard],
  exports: [SseAuthGuard],
})
export class AuthModule {}
