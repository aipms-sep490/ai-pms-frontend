import type { ReactElement } from 'react'
import { cleanup, fireEvent, render as baseRender, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HttpError } from '../../services/http/http-client'
import { NotificationsPage } from './NotificationsPage'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { AuthSessionContext, type AuthSessionContextValue } from '../auth/context/auth-session-context'

const api = vi.hoisted(() => ({ getNotifications: vi.fn(), getUnreadCount: vi.fn(), markNotificationRead: vi.fn(), markAllNotificationsRead: vi.fn() }))
vi.mock('./notifications-api', () => api)

const unread = { id: 5, notificationType: 'PROJECT_UPDATED', title: 'Project status updated', content: 'Check the project.', relatedEntityType: 'PROJECT', relatedEntityId: 9, createdAt: '2026-09-27T10:00:00Z', isRead: false, readAt: null }
const translatedTitle = 'Hồ sơ đồ án vừa được cập nhật'
const page = { items: [unread], page: 1, pageSize: 10, totalCount: 1, totalPages: 1 }
const render = (ui: ReactElement) => baseRender(ui, { wrapper: MemoryRouter })
function Location() { return <output aria-label="Đường dẫn hiện tại">{useLocation().pathname}</output> }

describe('NotificationsPage', () => {
  beforeEach(() => {
    api.getUnreadCount.mockResolvedValue(1)
    api.getNotifications.mockResolvedValue(page)
    api.markNotificationRead.mockResolvedValue(undefined)
    api.markAllNotificationsRead.mockResolvedValue(undefined)
  })
  afterEach(() => { cleanup(); vi.clearAllMocks() })

  it('renders backend notifications and refreshes after reading one', async () => {
    render(<NotificationsPage />)
    expect(await screen.findByRole('heading', { name: translatedTitle })).toBeTruthy()
    expect(screen.queryByText(unread.title)).toBeNull()
    expect(screen.queryByText(unread.content)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Đánh dấu đã đọc' }))
    await waitFor(() => expect(api.markNotificationRead).toHaveBeenCalledWith(5))
    expect(api.getNotifications).toHaveBeenCalledWith(1, undefined)
  })

  it('uses the unread filter contract', async () => {
    render(<NotificationsPage />)
    await screen.findByRole('heading', { name: translatedTitle })
    fireEvent.click(screen.getByRole('button', { name: 'Chưa đọc' }))
    await waitFor(() => expect(api.getNotifications).toHaveBeenCalledWith(1, false))
  })

  it('announces access failures from the backend', async () => {
    api.getNotifications.mockRejectedValue(new HttpError('forbidden', 403))
    render(<NotificationsPage />)
    expect((await screen.findByRole('alert')).textContent).toContain('Bạn không có quyền xem hộp thông báo này.')
  })

  it('keeps the unread item visible when marking it fails', async () => {
    api.markNotificationRead.mockRejectedValueOnce(new Error('network'))
    render(<NotificationsPage />)
    await screen.findByRole('heading', { name: translatedTitle })
    fireEvent.click(screen.getByRole('button', { name: 'Đánh dấu đã đọc' }))
    expect((await screen.findByRole('alert')).textContent).toContain('Không thể cập nhật thông báo')
    expect(screen.getByRole('heading', { name: translatedTitle })).toBeTruthy()
  })

  it('does not show an empty state when loading fails', async () => {
    api.getNotifications.mockRejectedValueOnce(new Error('network'))
    render(<NotificationsPage />)
    await screen.findByRole('alert')
    expect(screen.queryByRole('heading', { name: 'Chưa có thông báo' })).toBeNull()
  })

  it('does not display results from the previous filter when the new filter fails', async () => {
    api.getNotifications.mockResolvedValueOnce(page).mockRejectedValueOnce(new Error('network'))
    render(<NotificationsPage />)
    await screen.findByRole('heading', { name: translatedTitle })
    fireEvent.click(screen.getByRole('button', { name: 'Chưa đọc' }))
    await screen.findByRole('alert')
    expect(screen.queryByRole('heading', { name: translatedTitle })).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Chưa có thông báo' })).toBeNull()
  })

  it('does not drop a destination read while a bulk read is pending', async () => {
    let finish!: () => void
    api.markAllNotificationsRead.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve }))
    const auth = { session: { user: { id: 1, roles: ['STUDENT'] } } } as unknown as AuthSessionContextValue
    baseRender(<MemoryRouter initialEntries={['/notifications']}><AuthSessionContext.Provider value={auth}>
      <NotificationsPage /><Location />
    </AuthSessionContext.Provider></MemoryRouter>)
    const link = await screen.findByRole('link', { name: 'Xem hồ sơ đồ án hiện tại' })
    fireEvent.click(screen.getByRole('button', { name: 'Đánh dấu tất cả đã đọc' }))
    await waitFor(() => expect(api.markAllNotificationsRead).toHaveBeenCalledTimes(1))
    fireEvent.click(link)
    expect(api.markNotificationRead).not.toHaveBeenCalled()
    finish()
    await waitFor(() => expect(api.markNotificationRead).toHaveBeenCalledWith(5))
    await waitFor(() => expect(screen.getByLabelText('Đường dẫn hiện tại').textContent).toBe('/projects/lifecycle'))
  })
  it('groups notifications into Hôm nay and Trước đó', async () => {
    const todayItem = { ...unread, id: 10, createdAt: new Date().toISOString() }
    const olderItem = { ...unread, id: 11, createdAt: '2026-01-01T00:00:00Z' }
    api.getNotifications.mockResolvedValue({ items: [todayItem, olderItem], page: 1, pageSize: 10, totalCount: 2, totalPages: 1 })
    render(<NotificationsPage />)
    expect(await screen.findByText('Hôm nay')).toBeTruthy()
    expect(screen.getByText('Trước đó')).toBeTruthy()
  })

  it('shows a type badge with both an icon and text', async () => {
    render(<NotificationsPage />)
    expect(await screen.findByRole('heading', { name: translatedTitle })).toBeTruthy()
    const badge = screen.getByLabelText(/Loại thông báo:/i)
    expect(badge).toBeTruthy()
    expect(badge.textContent).toContain('Cập nhật đồ án')
  })

  it('groups notifications into Cần hành động ngay vs Cập nhật tham khảo and shows accurate page-scoped link KPI', async () => {
    const auth = { session: { user: { id: 1, roles: ['STUDENT'] } } } as unknown as AuthSessionContextValue
    const actionItem = {
      ...unread,
      id: 20,
      notificationType: 'PEER_VOTING_OPENED',
      relatedEntityType: 'PROJECT',
      relatedEntityId: 12,
      isRead: false,
    }
    const infoItem = {
      ...unread,
      id: 21,
      notificationType: 'PROJECT_UPDATED',
      relatedEntityType: 'PROJECT',
      relatedEntityId: 12,
      isRead: true,
    }
    api.getNotifications.mockResolvedValue({
      items: [actionItem, infoItem],
      page: 1,
      pageSize: 10,
      totalCount: 78,
      totalPages: 8,
    })
    baseRender(
      <MemoryRouter initialEntries={['/notifications']}>
        <AuthSessionContext.Provider value={auth}>
          <NotificationsPage />
        </AuthSessionContext.Provider>
      </MemoryRouter>,
    )
    expect(await screen.findByRole('heading', { name: 'Cần hành động ngay' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Cập nhật tham khảo' })).toBeTruthy()
    expect(screen.getByText('Có liên kết (trang này)')).toBeTruthy()
    expect(screen.getByText('2/2')).toBeTruthy()
  })

  it('classifies SUPERVISOR_REQUEST_SENT and PROJECT_ACTION_ITEM_CREATED as Cần hành động ngay and keeps them under Cần xử lý', async () => {
    const auth = { session: { user: { id: 1, roles: ['LECTURER'] } } } as unknown as AuthSessionContextValue
    api.getNotifications.mockResolvedValue({
      items: [
        { ...unread, id: 30, notificationType: 'SUPERVISOR_REQUEST_SENT', relatedEntityType: 'SUPERVISOR_REQUEST', relatedEntityId: 5, isRead: false },
        { ...unread, id: 31, notificationType: 'PROJECT_ACTION_ITEM_CREATED', relatedEntityType: 'PROJECT_ACTION_ITEM', relatedEntityId: 8, isRead: false },
        { ...unread, id: 32, notificationType: 'PROJECT_UPDATED', relatedEntityType: 'PROJECT', relatedEntityId: 9, isRead: false },
      ],
      page: 1,
      pageSize: 10,
      totalCount: 3,
      totalPages: 1,
    })
    baseRender(
      <MemoryRouter initialEntries={['/notifications']}>
        <AuthSessionContext.Provider value={auth}>
          <NotificationsPage />
        </AuthSessionContext.Provider>
      </MemoryRouter>,
    )
    expect(await screen.findByRole('heading', { name: 'Cần hành động ngay' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Cần xử lý' }))
    expect(screen.getByRole('heading', { name: 'Có đề nghị hướng dẫn đồ án mới' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Bạn được giao một đầu việc mới' })).toBeTruthy()
    expect(screen.queryByRole('heading', { name: translatedTitle })).toBeNull()
  })
});
