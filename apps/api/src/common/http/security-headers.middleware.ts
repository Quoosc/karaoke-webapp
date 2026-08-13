import type { FastifyReply, FastifyRequest } from 'fastify';

export function securityHeadersMiddleware(
  _request: FastifyRequest,
  reply: FastifyReply,
  done: (error?: Error) => void,
) {
  const response = reply as FastifyReply & {
    setHeader?: (name: string, value: string) => void;
  };
  const setHeader = (name: string, value: string) => {
    if (typeof response.header === 'function') {
      response.header(name, value);
    } else {
      response.setHeader?.(name, value);
    }
  };
  setHeader('x-content-type-options', 'nosniff');
  setHeader('x-frame-options', 'DENY');
  setHeader('referrer-policy', 'no-referrer');
  setHeader('permissions-policy', 'camera=(), microphone=(), geolocation=()');
  done();
}
