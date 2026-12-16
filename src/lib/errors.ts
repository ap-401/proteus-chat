/**
 * Application error types and user-safe error responses.
 *
 * Errors returned to callers contain a clear, actionable message and never
 * include secrets or PII (Gate II). Unknown errors are reduced to a generic
 * message; details go only to redacted structured logs.
 */

export class AppError extends Error {
  readonly status: number;
  readonly code: string;
  readonly expose: boolean;

  constructor(status: number, code: string, message: string, expose = true) {
    super(message);
    this.name = "AppError";
    this.status = status;
    this.code = code;
    this.expose = expose;
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = "Sign in is required") {
    super(401, "unauthorized", message);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = "You do not have access to this resource") {
    super(403, "forbidden", message);
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Not available") {
    super(404, "not_found", message);
  }
}

export class ValidationError extends AppError {
  constructor(message = "The request is invalid", code = "invalid_request") {
    super(400, code, message);
  }
}

export class ConflictError extends AppError {
  constructor(message: string, code = "conflict") {
    super(409, code, message);
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}

export interface ErrorBody {
  error: {
    code: string;
    message: string;
  };
}

export function toErrorBody(error: unknown): { status: number; body: ErrorBody } {
  if (isAppError(error)) {
    return {
      status: error.status,
      body: {
        error: {
          code: error.code,
          message: error.expose ? error.message : "The request could not be completed",
        },
      },
    };
  }
  return {
    status: 500,
    body: { error: { code: "internal_error", message: "The request could not be completed" } },
  };
}

export function toErrorResponse(error: unknown): Response {
  const { status, body } = toErrorBody(error);
  return Response.json(body, { status });
}

/** Wrap a route handler so thrown AppErrors become safe JSON responses. */
export function route<TArgs extends unknown[]>(
  handler: (...args: TArgs) => Promise<Response>,
): (...args: TArgs) => Promise<Response> {
  return async (...args: TArgs) => {
    try {
      return await handler(...args);
    } catch (error) {
      return toErrorResponse(error);
    }
  };
}