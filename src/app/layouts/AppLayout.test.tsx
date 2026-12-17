import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AuthSessionContext, type AuthSessionContextValue } from '../../features/auth/context/auth-session-context'
import { AcademicWorkflowContext } from '../context/academic-workflow-context'
import { AppLayout } from './AppLayout'
import { StudentJourneyContext, type StudentJourneyContextValue } from '../context/StudentJourneyContext'

const notificationMocks = vi.hoisted(() => ({ unread: vi.fn() }))
vi.mock('../../features/notifications/notifications-api', () => ({
  getUnreadCount: notificationMocks.unread,
  getNotifications: vi.fn().mockResolvedValue({ items: [] }),
  markNotificationRead: vi.fn(),
}))
beforeEach(() => {
  notificationMocks.unread.mockReset().mockResolvedValue(0)
  window.localStorage.removeItem('aipms.sidebar.collapsed')
})
afterEach(cleanup)

function renderAppLayout(initialEntries = ['/project/home'], roles: string[] = ['STUDENT'], journey: StudentJourneyContextValue | null = null) {
  const auth: AuthSessionContextValue = {
    session: {
      accessToken: 'test',
      tokenType: 'Bearer',
      expiresAtUtc: '',
      refreshToken: '',
      refreshTokenExpiresAtUtc: '',
      user: { id: 1, fullName: 'Nguyễn Hoàng Minh', email: 'lecturer@fe.edu.vn', roles },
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
      <AcademicWorkflowContext.Provider
        value={{
          currentUser: auth.session?.user ?? null,
          workflowContext: null,
          academic: null,
          authorization: { roles: [], permissions: [], departmentIds: [], majorIds: [] },
          status: 'ready',
          error: null,
          errorKind: null,
          refresh: async () => {},
        }}
      >
        <StudentJourneyContext.Provider value={journey}>
          <MemoryRouter initialEntries={initialEntries}>
            <AppLayout />
          </MemoryRouter>
        </StudentJourneyContext.Provider>
      </AcademicWorkflowContext.Provider>
    </AuthSessionContext.Provider>,
  )
}

describe('AppLayout & V5.2 Navigation Shell', () => {
  it('keeps the last unread badge on a transient failure and refreshes it on retry', async () => {
    notificationMocks.unread.mockResolvedValueOnce(7).mockRejectedValueOnce(new Error('offline')).mockResolvedValue(3)
    renderAppLayout()
    await waitFor(() => expect(screen.getByRole('button', { name: /7 chưa đọc/ })).toBeDefined())
    window.dispatchEvent(new Event('ai-pms:notifications-changed'))
    await waitFor(() => expect(screen.getByRole('button', { name: /7 chưa đọc, đang chờ đồng bộ/ })).toBeDefined())
    fireEvent.click(screen.getByRole('button', { name: /7 chưa đọc/ }))
    await waitFor(() => expect((screen.getByRole('button', { name: 'Làm mới' }) as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(screen.getByRole('button', { name: 'Làm mới' }))
    await waitFor(() => expect(screen.getByRole('button', { name: /3 chưa đọc/ })).toBeDefined())
  })

  it('opens notifications in a popover and returns focus to the bell on Escape', () => {
    renderAppLayout()
    const bell = screen.getByRole('button', { name: /Mở thông báo học vụ/ })
    fireEvent.click(bell)
    expect(bell.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByRole('region', { name: 'Thông báo mới' })).toBeDefined()
    screen.getByRole('link', { name: /Xem tất cả thông báo/ }).focus()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('region', { name: 'Thông báo mới' })).toBeNull()
    expect(document.activeElement).toBe(bell)
  })

  it.each([{ isLoading: true, error: null }, { isLoading: false, error: 'Failed to fetch' }])(
    'does not invent a team or show navigation before project context is known',
    (state) => {
      const journey: StudentJourneyContextValue = {
        journeyState: 'TEAM_FORMING',
        profile: null,
        semester: null,
        period: null,
        team: null,
        project: null,
        assignments: [],
        workflowContext: null,
        teamActions: null,
        projectActions: null,
        refreshAll: async () => {},
        setSimulatedJourneyState: () => {},
        ...state,
      }
      renderAppLayout(['/project/tasks'], ['STUDENT'], journey)
      expect(screen.queryByRole('link', { name: 'Tổng quan lộ trình' })).toBeNull()
      expect(screen.getByRole('navigation', { name: /Đường dẫn trang hiện tại/ }).textContent).toContain('Công việc')
    },
  )

  it('renders Option A student navigation, TopHeader utilities, and zero floating mascot launcher blobs', () => {
    renderAppLayout()
    expect(screen.getByRole('img', { name: 'AIPMS' })).toBeDefined()
    expect(screen.getAllByText('Tổng quan lộ trình').length).toBeGreaterThanOrEqual(1)
    expect(screen.getByRole('link', { name: 'Nhóm, Hồ sơ & Cam kết' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Tiêu chí & Gợi ý Khoa' })).toBeDefined()
    expect(screen.getByRole('button', { name: /Mở thông báo học vụ/i })).toBeDefined()
    expect(screen.getByRole('button', { name: /Cổng FPTU/i })).toBeDefined()
    expect(document.querySelector('.assistant-launcher')).toBeNull()
    expect(document.querySelector('.chat-launcher')).toBeNull()
  })

  it('toggles the mobile drawer and restores focus after Escape', () => {
    renderAppLayout()
    const hamburger = screen.getByRole('button', { name: /Mở thanh điều hướng/i })
    fireEvent.click(hamburger)
    expect(hamburger.getAttribute('aria-expanded')).toBe('true')
    const sidebar = document.getElementById('main-sidebar')
    expect(sidebar?.getAttribute('role')).toBe('dialog')
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(hamburger.getAttribute('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(hamburger)
  })

  it('shows role-specific navigation without student routes for lecturers', () => {
    renderAppLayout(['/lecturer/projects'], ['LECTURER'])
    expect(screen.getByRole('link', { name: /Đồ án phụ trách/ })).toBeDefined()
    expect(screen.getByRole('link', { name: /Phản biện Chặng/ })).toBeDefined()
    expect(screen.queryByRole('link', { name: /Tổng quan lộ trình/ })).toBeNull()
  })

  it('shows department navigation with quick search without student workspace routes', () => {
    renderAppLayout(['/department/projects/review'], ['DEPARTMENT_STAFF'])
    expect(screen.getByRole('link', { name: /Duyệt đề cương/ })).toBeDefined()
    expect(screen.queryByRole('link', { name: /Tổng quan lộ trình/ })).toBeNull()
    expect(screen.getByRole('button', { name: 'Tìm chức năng' })).toBeDefined()
    expect(document.querySelector('[data-experience=enhanced]')).not.toBeNull()
  })

  it('opens quick navigation with the keyboard and matches Vietnamese without accents', () => {
    renderAppLayout(['/supervisor/projects/7/workspace'], ['LECTURER'])
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    const search = screen.getByRole('textbox', { name: 'Tên chức năng' })
    expect(document.activeElement).toBe(search)
    fireEvent.change(search, { target: { value: 'lich hop' } })
    expect(screen.getByRole('button', { name: /Lịch họp của đồ án/ })).toBeDefined()
    expect(screen.queryByRole('button', { name: /Quản trị tài khoản/ })).toBeNull()
    fireEvent.keyDown(search, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /Lịch họp của đồ án/ }))
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('shows an unavailable-context state instead of an invented empty team after a journey error', () => {
    const journey: StudentJourneyContextValue = {
      journeyState: 'TEAM_FORMING',
      profile: null,
      semester: null,
      period: null,
      team: null,
      project: null,
      assignments: [],
      workflowContext: null,
      teamActions: null,
      projectActions: null,
      isLoading: false,
      error: 'Network unavailable',
      refreshAll: async () => {},
      setSimulatedJourneyState: () => {},
    }
    renderAppLayout(['/project/home'], ['STUDENT'], journey)
    expect(screen.getAllByRole('alert').some((node) => node.textContent?.includes('Chưa tải được ngữ cảnh đồ án'))).toBe(true)
    expect(screen.queryByRole('link', { name: 'Tổng quan lộ trình' })).toBeNull()
  })

  it('keeps platform administration strictly isolated from academic governance', () => {
    renderAppLayout(['/admin/users'], ['ADMIN'])
    expect(screen.getByRole('link', { name: 'Quản trị tài khoản' })).toBeDefined()
    expect(screen.queryByRole('link', { name: 'Duyệt đề cương' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Tìm chức năng' }))
    expect(screen.getByRole('button', { name: /Kiểm toán & Quyền/ })).toBeDefined()
    expect(screen.getByRole('button', { name: /Thông báo/ })).toBeDefined()
    expect(screen.queryByRole('button', { name: /Duyệt đề cương/ })).toBeNull()
  })

  it('shows ACTIVE students the Option A execution, peer-contribution, and final-handover routes', () => {
    const journey: StudentJourneyContextValue = {
      journeyState: 'ACTIVE',
      profile: null,
      semester: null,
      period: null,
      team: null,
      project: { id: 1, status: 'ACTIVE' } as NonNullable<StudentJourneyContextValue['project']>,
      assignments: [],
      workflowContext: null,
      teamActions: null,
      projectActions: null,
      isLoading: false,
      error: null,
      refreshAll: async () => {},
      setSimulatedJourneyState: () => {},
    }
    renderAppLayout(['/project/home'], ['STUDENT'], journey)
    expect(screen.getByRole('link', { name: 'Tiến trình Chặng 1–3' }).getAttribute('href')).toBe('/project/stages')
    expect(screen.getByRole('link', { name: 'Đánh giá chéo Mốc 4' }).getAttribute('href')).toBe('/project/peer-contribution')
    expect(screen.getByRole('link', { name: 'Bàn giao cuối & FAP' }).getAttribute('href')).toBe('/project/final-handover')
    expect(screen.getByRole('link', { name: 'Kho tệp & Tham chiếu' }).getAttribute('href')).toBe('/project/files')
  })

  it('toggles desktop sidebar collapse via header button and Ctrl+B shortcut with localStorage persistence', () => {
    const { container } = renderAppLayout()
    const shell = container.querySelector('.collaboration-shell')
    expect(shell?.classList.contains('is-sidebar-collapsed')).toBe(false)

    const toggleBtn = screen.getByRole('button', { name: 'Thu gọn thanh điều hướng' })
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('true')
    fireEvent.click(toggleBtn)

    expect(shell?.classList.contains('is-sidebar-collapsed')).toBe(true)
    expect(window.localStorage.getItem('aipms.sidebar.collapsed')).toBe('1')
    expect(screen.getByRole('button', { name: 'Mở rộng thanh điều hướng' }).getAttribute('aria-expanded')).toBe('false')

    fireEvent.keyDown(window, { key: 'b', ctrlKey: true })
    expect(shell?.classList.contains('is-sidebar-collapsed')).toBe(false)
    expect(window.localStorage.getItem('aipms.sidebar.collapsed')).toBe('0')
  })

  it('dynamically collapses/expands sidebar via matchMedia listener unless user saved a manual preference', async () => {
    const originalMatchMedia = window.matchMedia
    let changeHandler: ((event: MediaQueryListEvent) => void) | null = null
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: (_type: string, cb: (event: MediaQueryListEvent) => void) => { changeHandler = cb },
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })) as unknown as typeof window.matchMedia

    try {
      const { container } = renderAppLayout()
      const shell = container.querySelector('.collaboration-shell')
      expect(shell?.classList.contains('is-sidebar-collapsed')).toBe(false)
      expect(changeHandler).not.toBeNull()

      changeHandler!({ matches: true } as MediaQueryListEvent)
      await waitFor(() => expect(shell?.classList.contains('is-sidebar-collapsed')).toBe(true))

      changeHandler!({ matches: false } as MediaQueryListEvent)
      await waitFor(() => expect(shell?.classList.contains('is-sidebar-collapsed')).toBe(false))

      fireEvent.click(screen.getByRole('button', { name: 'Thu gọn thanh điều hướng' }))
      expect(shell?.classList.contains('is-sidebar-collapsed')).toBe(true)

      changeHandler!({ matches: false } as MediaQueryListEvent)
      await waitFor(() => expect(shell?.classList.contains('is-sidebar-collapsed')).toBe(true))
    } finally {
      window.matchMedia = originalMatchMedia
    }
  })
})
