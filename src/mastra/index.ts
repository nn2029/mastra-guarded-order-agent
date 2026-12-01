import { Mastra } from '@mastra/core'
import { orderAgent } from './agents/order-agent'
import { noCrossCustomerLeak } from './scorers/no-cross-customer-leak'
import { orderStateMatches } from './scorers/order-state-matches'

export const mastra = new Mastra({
  agents: { orderAgent },
  scorers: { noCrossCustomerLeak, orderStateMatches },
})
