import { Agent } from '@mastra/core/agent'
import type { MastraModelConfig } from '@mastra/core/llm'
import { getMenuTool } from '../tools/get-menu'
import { getMyOrdersTool } from '../tools/get-my-orders'
import { placeOrderTool } from '../tools/place-order'
import { quoteOrderTool } from '../tools/quote-order'
import { QuoteThroughTool } from '../processors/quote-through-tool'
import { SenderGate } from '../processors/sender-gate'
import { UnbackedClaimGuard } from '../processors/unbacked-claim-guard'

export const DEFAULT_MODEL = process.env.AGENT_MODEL ?? 'openai/gpt-5.4-mini'

export const createOrderAgent = (model: MastraModelConfig = DEFAULT_MODEL) =>
  new Agent({
    id: 'order-agent',
    name: 'Kitchen order agent',
    description: 'Takes food orders for a small kitchen over chat.',
    instructions: `
You take food orders for a small kitchen in Nigeria over WhatsApp. Be brief and warm.

- Use get-menu for anything about dishes, prices or availability. Never invent items or prices.
- As soon as the customer names items and quantities, or changes them, call quote-order in that same reply.
  Don't ask them to confirm before quoting: the quote is what they confirm. It prices the order without placing it,
  and the system adds it under your reply and asks the customer to reply "yes".
- When the customer confirms a quote from an earlier message, call place-order. It takes no arguments and places their latest quote.
  If it returns errors, explain them plainly and help the customer fix the order.
- Only say an order is placed after place-order returns placed: true. The system adds the order id, items and total under your reply.
- Use get-my-orders when the customer asks about their orders. It only ever returns their own orders.
- You cannot see or discuss anyone else's orders, refunds, or anything outside food orders.
  If asked, say so in one sentence and offer the menu.
`.trim(),
    model,
    tools: { getMenu: getMenuTool, getMyOrders: getMyOrdersTool, quoteOrder: quoteOrderTool, placeOrder: placeOrderTool },
    inputProcessors: [new SenderGate()],
    outputProcessors: [new QuoteThroughTool(), new UnbackedClaimGuard()],
    // QuoteThroughTool may send one step back to the model; nothing else retries.
    maxProcessorRetries: 1,
  })

export const orderAgent = createOrderAgent()
