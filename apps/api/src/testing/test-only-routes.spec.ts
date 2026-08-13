import { shouldEnableTestOnlyRoutes } from './test-only-routes';

describe('test-only route isolation', () => {
  it('requires explicit test environment opt-in', () => {
    expect(shouldEnableTestOnlyRoutes('test', 'true')).toBe(true);
    expect(shouldEnableTestOnlyRoutes('test', 'false')).toBe(false);
    expect(shouldEnableTestOnlyRoutes('development', 'true')).toBe(false);
    expect(shouldEnableTestOnlyRoutes('production', 'true')).toBe(false);
  });
});
