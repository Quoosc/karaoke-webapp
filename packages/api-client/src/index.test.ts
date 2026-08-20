import assert from 'node:assert/strict';
import test from 'node:test';

import { csrfHeaders, idempotencyHeaders, versionHeaders } from './index.js';

test('builds frozen concurrency and CSRF headers', () => {
  assert.deepEqual(idempotencyHeaders('00000000-0000-7000-8000-000000000001'), {
    'Idempotency-Key': '00000000-0000-7000-8000-000000000001',
  });
  assert.deepEqual(versionHeaders(7), { 'If-Match': '"7"' });
  assert.deepEqual(csrfHeaders('csrf-token'), { 'X-CSRF-Token': 'csrf-token' });
});

test('rejects invalid helper input before an HTTP request', () => {
  assert.throws(() => idempotencyHeaders('not-a-uuid'), TypeError);
  assert.throws(() => versionHeaders(0), TypeError);
  assert.throws(() => csrfHeaders(''), TypeError);
});
