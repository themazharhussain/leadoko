import { type ArgumentsHost, NotFoundException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { AppError } from './error-codes.js';
import { expectedErrorOf, HttpErrorFilter, toErrorResponse } from './http-error.filter.js';

describe('toErrorResponse', () => {
  it('shows our own error message as written', () => {
    const response = toErrorResponse(new AppError('FORBIDDEN', 'Only the owner can delete a workspace.'));

    expect(response).toEqual({ status: 403, code: 'FORBIDDEN', message: 'Only the owner can delete a workspace.' });
  });

  it('keeps a framework status but replaces its text', () => {
    const response = toErrorResponse(new NotFoundException('Cannot GET /internal/route'));

    expect(response.code).toBe('NOT_FOUND');
    expect(response.message).not.toContain('/internal/route');
  });

  it('hides everything about an unexpected error', () => {
    const response = toErrorResponse(new Error('connect ECONNREFUSED 10.16.0.5:27017'));

    expect(response).toEqual({
      status: 500,
      code: 'INTERNAL',
      message: 'Something went wrong on our side. We have been alerted.',
    });
  });
});

describe('HttpErrorFilter', () => {
  const run = (exception: unknown) => {
    const raw = {};
    const reply = { raw, status: () => reply, send: () => reply };
    const host = {
      switchToHttp: () => ({ getRequest: () => ({ id: 'req-1' }), getResponse: () => reply }),
    } as unknown as ArgumentsHost;
    new HttpErrorFilter().catch(exception, host);
    return expectedErrorOf(raw);
  };

  it('marks our own error with its code and log-only cause, so the request line is a warning, not a crash', () => {
    const marked = run(new AppError('DRAFT_UNAVAILABLE', undefined, 'PAID_CALLS_DISABLED is true'));

    expect(marked).toEqual({ code: 'DRAFT_UNAVAILABLE', detail: 'PAID_CALLS_DISABLED is true' });
  });

  it('never marks an unexpected error, which stays an error with its stack', () => {
    expect(run(new Error('boom'))).toBeUndefined();
  });
});
