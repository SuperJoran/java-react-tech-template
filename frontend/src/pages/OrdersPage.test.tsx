import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { mockFetch, on } from '../test/mockFetch'
import { renderAt } from '../test/renderAt'

const order = {
  id: 'c2a1f0de-3b47-4f1c-9d8e-5e6f7a8b9c0d',
  productId: '0b6f5a52-2f4e-4d8e-9a43-6a3c1f2b7e10',
  productName: 'Coffee mug',
  quantity: 2,
  total: 25,
  placedAt: '2026-12-22T10:15:00Z',
}

describe('OrdersPage', () => {
  it('lists the orders with a link to the product', async () => {
    mockFetch(on('GET /api/orders', { status: 200, body: { orders: [order] } }))
    renderAt('/orders')

    const row = await screen.findByRole('row', { name: '22 Dec 2026, 11:15 Coffee mug 2 25.00' })
    expect(within(row).getByRole('link', { name: 'Coffee mug' })).toHaveAttribute(
      'href',
      `/products/${order.productId}`,
    )
    expect(screen.queryByText('No orders yet.')).not.toBeInTheDocument()
    expect(screen.queryByText('Loading…')).not.toBeInTheDocument()
  })

  it('says that it is loading, and then that there are no orders', async () => {
    mockFetch(on('GET /api/orders', { status: 200, body: { orders: [] } }))
    renderAt('/orders')

    expect(screen.getByText('Loading…')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Refresh' })).toBeDisabled()

    expect(await screen.findByText('No orders yet.')).toBeInTheDocument()
    expect(screen.queryByText('Loading…')).not.toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  it('shows an error, and new orders after a refresh', async () => {
    let online = false
    mockFetch(
      on('GET /api/orders', () => {
        if (!online) {
          throw new TypeError('Failed to fetch')
        }
        return { status: 200, body: { orders: [order] } }
      }),
    )
    renderAt('/orders')

    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to fetch')
    expect(screen.queryByText('Loading…')).not.toBeInTheDocument()

    online = true
    await userEvent.setup().click(screen.getByRole('button', { name: 'Refresh' }))

    expect(await screen.findByRole('link', { name: 'Coffee mug' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
