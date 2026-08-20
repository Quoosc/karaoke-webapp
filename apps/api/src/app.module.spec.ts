import { Writable } from 'node:stream';

import pino from 'pino';

import { LOG_REDACTION_PATHS } from './common/logging/redaction';

describe('HTTP log redaction policy', () => {
  it('redacts auth, cookie, password and token fields', () => {
    let output = '';
    const destination = new Writable({
      write(chunk, _encoding, callback) {
        output += chunk.toString();
        callback();
      },
    });
    const logger = pino(
      { redact: { paths: [...LOG_REDACTION_PATHS], censor: '[Redacted]' } },
      destination,
    );
    const secrets = [
      'Bearer authorization-secret',
      'session-cookie-secret',
      'password-secret',
      'body-token-secret',
      'query-token-secret',
    ];
    logger.info({
      req: {
        url: `/login?token=${secrets[4]}`,
        headers: { authorization: secrets[0], cookie: secrets[1] },
        body: { password: secrets[2], token: secrets[3] },
        query: { token: secrets[4] },
      },
    });

    expect(output).toContain('[Redacted]');
    for (const secret of secrets) expect(output).not.toContain(secret);
  });
});
