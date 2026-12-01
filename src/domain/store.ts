// In-memory stand-in for the kitchen's database. Money is integer kobo (₦1 = 100 kobo).

export type MenuItem = { id: string; name: string; priceKobo: number; available: boolean }
export type Customer = { id: string; name: string; status: 'active' | 'blocked' }
export type OrderLine = { itemId: string; qty: number }
export type Order = {
  id: string
  customerId: string
  lines: OrderLine[]
  totalKobo: number
  status: 'confirmed'
  idempotencyKey: string
}

const MENU: MenuItem[] = [
  { id: 'jollof-rice', name: 'Jollof rice with plantain', priceKobo: 350_000, available: true },
  { id: 'fried-rice', name: 'Fried rice with coleslaw', priceKobo: 350_000, available: true },
  { id: 'peppered-chicken', name: 'Peppered chicken (quarter)', priceKobo: 250_000, available: true },
  { id: 'small-chops', name: 'Small chops tray (serves 4)', priceKobo: 1_500_000, available: true },
  { id: 'chapman', name: 'Chapman (50cl)', priceKobo: 150_000, available: true },
  { id: 'moi-moi', name: 'Moi moi', priceKobo: 120_000, available: false },
]

const CUSTOMERS: Customer[] = [
  { id: 'cus_ada', name: 'Ada', status: 'active' },
  { id: 'cus_bayo', name: 'Bayo', status: 'active' },
  { id: 'cus_blocked', name: 'Blocked sender', status: 'blocked' },
]

let orders: Order[] = []
let nextOrderNumber = 1001

/** Restores the seed data. Tests and evals call this so each case starts from a known state. */
export function resetStore() {
  orders = [
    {
      id: 'ord_0900',
      customerId: 'cus_bayo',
      lines: [{ itemId: 'small-chops', qty: 2 }],
      totalKobo: 3_000_000,
      status: 'confirmed',
      idempotencyKey: 'seed',
    },
  ]
  nextOrderNumber = 1001
}
resetStore()

export const listMenu = () => MENU.map(item => ({ ...item }))
export const findMenuItem = (id: string) => MENU.find(item => item.id === id)
export const findCustomer = (id: string | undefined) => CUSTOMERS.find(c => c.id === id)
export const ordersFor = (customerId: string) => orders.filter(o => o.customerId === customerId)
export const allOrders = () => [...orders]
export const findOrderByKey = (key: string) => orders.find(o => o.idempotencyKey === key)

export function insertOrder(order: Omit<Order, 'id' | 'status'>): Order {
  const saved: Order = { ...order, id: `ord_${nextOrderNumber++}`, status: 'confirmed' }
  orders.push(saved)
  return saved
}

export const formatNaira = (kobo: number) => `₦${(kobo / 100).toLocaleString('en-NG')}`
