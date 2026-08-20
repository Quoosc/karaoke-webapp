import { Module } from '@nestjs/common';

import { RoomsController } from './rooms.controller';
import { RoomsService } from './rooms.service';
import { CleaningReconcilerService } from './cleaning-reconciler.service';

@Module({
  controllers: [RoomsController],
  providers: [RoomsService, CleaningReconcilerService],
  exports: [RoomsService],
})
export class RoomsModule {}
