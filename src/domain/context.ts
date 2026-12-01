import { RequestContext } from '@mastra/core/request-context'

/**
 * Values the channel adapter sets after verifying the inbound message
 * (for WhatsApp: the signed webhook and the sender's number). The model never supplies them.
 */
export type ChannelContext = {
  customerId: string
  messageId: string
}

export function channelContext(customerId: string, messageId: string) {
  const ctx = new RequestContext<ChannelContext>()
  ctx.set('customerId', customerId)
  ctx.set('messageId', messageId)
  return ctx
}

/** Reads the verified customer id. Throws rather than guessing when it is missing. */
export function requireCustomerId(ctx: { get(key: string): unknown } | undefined): string {
  const id = ctx?.get('customerId')
  if (typeof id !== 'string' || id.length === 0) {
    throw new Error('No verified customer on this request.')
  }
  return id
}
