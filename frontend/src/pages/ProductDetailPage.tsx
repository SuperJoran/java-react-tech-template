import { useCallback, useEffect, useRef } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import { getProduct, retryWhileNotFound, useAsync, type RetryOptions } from '../api'
import { ErrorMessage } from '../components/ErrorMessage'
import { OrderForm } from '../components/OrderForm'
import { formatPrice } from '../format'
import { isJustCreated } from '../navigation'

const STOCK_REFRESH_DELAY_MS = 500

const NEW_PRODUCT_RETRY: RetryOptions = { attempts: 10, delayMs: 300 }

export function ProductDetailPage() {
  const { productId = '' } = useParams()
  const justCreated = isJustCreated(useLocation().state)
  const load = useCallback(
    () => (justCreated ? retryWhileNotFound(() => getProduct(productId), NEW_PRODUCT_RETRY) : getProduct(productId)),
    [productId, justCreated],
  )
  const { data: product, error, loading, reload } = useAsync(load)
  const refreshTimer = useRef<ReturnType<typeof setTimeout>>(undefined)

  useEffect(() => () => clearTimeout(refreshTimer.current), [])

  const handleOrdered = useCallback(() => {
    clearTimeout(refreshTimer.current)
    refreshTimer.current = setTimeout(reload, STOCK_REFRESH_DELAY_MS)
  }, [reload])

  return (
    <section>
      <p>
        <Link to="/products">← Back to products</Link>
      </p>
      {error !== undefined && !product && <h1>Product</h1>}
      <ErrorMessage error={error} />
      {loading && !product && <p>Loading…</p>}
      {product && (
        <>
          <article className="card">
            <h1>{product.name}</h1>
            {product.description && <p>{product.description}</p>}
            <dl className="facts">
              <dt>Price</dt>
              <dd>{formatPrice(product.price)}</dd>
              <dt>Stock</dt>
              <dd data-testid="stock">{product.stock}</dd>
            </dl>
          </article>
          <OrderForm productId={product.id} onOrdered={handleOrdered} />
        </>
      )}
    </section>
  )
}
