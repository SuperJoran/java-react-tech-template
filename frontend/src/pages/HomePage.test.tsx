import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { mockFetch, on, problem } from '../test/mockFetch'
import { renderAt } from '../test/renderAt'

describe('HomePage', () => {
  it('says that it is loading, and then which backend it is connected to', async () => {
    mockFetch(on('GET /api/app-info', { status: 200, body: { name: 'my-app' } }))
    renderAt('/')

    expect(screen.getByText('Loading…')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Refresh' })).toBeDisabled()

    expect(await screen.findByText('Connected to my-app.')).toBeInTheDocument()
    expect(screen.queryByText('Loading…')).not.toBeInTheDocument()
  })

  it('shows an error, and the backend after a refresh', async () => {
    let online = false
    mockFetch(
      on('GET /api/app-info', () =>
        online ? { status: 200, body: { name: 'my-app' } } : problem(503, 'Unavailable', 'Try again later'),
      ),
    )
    renderAt('/')

    expect(await screen.findByRole('alert')).toHaveTextContent('Unavailable (503)Try again later')
    expect(screen.queryByText('Loading…')).not.toBeInTheDocument()

    online = true
    await userEvent.setup().click(screen.getByRole('button', { name: 'Refresh' }))

    expect(await screen.findByText('Connected to my-app.')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
