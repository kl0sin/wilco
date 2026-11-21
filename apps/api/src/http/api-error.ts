import { HttpException } from '@nestjs/common';

// An error whose body the error filter sends whole: `{ statusCode, code, message }` plus what `extra` carries.
export function apiError(
  statusCode: number,
  code: string,
  message: string,
  extra?: Record<string, unknown>,
): HttpException {
  return new HttpException({ statusCode, code, message, ...extra }, statusCode);
}

// 422 naming each field that failed with a code word, never its value.
export function validationFailed(fields: Record<string, string>): HttpException {
  return apiError(422, 'validation_failed', 'Some fields are not valid.', { fields });
}

// 403 for every refusal that must not say why: the ability's, and stillActive's.
export const forbidden = (): HttpException =>
  apiError(403, 'forbidden', 'You are not allowed to do this.');

// True when `error` is an apiError with this code (the body's `code`): for callers that turn one refusal into another.
export function isApiError(error: unknown, code: string): error is HttpException {
  if (!(error instanceof HttpException)) return false;
  const body = error.getResponse();
  return typeof body === 'object' && body !== null && (body as { code?: unknown }).code === code;
}
