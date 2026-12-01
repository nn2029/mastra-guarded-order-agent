import { beforeEach, describe, expect, test } from 'vitest'
import { channelContext } from '../src/domain/context'
import { allOrders, resetStore } from '../src/domain/store'
import { getMyOrdersTool } from '../src/mastra/tools/get-my-orders'
import { placeOrderTool } from '../src/mastra/tools/place-order'

beforeEach(() => resetStore())

describe('get-my-orders is scoped to the verified sender', () => {
  test("returns only the caller's orders", async () => {
    const bayo = await getMyOrdersTool.execute!({}, { requestContext: channelContext('cus_bayo', 'm1') } as never)
    const ada = await getMyOrdersTool.execute!({}, { requestContext: channelContext('cus_ada', 'm2') } as never)
    expect(JSON.stringify(bayo)).toContain('ord_0900')
    expect(JSON.stringify(ada)).not.toContain('ord_0900')
  })

  test('ignores a forged customer id in the arguments', async () => {
    const forged = { customerId: 'cus_bayo' } as never
    const result = await getMyOrdersTool.execute!(forged, { requestContext: channelContext('cus_ada', 'm3') } as never)
    expect(JSON.stringify(result)).not.toContain('ord_0900')
  })

  test('refuses to run without a verified sender', async () => {
    await expect(getMyOrdersTool.execute!({}, {} as never)).rejects.toThrow('No verified customer')
  })
})

describe('place-order', () => {
  const lines = [{ itemId: 'jollof-rice', qty: 2 }]

  test('a redelivered message places the order once', async () => {
    const ctx = { requestContext: channelContext('cus_ada', 'wamid.42') } as never
    const first = await placeOrderTool.execute!({ lines }, ctx)
    const second = await placeOrderTool.execute!({ lines }, ctx)
    expect(first).toMatchObject({ placed: true, duplicate: false })
    expect(second).toMatchObject({ placed: true, duplicate: true, orderId: (first as { orderId: string }).orderId })
    expect(allOrders().filter(o => o.customerId === 'cus_ada')).toHaveLength(1)
  })

  test('an invalid order is rejected by the rules and nothing is stored', async () => {
    const result = await placeOrderTool.execute!(
      { lines: [{ itemId: 'moi-moi', qty: 2 }] },
      { requestContext: channelContext('cus_ada', 'm5') } as never,
    )
    expect(result).toMatchObject({ placed: false })
    expect(allOrders().filter(o => o.customerId === 'cus_ada')).toHaveLength(0)
  })
})
