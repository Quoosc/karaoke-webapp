import {
  formatExact,
  formatMoney,
  fromCounterDateTimeInput,
  toCounterDateTimeInput,
} from './format';

it('edits the same Vietnam wall time shown on the receipt across midnight', () => {
  const utc = '2026-12-11T17:15:26.047Z';
  expect(toCounterDateTimeInput(utc)).toBe('2026-12-12T00:15:26.047');
  expect(fromCounterDateTimeInput('2026-12-12T00:15:26.047')).toBe(utc);
  expect(fromCounterDateTimeInput('2026-12-12T00:15')).toBe('2026-12-11T17:15:00.000Z');
});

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
