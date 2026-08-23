import { formatExact, formatMoney } from './format';

describe('exact server-number rendering', () => {
  it.each([
    ['9007199254740993', '9007199254740993'],
    ['12345678901234567890', '12345678901234567890'],
  ])('preserves every digit for %s', (value, digits) => {
    expect(formatMoney(value).replace(/\D/g, '')).toBe(digits);
  });

  it('keeps numeric(20,6) fractional precision', () => {
    expect(formatExact('12345678901234.123456').replace(/[.\s]/g, '')).toBe(
      '12345678901234,123456',
    );
  });
});
