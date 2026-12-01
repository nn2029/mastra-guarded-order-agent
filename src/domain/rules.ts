// The ordering rules. Plain functions: the model never decides what a valid order is.
import { findMenuItem, type OrderLine } from './store'

export const MAX_QTY_PER_ITEM = 10
export const MIN_ORDER_KOBO = 300_000 // ₦3,000

export type PricedOrder =
  | { ok: true; lines: OrderLine[]; totalKobo: number }
  | { ok: false; errors: string[] }

export function priceOrder(requested: OrderLine[]): PricedOrder {
  const errors: string[] = []
  const merged = new Map<string, number>()

  for (const { itemId, qty } of requested) {
    merged.set(itemId, (merged.get(itemId) ?? 0) + qty)
  }
  if (merged.size === 0) errors.push('The order has no items.')

  let totalKobo = 0
  for (const [itemId, qty] of merged) {
    const item = findMenuItem(itemId)
    if (!item) {
      errors.push(`"${itemId}" is not on the menu.`)
      continue
    }
    if (!item.available) errors.push(`${item.name} is not available today.`)
    if (!Number.isInteger(qty) || qty < 1 || qty > MAX_QTY_PER_ITEM) {
      errors.push(`${item.name}: quantity must be a whole number from 1 to ${MAX_QTY_PER_ITEM}.`)
    }
    totalKobo += item.priceKobo * qty
  }

  if (errors.length === 0 && totalKobo < MIN_ORDER_KOBO) {
    errors.push(`The minimum order is ₦${MIN_ORDER_KOBO / 100}.`)
  }
  if (errors.length > 0) return { ok: false, errors }

  return {
    ok: true,
    lines: [...merged].map(([itemId, qty]) => ({ itemId, qty })),
    totalKobo,
  }
}
