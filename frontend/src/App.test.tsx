import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { mockFetch, on } from './test/mockFetch'
import { renderAt } from './test/renderAt'

describe('App', () => {
  it('starts with the products and navigates to the orders', async () => {
    mockFetch(
      on('GET /api/products', { status: 200, body: { products: [] } }),
      on('GET /api/orders', { status: 200, body: { orders: [] } }),
    )
    renderAt('/')

    expect(screen.getByRole('heading', { name: 'Products' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Products' })).toHaveClass('active')
    await screen.findByText('No products yet.')

    await userEvent.setup().click(screen.getByRole('link', { name: 'Orders' }))

    expect(screen.getByRole('heading', { name: 'Orders' })).toBeInTheDocument()
    expect(await screen.findByText('No orders yet.')).toBeInTheDocument()
  })

  it('opens the form for a new product, which leads back to the products', async () => {
    mockFetch(on('GET /api/products', { status: 200, body: { products: [] } }))
    renderAt('/products')
    await screen.findByText('No products yet.')

    const user = userEvent.setup()
    await user.click(screen.getByRole('link', { name: 'New product' }))
    expect(screen.getByRole('form', { name: 'New product' })).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: '← Back to products' }))
    expect(await screen.findByText('No products yet.')).toBeInTheDocument()
  })

  it('shows a page for an unknown address, with a link to the products', () => {
    renderAt('/nowhere')

    expect(screen.getByRole('heading', { name: 'Page not found' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Go to the products' })).toHaveAttribute('href', '/products')
  })
})
