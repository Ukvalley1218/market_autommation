export class AppError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}
/** With field details this is a form problem (422); without them the request itself cannot be done (400). */
export const badRequest = (message, details) => (details ? new AppError(422, 'VALIDATION_FAILED', message, details) : new AppError(400, 'BAD_REQUEST', message));
export const unauthorized = (message = 'Sign in to continue.', code = 'UNAUTHORIZED') => new AppError(401, code, message);
export const forbidden = (message = 'You do not have permission to do this.') => new AppError(403, 'FORBIDDEN', message);
export const notFound = (what = 'Record') => new AppError(404, 'NOT_FOUND', `${what} not found.`);
export const conflict = (message) => new AppError(409, 'CONFLICT', message);
