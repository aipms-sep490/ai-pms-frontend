import { Navigate, useLocation } from 'react-router-dom'

export interface RedirectPreserveQueryProps {
  to: string
  replace?: boolean
  defaultParams?: Record<string, string>
}

export function buildPreservedRedirectTarget(
  to: string,
  currentSearch: string,
  currentHash: string,
  defaultParams?: Record<string, string>,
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
    for (const key of incoming.keys()) {
      if (!incomingKeys.has(key)) {
        merged.delete(key)
        incomingKeys.add(key)
      }
    }
    for (const [key, value] of incoming.entries()) {
      merged.append(key, value)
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
}: RedirectPreserveQueryProps) {
  const location = useLocation()
  const target = buildPreservedRedirectTarget(to, location.search, location.hash, defaultParams)
  return <Navigate to={target} replace={replace} state={location.state} />
}
