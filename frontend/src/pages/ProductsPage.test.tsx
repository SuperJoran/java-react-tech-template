import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { mockFetch, on } from '../test/mockFetch'
import { renderAt } from '../test/renderAt'

const mug = { id: '0b6f5a52-2f4e-4d8e-9a43-6a3c1f2b7e10', name: 'Coffee mug', price: 12.5, stock: 7 }
const teapot = { id: '5d0c3b1e-7a55-4c57-8f0e-2b9d4e6a1c33', name: 'Teapot', price: 30, stock: 0 }

describe('ProductsPage', () => {
  it('lists the products and marks the ones that are out of stock', async () => {
    mockFetch(on('GET /api/products', { status: 200, body: { products: [mug, teapot] } }))
    renderAt('/products')

    const row = await screen.findByRole('row', { name: 'Coffee mug 12.50 7' })
    expect(within(row).getByRole('link', { name: 'Coffee mug' })).toHaveAttribute('href', `/products/${mug.id}`)
    expect(screen.getByRole('cell', { name: '7' })).not.toHaveClass('out-of-stock')
    expect(screen.getByRole('cell', { name: '0' })).toHaveClass('out-of-stock')
    expect(screen.queryByText('No products yet.')).not.toBeInTheDocument()
    expect(screen.queryByText('Loading…')).not.toBeInTheDocument()
  })

  it('says that it is loading, and then that there are no products', async () => {
    mockFetch(on('GET /api/products', { status: 200, body: { products: [] } }))
    renderAt('/products')

    expect(screen.getByText('Loading…')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Refresh' })).toBeDisabled()

    expect(await screen.findByText('No products yet.')).toBeInTheDocument()
    expect(screen.queryByText('Loading…')).not.toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  it('shows an error, and the products after a refresh', async () => {
    let online = false
    mockFetch(
      on('GET /api/products', () => {
        if (!online) {
          throw new TypeError('Failed to fetch')
        }
        return { status: 200, body: { products: [mug] } }
      }),
    )
    renderAt('/products')

    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to fetch')
    expect(screen.queryByText('Loading…')).not.toBeInTheDocument()

    online = true
    await userEvent.setup().click(screen.getByRole('button', { name: 'Refresh' }))

    expect(await screen.findByRole('link', { name: 'Coffee mug' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('keeps the products visible during a refresh', async () => {
    let stock = 7
    mockFetch(on('GET /api/products', () => ({ status: 200, body: { products: [{ ...mug, stock }] } })))
    renderAt('/products')
    await screen.findByRole('cell', { name: '7' })

    stock = 6
    await userEvent.setup().click(screen.getByRole('button', { name: 'Refresh' }))

    expect(screen.getByRole('link', { name: 'Coffee mug' })).toBeInTheDocument()
    expect(screen.queryByText('Loading…')).not.toBeInTheDocument()
    expect(await screen.findByRole('cell', { name: '6' })).toBeInTheDocument()

    stock = 5
    await userEvent.setup().click(screen.getByRole('button', { name: 'Refresh' }))
    expect(await screen.findByRole('cell', { name: '5' })).toBeInTheDocument()
  })
})
