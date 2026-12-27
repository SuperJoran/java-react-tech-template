import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ApiError } from '../api'
import { ErrorMessage } from './ErrorMessage'

describe('ErrorMessage', () => {
  it.each([undefined, null])('shows nothing for %s', (error) => {
    const { container } = render(<ErrorMessage error={error} />)

    expect(container).toBeEmptyDOMElement()
  })

  it('shows the title, status and detail of a backend problem', () => {
    render(<ErrorMessage error={new ApiError(409, { title: 'Conflict', detail: 'Not enough stock' })} />)

    expect(screen.getByRole('alert')).toHaveTextContent('Conflict (409)Not enough stock')
  })

  it('shows the status of a problem without a title and detail', () => {
    render(<ErrorMessage error={new ApiError(409, {})} />)

    expect(screen.getByRole('alert')).toHaveTextContent(/^Error \(409\)$/)
  })

  it.each([
    ['an Error', new Error('Network down'), 'Network down'],
    ['a string', 'Network down', 'Network down'],
    ['any other value', { code: 42 }, 'Unexpected error'],
  ])('shows a readable message for %s', (_, error, message) => {
    render(<ErrorMessage error={error} />)

    expect(screen.getByRole('alert')).toHaveTextContent(`Something went wrong${message}`)
  })
})
