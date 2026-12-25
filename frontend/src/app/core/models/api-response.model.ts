import { HttpErrorResponse } from '@angular/common/http';

export interface FieldError {
  field: string;
  message: string;
}

export interface ApiSuccess<T> {
  success: true;
  data: T;
}

export interface ApiError {
  success: false;
  message: string;
  errors?: FieldError[];
}

export type ApiResponse<T> = ApiSuccess<T> | ApiError;

export function getErrorMessage(error: unknown, fallback = 'Something went wrong'): string {
  if (error instanceof HttpErrorResponse) {
    if (error.status === 0) return 'Cannot reach the server. Check your connection.';
    const body = error.error as Partial<ApiError> | null;
    const firstField = Array.isArray(body?.errors) ? body.errors[0]?.message : undefined;
    if (error.status === 400 && firstField) return firstField;
    if (error.status >= 500) return 'The server ran into a problem. Please try again.';
    if (typeof body?.message === 'string' && body.message) return body.message;
    if (error.status === 429) return 'Too many requests. Please wait a moment and try again.';
  }
  return fallback;
}

export function getFieldErrors(error: unknown): Record<string, string> {
  if (!(error instanceof HttpErrorResponse) || error.status !== 400) return {};
  const errors = (error.error as Partial<ApiError> | null)?.errors;
  if (!Array.isArray(errors)) return {};
  return Object.fromEntries(errors.map((e) => [e.field, e.message]));
}
