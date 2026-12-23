import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  AI_HTTP_TIMEOUT_MS,
  DEFAULT_HTTP_TIMEOUT_MS,
  HttpError,
  configureHttpAuthentication,
  httpGet,
  httpPost,
  httpPostForm,
  httpPutBlob,
} from './http-client'

const response = (status: number, body: unknown = {}) => ({
  ok: status >= 200 && status < 300,
  status,
  statusText: status === 403 ? 'Forbidden' : 'Unauthorized',
  json: vi.fn().mockResolvedValue(body),
}) as unknown as Response

describe('shared HTTP authentication pipeline', () => {
  let cleanupAuthentication: (() => void) | undefined

  beforeEach(() => {
    localStorage.clear()
    vi.restoreAllMocks()
  })

  afterEach(() => {
    cleanupAuthentication?.()
    cleanupAuthentication = undefined
    vi.unstubAllGlobals()
  })

  it('sends the stored access token and does not parse a 204 body', async () => {
    localStorage.setItem('token', 'access-token')
    const noContent = response(204)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(noContent))

    await expect(httpGet<void>('/teams/current')).resolves.toBeNull()
    expect(fetch).toHaveBeenCalledWith(
      '/api/v1/teams/current',
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: 'Bearer access-token' }),
        credentials: 'include',
      }),
    )
    expect(noContent.json).not.toHaveBeenCalled()
  })

  it('uses one refresh for concurrent 401 responses and retries each request once', async () => {
    let protectedAttempts = 0
    const refresh = vi.fn().mockResolvedValue('fresh-token')
    cleanupAuthentication = configureHttpAuthentication({ refresh, onSessionExpired: vi.fn() })
    vi.stubGlobal('fetch', vi.fn().mockImplementation(() => {
      protectedAttempts += 1
      return Promise.resolve(protectedAttempts <= 3 ? response(401) : response(200, { ok: true }))
    }))

    await expect(Promise.all([
      httpGet('/protected/a'),
      httpGet('/protected/b'),
      httpGet('/protected/c'),
    ])).resolves.toHaveLength(3)

    expect(refresh).toHaveBeenCalledTimes(1)
    expect(fetch).toHaveBeenCalledTimes(6)
  })

  it('does not refresh on a 403 response', async () => {
    const refresh = vi.fn().mockResolvedValue('fresh-token')
    cleanupAuthentication = configureHttpAuthentication({ refresh, onSessionExpired: vi.fn() })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(403, { detail: 'Forbidden' })))

    await expect(httpGet('/protected')).rejects.toMatchObject({ status: 403 })
    expect(refresh).not.toHaveBeenCalled()
  })

  it('stops after one failed refresh and does not loop', async () => {
    const refresh = vi.fn().mockRejectedValue(new HttpError('Expired', 401))
    const expired = vi.fn()
    cleanupAuthentication = configureHttpAuthentication({ refresh, onSessionExpired: expired })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(401, { detail: 'Expired' })))

    await expect(httpGet('/protected')).rejects.toMatchObject({ status: 401 })
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(expired).toHaveBeenCalledTimes(1)
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('retries an original 401 request only once when the replacement token is rejected', async () => {
    const refresh = vi.fn().mockResolvedValue('fresh-token')
    cleanupAuthentication = configureHttpAuthentication({ refresh, onSessionExpired: vi.fn() })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(401, { detail: 'Still expired' })))

    await expect(httpGet('/protected')).rejects.toMatchObject({ status: 401 })
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('refreshes a chunk request once while preserving its raw body and content type', async () => {
    const refresh = vi.fn().mockResolvedValue('fresh-token')
    cleanupAuthentication = configureHttpAuthentication({ refresh, onSessionExpired: vi.fn() })
    const fetch = vi.fn().mockResolvedValueOnce(response(401)).mockResolvedValueOnce(response(200, { nextOffset: 3 }))
    vi.stubGlobal('fetch', fetch)
    const body = new Blob(['abc'])
    await expect(httpPutBlob('/files/upload-sessions/abc/chunks?offset=0', body)).resolves.toEqual({ nextOffset: 3 })
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(fetch.mock.calls[1][1]).toMatchObject({ method: 'PUT', body, headers: { Authorization: 'Bearer fresh-token', 'Content-Type': 'application/octet-stream' } })
  })

  it('parses additive V4 ProblemDetails fields while preserving legacy aliases', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(422, {
      status: 422,
      title: 'A business rule was violated.',
      detail: 'Missing required criteria.',
      message: 'Thiếu tiêu chí bắt buộc.',
      code: 'INCOMPLETE_SCORES',
      correlationId: 'corr-422-1',
      fieldErrors: { scores: ['Required'] },
      blockingRequirements: [{ code: 'CRITERION_MISSING', message: 'C1 missing', target: 'c1' }],
      currentState: 'DRAFT',
      expectedState: 'FINALIZED',
      policyVersion: 'POL-2026-V4',
      retryable: false,
    })))

    try {
      await httpGet('/evaluations/1/finalize')
      throw new Error('Expected HttpError')
    } catch (error) {
      expect(error).toBeInstanceOf(HttpError)
      const httpError = error as HttpError
      expect(httpError.message).toBe('Thiếu tiêu chí bắt buộc.')
      expect(httpError.problem).toMatchObject({
        code: 'INCOMPLETE_SCORES',
        errorCode: 'INCOMPLETE_SCORES',
        traceId: 'corr-422-1',
        correlationId: 'corr-422-1',
        errors: { scores: ['Required'] },
        fieldErrors: { scores: ['Required'] },
        currentState: 'DRAFT',
        expectedState: 'FINALIZED',
        policyVersion: 'POL-2026-V4',
        retryable: false,
      })
      expect(httpError.problem?.blockingRequirements).toHaveLength(1)
    }
  })

  it('aborts hanging GET/JSON requests after 15s default timeout with a clear Vietnamese HttpError(408)', async () => {
    vi.useFakeTimers()
    try {
      vi.stubGlobal('fetch', vi.fn().mockImplementation((_url: string, init?: RequestInit) => (
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'))
          }, { once: true })
        })
      )))

      const promise = httpGet('/progress-reports/17/evidence')
      const assertion = expect(promise).rejects.toMatchObject({
        status: 408,
        problem: expect.objectContaining({ code: 'REQUEST_TIMEOUT', retryable: true }),
      })
      await vi.advanceTimersByTimeAsync(DEFAULT_HTTP_TIMEOUT_MS + 10)
      await assertion
    } finally {
      vi.useRealTimers()
    }
  })

  it('allows long-running AI endpoints (e.g. meeting summarize) beyond 15s up to AI_HTTP_TIMEOUT_MS', async () => {
    vi.useFakeTimers()
    try {
      vi.stubGlobal('fetch', vi.fn().mockImplementation((_url: string, init?: RequestInit) => (
        new Promise((resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'))
          }, { once: true })
          setTimeout(() => {
            resolve(response(200, { id: 1, mode: 'FULL_MINUTES' }))
          }, 25_000)
        })
      )))

      const promise = httpPost('/meetings/130019/video/ai/summarize', { mode: 'FULL_MINUTES' })
      await vi.advanceTimersByTimeAsync(25_500)
      await expect(promise).resolves.toMatchObject({ id: 1, mode: 'FULL_MINUTES' })
      expect(AI_HTTP_TIMEOUT_MS).toBeGreaterThanOrEqual(120_000)
    } finally {
      vi.useRealTimers()
    }
  })

  it('preserves caller AbortError instead of turning user cancellation into a 408 timeout', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation((_url: string, init?: RequestInit) => (
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('Caller cancelled', 'AbortError'))
        }, { once: true })
      })
    )))

    const caller = new AbortController()
    const promise = httpGet('/progress-reports/17/evidence', caller.signal)
    caller.abort()
    await expect(promise).rejects.toMatchObject({ name: 'AbortError' })
  })

  it('does not cut off FormData uploads at the 15s default JSON timeout', async () => {
    vi.useFakeTimers()
    try {
      let resolveFetch!: (res: Response) => void
      vi.stubGlobal('fetch', vi.fn().mockImplementation(() => new Promise<Response>(r => { resolveFetch = r })))

      const form = new FormData()
      form.append('file', new Blob(['big']), 'bundle.zip')
      const uploadPromise = httpPostForm<{ ok: boolean }>('/files/upload', form)
      await vi.advanceTimersByTimeAsync(DEFAULT_HTTP_TIMEOUT_MS + 5_000)
      resolveFetch(response(200, { ok: true }))
      await expect(uploadPromise).resolves.toEqual({ ok: true })
    } finally {
      vi.useRealTimers()
    }
  })

  it('aborts a stalled response body read after 15s default timeout with HttpError(408)', async () => {
    vi.useFakeTimers()
    try {
      const stalledResponse = {
        ok: true,
        status: 200,
        statusText: 'OK',
        json: () => new Promise(() => {}),
      } as unknown as Response
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(stalledResponse))

      const promise = httpGet('/progress-reports/17/evidence')
      const assertion = expect(promise).rejects.toMatchObject({
        status: 408,
        problem: expect.objectContaining({ code: 'REQUEST_TIMEOUT', retryable: true }),
      })
      await vi.advanceTimersByTimeAsync(DEFAULT_HTTP_TIMEOUT_MS + 10)
      await assertion
    } finally {
      vi.useRealTimers()
    }
  })

  it('honors caller abort while awaiting a slow response body read without turning it into 408', async () => {
    const stalledResponse = {
      ok: true,
      status: 200,
      statusText: 'OK',
      json: () => new Promise(() => {}),
    } as unknown as Response
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(stalledResponse))

    const caller = new AbortController()
    const promise = httpGet('/progress-reports/17/evidence', caller.signal)
    await Promise.resolve()
    caller.abort()
    await expect(promise).rejects.toMatchObject({ name: 'AbortError' })
  })

  it('honors caller abort during a pending 401 token refresh without cancelling shared refresh for other callers', async () => {
    let resolveRefresh!: (token: string | null) => void
    const refresh = vi.fn().mockImplementation(() => new Promise<string | null>((resolve) => { resolveRefresh = resolve }))
    cleanupAuthentication = configureHttpAuthentication({ refresh, onSessionExpired: vi.fn() })
    let calls = 0
    vi.stubGlobal('fetch', vi.fn().mockImplementation(() => {
      calls += 1
      return Promise.resolve(calls <= 2 ? response(401) : response(200, { ok: true }))
    }))

    const callerA = new AbortController()
    const reqA = httpGet('/protected/a', callerA.signal)
    const reqB = httpGet<{ ok: boolean }>('/protected/b')
    await Promise.resolve()
    await Promise.resolve()

    callerA.abort()
    await expect(reqA).rejects.toMatchObject({ name: 'AbortError' })

    resolveRefresh('fresh-token')
    await expect(reqB).resolves.toEqual({ ok: true })
    expect(refresh).toHaveBeenCalledTimes(1)
  })
})
