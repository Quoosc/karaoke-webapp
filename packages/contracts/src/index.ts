export type HealthStatus = 'ok' | 'error' | 'shutting_down';

export interface HealthComponentStatus {
  status: 'up' | 'down';
  [detail: string]: unknown;
}

export interface HealthResponse {
  status: HealthStatus;
  info?: Record<string, HealthComponentStatus>;
  error?: Record<string, HealthComponentStatus>;
  details: Record<string, HealthComponentStatus>;
}
