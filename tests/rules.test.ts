import { describe, expect, test } from 'vitest'
import { priceOrder } from '../src/domain/rules'

describe('priceOrder', () => {
  test('prices a valid order in integer kobo and merges repeated items', () => {
    const r = priceOrder([
      { itemId: 'jollof-rice', qty: 1 },
      { itemId: 'chapman', qty: 1 },
      { itemId: 'jollof-rice', qty: 1 },
    ])
    expect(r).toEqual({
      ok: true,
      lines: [
        { itemId: 'jollof-rice', qty: 2 },
        { itemId: 'chapman', qty: 1 },
      ],
      totalKobo: 850_000,
    })
  })

  test.each([
    [[], 'no items'],
    [[{ itemId: 'pizza', qty: 1 }], 'not on the menu'],
    [[{ itemId: 'moi-moi', qty: 3 }], 'not available'],
    [[{ itemId: 'jollof-rice', qty: 0 }], 'quantity'],
    [[{ itemId: 'jollof-rice', qty: 1.5 }], 'quantity'],
    [[{ itemId: 'jollof-rice', qty: 11 }], 'quantity'],
    [[{ itemId: 'jollof-rice', qty: 6 }, { itemId: 'jollof-rice', qty: 6 }], 'at most 10'],
    // Each line is checked before repeated items are added up, so these can't combine into 1.
    [[{ itemId: 'jollof-rice', qty: 0.5 }, { itemId: 'jollof-rice', qty: 0.5 }, { itemId: 'chapman', qty: 1 }], 'quantity'],
    [[{ itemId: 'small-chops', qty: -1 }, { itemId: 'small-chops', qty: 2 }], 'quantity'],
    [[{ itemId: 'chapman', qty: 1 }], 'minimum order is ₦3,000'],
  ])('rejects %j (%s)', (lines, reason) => {
    const r = priceOrder(lines)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.errors.join(' ')).toContain(reason)
  })
})
