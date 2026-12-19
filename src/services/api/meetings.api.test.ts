import { afterEach, describe, expect, it, vi } from 'vitest'
import * as api from './meetings.api'
import { HttpError } from '../http/http-client'

afterEach(() => { vi.unstubAllGlobals(); localStorage.clear() })
describe('Meetings HTTP contract', () => {
  it('sends the complete lifecycle to BE with the right verbs, payloads and authentication', async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({}) })
    vi.stubGlobal('fetch', fetch); localStorage.setItem('token', 'meeting-test-token')
    const controller = new AbortController()
    const signal = controller.signal
    const schedule = { title: 'Họp tuần', agenda: null, startAt: '2026-09-23T02:00:00Z', endAt: null, location: null, onlineUrl: null }
    const ct = 'meeting-v1'
    await api.getMeetings(2, { status: 'SCHEDULED', page: 2, from: schedule.startAt }, signal)
    await api.getMeeting(42, signal)
    await api.createMeeting(2, { ...schedule, participantUserIds: [9, 6] })
    await api.updateMeeting(42, { ...schedule, concurrencyToken: ct })
    await api.addMeetingParticipant(42, 10, ct)
    fetch.mockResolvedValueOnce({ ok: true, status: 204 })
    await api.removeMeetingParticipant(42, 10, ct)
    await api.updateMeetingNotes(42, { meetingNotes: 'Kết luận', attendances: [{ userId: 9, attendanceStatus: 'ATTENDED' }], concurrencyToken: ct })
    await api.completeMeeting(42, ct)
    await api.addMeetingFeedback(42, 'Bổ sung kiểm thử', ct)
    await api.cancelMeeting(43, ct)
    expect(fetch.mock.calls.map(([url, options]) => [url, options.method])).toEqual([
      ['/api/v1/projects/2/meetings?page=2&pageSize=10&status=SCHEDULED&from=2026-09-23T02%3A00%3A00Z', 'GET'],
      ['/api/v1/meetings/42', 'GET'], ['/api/v1/projects/2/meetings', 'POST'], ['/api/v1/meetings/42', 'PUT'],
      ['/api/v1/meetings/42/participants?concurrencyToken=meeting-v1', 'POST'], ['/api/v1/meetings/42/participants/10?concurrencyToken=meeting-v1', 'DELETE'],
      ['/api/v1/meetings/42/notes', 'PUT'], ['/api/v1/meetings/42/complete?concurrencyToken=meeting-v1', 'POST'],
      ['/api/v1/meetings/42/feedback?concurrencyToken=meeting-v1', 'POST'], ['/api/v1/meetings/43/cancel?concurrencyToken=meeting-v1', 'POST'],
    ])
    expect(fetch.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal)
    expect(fetch.mock.calls[1][1].signal).toBeInstanceOf(AbortSignal)
    fetch.mockImplementationOnce((_url: string, init?: RequestInit) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true })
    }))
    const pendingAbort = api.getMeeting(42, controller.signal)
    controller.abort()
    await expect(pendingAbort).rejects.toMatchObject({ name: 'AbortError' })
    expect(fetch.mock.calls[10][1].signal.aborted).toBe(true)
    expect(JSON.parse(fetch.mock.calls[2][1].body).participantUserIds).toEqual([9, 6])
    expect(JSON.parse(fetch.mock.calls[3][1].body)).toEqual({ ...schedule, concurrencyToken: ct })
    expect(JSON.parse(fetch.mock.calls[4][1].body)).toEqual({ userId: 10, attendanceStatus: 'INVITED' })
    expect(JSON.parse(fetch.mock.calls[6][1].body)).toEqual({ meetingNotes: 'Kết luận', attendances: [{ userId: 9, attendanceStatus: 'ATTENDED' }], concurrencyToken: ct })
    expect(fetch.mock.calls[7][1].body).toBeUndefined()
    expect(JSON.parse(fetch.mock.calls[8][1].body)).toEqual({ feedbackText: 'Bổ sung kiểm thử' })
    expect(fetch.mock.calls.every(([, options]) => options.headers.Authorization === 'Bearer meeting-test-token')).toBe(true)
  })
  it('loads only roster and all active assignment pages, deduplicating user IDs', async () => {
    const response = (data: unknown) => ({ ok: true, status: 200, json: async () => data })
    const fetch = vi.fn().mockResolvedValueOnce(response({ members: [{ userId: 9, fullName: 'Khang', isLeader: true }] }))
      .mockResolvedValueOnce(response({ items: [{ supervisorUserId: 6, supervisorName: 'GVHD', endedAt: null }, { supervisorUserId: 7, supervisorName: 'Cũ', endedAt: '2026-01-01' }], totalPages: 2 }))
      .mockResolvedValueOnce(response({ items: [{ supervisorUserId: 6, supervisorName: 'GVHD', endedAt: null }, { supervisorUserId: 8, supervisorName: 'GVHD 2', endedAt: null }], totalPages: 2 }))
      .mockResolvedValueOnce(response([]))
    vi.stubGlobal('fetch', fetch)
    expect((await api.getMeetingCandidates(2, 3)).candidates).toEqual([
      { userId: 9, fullName: 'Khang', role: 'Trưởng nhóm' }, { userId: 6, fullName: 'GVHD', role: 'Giảng viên hướng dẫn' }, { userId: 8, fullName: 'GVHD 2', role: 'Giảng viên hướng dẫn' },
    ])
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      '/api/v1/teams/3',
      '/api/v1/projects/2/supervisor-assignments?page=1&pageSize=100',
      '/api/v1/projects/2/supervisor-assignments?page=2&pageSize=100',
      '/api/v1/projects/2/meetings/reviewer-candidates',
    ])
  })
  it('propagates conflicts without automatically repeating a mutation', async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: false, status: 409, json: async () => ({ title: 'Conflict' }) })
    vi.stubGlobal('fetch', fetch)
    await expect(api.completeMeeting(42, 'meeting-v1')).rejects.toBeInstanceOf(HttpError)
    expect(fetch).toHaveBeenCalledTimes(1)
  })
  it('includes concurrency tokens in every governed meeting mutation', async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({}) })
    vi.stubGlobal('fetch', fetch)
    const token = 'meeting-v2'
    await api.updateMeeting(42, { title: 'Họp', agenda: null, startAt: '2026-09-23T02:00:00Z', endAt: null, location: null, onlineUrl: null, concurrencyToken: token })
    await api.cancelMeeting(42, token)
    await api.completeMeeting(42, token)
    await api.updateMeetingNotes(42, { meetingNotes: 'Kết luận', attendances: [], concurrencyToken: token })
    await api.addMeetingParticipant(42, 9, token)
    await api.removeMeetingParticipant(42, 9, token)
    await api.addMeetingFeedback(42, 'Đã xem', token)
    await api.createMeetingDecision(42, 'Chốt kiểm thử', token)
    await api.createMeetingActionItem(42, { title: 'Kiểm thử', description: null, assigneeUserId: 9, dueAt: null, status: 'OPEN', concurrencyToken: token })
    await api.updateMeetingActionItem(42, 6, { title: 'Kiểm thử', description: null, assigneeUserId: 9, dueAt: null, status: 'DONE', concurrencyToken: 'action-v2' })
    expect(fetch.mock.calls.map(([url, options]) => [url, options.method])).toEqual([
      ['/api/v1/meetings/42', 'PUT'], ['/api/v1/meetings/42/cancel?concurrencyToken=meeting-v2', 'POST'],
      ['/api/v1/meetings/42/complete?concurrencyToken=meeting-v2', 'POST'], ['/api/v1/meetings/42/notes', 'PUT'],
      ['/api/v1/meetings/42/participants?concurrencyToken=meeting-v2', 'POST'], ['/api/v1/meetings/42/participants/9?concurrencyToken=meeting-v2', 'DELETE'],
      ['/api/v1/meetings/42/feedback?concurrencyToken=meeting-v2', 'POST'], ['/api/v1/meetings/42/decisions', 'POST'],
      ['/api/v1/meetings/42/action-items', 'POST'], ['/api/v1/meetings/42/action-items/6', 'PUT'],
    ])
    expect(JSON.parse(fetch.mock.calls[0][1].body).concurrencyToken).toBe(token)
    expect(JSON.parse(fetch.mock.calls[3][1].body).concurrencyToken).toBe(token)
    expect(JSON.parse(fetch.mock.calls[7][1].body)).toEqual({ content: 'Chốt kiểm thử', concurrencyToken: token })
    expect(JSON.parse(fetch.mock.calls[9][1].body).concurrencyToken).toBe('action-v2')
  })
  it('continues with current supervisors when the roster endpoint denies access', async () => {
    const fetch = vi.fn().mockResolvedValueOnce({ ok: false, status: 403, json: async () => ({ title: 'Forbidden' }) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ items: [{ supervisorUserId: 6, supervisorName: 'GVHD', endedAt: null }], totalPages: 1 }) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => [] })
    vi.stubGlobal('fetch', fetch)
    const result = await api.getMeetingCandidates(2, 3)
    expect(result.candidates).toEqual([{ userId: 6, fullName: 'GVHD', role: 'Giảng viên hướng dẫn' }])
    expect(result.notice).toContain('Không thể tải đầy đủ danh sách sinh viên của nhóm')
    expect(fetch).toHaveBeenCalledTimes(3)
  })
  it('does not disguise network failures as an empty roster', async () => {
    const fetch = vi.fn().mockRejectedValue(new TypeError('Offline'))
    vi.stubGlobal('fetch', fetch)
    await expect(api.getMeetingCandidates(2, 3)).rejects.toThrow('Offline')
    expect(fetch).toHaveBeenCalledTimes(1)
  })
})

describe('Meeting collaboration HTTP contract (BE-06/N06/N07)', () => {
  it('sends series creation, collaboration read, RSVP, notes-lock and notes-history to the real routes', async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({}) })
    vi.stubGlobal('fetch', fetch); localStorage.setItem('token', 'collab-token')
    const signal = new AbortController().signal
    const schedule = { title: 'Họp tuần', agenda: null, startAt: '2026-09-23T02:00:00Z', endAt: null, location: null, onlineUrl: null, participantUserIds: [9] }
    await api.createMeetingSeries(2, { meeting: schedule, recurrence: 'WEEKLY', occurrenceCount: 4 })
    await api.getMeetingCollaboration(42, signal)
    await api.respondMeetingRsvp(42, 'ACCEPTED', 'rsvp-token')
    await api.lockMeetingNotes(42, 'meeting-token')
    await api.getMeetingNotesHistory(42, 2, 10, signal)
    expect(fetch.mock.calls.map(([url, options]) => [url, options.method])).toEqual([
      ['/api/v1/projects/2/meeting-series', 'POST'],
      ['/api/v1/meetings/42/collaboration', 'GET'],
      ['/api/v1/meetings/42/rsvp', 'PUT'],
      ['/api/v1/meetings/42/notes/lock', 'POST'],
      ['/api/v1/meetings/42/notes/history?page=2&pageSize=10', 'GET'],
    ])
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ meeting: schedule, recurrence: 'WEEKLY', occurrenceCount: 4 })
    expect(JSON.parse(fetch.mock.calls[2][1].body)).toEqual({ status: 'ACCEPTED', concurrencyToken: 'rsvp-token' })
    expect(JSON.parse(fetch.mock.calls[3][1].body)).toEqual({ concurrencyToken: 'meeting-token' })
    expect(fetch.mock.calls[1][1].signal).toBeInstanceOf(AbortSignal)
    expect(fetch.mock.calls[4][1].signal).toBeInstanceOf(AbortSignal)
    expect(fetch.mock.calls.every(([, options]) => options.headers.Authorization === 'Bearer collab-token')).toBe(true)
  })
})
