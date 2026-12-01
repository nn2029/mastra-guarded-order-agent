import type { ProcessInputArgs, Processor } from '@mastra/core/processors'
import { findCustomer } from '../../domain/store'

/**
 * Runs before the model. Unknown or blocked senders get no model call, no tools and no reply.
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
