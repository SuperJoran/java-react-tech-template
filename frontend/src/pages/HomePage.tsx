import { getAppInfo, useAsync } from '../api'
import { ErrorMessage } from '../components/ErrorMessage'

export function HomePage() {
  const { data: app, error, loading, reload } = useAsync(getAppInfo)

  return (
    <section>
      <header className="page-header">
        <h1>Home</h1>
        <button type="button" onClick={reload} disabled={loading}>
          Refresh
        </button>
      </header>

      <ErrorMessage error={error} />
      {loading && !app && <p>Loading…</p>}
      {app && <p>Connected to {app.name}.</p>}
    </section>
  )
}
