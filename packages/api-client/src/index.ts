import type { HealthResponse } from '@karaoke/contracts';

export interface ApiClientOptions {
  baseUrl: string;
  fetch?: typeof globalThis.fetch;
}

export function createApiClient({ baseUrl, fetch: fetchImplementation }: ApiClientOptions) {
  const request = fetchImplementation ?? globalThis.fetch;
  const normalizedBaseUrl = baseUrl.replace(/\/$/, '');

  return {
    async getHealth(): Promise<HealthResponse> {
      const response = await request(`${normalizedBaseUrl}/health`);
      if (!response.ok) {
        throw new Error(`Health request failed with status ${response.status}`);
      }

      return (await response.json()) as HealthResponse;
    },
  };
}
