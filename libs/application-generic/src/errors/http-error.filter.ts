import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { AppError, ERRORS, type ErrorCode } from './error-codes.js';

type ErrorResponse = { status: number; code: ErrorCode; message: string };

/** A request that ended in one of our own errors: its code, and the cause for our logs only (AppError.detail). */
export type ExpectedError = { code: ErrorCode; detail?: string };

// Keyed by the raw response, so the request log line (libs/application-generic/src/logger) can tell an expected error from a crash.
const expectedErrors = new WeakMap<object, ExpectedError>();

/** The expected error this response ended with, or undefined for a success or an unexpected crash. */
export function expectedErrorOf(response: object): ExpectedError | undefined {
  return expectedErrors.get(response);
}

const STATUS_TO_CODE: Record<number, ErrorCode> = {
  400: 'VALIDATION_FAILED',
  401: 'UNAUTHENTICATED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  429: 'RATE_LIMITED',
};

/** Turns any thrown value into what the customer sees. Only our own `AppError` messages are shown as written. */
export function toErrorResponse(exception: unknown): ErrorResponse {
  if (exception instanceof AppError) {
    return { status: exception.status, code: exception.code, message: exception.message };
  }

  // Framework errors keep their status, but their text can name routes or internals, so ours replaces it.
  const code = exception instanceof HttpException ? STATUS_TO_CODE[exception.getStatus()] : undefined;
  const known = code ?? 'INTERNAL';
  return { status: ERRORS[known].status, code: known, message: ERRORS[known].message };
}

@Catch()
export class HttpErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpErrorFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<FastifyRequest>();
    const reply = http.getResponse<FastifyReply>();
    const requestId = request.id;
    const response = toErrorResponse(exception);

    if (response.code === 'INTERNAL') {
      this.logger.error({ err: exception, requestId }, 'Unexpected error');
    } else {
      expectedErrors.set(reply.raw, {
        code: response.code,
        detail: exception instanceof AppError ? exception.detail : undefined,
      });
    }

    void reply.status(response.status).send({ code: response.code, message: response.message, requestId });
  }
}
