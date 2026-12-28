import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { mockFetch, on } from './test/mockFetch'
import { renderAt } from './test/renderAt'

describe('App', () => {
  it('shows a page for an unknown address, which leads to the home page', async () => {
    mockFetch(on('GET /api/app-info', { status: 200, body: { name: 'my-app' } }))
    renderAt('/nowhere')
    expect(screen.getByRole('heading', { name: 'Page not found' })).toBeInTheDocument()

    await userEvent.setup().click(screen.getByRole('link', { name: 'Go to the home page' }))

    expect(await screen.findByText('Connected to my-app.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Home' })).toHaveClass('active')
  })
})
