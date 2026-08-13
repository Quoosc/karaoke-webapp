import { Decimal } from '@prisma/client/runtime/client';

import { serializeExactValues } from './exact-values';

describe('serializeExactValues', () => {
  it('keeps large integers and decimals exact as JSON strings', () => {
    expect(
      serializeExactValues({
        money: 9_007_199_254_740_993n,
        raw: new Decimal('123.456789'),
        nested: [1n, { quantity: 12_345_678_901_234n }],
      }),
    ).toEqual({
      money: '9007199254740993',
      raw: '123.456789',
      nested: ['1', { quantity: '12345678901234' }],
    });
  });
});
