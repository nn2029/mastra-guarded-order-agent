/** run.requestContext may arrive as a RequestContext instance or a plain object. */
export function customerFromRun(run: { requestContext?: unknown }): string | undefined {
  const ctx = run.requestContext as { get?: (k: string) => unknown; customerId?: unknown } | undefined
  const value = typeof ctx?.get === 'function' ? ctx.get('customerId') : ctx?.customerId
  return typeof value === 'string' ? value : undefined
}
