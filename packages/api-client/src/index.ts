import createClient from 'openapi-fetch';

import type { components, operations, paths } from './generated/schema.js';

export type { components, operations, paths } from './generated/schema.js';
export type ProblemDetails = components['schemas']['Problem'];
export type Role = components['schemas']['Role'];
export type PaymentMethod = components['schemas']['PaymentMethod'];
export type RoomState = components['schemas']['RoomState'];
export type SessionStatus = components['schemas']['SessionStatus'];

export interface ApiClientOptions {
  baseUrl: string;
  fetch?: typeof globalThis.fetch;
}

export function createApiClient({ baseUrl, fetch: fetchImplementation }: ApiClientOptions) {
  return createClient<paths>({
    baseUrl: baseUrl.replace(/\/$/, ''),
    credentials: 'include',
    ...(fetchImplementation ? { fetch: fetchImplementation } : {}),
  });
}

export function idempotencyHeaders(key: string): { 'Idempotency-Key': string } {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(key)) {
    throw new TypeError('Idempotency-Key must be a UUID');
  }
  return { 'Idempotency-Key': key };
}

export function csrfHeaders(token: string): { 'X-CSRF-Token': string } {
  if (!token) throw new TypeError('CSRF token is required');
  return { 'X-CSRF-Token': token };
}

export function versionHeaders(version: number): { 'If-Match': string } {
  if (!Number.isSafeInteger(version) || version < 1) {
    throw new TypeError('Version must be a positive safe integer');
  }
  return { 'If-Match': `"${version}"` };
}
