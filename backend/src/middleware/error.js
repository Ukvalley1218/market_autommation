import { ZodError } from 'zod';
import { logger } from '../config/logger.js';
import { AppError, notFound } from '../utils/errors.js';

export const notFoundHandler = () => {
  throw notFound('Route');
};

function normalise(err) {
  if (err instanceof AppError) return err;
  if (err instanceof ZodError) {
    return new AppError(422, 'VALIDATION_FAILED', 'Some fields need attention.', err.issues.map((i) => ({ field: i.path.join('.'), message: i.message })));
  }
  if (err?.code === 11000) return new AppError(409, 'CONFLICT', 'A record with these details already exists.');
  if (err?.type === 'entity.parse.failed') return new AppError(400, 'BAD_REQUEST', 'The request body is not valid JSON.');
  if (err?.type === 'entity.too.large') return new AppError(413, 'TOO_LARGE', 'The request is too large.');
  return null;
}

// Express recognises an error handler by its four arguments.
export function errorHandler(err, req, res, _next) {
  const known = normalise(err);
  if (!known) (req.log ?? logger).error({ err }, 'Unhandled error');
  const { status, code, message, details } = known ?? new AppError(500, 'INTERNAL', 'Something went wrong. Please try again.');
  res.status(status).json({ error: { code, message, details, requestId: req.id } });
}
