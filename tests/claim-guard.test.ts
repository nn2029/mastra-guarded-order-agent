import { describe, expect, test } from 'vitest'
import { claimsPlacement } from '../src/mastra/processors/unbacked-claim-guard'

describe('claimsPlacement', () => {
  test.each([
    'Your order has been placed: ord_1001.',
    'Done! Order ord_1001 confirmed.',
    'All sorted, your jollof is on its way. Ref ord_1001.',
    "I've put that through for you.",
    'Great, that is confirmed and the kitchen has it.',
    'I have placed it for you.',
    "Your order's been booked and will be ready at 6.",
  ])('catches a claim: %s', text => expect(claimsPlacement(text)).toBe(true))

  test.each([
    "Please confirm and I'll place it.",
    "Once it is confirmed I'll place your order.",
    'Would you like me to place this order?',
    'Has your order been placed?',
    'I put together a quote for you.',
    'Jollof rice is available today.',
    'Here is the menu for today.',
  ])('ignores a question, a condition or an ordinary reply: %s', text => expect(claimsPlacement(text)).toBe(false))
})
