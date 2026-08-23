import { ApiProblemError, problemMessage } from './api';

describe('Problem Details presentation', () => {
  it.each([
    ['AUTH_REQUIRED', 'đăng nhập'],
    ['VERSION_MISMATCH', 'cập nhật'],
    ['TOTAL_CHANGED', 'Tổng tiền'],
  ])('maps stable code %s to an actionable message', (code, expected) => {
    const message = problemMessage(
      new ApiProblemError({
        type: 'about:blank',
        title: 'Problem',
        status: 409,
        code,
        traceId: 'trace-test',
      }),
    );
    expect(message).toContain(expected);
  });
});
