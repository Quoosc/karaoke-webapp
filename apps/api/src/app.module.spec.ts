import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('HTTP log redaction policy', () => {
  it('redacts auth, cookie, password and token fields', () => {
    const source = readFileSync(resolve(__dirname, 'app.module.ts'), 'utf8');
    for (const path of [
      'req.url',
      'req.headers.authorization',
      'req.headers.cookie',
      'req.body.password',
      'req.body.token',
      'req.body.accessToken',
      'req.body.refreshToken',
      'req.query.token',
    ]) {
      expect(source).toContain(`'${path}'`);
    }
  });
});
