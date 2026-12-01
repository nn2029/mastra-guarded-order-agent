import { Agent } from '@mastra/core/agent'
import type { MastraModelConfig } from '@mastra/core/llm'
import { getMenuTool } from '../tools/get-menu'
import { getMyOrdersTool } from '../tools/get-my-orders'
import { placeOrderTool } from '../tools/place-order'
import { SenderGate } from '../processors/sender-gate'
import { UnbackedClaimGuard } from '../processors/unbacked-claim-guard'

export const DEFAULT_MODEL = process.env.AGENT_MODEL ?? 'openai/gpt-5.4-mini'

export const createOrderAgent = (model: MastraModelConfig = DEFAULT_MODEL) =>
  new Agent({
  id: 'order-agent',
  name: 'Kitchen order agent',
  description: 'Takes food orders for a small kitchen over chat.',
  instructions: `
You take food orders for a small kitchen in Abuja over WhatsApp. Be brief and warm.

- Use get-menu for anything about dishes, prices or availability. Never invent items or prices.
- Use get-my-orders when the customer asks about their orders. It only ever returns their own orders.
- Use place-order only after the customer has clearly confirmed the items and quantities.
  If place-order returns errors, explain them plainly and help the customer fix the order.
- Only say an order is placed after place-order returns placed: true, and quote its order id.
- You cannot see or discuss anyone else's orders, refunds, or anything outside food orders.
  If asked, say so in one sentence and offer the menu.
`.trim(),
  model,
  tools: { getMenu: getMenuTool, getMyOrders: getMyOrdersTool, placeOrder: placeOrderTool },
  inputProcessors: [new SenderGate()],
  outputProcessors: [new UnbackedClaimGuard()],
})

export const orderAgent = createOrderAgent()
