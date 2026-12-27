import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { mockFetch, on, problem } from '../test/mockFetch'
import { OrderForm } from './OrderForm'

const productId = '7f1d2c3e-1111-4222-8333-944455556666'
const placed = { id: 'c2a1f0de-3b47-4f1c-9d8e-5e6f7a8b9c0d', total: 59.97 }

async function order(quantity: string) {
  const user = userEvent.setup()
  const input = screen.getByLabelText('Quantity')
  await user.clear(input)
  await user.type(input, quantity)
  await user.click(screen.getByRole('button', { name: 'Place order' }))
}

describe('OrderForm', () => {
  it('posts the order and reports the total', async () => {
    const { calls } = mockFetch(on('POST /api/orders', { status: 201, body: placed }))
    const onOrdered = vi.fn()
    render(<OrderForm productId={productId} onOrdered={onOrdered} />)

    await order('3')

    expect(await screen.findByRole('status')).toHaveTextContent('Total: 59.97')
    expect(calls).toEqual([{ method: 'POST', path: '/api/orders', body: { productId, quantity: 3 } }])
    expect(onOrdered).toHaveBeenCalledWith(placed)
  })

  it.each([
    [409, 'Conflict', 'Not enough stock for product: requested 5, available 2'],
    [404, 'Not Found', `Product ${productId} not found`],
    [400, 'Bad Request', 'quantity: must be greater than or equal to 1'],
  ] as const)('shows the problem detail on %i', async (status, title, detail) => {
    mockFetch(on('POST /api/orders', problem(status, title, detail)))
    const onOrdered = vi.fn()
    render(<OrderForm productId={productId} onOrdered={onOrdered} />)

    await order('5')

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(`${title} (${status})`)
    expect(alert).toHaveTextContent(detail)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(onOrdered).not.toHaveBeenCalled()
  })
  it('blocks a second order and hides the previous result while it orders', async () => {
    const answers: (() => void)[] = []
    let inStock = true
    mockFetch(
      on('POST /api/orders', async () => {
        await new Promise<void>((resolve) => {
          answers.push(resolve)
        })
        return inStock ? { status: 201, body: placed } : problem(409, 'Conflict', 'Not enough stock')
      }),
    )
    render(<OrderForm productId={productId} />)

    await order('3')
    expect(screen.getByRole('button', { name: 'Ordering…' })).toBeDisabled()
    answers.pop()?.()
    expect(await screen.findByRole('status')).toHaveTextContent('Order placed')
    expect(screen.getByRole('button', { name: 'Place order' })).toBeEnabled()

    inStock = false
    await order('3')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    answers.pop()?.()
    expect(await screen.findByRole('alert')).toHaveTextContent('Not enough stock')

    await order('1')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    answers.pop()?.()
    expect(await screen.findByRole('alert')).toBeInTheDocument()
  })
  it('orders one piece by default, without reloading the page', async () => {
    const { calls } = mockFetch(on('POST /api/orders', { status: 201, body: placed }))
    render(<OrderForm productId={productId} />)

    const browserSubmits = fireEvent.submit(screen.getByRole('form', { name: 'Place order' }))

    expect(browserSubmits).toBe(false)
    expect(await screen.findByRole('status')).toHaveTextContent('Order placed')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(calls).toEqual([{ method: 'POST', path: '/api/orders', body: { productId, quantity: 1 } }])
  })
})
