import { afterEach, describe, expect, it, vi } from 'vitest'
import { checkTopicSimilarityWithAi, getTopicSimilarity } from './topics.api'

const ok = (value: unknown) => ({ ok: true, json: async () => value })
afterEach(() => vi.unstubAllGlobals())

it('posts semantic proposal content and cancellation without client department scope', async () => {
  const response = { generationStatus: 'COMPLETED', matches: [] }
  let observedSignal: AbortSignal | undefined
  const fetch = vi.fn()
    .mockImplementationOnce((_url: string, init?: RequestInit) => {
      observedSignal = init?.signal ?? undefined
      return Promise.resolve(ok(response))
    })
    .mockImplementationOnce((_url: string, init?: RequestInit) => new Promise((_resolve, reject) => {
      observedSignal = init?.signal ?? undefined
      init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true })
    }))
  vi.stubGlobal('fetch', fetch)
  const input = { teamId: 1, projectId: 5, title: 'Đề tài', problemStatement: 'Vấn đề', objectives: 'Mục tiêu', expectedOutput: 'Sản phẩm', domain: 'E-commerce', keywords: ['shop'] }
  const controller = new AbortController()
  expect(await checkTopicSimilarityWithAi(input, controller.signal)).toEqual(response)
  expect(fetch).toHaveBeenCalledWith('/api/v1/topics/ai-similarity-check', expect.objectContaining({ method: 'POST', body: JSON.stringify(input) }))
  expect(observedSignal).toBeInstanceOf(AbortSignal)

  const cancelController = new AbortController()
  const pending = checkTopicSimilarityWithAi(input, cancelController.signal)
  cancelController.abort()
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
  expect(observedSignal?.aborted).toBe(true)
})

describe('getTopicSimilarity', () => {
  it('serializes the title, keywords, leadDepartmentId and periodWindow into the query string', async () => {
    const fetch = vi.fn().mockResolvedValue(ok({ exactMatch: null, similar: [] }))
    vi.stubGlobal('fetch', fetch)
    await getTopicSimilarity({ title: 'Hệ thống quản lý', keywords: ['AI', 'NLP'], leadDepartmentId: 3, periodWindow: 3 })
    expect(fetch).toHaveBeenCalledWith(
      '/api/v1/topics/similarity-check?title=H%E1%BB%87+th%E1%BB%91ng+qu%E1%BA%A3n+l%C3%BD&periodWindow=3&keywords=AI%2CNLP&leadDepartmentId=3',
      expect.anything(),
    )
  })

  it('defaults periodWindow to 3 and omits keywords/leadDepartmentId when absent', async () => {
    const fetch = vi.fn().mockResolvedValue(ok({ exactMatch: null, similar: [] }))
    vi.stubGlobal('fetch', fetch)
    await getTopicSimilarity({ title: 'Đề tài' })
    expect(fetch).toHaveBeenCalledWith('/api/v1/topics/similarity-check?title=%C4%90%E1%BB%81+t%C3%A0i&periodWindow=3', expect.anything())
  })

  it('passes excludeTopicId and excludeProjectId when checking an existing or published-topic draft', async () => {
    const fetch = vi.fn().mockResolvedValue(ok({ exactMatch: null, similar: [] }))
    vi.stubGlobal('fetch', fetch)
    await getTopicSimilarity({ title: 'Đề tài', excludeTopicId: 10014, excludeProjectId: 110011 })
    expect(fetch).toHaveBeenCalledWith(
      '/api/v1/topics/similarity-check?title=%C4%90%E1%BB%81+t%C3%A0i&periodWindow=3&excludeTopicId=10014&excludeProjectId=110011',
      expect.anything(),
    )
  })

  it('returns the exact match and similar list from the backend response', async () => {
    const response = { exactMatch: { id: 5, title: 'Trùng tên' }, similar: [{ id: 6, title: 'Gần giống', semesterCode: 'FA25', score: 0.7 }] }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(ok(response)))
    expect(await getTopicSimilarity({ title: 'Trùng tên' })).toEqual(response)
  })
})
