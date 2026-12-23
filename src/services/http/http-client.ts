import { env } from '../../app/config/env'
import type { ApiProblem } from '../../types/api.types'

export const DEFAULT_HTTP_TIMEOUT_MS = 15_000
export const AI_HTTP_TIMEOUT_MS = 120_000

function isLongRunningAiRequest(method: string, path: string): boolean {
  const clean = path.split('?')[0].toLowerCase()
  if (method === 'POST') {
    if (clean.endsWith('/video/ai/transcript')) return false
    return (
      clean.includes('/ai/') ||
      clean.includes('/ai-') ||
      clean.includes('/ai-suite/') ||
      clean.includes('/academic/assistant/') ||
      clean.includes('/video/ai/')
    )
  }
  if (method === 'GET') {
    return (
      clean.endsWith('/progress-analysis') ||
      clean.endsWith('/ai/digest') ||
      clean.endsWith('/ai/workflow-assistance') ||
      clean.endsWith('/safe-preview') ||
      /\/reports\/\d+\/summary$/.test(clean)
    )
  }
  return false
}

export interface HttpRequestOptions {
  signal?: AbortSignal
  accessToken?: string
  /** Auth endpoints and the one retried request must never recurse into refresh. */
  skipAuthRefresh?: boolean
  /** Keep request alive across immediate page transitions (e.g. logout). */
  keepalive?: boolean
  /**
   * Optional per-request timeout in milliseconds.
   * Non-upload JSON/GET requests default to 15s (`DEFAULT_HTTP_TIMEOUT_MS`).
   * Pass `null` or `0` to disable timeout on long-running operations.
   */
  timeoutMs?: number | null
}

export interface HttpAuthenticationBridge {
  /** Returns a fresh access token or rejects when the session cannot be restored. */
  refresh: () => Promise<string>
  /** Clears provider-owned state after the shared refresh attempt fails. */
  onSessionExpired: () => void
}

export class HttpError extends Error {
  readonly status: number
  readonly problem?: ApiProblem

  constructor(
    message: string,
    status: number,
    problem?: ApiProblem,
  ) {
    super(message)
    this.name = 'HttpError'
    this.status = status
    this.problem = problem
  }
}

let authenticationBridge: HttpAuthenticationBridge | null = null
let refreshInFlight: Promise<string | null> | null = null

/**
 * Connects the shared HTTP client to the existing AuthSessionProvider without creating a
 * second token store. The returned cleanup prevents a stale provider from handling 401s.
 */
export function configureHttpAuthentication(bridge: HttpAuthenticationBridge): () => void {
  authenticationBridge = bridge
  return () => {
    if (authenticationBridge === bridge) authenticationBridge = null
  }
}

function resolveUrl(path: string): string {
  const base = env.apiBaseUrl.replace(/\/$/, '')
  if (base.endsWith('/v1') && path.startsWith('/v1/')) {
    return `${base}${path.slice(3)}`
  }
  return `${base}${path.startsWith('/') ? path : `/${path}`}`
}

export async function httpGet<T>(
  path: string,
  signalOrOptions?: AbortSignal | HttpRequestOptions,
): Promise<T> {
  const options = normalizeOptions(signalOrOptions)
  return send<T>('GET', path, undefined, options)
}

/** Download a protected file with the same single refresh attempt as JSON requests. */
export async function httpGetBlob(
  path: string,
  options?: HttpRequestOptions,
  hasRetriedAfterRefresh = false,
): Promise<Blob> {
  const requestInit = createRequestInit(options)
  const response = await fetch(resolveUrl(path), {
    ...requestInit,
    method: 'GET',
    headers: { ...requestInit.headers, Accept: '*/*' },
  })
  if (response.status === 401 && !options?.skipAuthRefresh && !hasRetriedAfterRefresh) {
    const token = await refreshAccessToken()
    if (token) return httpGetBlob(path, { ...options, accessToken: token, skipAuthRefresh: true }, true)
  }
  if (!response.ok) {
    const problem = await readProblem(response)
    throw new HttpError(problem.message || problem.detail || problem.title || `Request failed with status ${response.status}.`, response.status, problem)
  }
  return response.blob()
}

/** Keeps protected large downloads out of a single in-memory Blob where supported. */
export async function httpGetStream(path: string, options?: HttpRequestOptions): Promise<ReadableStream<Uint8Array>> {
  const init = createRequestInit(options)
  const response = await fetch(resolveUrl(path), { ...init, method: 'GET', headers: { ...init.headers, Accept: '*/*' } })
  if (response.status === 401 && !options?.skipAuthRefresh) {
    const token = await refreshAccessToken()
    if (token) return httpGetStream(path, { ...options, accessToken: token, skipAuthRefresh: true })
  }
  if (!response.ok) {
    const problem = await readProblem(response)
    throw new HttpError(problem.message || problem.detail || problem.title || 'Không thể tải tệp.', response.status, problem)
  }
  if (!response.body) throw new Error('Máy chủ chưa trả nội dung tệp.')
  return response.body
}

export async function httpPutBlob<T>(path: string, body: Blob, options?: HttpRequestOptions): Promise<T> {
  const init = createRequestInit(options)
  const response = await fetch(resolveUrl(path), { ...init, method: 'PUT', headers: { ...init.headers, 'Content-Type': 'application/octet-stream' }, body })
  if (response.status === 401 && !options?.skipAuthRefresh) {
    const token = await refreshAccessToken()
    if (token) return httpPutBlob(path, body, { ...options, accessToken: token, skipAuthRefresh: true })
  }
  return readResponse<T>(response)
}

export async function httpPost<TResponse, TBody = unknown>(
  path: string,
  body?: TBody,
  signalOrOptions?: AbortSignal | HttpRequestOptions,
): Promise<TResponse> {
  const options = normalizeOptions(signalOrOptions)
  return send<TResponse>('POST', path, body, options)
}

/** Sends multipart requests without manufacturing a JSON content type or boundary. */
export async function httpPostForm<TResponse>(
  path: string,
  body: FormData,
  signalOrOptions?: AbortSignal | HttpRequestOptions,
): Promise<TResponse> {
  const options = normalizeOptions(signalOrOptions)
  return send<TResponse>('POST', path, body, options)
}

/** Sends a multipart request and reads a binary Blob response (e.g. rendered PDF preview). */
export async function httpPostFormBlob(
  path: string,
  body: FormData,
  options?: HttpRequestOptions,
  hasRetriedAfterRefresh = false,
): Promise<Blob> {
  const requestInit = createRequestInit(options)
  const response = await fetch(resolveUrl(path), {
    ...requestInit,
    method: 'POST',
    headers: { ...requestInit.headers, Accept: 'application/pdf, */*' },
    body,
  })
  if (response.status === 401 && !options?.skipAuthRefresh && !hasRetriedAfterRefresh) {
    const token = await refreshAccessToken()
    if (token) return httpPostFormBlob(path, body, { ...options, accessToken: token, skipAuthRefresh: true }, true)
  }
  if (!response.ok) {
    const problem = await readProblem(response)
    throw new HttpError(problem.message || problem.detail || problem.title || `Request failed with status ${response.status}.`, response.status, problem)
  }
  return response.blob()
}

// Bound decoded characters per NDJSON event, independently of network chunk size.
// Provisional client ceiling until BE documents a maximum serialized response size.
const STREAM_FRAME_LIMIT = 1024 * 1024

/** Read an authenticated NDJSON stream without retrying a partially received mutation. */
export async function httpPostStream<T>(path: string, body: FormData, onEvent: (event: T) => void, options?: HttpRequestOptions): Promise<void> {
  const init = createRequestInit(options)
  const response = await fetch(resolveUrl(path), { ...init, method: 'POST', body, headers: { ...init.headers, Accept: 'application/x-ndjson' } })
  if (response.status === 401 && !options?.skipAuthRefresh) {
    const token = await refreshAccessToken()
    if (token) return httpPostStream(path, body, onEvent, { ...options, accessToken: token, skipAuthRefresh: true })
  }
  if (!response.ok) {
    const problem = await readProblem(response)
    throw new HttpError(problem.detail || problem.title || 'Không kết nối được trợ lý.', response.status, problem)
  }
  if (!response.body) throw new Error('Missing response stream')
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let pending = ''
  let ended = false
  try {
    while (true) {
      const { done, value } = await reader.read()
      pending += decoder.decode(value, { stream: !done })
      const lines = pending.split('\n'); pending = lines.pop() ?? ''
      for (const line of lines) {
        if (line.length > STREAM_FRAME_LIMIT) throw new Error('Stream frame too large')
        if (line.trim()) onEvent(JSON.parse(line) as T)
      }
      if (pending.length > STREAM_FRAME_LIMIT) throw new Error('Stream frame too large')
      if (done) { if (pending.trim()) onEvent(JSON.parse(pending) as T); ended = true; break }
    }
  } finally { if (!ended) await reader.cancel().catch(() => undefined); reader.releaseLock() }
}

export async function httpPut<TResponse, TBody = unknown>(
  path: string,
  body?: TBody,
  signalOrOptions?: AbortSignal | HttpRequestOptions,
): Promise<TResponse> {
  const options = normalizeOptions(signalOrOptions)
  return send<TResponse>('PUT', path, body, options)
}

export async function httpPatch<TResponse, TBody = unknown>(
  path: string,
  body?: TBody,
  signalOrOptions?: AbortSignal | HttpRequestOptions,
): Promise<TResponse> {
  const options = normalizeOptions(signalOrOptions)
  return send<TResponse>('PATCH', path, body, options)
}

export async function httpDelete<TResponse = void>(
  path: string,
  signalOrOptions?: AbortSignal | HttpRequestOptions,
): Promise<TResponse> {
  const options = normalizeOptions(signalOrOptions)
  return send<TResponse>('DELETE', path, undefined, options)
}

function createTimeoutError(): HttpError {
  return new HttpError(
    'Yêu cầu vượt quá thời gian chờ phản hồi từ máy chủ. Vui lòng thử lại.',
    408,
    {
      status: 408,
      code: 'REQUEST_TIMEOUT',
      errorCode: 'REQUEST_TIMEOUT',
      title: 'Request Timeout',
      retryable: true,
    },
  )
}

function raceWithAbort<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise
  if (signal.aborted) {
    promise.catch(() => undefined)
    return Promise.reject(signal.reason ?? new DOMException('The operation was aborted.', 'AbortError'))
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      reject(signal.reason ?? new DOMException('The operation was aborted.', 'AbortError'))
    }
    signal.addEventListener('abort', onAbort, { once: true })
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort)
        resolve(value)
      },
      (error) => {
        signal.removeEventListener('abort', onAbort)
        reject(error)
      },
    )
  })
}

async function send<TResponse>(
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  body: unknown | undefined,
  options?: HttpRequestOptions,
  hasRetriedAfterRefresh = false,
): Promise<TResponse> {
  const requestInit = createRequestInit(options)
  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData
  const defaultTimeoutMs = isFormData
    ? null
    : (isLongRunningAiRequest(method, path) ? AI_HTTP_TIMEOUT_MS : DEFAULT_HTTP_TIMEOUT_MS)
  const effectiveTimeoutMs = options?.timeoutMs !== undefined
    ? (options.timeoutMs && options.timeoutMs > 0 ? options.timeoutMs : null)
    : defaultTimeoutMs

  if (effectiveTimeoutMs !== null) {
    const controller = new AbortController()
    const callerSignal = options?.signal
    let timedOut = false
    let cleanedUp = false
    const onCallerAbort = () => controller.abort(callerSignal?.reason)
    if (callerSignal) {
      if (callerSignal.aborted) {
        controller.abort(callerSignal.reason)
      } else {
        callerSignal.addEventListener('abort', onCallerAbort, { once: true })
      }
    }
    const timer = globalThis.setTimeout(() => {
      timedOut = true
      controller.abort(new DOMException('Request timeout', 'TimeoutError'))
    }, effectiveTimeoutMs)
    const cleanup = () => {
      if (cleanedUp) return
      cleanedUp = true
      globalThis.clearTimeout(timer)
      callerSignal?.removeEventListener('abort', onCallerAbort)
    }

    try {
      const response = await fetch(resolveUrl(path), {
        ...requestInit,
        signal: controller.signal,
        method,
        headers: body === undefined || isFormData
          ? requestInit.headers
          : { ...requestInit.headers, 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : isFormData ? body : JSON.stringify(body),
      })

      if (response.status === 401 && !options?.skipAuthRefresh && !hasRetriedAfterRefresh) {
        const refreshedAccessToken = await raceWithAbort(refreshAccessToken(), controller.signal)
        if (refreshedAccessToken) {
          cleanup()
          return send<TResponse>(
            method,
            path,
            body,
            { ...options, accessToken: refreshedAccessToken, skipAuthRefresh: true },
            true,
          )
        }
        return await raceWithAbort(readResponse<TResponse>(response), controller.signal)
      }

      return await raceWithAbort(readResponse<TResponse>(response), controller.signal)
    } catch (error) {
      if (timedOut && !callerSignal?.aborted) {
        throw createTimeoutError()
      }
      throw error
    } finally {
      cleanup()
    }
  }

  const response = await fetch(resolveUrl(path), {
    ...requestInit,
    method,
    headers: body === undefined || isFormData
      ? requestInit.headers
      : { ...requestInit.headers, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : isFormData ? body : JSON.stringify(body),
  })

  if (response.status === 401 && !options?.skipAuthRefresh && !hasRetriedAfterRefresh) {
    const refreshedAccessToken = await raceWithAbort(refreshAccessToken(), options?.signal)
    if (refreshedAccessToken) {
      return send<TResponse>(
        method,
        path,
        body,
        { ...options, accessToken: refreshedAccessToken, skipAuthRefresh: true },
        true,
      )
    }
  }

  return await raceWithAbort(readResponse<TResponse>(response), options?.signal)
}

export async function refreshAccessToken(): Promise<string | null> {
  const bridge = authenticationBridge
  if (!bridge) return null

  if (!refreshInFlight) {
    refreshInFlight = bridge.refresh()
      .catch(() => {
        bridge.onSessionExpired()
        return null
      })
      .finally(() => {
        refreshInFlight = null
      })
  }

  return refreshInFlight
}

function normalizeOptions(
  signalOrOptions?: AbortSignal | HttpRequestOptions,
): HttpRequestOptions | undefined {
  if (!signalOrOptions || signalOrOptions instanceof AbortSignal) {
    return signalOrOptions ? { signal: signalOrOptions } : undefined
  }

  return signalOrOptions
}

function createRequestInit(options?: HttpRequestOptions): RequestInit {
  const headers: Record<string, string> = { Accept: 'application/json' }

  const token = options?.accessToken ?? (typeof window !== 'undefined' ? localStorage.getItem('token') : null)
  if (token) {
    headers.Authorization = `Bearer ${token}`
  }

  // Google challenge/login binds the identity response to an HttpOnly, path-scoped cookie.
  // Cross-origin local development therefore needs credentialed requests; the API's explicit
  // CORS policy remains the authority for which origins may receive/send that cookie.
  return { headers, signal: options?.signal, credentials: 'include', ...(options?.keepalive ? { keepalive: true } : {}) }
}

async function readResponse<T>(response: Response): Promise<T> {
  if (!response.ok) {
    const problem = await readProblem(response)
    throw new HttpError(
      problem.message || problem.detail || problem.title || `Request failed with status ${response.status}.`,
      response.status,
      problem,
    )
  }

  if (response.status === 204) {
    return (null as unknown) as T
  }

  return (await response.json()) as T
}

async function readProblem(response: Response): Promise<ApiProblem> {
  try {
    const raw = (await response.json()) as ApiProblem
    const normalized: ApiProblem = { ...raw }
    if (normalized.code === undefined && raw.errorCode !== undefined) normalized.code = raw.errorCode
    if (normalized.errorCode === undefined && raw.code !== undefined) normalized.errorCode = raw.code
    if (normalized.traceId === undefined && raw.correlationId !== undefined) normalized.traceId = raw.correlationId
    if (normalized.correlationId === undefined && raw.traceId !== undefined) normalized.correlationId = raw.traceId
    if (normalized.errors === undefined && raw.fieldErrors !== undefined) normalized.errors = raw.fieldErrors
    if (normalized.fieldErrors === undefined && raw.errors !== undefined) normalized.fieldErrors = raw.errors
    return normalized
  } catch {
    return { status: response.status, title: response.statusText }
  }
}
