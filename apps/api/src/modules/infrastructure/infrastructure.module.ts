import { Module } from '@nestjs/common';
import { RoomsModule } from '../rooms/rooms.module';
import { OperationsController } from './operations.controller';

@Module({ imports: [RoomsModule], controllers: [OperationsController] })
export class InfrastructureModule {}
