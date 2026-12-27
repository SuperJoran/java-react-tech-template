import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockFetch, on, problem } from '../test/mockFetch'
import { renderAt } from '../test/renderAt'

const id = '0b6f5a52-2f4e-4d8e-9a43-6a3c1f2b7e10'
const mug = { id, name: 'Coffee mug', description: 'Big', price: 12.5, stock: 7 }
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

describe('ProductDetailPage', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('opens a product via a deep link', async () => {
    mockFetch(on(`GET /api/products/${id}`, { status: 200, body: mug }))
    renderAt(`/products/${id}`)

    expect(screen.getByText('Loading…')).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: 'Coffee mug' })).toBeInTheDocument()
    expect(screen.queryByText('Loading…')).not.toBeInTheDocument()
    expect(screen.getByText('Big')).toBeInTheDocument()
    expect(screen.getByText('12.50')).toBeInTheDocument()
    expect(screen.getByTestId('stock')).toHaveTextContent('7')
    expect(screen.getByRole('link', { name: '← Back to products' })).toHaveAttribute('href', '/products')
  })

  it('refreshes the stock after an order', async () => {
    let stock = 7
    const { calls } = mockFetch(
      on(`GET /api/products/${id}`, () => ({ status: 200, body: { ...mug, stock } })),
      on('POST /api/orders', () => {
        stock -= 2
        return { status: 201, body: { id: 'c2a1f0de-3b47-4f1c-9d8e-5e6f7a8b9c0d', total: 25 } }
      }),
    )
    renderAt(`/products/${id}`)
    await screen.findByRole('heading', { name: 'Coffee mug' })

    const user = userEvent.setup()
    await user.clear(screen.getByLabelText('Quantity'))
    await user.type(screen.getByLabelText('Quantity'), '2')
    await user.click(screen.getByRole('button', { name: 'Place order' }))

    expect(await screen.findByRole('status')).toHaveTextContent('Order placed')
    expect(calls).toHaveLength(2)
    await screen.findByText('5', { selector: '[data-testid="stock"]' }, { timeout: 2000 })
    expect(screen.getByRole('status')).toHaveTextContent('Order placed')
  })

  it('shows the problem detail for an unknown product at once', async () => {
    const { calls } = mockFetch(on(`GET /api/products/${id}`, problem(404, 'Not Found', `Product ${id} not found`)))
    renderAt(`/products/${id}`)

    expect(await screen.findByRole('alert')).toHaveTextContent(`Product ${id} not found`)
    expect(screen.getByRole('heading', { level: 1, name: 'Product' })).toBeInTheDocument()
    expect(calls).toHaveLength(1)
    expect(screen.queryByText('Loading…')).not.toBeInTheDocument()
    expect(screen.queryByRole('form')).not.toBeInTheDocument()
  })

  it('waits after CreateProduct until the storefront has the product', async () => {
    let gets = 0
    mockFetch(
      on('POST /api/products', { status: 201, body: { id } }),
      on(`GET /api/products/${id}`, () =>
        ++gets < 3
          ? problem(404, 'Product not found', `Product ${id} does not exist`)
          : { status: 200, body: { ...mug, description: '' } },
      ),
    )
    renderAt('/products/new')

    const user = userEvent.setup()
    await user.type(screen.getByLabelText('Name'), 'Coffee mug')
    await user.type(screen.getByLabelText('Price'), '12.5')
    await user.click(screen.getByRole('button', { name: 'Create product' }))

    expect(await screen.findByRole('heading', { name: 'Coffee mug' }, { timeout: 2000 })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(gets).toBe(3)
  })
  it('refreshes the stock once after two quick orders', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setTimeout', 'clearTimeout'] })
    const { calls } = mockFetch(
      on(`GET /api/products/${id}`, { status: 200, body: mug }),
      on('POST /api/orders', { status: 201, body: { id: 'c2a1f0de-3b47-4f1c-9d8e-5e6f7a8b9c0d', total: 12.5 } }),
    )
    const callsOf = (method: string) => calls.filter((call) => call.method === method)
    renderAt(`/products/${id}`)
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

    await user.click(await screen.findByRole('button', { name: 'Place order' }))
    await screen.findByRole('status')
    await wait(200)
    await user.click(screen.getByRole('button', { name: 'Place order' }))
    await waitFor(() => expect(callsOf('POST')).toHaveLength(2))
    await screen.findByRole('status')
    await wait(400)
    expect(callsOf('GET')).toHaveLength(1)

    await wait(1000)
    expect(callsOf('GET')).toHaveLength(2)
  })
})
