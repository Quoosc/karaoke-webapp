import { Module } from '@nestjs/common';

import { TestOnlyController } from './test-only.controller';

@Module({ controllers: [TestOnlyController] })
export class TestOnlyModule {}
