import { Navigate, useLocation, useParams } from 'react-router-dom'

export interface RedirectPreserveQueryProps {
  to: string
  replace?: boolean
  defaultParams?: Record<string, string>
  /** Always enforce these query params (cannot be overridden by colliding legacy incoming keys). */
  forceParams?: Record<string, string>
  /** Rename incoming legacy query keys before merging (e.g. `{ tab: 'childTab' }` preserves nested tab deep links). */
  remapParams?: Record<string, string>
}

export function buildPreservedRedirectTarget(
  to: string,
  currentSearch: string,
  currentHash: string,
  defaultParams?: Record<string, string>,
  forceParams?: Record<string, string>,
  remapParams?: Record<string, string>,
): { pathname: string; search: string; hash: string } {
  const hashIndex = to.indexOf('#')
  const beforeHash = hashIndex >= 0 ? to.slice(0, hashIndex) : to
  const targetHash = hashIndex >= 0 ? to.slice(hashIndex) : ''

  const queryIndex = beforeHash.indexOf('?')
  const pathname = queryIndex >= 0 ? beforeHash.slice(0, queryIndex) : beforeHash
  const targetQuery = queryIndex >= 0 ? beforeHash.slice(queryIndex + 1) : ''

  const merged = new URLSearchParams()
  if (defaultParams) {
    for (const [key, value] of Object.entries(defaultParams)) {
      merged.set(key, value)
    }
  }
  if (targetQuery) {
    for (const [key, value] of new URLSearchParams(targetQuery).entries()) {
      merged.set(key, value)
    }
  }
  if (currentSearch) {
    const incoming = new URLSearchParams(currentSearch)
    const incomingKeys = new Set<string>()
    for (const rawKey of incoming.keys()) {
      const mappedKey = remapParams?.[rawKey] ?? rawKey
      if (!incomingKeys.has(mappedKey)) {
        merged.delete(mappedKey)
        incomingKeys.add(mappedKey)
      }
    }
    for (const [rawKey, value] of incoming.entries()) {
      const mappedKey = remapParams?.[rawKey] ?? rawKey
      merged.append(mappedKey, value)
    }
  }
  if (forceParams) {
    for (const [key, value] of Object.entries(forceParams)) {
      merged.set(key, value)
    }
  }

  const serialized = merged.toString()
  return {
    pathname,
    search: serialized ? `?${serialized}` : '',
    hash: currentHash || targetHash,
  }
}

/** Redirects to a canonical route while preserving query parameters, hash, and navigation state. */
export function RedirectPreserveQuery({
  to,
  replace = true,
  defaultParams,
  forceParams,
  remapParams,
}: RedirectPreserveQueryProps) {
  const location = useLocation()
  const target = buildPreservedRedirectTarget(to, location.search, location.hash, defaultParams, forceParams, remapParams)
  return <Navigate to={target} replace={replace} state={location.state} />
}

/** Redirects parameterized legacy route (e.g. /supervisor/projects/:projectId/progress -> /supervisor/projects/:projectId/reports) while preserving query & hash. */
export function RedirectParamPreserveQuery({
  buildTo,
  replace = true,
  defaultParams,
}: {
  buildTo: (params: Readonly<Record<string, string | undefined>>) => string
  replace?: boolean
  defaultParams?: Record<string, string>
}) {
  const params = useParams()
  return <RedirectPreserveQuery to={buildTo(params)} replace={replace} defaultParams={defaultParams} />
}
