import type { ProcessOutputStepArgs, Processor } from '@mastra/core/processors'
import { latestQuote } from '../../domain/store'

const STATES_PRICE = /₦\s?\d/
const ASKS_TO_CONFIRM =
  /\b(reply|say|type|send|respond)\b[^.!?\n]{0,20}\byes\b|\bconfirm\b|\b(shall|should|can) I (place|order|go ahead)\b|\bwant me to (place|order|go ahead)\b/i

/**
 * Runs after each model step, before any reply is sent. A customer can only confirm a quote that
 * code has saved. If the model writes a price and asks for a yes without a saved quote, the step
 * is sent back once with that as feedback, so the model calls quote-order instead. If it still
 * doesn't, the reply goes out without the "Not placed yet" line, and a later yes is quoted again.
 */
export class QuoteThroughTool implements Processor {
  readonly id = 'quote-through-tool'

  processOutputStep({ text, toolCalls, requestContext, retryCount, abort, messages }: ProcessOutputStepArgs) {
    if (toolCalls?.length || !text || !STATES_PRICE.test(text) || !ASKS_TO_CONFIRM.test(text)) return messages
    if (latestQuote(String(requestContext?.get('customerId') ?? ''))?.status === 'pending') return messages
    if (retryCount >= 1) return messages
    return abort(
      'You wrote a price and asked the customer to confirm, but there is no saved quote. Call quote-order with the items and quantities instead of writing the quote yourself.',
      { retry: true },
    )
  }
}
