export function shouldEnableTestOnlyRoutes(
  nodeEnv = process.env.NODE_ENV,
  optIn = process.env.ENABLE_TEST_ONLY_ROUTES,
): boolean {
  return nodeEnv === 'test' && optIn === 'true';
}
