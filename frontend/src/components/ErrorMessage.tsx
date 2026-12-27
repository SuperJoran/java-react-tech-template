import { ApiError } from '../api'

/** Shows an error; for backend problems the Problem `detail` is the main message. */
export function ErrorMessage({ error }: { error: unknown }) {
  if (error === undefined || error === null) {
    return null
  }

  if (error instanceof ApiError) {
    const { title, detail } = error.problem
    return (
      <div role="alert" className="alert alert-error">
        <strong>
          {title ?? 'Error'} ({error.status})
        </strong>
        {detail && <p>{detail}</p>}
      </div>
    )
  }

  return (
    <div role="alert" className="alert alert-error">
      <strong>Something went wrong</strong>
      <p>{messageOf(error)}</p>
    </div>
  )
}

function messageOf(error: unknown): string {
  if (error instanceof Error) {
    return error.message
  }
  return typeof error === 'string' ? error : 'Unexpected error'
}
