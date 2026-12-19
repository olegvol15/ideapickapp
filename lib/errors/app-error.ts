import { ErrorCode } from './error-codes';

export class AppError extends Error {
  statusCode: number;
  isOperational: boolean;
  errorCode: ErrorCode;
  payload: Record<string, unknown>;
  headers?: Record<string, string>;

  constructor(
    message: string,
    statusCode: number,
    errorCode: ErrorCode,
    options: {
      isOperational?: boolean;
      payload?: Record<string, unknown>;
      headers?: Record<string, string>;
    } = {}
  ) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.errorCode = errorCode;
    this.isOperational = options.isOperational ?? true;
    this.payload = options.payload ?? {};
    this.headers = options.headers;
    Error.captureStackTrace(this, this.constructor);
  }

  static validation(
    message: string,
    payload?: Record<string, unknown>
  ): AppError {
    return new AppError(message, 400, ErrorCode.VALIDATION_ERROR, { payload });
  }

  static authRequired(): AppError {
    return new AppError(
      'Authentication required',
      401,
      ErrorCode.AUTH_REQUIRED
    );
  }

  static authExpired(): AppError {
    return new AppError('Session expired', 401, ErrorCode.AUTH_EXPIRED);
  }

  static forbidden(): AppError {
    return new AppError('Forbidden', 403, ErrorCode.FORBIDDEN);
  }

  static notFound(message = 'Not found'): AppError {
    return new AppError(message, 404, ErrorCode.NOT_FOUND);
  }

  static rateLimit(
    retryAfterMs?: number,
    message = 'Rate limit exceeded. Try again later.'
  ): AppError {
    const retryAfterSec =
      retryAfterMs != null ? Math.ceil(retryAfterMs / 1000) : undefined;
    return new AppError(
      message,
      429,
      ErrorCode.RATE_LIMITED,
      {
        payload: retryAfterSec != null ? { retryAfter: retryAfterSec } : {},
        headers:
          retryAfterSec != null
            ? { 'Retry-After': String(retryAfterSec) }
            : undefined,
      }
    );
  }

  static lengthRequired(): AppError {
    return new AppError('Content-Length required', 411, ErrorCode.LENGTH_REQUIRED);
  }

  static payloadTooLarge(): AppError {
    return new AppError('Request body too large', 413, ErrorCode.PAYLOAD_TOO_LARGE);
  }

  static aiDisabled(): AppError {
    return new AppError(
      'AI features are temporarily disabled. Please try again later.',
      503,
      ErrorCode.AI_DISABLED
    );
  }

  static ai(message = 'AI request failed. Please try again.'): AppError {
    return new AppError(message, 500, ErrorCode.AI_ERROR, {
      isOperational: false,
    });
  }

  static invalidAiResponse(
    message = 'Invalid AI response. Please try again.'
  ): AppError {
    return new AppError(message, 500, ErrorCode.INVALID_AI_RESP, {
      isOperational: false,
    });
  }

  static internal(message = 'Something went wrong'): AppError {
    return new AppError(message, 500, ErrorCode.INTERNAL_ERROR, {
      isOperational: false,
    });
  }
}
