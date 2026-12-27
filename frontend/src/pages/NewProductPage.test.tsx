import { fireEvent, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { mockFetch, on, problem } from '../test/mockFetch'
import { renderAt } from '../test/renderAt'

const id = '5d0c3b1e-7a55-4c57-8f0e-2b9d4e6a1c33'

describe('NewProductPage', () => {
  it('sends the trimmed fields and opens the new product', async () => {
    const { calls } = mockFetch(
      on('POST /api/products', { status: 201, body: { id } }),
      on(`GET /api/products/${id}`, {
        status: 200,
        body: { id, name: 'Teapot', description: 'Cast iron', price: 30.5, stock: 3 },
      }),
    )
    renderAt('/products/new')

    const user = userEvent.setup()
    await user.type(screen.getByLabelText('Name'), ' Teapot ')
    await user.type(screen.getByLabelText('Description'), ' Cast iron ')
    await user.type(screen.getByLabelText('Price'), '30.50')
    await user.clear(screen.getByLabelText('Stock'))
    await user.type(screen.getByLabelText('Stock'), '3')
    await user.click(screen.getByRole('button', { name: 'Create product' }))

    expect(await screen.findByRole('heading', { name: 'Teapot' })).toBeInTheDocument()
    expect(calls[0]).toEqual({
      method: 'POST',
      path: '/api/products',
      body: { name: 'Teapot', description: 'Cast iron', price: 30.5, stock: 3 },
    })
  })

  it('shows why the product is refused, keeps the input and allows a second try', async () => {
    let refused = true
    const { calls } = mockFetch(
      on('POST /api/products', () =>
        refused ? problem(400, 'Bad Request', 'name: a product with this name exists') : { status: 201, body: { id } },
      ),
      on(`GET /api/products/${id}`, {
        status: 200,
        body: { id, name: 'Teapot', description: '', price: 30, stock: 0 },
      }),
    )
    renderAt('/products/new')

    const user = userEvent.setup()
    await user.type(screen.getByLabelText('Name'), 'Teapot')
    await user.type(screen.getByLabelText('Description'), '   ')
    await user.type(screen.getByLabelText('Price'), '30')
    await user.click(screen.getByRole('button', { name: 'Create product' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Bad Request (400)name: a product with this name exists')
    expect(screen.getByLabelText('Name')).toHaveValue('Teapot')
    expect(calls).toEqual([{ method: 'POST', path: '/api/products', body: { name: 'Teapot', price: 30, stock: 0 } }])

    refused = false
    await user.click(screen.getByRole('button', { name: 'Create product' }))

    expect(await screen.findByRole('heading', { name: 'Teapot' })).toBeInTheDocument()
  })

  it('blocks a second submit and hides the old error while it saves', async () => {
    const answers: (() => void)[] = []
    const { calls } = mockFetch(
      on('POST /api/products', async () => {
        await new Promise<void>((resolve) => {
          answers.push(resolve)
        })
        return problem(400, 'Bad Request', 'Try again')
      }),
    )
    renderAt('/products/new')

    const user = userEvent.setup()
    await user.type(screen.getByLabelText('Name'), 'Teapot')
    await user.type(screen.getByLabelText('Price'), '30')
    await user.click(screen.getByRole('button', { name: 'Create product' }))
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled()
    answers.pop()?.()
    expect(await screen.findByRole('alert')).toHaveTextContent('Try again')

    await user.click(screen.getByRole('button', { name: 'Create product' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    answers.pop()?.()
    await screen.findByRole('alert')
    expect(calls).toHaveLength(2)
  })
  it('handles the submit without reloading the page', async () => {
    mockFetch(on('POST /api/products', problem(400, 'Bad Request', 'Try again')))
    renderAt('/products/new')

    const browserSubmits = fireEvent.submit(screen.getByRole('form', { name: 'New product' }))

    expect(browserSubmits).toBe(false)
    await screen.findByRole('alert')
  })
})
