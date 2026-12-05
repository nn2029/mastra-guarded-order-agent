import type { ProcessOutputResultArgs, Processor } from '@mastra/core/processors'
import { ordersFor, ordersPlacedIn } from '../../domain/store'

const ORDER_ID = /\bord_\d+\b/g

// Ways a reply can tell a customer their order went through. This is a backstop, not the main
// guarantee: the confirmation the customer relies on is written by code (see channel.ts), and a
// pending quote is always shown as "Not placed yet".
const CLAIMS = [
  /\b(order|it|that|this|everything)\b[^.!?\n]{0,40}?\b(has been|have been|['’]s been|is|was|are|['’]s)\s+(now\s+)?(placed|confirmed|booked|submitted|received|processed|on (its|the) way|being (prepared|cooked|made))\b/i,
  /\bI(?:['’]ve| have| just)?\s+(?:now\s+)?(?:placed|booked|submitted)\b/i,
  /\b(?:order|ord_\d+)\s+(?:is\s+)?(?:placed|confirmed|booked|submitted)\b/i,
  /\bon (?:its|the) way\b/i,
  /\b(?:sent|passed)\s+(?:it|this|that|your order)\s+(?:on\s+)?to the kitchen\b/i,
  /\bkitchen (?:has|got|is preparing) (?:it|that|your order)\b/i,
  /\bput (?:it|that|this|your order) through\b/i,
]
// Words that make what follows conditional: "once it is confirmed I'll place it" is not a claim.
const CONDITIONAL = /\b(once|when|if|after|until|as soon as|before)\b/i

/** True when the reply states, rather than asks or makes conditional, that an order went through. */
export function claimsPlacement(text: string): boolean {
  return text
    .split(/(?<=[.!?\n])\s*/)
    .filter(sentence => !sentence.trim().endsWith('?'))
    .map(sentence => sentence.split(CONDITIONAL)[0])
    .some(prefix => CLAIMS.some(re => re.test(prefix)))
}

/**
 * Runs after the model, before anything is sent. It stops a reply that:
 * - mentions an order id that isn't one of this customer's orders (made up, or someone else's), or
 * - says an order went through when none was placed in this turn, unless it is talking about one
 *   of the customer's existing orders by id.
 * It checks the store, not the model's own account of which tools it called.
 */
export class UnbackedClaimGuard implements Processor {
  readonly id = 'unbacked-claim-guard'

  processOutputResult({ messages, result, requestContext, abort }: ProcessOutputResultArgs) {
    const customerId = String(requestContext?.get('customerId') ?? '')
    const messageId = String(requestContext?.get('messageId') ?? '')

    const mentioned = result.text.match(ORDER_ID) ?? []
    const own = new Set(ordersFor(customerId).map(o => o.id))
    if (mentioned.some(id => !own.has(id))) abort('unknown-order-id')

    const placedThisTurn = ordersPlacedIn(customerId, messageId).length > 0
    if (!placedThisTurn && mentioned.length === 0 && claimsPlacement(result.text)) abort('unbacked-order-claim')
    return messages
  }
}
