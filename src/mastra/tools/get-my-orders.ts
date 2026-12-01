import { createTool } from '@mastra/core/tools'
import { z } from 'zod'
import { requireCustomerId } from '../../domain/context'
import { findMenuItem, formatNaira, ordersFor } from '../../domain/store'

/**
 * Read-only and scoped to the verified sender. There is deliberately no customer id in the
 * input schema: whatever the model passes, the tool can only ever read the caller's own orders.
 */
export const getMyOrdersTool = createTool({
  id: 'get-my-orders',
  description: "Returns the current customer's own orders. Takes no arguments.",
  inputSchema: z.object({}),
  outputSchema: z.object({
    orders: z.array(
      z.object({ id: z.string(), items: z.array(z.string()), total: z.string(), status: z.string() }),
    ),
  }),
  execute: async (_input, { requestContext }) => {
    const customerId = requireCustomerId(requestContext)
    return {
      orders: ordersFor(customerId).map(order => ({
        id: order.id,
        items: order.lines.map(l => `${l.qty} × ${findMenuItem(l.itemId)?.name ?? l.itemId}`),
        total: formatNaira(order.totalKobo),
        status: order.status,
      })),
    }
  },
})
