// In-memory stand-in for the kitchen's database. Money is integer kobo (₦1 = 100 kobo).
//
// Every write below is a synchronous function, so it runs as one step with nothing in between,
// the way a single SQL statement or transaction would. The comments name the constraint or
// statement each one stands in for. Reads return copies, so callers can't change stored records.

export type MenuItem = { id: string; name: string; priceKobo: number; available: boolean }
export type Customer = { id: string; name: string | null; status: 'active' | 'blocked' }
export type OrderLine = { itemId: string; qty: number }
export type Order = {
  id: string
  customerId: string
  lines: OrderLine[]
  totalKobo: number
  status: 'confirmed'
  /** Unique. The quote id the order was placed from, so one quote can only ever become one order. */
  idempotencyKey: string
  /** The inbound message in which the customer confirmed it. */
  messageId: string
}
export type Quote = {
  id: string
  customerId: string
  lines: OrderLine[]
  totalKobo: number
  /** The inbound message the quote was made in. It can only be confirmed in a later one. */
  messageId: string
  createdAt: number
  status: 'pending' | 'superseded' | 'expired' | 'placed'
  orderId?: string
  placedInMessageId?: string
}
export type ChatMessage = { role: 'user' | 'assistant'; content: string }

const SEED_MENU: MenuItem[] = [
  { id: 'jollof-rice', name: 'Jollof rice with plantain', priceKobo: 350_000, available: true },
  { id: 'fried-rice', name: 'Fried rice with coleslaw', priceKobo: 350_000, available: true },
  { id: 'peppered-chicken', name: 'Peppered chicken (quarter)', priceKobo: 250_000, available: true },
  { id: 'small-chops', name: 'Small chops tray (serves 4)', priceKobo: 1_500_000, available: true },
  { id: 'chapman', name: 'Chapman (50cl)', priceKobo: 150_000, available: true },
  { id: 'moi-moi', name: 'Moi moi', priceKobo: 120_000, available: false },
]

const SEED_CUSTOMERS: Customer[] = [
  { id: 'cus_ada', name: 'Ada', status: 'active' },
  { id: 'cus_bayo', name: 'Bayo', status: 'active' },
  { id: 'cus_blocked', name: 'Blocked sender', status: 'blocked' },
]

let menu: MenuItem[] = []
let customers: Customer[] = []
let orders: Order[] = []
let quotes: Quote[] = []
let conversations = new Map<string, ChatMessage[]>()
let seenMessages = new Set<string>()
let nextOrderNumber = 1001
let nextQuoteNumber = 1

const copy = <T>(value: T): T => structuredClone(value)

/** Restores the seed data. Tests and evals call this so each case starts from a known state. */
export function resetStore() {
  menu = copy(SEED_MENU)
  customers = copy(SEED_CUSTOMERS)
  orders = [
    {
      id: 'ord_0900',
      customerId: 'cus_bayo',
      lines: [{ itemId: 'small-chops', qty: 2 }],
      totalKobo: 3_000_000,
      status: 'confirmed',
      idempotencyKey: 'seed',
      messageId: 'seed',
    },
  ]
  quotes = []
  conversations = new Map()
  seenMessages = new Set()
  nextOrderNumber = 1001
  nextQuoteNumber = 1
}
resetStore()

// Menu

export const listMenu = () => copy(menu)
export const findMenuItem = (id: string) => {
  const item = menu.find(i => i.id === id)
  return item && copy(item)
}
/**
 * Matches what the model wrote to a menu item: the id itself, or a loose form of the id or menu name
 * ("Jollof rice", "small chops tray" for "Small chops tray (serves 4)"). It only matches when exactly
 * one item fits, so it never guesses between two dishes; anything else is left for the rules to reject.
 */
export function resolveMenuItemId(ref: string): string {
  if (menu.some(i => i.id === ref)) return ref
  const slug = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  const wanted = slug(ref)
  if (!wanted) return ref
  const fits = menu.filter(i => {
    const name = slug(i.name)
    return i.id === wanted || name === wanted || name.startsWith(`${wanted}-`) || wanted.startsWith(`${i.id}-`)
  })
  return fits.length === 1 ? fits[0].id : ref
}

/** The owner's console: mark a dish available or sold out. */
export function setItemAvailable(itemId: string, available: boolean) {
  const item = menu.find(i => i.id === itemId)
  if (item) item.available = available
}

export const formatNaira = (kobo: number) => `₦${(kobo / 100).toLocaleString('en-NG')}`
export const describeLines = (lines: OrderLine[]) =>
  lines.map(l => `${l.qty} × ${menu.find(i => i.id === l.itemId)?.name ?? l.itemId}`)

// Customers

export const findCustomer = (id: string | undefined) => {
  const customer = customers.find(c => c.id === id)
  return customer && copy(customer)
}

/**
 * A new verified number becomes an active customer on its first message.
 * SQL: INSERT INTO customers (id, status) VALUES ($1, 'active') ON CONFLICT (id) DO NOTHING.
 * An existing record, including a blocked one, is left exactly as it is.
 */
export function ensureCustomer(id: string): Customer {
  let customer = customers.find(c => c.id === id)
  if (!customer) {
    customer = { id, name: null, status: 'active' }
    customers.push(customer)
  }
  return copy(customer)
}

// Inbound messages

/**
 * Records an inbound message id and returns false if it was already recorded, so a redelivered
 * webhook is handled once. SQL: INSERT INTO inbound_messages (id) VALUES ($1) ON CONFLICT DO NOTHING
 * RETURNING id.
 */
export function claimMessage(messageId: string): boolean {
  if (seenMessages.has(messageId)) return false
  seenMessages.add(messageId)
  return true
}

/** What the customer and the kitchen actually exchanged. Only replies that were sent are kept. */
export function appendConversation(customerId: string, messages: ChatMessage[]) {
  conversations.set(customerId, [...(conversations.get(customerId) ?? []), ...copy(messages)])
}
export const recentConversation = (customerId: string, limit: number): ChatMessage[] =>
  copy((conversations.get(customerId) ?? []).slice(-limit))

// Quotes

/**
 * Saves a priced quote and supersedes the customer's earlier pending quotes, so only the latest
 * quote the customer was shown can ever be confirmed.
 */
export function createQuote(input: Pick<Quote, 'customerId' | 'lines' | 'totalKobo' | 'messageId'>): Quote {
  for (const q of quotes) {
    if (q.customerId === input.customerId && q.status === 'pending') q.status = 'superseded'
  }
  const quote: Quote = { ...copy(input), id: `q_${nextQuoteNumber++}`, createdAt: Date.now(), status: 'pending' }
  quotes.push(quote)
  return copy(quote)
}

export const latestQuote = (customerId: string) => {
  const quote = quotes.filter(q => q.customerId === customerId).at(-1)
  return quote && copy(quote)
}

export function expireQuote(quoteId: string) {
  const quote = quotes.find(q => q.id === quoteId)
  if (quote?.status === 'pending') quote.status = 'expired'
}

/**
 * Turns a pending quote into an order, once. In SQL this is one transaction:
 * INSERT INTO orders (..., idempotency_key) VALUES (..., $quoteId) ON CONFLICT (idempotency_key)
 * DO NOTHING, then UPDATE quotes SET status = 'placed' WHERE id = $quoteId AND status = 'pending'.
 * A second call for the same quote returns the order that already exists.
 */
export function placeQuote(quoteId: string, messageId: string): { order: Order; created: boolean } {
  const existing = orders.find(o => o.idempotencyKey === quoteId)
  if (existing) return { order: copy(existing), created: false }

  const quote = quotes.find(q => q.id === quoteId)
  if (!quote || quote.status !== 'pending') throw new Error(`Quote ${quoteId} is not pending.`)

  const order: Order = {
    id: `ord_${nextOrderNumber++}`,
    customerId: quote.customerId,
    lines: copy(quote.lines),
    totalKobo: quote.totalKobo,
    status: 'confirmed',
    idempotencyKey: quote.id,
    messageId,
  }
  orders.push(order)
  quote.status = 'placed'
  quote.orderId = order.id
  quote.placedInMessageId = messageId
  return { order: copy(order), created: true }
}

// Orders

export const ordersFor = (customerId: string) => copy(orders.filter(o => o.customerId === customerId))
export const allOrders = () => copy(orders)
export const findOrder = (id: string) => {
  const order = orders.find(o => o.id === id)
  return order && copy(order)
}
/** Orders this customer confirmed in this inbound message. */
export const ordersPlacedIn = (customerId: string, messageId: string) =>
  copy(orders.filter(o => o.customerId === customerId && o.messageId === messageId))
