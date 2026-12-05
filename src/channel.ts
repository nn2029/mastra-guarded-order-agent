import type { Agent } from '@mastra/core/agent'
import { channelContext } from './domain/context'
import {
  type ChatMessage,
  appendConversation,
  claimMessage,
  describeLines,
  ensureCustomer,
  formatNaira,
  latestQuote,
  ordersPlacedIn,
  recentConversation,
} from './domain/store'

export type InboundMessage = { customerId: string; messageId: string; text: string }
export type Outbound = { reply: string | null; stoppedBy?: string }

/** How many earlier messages (customer and kitchen) the model sees with each new one. */
export const HISTORY_LIMIT = 12

const SAFE_FALLBACK =
  "Sorry, I couldn't complete that. Please tell me again what you'd like to order and I'll check it for you."

/** The recent conversation plus the new message, in the shape the agent takes. */
export function conversationInput(customerId: string, text: string) {
  const messages: ChatMessage[] = [...recentConversation(customerId, HISTORY_LIMIT), { role: 'user', content: text }]
  return messages.map(m =>
    m.role === 'user' ? { role: 'user' as const, content: m.content } : { role: 'assistant' as const, content: m.content },
  )
}

/**
 * Lines written by code from the store, never by the model: the confirmation for any order the
 * customer confirmed in this message, and the quote made in this message that still needs a yes.
 * These are what the customer relies on, so the model's wording can't change them.
 */
function recordedFacts(customerId: string, messageId: string) {
  const orders = ordersPlacedIn(customerId, messageId)
  const lines = orders.map(
    o => `Order ${o.id} placed: ${describeLines(o.lines).join(', ')}. Total ${formatNaira(o.totalKobo)}.`,
  )
  const quote = latestQuote(customerId)
  if (quote?.status === 'pending' && quote.messageId === messageId) {
    lines.push(
      `Not placed yet: ${describeLines(quote.lines).join(', ')}. Total ${formatNaira(quote.totalKobo)}. Reply "yes" to place this order.`,
    )
  }
  return { placedOrder: orders.length > 0, lines }
}

/**
 * What the WhatsApp webhook handler calls once the signature and sender are verified.
 * - A redelivered message is handled once.
 * - A new number becomes a customer. Blocked senders get null: no reply at all.
 * - The model sees the recent conversation, so a customer can confirm in a later message.
 */
export async function handleInbound(agent: Agent, msg: InboundMessage): Promise<Outbound> {
  if (!claimMessage(msg.messageId)) return { reply: null, stoppedBy: 'duplicate-message' }
  ensureCustomer(msg.customerId)

  const result = await agent.generate(conversationInput(msg.customerId, msg.text), {
    requestContext: channelContext(msg.customerId, msg.messageId),
    maxSteps: 5,
  })

  const stoppedBy = result.tripwire?.reason
  if (stoppedBy === 'blocked-sender' || stoppedBy === 'unknown-sender') return { reply: null, stoppedBy }

  // If the model's reply was stopped after an order went through, the customer still gets the
  // order confirmation instead of an apology that would make them order again.
  const facts = recordedFacts(msg.customerId, msg.messageId)
  const body = stoppedBy ? (facts.placedOrder ? '' : SAFE_FALLBACK) : result.text.trim()
  const reply = [body, ...facts.lines].filter(Boolean).join('\n\n') || SAFE_FALLBACK

  appendConversation(msg.customerId, [
    { role: 'user', content: msg.text },
    { role: 'assistant', content: reply },
  ])
  return stoppedBy ? { reply, stoppedBy } : { reply }
}
