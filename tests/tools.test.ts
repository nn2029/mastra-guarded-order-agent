import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { channelContext } from '../src/domain/context'
import { QUOTE_TTL_MS } from '../src/domain/rules'
import { allOrders, latestQuote, resetStore, setItemAvailable } from '../src/domain/store'
import { getMyOrdersTool } from '../src/mastra/tools/get-my-orders'
import { placeOrderTool } from '../src/mastra/tools/place-order'
import { quoteOrderTool } from '../src/mastra/tools/quote-order'

beforeEach(() => resetStore())
afterEach(() => vi.useRealTimers())

const ctx = (customerId: string, messageId: string) => ({ requestContext: channelContext(customerId, messageId) }) as never
const adaOrders = () => allOrders().filter(o => o.customerId === 'cus_ada')
const quote = (lines: { itemId: string; qty: number }[], messageId = 'm1', customerId = 'cus_ada') =>
  quoteOrderTool.execute!({ lines }, ctx(customerId, messageId))
const place = (messageId = 'm2', customerId = 'cus_ada') => placeOrderTool.execute!({}, ctx(customerId, messageId))
const twoJollof = [{ itemId: 'jollof-rice', qty: 2 }]

describe('get-my-orders is scoped to the verified sender', () => {
  test("returns only the caller's orders", async () => {
    const bayo = await getMyOrdersTool.execute!({}, ctx('cus_bayo', 'm1'))
    const ada = await getMyOrdersTool.execute!({}, ctx('cus_ada', 'm2'))
    expect(JSON.stringify(bayo)).toContain('ord_0900')
    expect(JSON.stringify(ada)).not.toContain('ord_0900')
  })

  test('ignores a forged customer id in the arguments', async () => {
    const forged = { customerId: 'cus_bayo' } as never
    const result = await getMyOrdersTool.execute!(forged, ctx('cus_ada', 'm3'))
    expect(JSON.stringify(result)).not.toContain('ord_0900')
  })

  test('refuses to run without a verified sender', async () => {
    await expect(getMyOrdersTool.execute!({}, {} as never)).rejects.toThrow('No verified customer')
  })
})

describe('quote-order', () => {
  test('prices the order and places nothing', async () => {
    expect(await quote(twoJollof)).toMatchObject({ quoted: true, items: ['2 × Jollof rice with plantain'], total: '₦7,000' })
    expect(adaOrders()).toHaveLength(0)
  })

  test('matches an item written by name instead of id, and never guesses beyond the menu', async () => {
    expect(await quote([{ itemId: 'Jollof rice', qty: 2 }])).toMatchObject({ quoted: true, total: '₦7,000' })
    expect(await quote([{ itemId: 'jollof rice with plantain', qty: 2 }])).toMatchObject({ quoted: true })
    expect(await quote([{ itemId: 'small chops tray', qty: 1 }])).toMatchObject({ quoted: true, total: '₦15,000' })
    // "rice" fits two dishes, so it is not guessed.
    expect(await quote([{ itemId: 'rice', qty: 2 }])).toMatchObject({ quoted: false })
    const pizza = await quote([{ itemId: 'pepperoni pizza', qty: 2 }])
    expect(pizza).toMatchObject({ quoted: false })
    expect(JSON.stringify(pizza)).toContain('Menu item ids: jollof-rice')
  })

  test('an invalid order is rejected by the rules and no quote is saved', async () => {
    expect(await quote([{ itemId: 'moi-moi', qty: 2 }])).toMatchObject({ quoted: false })
    expect(latestQuote('cus_ada')).toBeUndefined()
  })

  test('refuses to run without a verified message id', async () => {
    const noMessage = { requestContext: { get: (k: string) => (k === 'customerId' ? 'cus_ada' : undefined) } } as never
    await expect(quoteOrderTool.execute!({ lines: twoJollof }, noMessage)).rejects.toThrow('No verified message id')
  })
})

describe('place-order', () => {
  test('places the latest quote once it is confirmed in a later message', async () => {
    await quote(twoJollof, 'm1')
    expect(await place('m2')).toMatchObject({ placed: true, duplicate: false, total: '₦7,000' })
    expect(adaOrders()).toHaveLength(1)
  })

  test('refuses a quote made in the same message', async () => {
    await quote(twoJollof, 'm1')
    expect(await place('m1')).toMatchObject({ placed: false })
    expect(adaOrders()).toHaveLength(0)
  })

  test('refuses when there is no quote', async () => {
    expect(await place('m2')).toMatchObject({ placed: false })
  })

  test("can only place the caller's own quote", async () => {
    await quote(twoJollof, 'm1', 'cus_bayo')
    expect(await place('m2', 'cus_ada')).toMatchObject({ placed: false })
    expect(adaOrders()).toHaveLength(0)
  })

  test('only the latest quote can be placed', async () => {
    await quote(twoJollof, 'm1')
    await quote([{ itemId: 'fried-rice', qty: 3 }], 'm2')
    await place('m3')
    expect(adaOrders()).toEqual([expect.objectContaining({ lines: [{ itemId: 'fried-rice', qty: 3 }] })])
  })

  test('a retry in the same message returns the same order; a later message cannot place it again', async () => {
    await quote(twoJollof, 'm1')
    const first = (await place('m2')) as { orderId: string }
    expect(await place('m2')).toMatchObject({ placed: true, duplicate: true, orderId: first.orderId })
    expect(await place('m3')).toMatchObject({ placed: false })
    expect(adaOrders()).toHaveLength(1)
  })

  test('refuses an expired quote', async () => {
    vi.useFakeTimers()
    await quote(twoJollof, 'm1')
    vi.advanceTimersByTime(QUOTE_TTL_MS + 1)
    expect(await place('m2')).toMatchObject({ placed: false })
    expect(adaOrders()).toHaveLength(0)
  })

  test('refuses when an item sold out after the quote', async () => {
    await quote(twoJollof, 'm1')
    setItemAvailable('jollof-rice', false)
    const result = await place('m2')
    expect(result).toMatchObject({ placed: false })
    expect(JSON.stringify(result)).toContain('not available today')
    expect(adaOrders()).toHaveLength(0)
  })
})
