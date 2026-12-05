import { RequestContext } from '@mastra/core/request-context'

/**
 * Values the channel adapter sets after verifying the inbound message
 * (for WhatsApp: the signed webhook and the sender's number). The model never supplies them.
 */
export type ChannelContext = {
  customerId: string
  messageId: string
}

type ContextLike = { get(key: string): unknown } | undefined

export function channelContext(customerId: string, messageId: string) {
  const ctx = new RequestContext<ChannelContext>()
  ctx.set('customerId', customerId)
  ctx.set('messageId', messageId)
  return ctx
}

function requireValue(ctx: ContextLike, key: keyof ChannelContext, error: string): string {
  const value = ctx?.get(key)
  if (typeof value !== 'string' || value.length === 0) throw new Error(error)
  return value
}

/** Reads the verified customer id. Throws rather than guessing when it is missing. */
export const requireCustomerId = (ctx: ContextLike) => requireValue(ctx, 'customerId', 'No verified customer on this request.')

/** Reads the verified inbound message id. Quotes and orders are tied to it, so it is never optional. */
export const requireMessageId = (ctx: ContextLike) => requireValue(ctx, 'messageId', 'No verified message id on this request.')
