import { z } from 'zod';

/** Every success response is { data, meta? }; every failure is { error: { code, message, details?, requestId } }. */
export const ok = (res, data, meta) => res.json(meta ? { data, meta } : { data });
export const created = (res, data) => res.status(201).json({ data });

export const pageQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const pageMeta = ({ page, pageSize }, total) => ({
  page, pageSize, total, pageCount: Math.max(1, Math.ceil(total / pageSize)),
});

export const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');
export const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
