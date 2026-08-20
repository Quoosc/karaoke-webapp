import { Controller, Get, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../database/prisma.service';
import { Public } from '../modules/auth/auth.decorators';

type ExactValueProbe = {
  identityNo: bigint;
  cashVarianceVnd: bigint;
  decimalValue: unknown;
};

@Controller('__test')
@Public()
export class TestOnlyController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('exact-values')
  async exactValues(): Promise<ExactValueProbe> {
    const rows = await this.prisma.$queryRaw<ExactValueProbe[]>`
      SELECT
        s.shift_no AS "identityNo",
        s.cash_variance_vnd AS "cashVarianceVnd",
        q.pre_round_total_raw_vnd AS "decimalValue"
      FROM shifts s
      CROSS JOIN LATERAL (
        SELECT pre_round_total_raw_vnd
        FROM session_quotes
        ORDER BY created_at DESC
        LIMIT 1
      ) q
      WHERE s.shift_no > 9007199254740991
      ORDER BY s.shift_no DESC
      LIMIT 1
    `;
    if (!rows[0]) throw new NotFoundException('Exact-value probe fixture is missing');
    return rows[0];
  }
}
