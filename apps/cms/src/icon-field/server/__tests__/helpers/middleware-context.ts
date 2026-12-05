import type { createIconMiddleware } from '../../middleware';

type IconMiddleware = ReturnType<typeof createIconMiddleware>;
export type MiddlewareContext = Parameters<IconMiddleware>[0];
export type MiddlewareNext = Parameters<IconMiddleware>[1];

type ContextInput = { uid: string; action: string; params: Record<string, unknown> };

/** The test only sets the fields the middleware reads; Strapi's full context is not needed. */
export function makeContext(input: ContextInput): MiddlewareContext {
  return input as unknown as MiddlewareContext;
}

/** Wraps any async stub as the `next` callback the middleware calls. */
export function makeNext(next: () => Promise<unknown>): MiddlewareNext {
  return next as unknown as MiddlewareNext;
}
