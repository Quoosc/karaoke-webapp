import { ArgumentsHost, Catch, HttpException, type ExceptionFilter } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';

type ProblemBody = {
  type: string;
  title: string;
  status: number;
  code: string;
  detail: string | null;
  traceId: string;
};

@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<FastifyReply>();
    const request = host.switchToHttp().getRequest<FastifyRequest & { id?: string }>();
    const status = exception instanceof HttpException ? exception.getStatus() : 500;
    if (status >= 500 && exception instanceof Error) {
      request.log?.error({ err: exception }, 'Unhandled request error');
    }
    const exceptionResponse =
      exception instanceof HttpException ? exception.getResponse() : undefined;
    const detail =
      typeof exceptionResponse === 'object' && exceptionResponse && 'message' in exceptionResponse
        ? String(exceptionResponse.message)
        : exception instanceof Error && status >= 500
          ? 'An unexpected error occurred.'
          : exception instanceof Error
            ? exception.message
            : null;
    const code =
      typeof exceptionResponse === 'object' && exceptionResponse && 'code' in exceptionResponse
        ? String(exceptionResponse.code)
        : status === 401
          ? 'AUTH_REQUIRED'
          : status === 403
            ? 'FORBIDDEN'
            : status >= 500
              ? 'INTERNAL_ERROR'
              : 'REQUEST_FAILED';
    const problem: ProblemBody = {
      type: 'about:blank',
      title: status >= 500 ? 'Internal Server Error' : 'Request failed',
      status,
      code,
      detail,
      traceId: request.id ?? 'unknown',
    };

    const reply = response as FastifyReply & {
      raw?: {
        statusCode: number;
        setHeader(name: string, value: string): void;
        end(body: string): void;
      };
    };
    if (
      typeof reply.type === 'function' &&
      typeof reply.code === 'function' &&
      typeof reply.send === 'function'
    ) {
      reply.type('application/problem+json').code(status).send(problem);
      return;
    }

    const raw = reply.raw ?? (reply as unknown as NonNullable<typeof reply.raw>);
    raw.statusCode = status;
    raw.setHeader('content-type', 'application/problem+json');
    raw.end(JSON.stringify(problem));
  }
}
