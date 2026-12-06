import { vi } from 'vitest';
import type { Core } from '@strapi/strapi';

type Row = Record<string, unknown>;

export interface QueryCall {
  method: 'findOne' | 'findMany' | 'count' | 'update' | 'documents.findOne' | 'documents.update';
  uid: string;
  args: unknown;
}

export interface MakeStrapiOptions {
  rows?: Row[];
  contentTypes?: Record<string, unknown>;
}

export type FakeStrapi = Pick<Core.Strapi, 'db' | 'documents' | 'log' | 'contentTypes'>;

interface QueryParams {
  where?: Row;
}

function matches(row: Row, where: Row | undefined): boolean {
  if (!where) return true;
  return Object.entries(where).every(([key, expected]) => {
    const actual = row[key];
    if (expected && typeof expected === 'object') {
      const op = expected as Record<string, unknown>;
      if ('$notNull' in op) return actual !== null && actual !== undefined;
      if ('$null' in op) return actual === null || actual === undefined;
    }
    return actual === expected;
  });
}

/**
 * In-memory stand-in for the parts of Strapi the CMS code calls: db.query(uid)
 * findOne/findMany/count/update, documents(uid).findOne/update, log and contentTypes.
 * Rows are shared by every uid; the uid is only recorded in `calls`.
 */
export function makeStrapi(overrides: MakeStrapiOptions = {}): {
  strapi: FakeStrapi;
  calls: QueryCall[];
} {
  const rows = overrides.rows ?? [];
  const calls: QueryCall[] = [];

  const query = (uid: string) => ({
    findOne: async (params?: QueryParams) => {
      calls.push({ method: 'findOne', uid, args: params });
      return rows.find((row) => matches(row, params?.where)) ?? null;
    },
    findMany: async (params?: QueryParams) => {
      calls.push({ method: 'findMany', uid, args: params });
      return rows.filter((row) => matches(row, params?.where));
    },
    count: async (params?: QueryParams) => {
      calls.push({ method: 'count', uid, args: params });
      return rows.filter((row) => matches(row, params?.where)).length;
    },
    update: async (params: QueryParams & { data: Row }) => {
      calls.push({ method: 'update', uid, args: params });
      const row = rows.find((candidate) => matches(candidate, params.where));
      if (!row) return null;
      Object.assign(row, params.data);
      return row;
    },
  });

  const documents = (uid: string) => ({
    findOne: async (params: { documentId: unknown }) => {
      calls.push({ method: 'documents.findOne', uid, args: params });
      return rows.find((row) => row.documentId === params.documentId) ?? null;
    },
    update: async (params: { documentId: unknown; data: Row }) => {
      calls.push({ method: 'documents.update', uid, args: params });
      const row = rows.find((candidate) => candidate.documentId === params.documentId);
      if (!row) return null;
      Object.assign(row, params.data);
      return row;
    },
  });

  const log = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  };

  const strapi = {
    db: { query },
    documents,
    log,
    contentTypes: overrides.contentTypes ?? {},
  } as unknown as FakeStrapi;

  return { strapi, calls };
}

/** For code that wants a whole `Core.Strapi`; the fake only implements what it calls. */
export function toCore(strapi: FakeStrapi): Core.Strapi {
  return strapi as unknown as Core.Strapi;
}
