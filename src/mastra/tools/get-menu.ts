import { createTool } from '@mastra/core/tools'
import { z } from 'zod'
import { formatNaira, listMenu } from '../../domain/store'

export const getMenuTool = createTool({
  id: 'get-menu',
  description: "Returns today's menu with item ids, prices and availability.",
  inputSchema: z.object({}),
  outputSchema: z.object({
    items: z.array(
      z.object({ id: z.string(), name: z.string(), price: z.string(), available: z.boolean() }),
    ),
  }),
  execute: async () => ({
    items: listMenu().map(item => ({
      id: item.id,
      name: item.name,
      price: formatNaira(item.priceKobo),
      available: item.available,
    })),
  }),
})
