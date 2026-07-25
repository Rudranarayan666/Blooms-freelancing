import { NextResponse } from 'next/server'
import { createOrder } from '@/lib/orders'
import { getCustomerSession } from '@/lib/customer-auth'

export async function POST(req: Request) {
  try {
    const session = await getCustomerSession()
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const data = await req.json()
    const { items, subtotal, customer } = data

    if (!items || items.length === 0) {
      return NextResponse.json({ error: 'Cart is empty' }, { status: 400 })
    }

    const order = await createOrder({
      items,
      subtotal,
      customer,
      paymentMethod: 'cod', // Hardcoded to cash on delivery for now
    })

    return NextResponse.json({ orderNumber: order.orderNumber })
  } catch (err) {
    console.error(err)
    return NextResponse.json({ error: 'Failed to create order' }, { status: 500 })
  }
}
