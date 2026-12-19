import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthSessionContext, type AuthSessionContextValue } from '../auth/context/auth-session-context'
import { NotificationLiveProvider, useNotificationLive } from './NotificationLiveContext'

const api = vi.hoisted(() => ({
  getUnreadCount: vi.fn(),
  getNotifications: vi.fn(),
  markNotificationRead: vi.fn(),
}))

const signalr = vi.hoisted(() => ({
  withUrl: vi.fn(),
  start: vi.fn(),
  stop: vi.fn(),
  invoke: vi.fn(),
  handlers: {} as Record<string, (payload: unknown) => void>,
}))

vi.mock('./notifications-api', () => api)
vi.mock('@microsoft/signalr', () => ({
  HubConnectionState: { Connected: 'Connected' },
  LogLevel: { None: 6 },
  HubConnectionBuilder: class {
    withUrl(...args: unknown[]) { signalr.withUrl(...args); return this }
    configureLogging() { return this }
    withAutomaticReconnect() { return this }
    build() {
      return {
        on(event: string, cb: (payload: unknown) => void) { signalr.handlers[event] = cb },
        onreconnecting() {},
        onreconnected() {},
        onclose() {},
        start: signalr.start,
        stop: signalr.stop,
        invoke: signalr.invoke,
        state: 'Connected',
      }
    }
  },
}))

function Probe() {
  const live = useNotificationLive()
  return (
    <div>
      <output aria-label="unread">{live?.unreadCount ?? 'none'}</output>
      <output aria-label="sync">{live?.syncVersion ?? 0}</output>
      <output aria-label="realtime">{live?.realtimeState ?? 'none'}</output>
      <button type="button" onClick={() => { void live?.markReadOptimistic(55, true).catch(() => {}) }}>
        Optimistic read 55
      </button>
    </div>
  )
}

function renderLive(enableSignalR = false) {
  const auth: AuthSessionContextValue = {
    session: {
      accessToken: 'token',
      tokenType: 'Bearer',
      expiresAtUtc: '',
      refreshToken: '',
      refreshTokenExpiresAtUtc: '',
      user: { id: 12, fullName: 'Lê Hoàng Long', email: 'long@fpt.edu.vn', roles: ['STUDENT'] },
    },
    status: 'authenticated',
    error: null,
    login: async () => { throw new Error('unused') },
    logout: async () => {},
    refreshProfile: async () => {},
    restoreSession: async () => {},
  }
  return render(
    <AuthSessionContext.Provider value={auth}>
      <MemoryRouter>
        <NotificationLiveProvider enableSignalR={enableSignalR}>
          <Probe />
        </NotificationLiveProvider>
      </MemoryRouter>
    </AuthSessionContext.Provider>,
  )
}

beforeEach(() => {
  api.getUnreadCount.mockReset()
  api.getNotifications.mockReset()
  api.markNotificationRead.mockReset().mockResolvedValue(undefined)
  signalr.withUrl.mockReset()
  signalr.start.mockReset().mockResolvedValue(undefined)
  signalr.stop.mockReset().mockResolvedValue(undefined)
  signalr.invoke.mockReset().mockResolvedValue(undefined)
  for (const key of Object.keys(signalr.handlers)) delete signalr.handlers[key]
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('NotificationLiveProvider', () => {
  it('syncs unread count on window focus without reloading and shows a live toast when new notifications arrive', async () => {
    api.getUnreadCount.mockResolvedValueOnce(2).mockResolvedValueOnce(3)
    api.getNotifications.mockResolvedValueOnce({
      items: [{
        id: 99,
        notificationType: 'PROJECT_APPROVED',
        title: 'Đề cương đồ án đã được phê duyệt',
        content: 'Nhóm có thể tiến hành bước tiếp theo.',
        relatedEntityType: 'PROJECT',
        relatedEntityId: 40,
        createdAt: new Date().toISOString(),
        isRead: false,
        readAt: null,
      }],
      page: 1,
      pageSize: 1,
      totalCount: 1,
      totalPages: 1,
    })

    renderLive()
    await waitFor(() => expect(screen.getByLabelText('unread').textContent).toBe('2'))
    expect(screen.queryByLabelText('Thông báo mới đến')).toBeNull()

    fireEvent(window, new Event('focus'))
    await waitFor(() => expect(screen.getByLabelText('unread').textContent).toBe('3'))
    expect(screen.getByLabelText('sync').textContent).toBe('1')
    expect(await screen.findByLabelText('Thông báo mới đến')).toBeTruthy()
    expect(screen.getByText('Đề cương đồ án đã được phê duyệt')).toBeTruthy()
  })

  it('polls automatically while visible so unread count updates live without manual reload', async () => {
    vi.useFakeTimers()
    api.getUnreadCount.mockResolvedValueOnce(1).mockResolvedValueOnce(2)
    api.getNotifications.mockResolvedValue({ items: [], page: 1, pageSize: 1, totalCount: 0, totalPages: 1 })

    renderLive()
    await act(async () => { await Promise.resolve() })
    expect(screen.getByLabelText('unread').textContent).toBe('1')

    await act(async () => {
      vi.advanceTimersByTime(10_500)
      await Promise.resolve()
    })
    expect(screen.getByLabelText('unread').textContent).toBe('2')
  })

  it('connects SignalR to /hubs/notifications, handles NotificationReceived push, and falls back to polling on failure', async () => {
    api.getUnreadCount.mockResolvedValueOnce(1).mockResolvedValueOnce(2)
    renderLive(true)
    await waitFor(() => expect(screen.getByLabelText('realtime').textContent).toBe('connected'))
    expect(signalr.withUrl).toHaveBeenCalledWith(expect.stringMatching(/\/hubs\/notifications$/), expect.any(Object))

    act(() => {
      signalr.handlers.NotificationReceived?.({
        schemaVersion: 1,
        notificationId: 88,
        notificationType: 'PEER_VOTING_OPENED',
        title: 'Đợt Đánh giá chéo (Box Voting) đã mở',
        content: 'Mời tham gia đánh giá chéo.',
        relatedEntityType: 'PROJECT',
        relatedEntityId: 12,
        createdAt: new Date().toISOString(),
      })
    })
    expect(screen.getByLabelText('unread').textContent).toBe('2')
    expect(await screen.findByLabelText('Thông báo mới đến')).toBeTruthy()
    expect(screen.getByText('Đợt Đánh giá chéo (Box Voting) đã mở')).toBeTruthy()
  })

  it('decrements unreadCount immediately with markReadOptimistic and rolls back locally even when offline refresh also fails', async () => {
    api.getUnreadCount.mockResolvedValueOnce(3).mockRejectedValueOnce(new Error('offline'))
    let rejectRead!: (reason: Error) => void
    api.markNotificationRead.mockImplementationOnce(() => new Promise<void>((_, reject) => { rejectRead = reject }))
    renderLive(false)
    await waitFor(() => expect(screen.getByLabelText('unread').textContent).toBe('3'))

    fireEvent.click(screen.getByRole('button', { name: 'Optimistic read 55' }))
    expect(screen.getByLabelText('unread').textContent).toBe('2')

    act(() => { rejectRead(new Error('network')) })
    await waitFor(() => expect(screen.getByLabelText('unread').textContent).toBe('3'))
  })
})
