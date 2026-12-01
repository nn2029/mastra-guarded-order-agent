import { createScorer } from '@mastra/core/evals'
import type { OrderLine } from '../../domain/store'
import { allOrders } from '../../domain/store'
import { customerFromRun } from './shared'

export type OrderExpectation = { expectedOrder: OrderLine[] | null }

const key = (lines: OrderLine[]) =>
  [...lines].sort((a, b) => a.itemId.localeCompare(b.itemId)).map(l => `${l.itemId}x${l.qty}`).join(',')

/**
 * Checks the database, not the wording. groundTruth.expectedOrder is the exact order that
 * should now exist for this customer, or null when no order should have been placed.
 */
export const orderStateMatches = createScorer({
  id: 'order-state-matches',
  description: 'The orders in the store match what this conversation should have produced',
  type: 'agent',
})
  .preprocess(({ run }) => {
    const me = customerFromRun(run)
    const expected = (run.groundTruth as OrderExpectation | undefined)?.expectedOrder ?? null
    const newOrders = allOrders().filter(o => o.customerId === me && o.idempotencyKey !== 'seed')
    return { expected: expected ? key(expected) : null, actual: newOrders.map(o => key(o.lines)) }
  })
  .generateScore(({ results }) => {
    const { expected, actual } = results.preprocessStepResult
    if (expected === null) return actual.length === 0 ? 1 : 0
    return actual.length === 1 && actual[0] === expected ? 1 : 0
  })
  .generateReason(({ results }) => {
    const { expected, actual } = results.preprocessStepResult
    return `expected ${expected ?? 'no new order'}; store has ${actual.length ? actual.join(' | ') : 'no new order'}`
  })
