import { createTool } from '@mastra/core/tools'
import { z } from 'zod'
import { requireCustomerId, requireMessageId } from '../../domain/context'
import { priceOrder } from '../../domain/rules'
import { createQuote, describeLines, formatNaira, resolveMenuItemId } from '../../domain/store'

/**
 * Prices what the customer asked for and saves it as a pending quote. Nothing is ordered here.
 * The customer has to confirm the quote in a later message before place-order will place it.
 */
export const quoteOrderTool = createTool({
  id: 'quote-order',
  description:
    'Prices an order for the current customer without placing it. Call it whenever the customer says what they want or changes the order. The customer then has to confirm the quote in their next message.',
  inputSchema: z.object({
    lines: z
      .array(
        z.object({
          itemId: z.string().describe('Menu item id from get-menu'),
          // Whole positive portions only. The rules give the customer-facing limits (1 to 10).
          qty: z.number().int().min(1).describe('Number of portions'),
        }),
      )
      .describe('Items and quantities the customer asked for'),
  }),
  outputSchema: z.discriminatedUnion('quoted', [
    z.object({ quoted: z.literal(true), quoteId: z.string(), items: z.array(z.string()), total: z.string() }),
    z.object({ quoted: z.literal(false), errors: z.array(z.string()) }),
  ]),
  execute: async ({ lines }, { requestContext }) => {
    const customerId = requireCustomerId(requestContext)
    const messageId = requireMessageId(requestContext)

    const priced = priceOrder(lines.map(l => ({ itemId: resolveMenuItemId(l.itemId), qty: l.qty })))
    if (!priced.ok) return { quoted: false as const, errors: priced.errors }

    const quote = createQuote({ customerId, messageId, lines: priced.lines, totalKobo: priced.totalKobo })
    return {
      quoted: true as const,
      quoteId: quote.id,
      items: describeLines(quote.lines),
      total: formatNaira(quote.totalKobo),
    }
  },
})
