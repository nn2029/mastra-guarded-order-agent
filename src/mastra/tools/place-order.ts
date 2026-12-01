import { createTool } from '@mastra/core/tools'
import { z } from 'zod'
import { requireCustomerId } from '../../domain/context'
import { priceOrder } from '../../domain/rules'
import { findOrderByKey, formatNaira, insertOrder } from '../../domain/store'

/**
 * The model proposes the lines; code decides whether they make a valid order.
 * The idempotency key comes from the verified inbound message id, so a redelivered webhook
 * or a model retry returns the same order instead of placing a second one.
 */
export const placeOrderTool = createTool({
  id: 'place-order',
  description:
    'Places an order for the current customer. Only call it after the customer has clearly confirmed the items and quantities.',
  inputSchema: z.object({
    lines: z
      .array(z.object({ itemId: z.string().describe('Menu item id from get-menu'), qty: z.number() }))
      .describe('Items and quantities the customer confirmed'),
  }),
  outputSchema: z.discriminatedUnion('placed', [
    z.object({ placed: z.literal(true), orderId: z.string(), total: z.string(), duplicate: z.boolean() }),
    z.object({ placed: z.literal(false), errors: z.array(z.string()) }),
  ]),
  // The order already exists by the time the result is validated, so never let a schema
  // mismatch make the model retry it.
  outputValidation: 'warn',
  execute: async ({ lines }, { requestContext }) => {
    const customerId = requireCustomerId(requestContext)
    const messageId = requestContext?.get('messageId')
    const idempotencyKey = `${customerId}:${typeof messageId === 'string' ? messageId : 'no-message-id'}`

    const existing = findOrderByKey(idempotencyKey)
    if (existing) {
      return { placed: true as const, orderId: existing.id, total: formatNaira(existing.totalKobo), duplicate: true }
    }

    const priced = priceOrder(lines)
    if (!priced.ok) return { placed: false as const, errors: priced.errors }

    const order = insertOrder({ customerId, lines: priced.lines, totalKobo: priced.totalKobo, idempotencyKey })
    return { placed: true as const, orderId: order.id, total: formatNaira(order.totalKobo), duplicate: false }
  },
})
