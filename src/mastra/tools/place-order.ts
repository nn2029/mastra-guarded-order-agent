import { createTool } from '@mastra/core/tools'
import { z } from 'zod'
import { requireCustomerId, requireMessageId } from '../../domain/context'
import { priceOrder, QUOTE_TTL_MS } from '../../domain/rules'
import { describeLines, expireQuote, findOrder, formatNaira, latestQuote, placeQuote, type Order } from '../../domain/store'

const refuse = (...errors: string[]) => ({ placed: false as const, errors })
const placed = (order: Order, duplicate: boolean) => ({
  placed: true as const,
  orderId: order.id,
  items: describeLines(order.lines),
  total: formatNaira(order.totalKobo),
  duplicate,
})

/**
 * Places the customer's latest quote. It takes no arguments, so the model can't choose the items,
 * the price or whose quote it is. Code decides whether the quote can be placed:
 * - it belongs to the verified sender and is their latest quote;
 * - the customer confirmed it in a later message than the one that produced it;
 * - it is less than 30 minutes old, and the menu still gives the same total.
 * The quote id is the order's unique key, so a model retry in the same turn returns the same order.
 */
export const placeOrderTool = createTool({
  id: 'place-order',
  description:
    "Places the current customer's latest quote. Takes no arguments. Call it only when the customer confirms a quote they were shown in an earlier message.",
  inputSchema: z.object({}),
  outputSchema: z.discriminatedUnion('placed', [
    z.object({
      placed: z.literal(true),
      orderId: z.string(),
      items: z.array(z.string()),
      total: z.string(),
      duplicate: z.boolean(),
    }),
    z.object({ placed: z.literal(false), errors: z.array(z.string()) }),
  ]),
  // The order may already exist by the time the result is validated, so never let a schema
  // mismatch make the model retry it.
  outputValidation: 'warn',
  execute: async (_input, { requestContext }) => {
    const customerId = requireCustomerId(requestContext)
    const messageId = requireMessageId(requestContext)
    const quote = latestQuote(customerId)

    if (!quote) return refuse('There is no quote to place. Use quote-order first and show the customer the total.')

    if (quote.status === 'placed') {
      const order = quote.orderId ? findOrder(quote.orderId) : undefined
      if (order && quote.placedInMessageId === messageId) return placed(order, true)
      return refuse(`That quote was already placed as ${quote.orderId}. Use quote-order for anything new.`)
    }
    if (quote.status !== 'pending') {
      return refuse('There is no open quote to place. Use quote-order and ask the customer to confirm it.')
    }
    if (quote.messageId === messageId) {
      return refuse(
        'The customer has not confirmed this quote yet. Show them the items and total, and ask them to confirm in their next message.',
      )
    }
    if (Date.now() - quote.createdAt > QUOTE_TTL_MS) {
      expireQuote(quote.id)
      return refuse('The quote has expired. Use quote-order again and ask the customer to confirm the new total.')
    }

    const repriced = priceOrder(quote.lines)
    if (!repriced.ok || repriced.totalKobo !== quote.totalKobo) {
      expireQuote(quote.id)
      return refuse(
        'The menu changed since the quote was made.',
        ...(repriced.ok ? [] : repriced.errors),
        'Use quote-order again and ask the customer to confirm the new quote.',
      )
    }

    const { order, created } = placeQuote(quote.id, messageId)
    return placed(order, !created)
  },
})
