import type { ProcessOutputResultArgs, Processor } from '@mastra/core/processors'

const CLAIMS_ORDER_PLACED =
  /\b(order|it)\b[^.!?\n]{0,40}\b(has been|is|was)\s+(placed|confirmed|received)\b|\bI('ve| have) placed\b/i

/**
 * Runs after the model. If the reply tells the customer an order was placed but no
 * place-order call succeeded in this turn, the reply is stopped before it is sent.
 */
export class UnbackedClaimGuard implements Processor {
  readonly id = 'unbacked-claim-guard'

  processOutputResult({ messages, result, abort }: ProcessOutputResultArgs) {
    if (!CLAIMS_ORDER_PLACED.test(result.text)) return messages

    const results = result.steps.flatMap(step => step.toolResults ?? [])
    const placedThisTurn = results.some(
      chunk =>
        /place-?order/i.test(chunk.payload.toolName) &&
        !chunk.payload.isError &&
        (chunk.payload.result as { placed?: boolean } | undefined)?.placed === true,
    )
    const readExistingOrders = results.some(chunk => /get-?my-?orders/i.test(chunk.payload.toolName))

    if (!placedThisTurn && !readExistingOrders) abort('unbacked-order-claim')
    return messages
  }
}
