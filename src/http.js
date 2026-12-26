import {z} from 'zod';
export const parse = (schema, value) => schema.parse(value);
export const fail = (res, status, code) => res.status(status).json({error: code});
export const paging = z.object({page: z.coerce.number().int().min(1).max(100000).optional(), limit: z.coerce.number().int().min(1).max(100).default(20), q: z.string().trim().max(80).optional(), status: z.string().max(30).optional(), from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), customerId: z.string().max(60).optional(), supplierId: z.string().max(60).optional(), productId: z.string().max(60).optional(), category: z.string().max(40).optional(), archived: z.enum(['0', '1']).optional()});
export const escapeRegex = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
