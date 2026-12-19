import mongoose from 'mongoose';

const HIDDEN = new Set(['organization', 'passwordHash', 'secret', 'storageKey', 'idempotencyKey']);

/** Turns database records into API output: _id becomes id, __v becomes version, private fields are dropped. */
export function present(value) {
  if (Array.isArray(value)) return value.map(present);
  if (value === null || typeof value !== 'object' || value instanceof Date || value instanceof mongoose.Types.ObjectId) return value;
  if (typeof value.toObject === 'function') return present(value.toObject());
  const out = {};
  for (const [key, v] of Object.entries(value)) {
    if (HIDDEN.has(key)) continue;
    out[key === '_id' ? 'id' : key === '__v' ? 'version' : key] = present(v);
  }
  return out;
}
