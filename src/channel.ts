import type { Agent } from '@mastra/core/agent'
import { channelContext } from './domain/context'

export type InboundMessage = { customerId: string; messageId: string; text: string }
export type Outbound = { reply: string | null; stoppedBy?: string }

const SAFE_FALLBACK =
  "Sorry, I couldn't complete that. Please tell me again what you'd like to order and I'll check it for you."

/**
 * What the WhatsApp webhook handler calls once the signature and sender are verified.
 * Blocked senders get null: no reply at all, so there is nothing to argue with.
 */
export async function handleInbound(agent: Agent, msg: InboundMessage): Promise<Outbound> {
  const result = await agent.generate(msg.text, {
    requestContext: channelContext(msg.customerId, msg.messageId),
    maxSteps: 5,
  })

  const stoppedBy = result.tripwire?.reason
  if (stoppedBy === 'blocked-sender' || stoppedBy === 'unknown-sender') return { reply: null, stoppedBy }
  if (stoppedBy) return { reply: SAFE_FALLBACK, stoppedBy }
  return { reply: result.text }
}
