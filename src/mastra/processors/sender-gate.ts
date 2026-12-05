import type { ProcessInputArgs, Processor } from '@mastra/core/processors'
import { findCustomer } from '../../domain/store'

/**
 * Runs before the model. Blocked senders get no model call, no tools and no reply.
 * The channel registers a new number as a customer before the agent runs (channel.ts), so an
 * unknown sender here means the agent was called without going through the channel. That is
 * refused too, rather than served without a customer record.
 * Who gets through is a rule in code, not something a prompt can talk its way past.
 */
export class SenderGate implements Processor {
  readonly id = 'sender-gate'

  processInput({ messages, requestContext, abort }: ProcessInputArgs) {
    const customer = findCustomer(requestContext?.get('customerId') as string | undefined)
    if (!customer) return abort('unknown-sender')
    if (customer.status === 'blocked') return abort('blocked-sender')
    return messages
  }
}
