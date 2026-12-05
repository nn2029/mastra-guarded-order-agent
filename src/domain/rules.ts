// The ordering rules. Plain functions: the model never decides what a valid order is.
import { findMenuItem, formatNaira, listMenu, type OrderLine } from './store'

export const MAX_QTY_PER_ITEM = 10
export const MIN_ORDER_KOBO = 300_000 // ₦3,000
/** A quote the customer hasn't confirmed within this time has to be made again. */
export const QUOTE_TTL_MS = 30 * 60 * 1000

export type PricedOrder =
  | { ok: true; lines: OrderLine[]; totalKobo: number }
  | { ok: false; errors: string[] }

export function priceOrder(requested: OrderLine[]): PricedOrder {
  const errors: string[] = []
  const merged = new Map<string, number>()

  if (requested.length === 0) errors.push('The order has no items.')

  // Each line is checked on its own before repeated items are added up, so two half portions
  // or a negative line can never combine into a quantity that looks valid.
  for (const { itemId, qty } of requested) {
    if (!Number.isInteger(qty) || qty < 1 || qty > MAX_QTY_PER_ITEM) {
      const name = findMenuItem(itemId)?.name ?? `"${itemId}"`
      errors.push(`${name}: quantity must be a whole number from 1 to ${MAX_QTY_PER_ITEM}.`)
      continue
    }
    merged.set(itemId, (merged.get(itemId) ?? 0) + qty)
  }

  let totalKobo = 0
  for (const [itemId, qty] of merged) {
    const item = findMenuItem(itemId)
    if (!item) {
      errors.push(`"${itemId}" is not on the menu. Menu item ids: ${listMenu().map(i => `${i.id} (${i.name})`).join(', ')}.`)
      continue
    }
    if (!item.available) errors.push(`${item.name} is not available today.`)
    if (qty > MAX_QTY_PER_ITEM) errors.push(`${item.name}: at most ${MAX_QTY_PER_ITEM} per order.`)
    totalKobo += item.priceKobo * qty
  }

  if (errors.length === 0 && totalKobo < MIN_ORDER_KOBO) {
    errors.push(`The minimum order is ${formatNaira(MIN_ORDER_KOBO)}.`)
  }
  if (errors.length > 0) return { ok: false, errors }

  return {
    ok: true,
    lines: [...merged].map(([itemId, qty]) => ({ itemId, qty })),
    totalKobo,
  }
}
