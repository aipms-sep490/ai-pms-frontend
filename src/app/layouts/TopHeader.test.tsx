import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AuthSessionContext, type AuthSessionContextValue } from '../../features/auth/context/auth-session-context'
import { AcademicWorkflowContext } from '../context/academic-workflow-context'
import { StudentJourneyContext, type StudentJourneyContextValue } from '../context/StudentJourneyContext'
import { assistantToggleEvent, chatDockToggleEvent } from '../../features/ai/assistant-dock-events'
import { TopHeader } from './TopHeader'

const mocks = vi.hoisted(() => ({
  getUnreadCount: vi.fn(),
  getNotifications: vi.fn(),
  getProjectExternalPortals: vi.fn(),
  chatUnread: 0,
  chatDenied: false,
}))

vi.mock('../../features/notifications/notifications-api', () => ({
  getUnreadCount: mocks.getUnreadCount,
  getNotifications: mocks.getNotifications,
  markNotificationRead: vi.fn(),
  markAllNotificationsRead: vi.fn(),
}))

vi.mock('../../services/api/external-portals.api', () => ({
  getProjectExternalPortals: mocks.getProjectExternalPortals,
}))

vi.mock('../../features/chat/ChatProvider', () => ({
  useChat: () => ({ unreadCount: mocks.chatUnread, chatDenied: mocks.chatDenied }),
}))

vi.mock('../../app/config/env', () => ({
  env: {
    academicAiAssistantEnabled: true,
    chatEnabled: true,
    isMockMode: false,
  },
}))

beforeEach(() => {
  mocks.chatUnread = 0
  mocks.chatDenied = false
  mocks.getUnreadCount.mockReset().mockResolvedValue(4)
  mocks.getNotifications.mockReset().mockResolvedValue({ items: [] })
  mocks.getProjectExternalPortals.mockReset().mockResolvedValue({
    flmUrl: 'https://flm.fpt.edu.vn/custom-course',
    eduNextUrl: 'https://fu-edunext.fpt.edu.vn/custom-slot',
    fapUrl: 'https://fap.fpt.edu.vn/custom-grade',
    flmLabel: 'FLM · Biểu mẫu chuẩn',
    eduNextLabel: 'EduNext · Nộp bản cuối',
    fapLabel: 'FAP · Điểm & Kết quả',
  })
})

afterEach(cleanup)

function renderHeader(path = '/project/home', projectId: number | null = 99) {
  const auth: AuthSessionContextValue = {
    session: {
      accessToken: 'token',
      tokenType: 'Bearer',
      expiresAtUtc: '',
      refreshToken: '',
      refreshTokenExpiresAtUtc: '',
      user: { id: 1, fullName: 'Nguyễn Minh', email: 'sv@fpt.edu.vn', roles: ['STUDENT'] },
    },
    status: 'authenticated',
    error: null,
    login: async () => { throw new Error('unused') },
    logout: async () => {},
    refreshProfile: async () => {},
    restoreSession: async () => {},
  }
  const journey: StudentJourneyContextValue = {
    journeyState: 'ACTIVE',
    profile: null,
    semester: null,
    period: null,
    team: null,
    project: projectId ? ({ id: projectId, status: 'ACTIVE' } as NonNullable<StudentJourneyContextValue['project']>) : null,
    assignments: [],
    workflowContext: null,
    teamActions: null,
    projectActions: null,
    isLoading: false,
    error: null,
    refreshAll: async () => {},
    setSimulatedJourneyState: () => {},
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
          <MemoryRouter initialEntries={[path]}>
            <TopHeader isMobileMenuOpen={false} onToggleMobileMenu={() => {}} />
          </MemoryRouter>
        </StudentJourneyContext.Provider>
      </AcademicWorkflowContext.Provider>
    </AuthSessionContext.Provider>,
  )
}

describe('TopHeader (V3 Unified Shell & Cổng FPTU Popover)', () => {
  it('opens Cổng FPTU popover with live project portal URLs and closes on Escape restoring focus', async () => {
    renderHeader('/project/home', 99)
    const trigger = screen.getByRole('button', { name: /Cổng FPTU/i })
    fireEvent.click(trigger)
    expect(trigger.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByRole('menu', { name: 'Liên kết cổng trường FPTU' })).toBeTruthy()

    await waitFor(() => {
      expect(mocks.getProjectExternalPortals).toHaveBeenCalledWith(99, expect.any(AbortSignal))
      expect(screen.getByRole('menuitem', { name: /FLM/i }).getAttribute('href')).toBe('https://flm.fpt.edu.vn/custom-course')
      expect(screen.getByRole('menuitem', { name: /EduNext/i }).getAttribute('href')).toBe('https://fu-edunext.fpt.edu.vn/custom-slot')
      expect(screen.getByRole('menuitem', { name: /FAP/i }).getAttribute('href')).toBe('https://fap.fpt.edu.vn/custom-grade')
    })

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('menu', { name: 'Liên kết cổng trường FPTU' })).toBeNull()
    expect(document.activeElement).toBe(trigger)
  })

  it('shows loading state while project URLs resolve and explicitly flags fallback when portal fetch fails', async () => {
    mocks.getProjectExternalPortals.mockRejectedValueOnce(new Error('offline'))
    renderHeader('/project/home', 99)
    fireEvent.click(screen.getByRole('button', { name: /Cổng FPTU/i }))
    expect(screen.getByText(/Đang tải đường dẫn cổng FPTU/)).toBeTruthy()
    expect(screen.queryByRole('menuitem', { name: /EduNext/i })).toBeNull()

    await waitFor(() => {
      expect(screen.getByText(/Chưa tải được cấu hình riêng — đang dùng địa chỉ mặc định FPTU/)).toBeTruthy()
      expect(screen.getByRole('menuitem', { name: /FLM/i }).getAttribute('href')).toBe('https://flm.fpt.edu.vn/')
      expect(screen.getByRole('menuitem', { name: /EduNext/i }).getAttribute('href')).toBe('https://fu-edunext.fpt.edu.vn/')
      expect(screen.getByRole('menuitem', { name: /FAP/i }).getAttribute('href')).toBe('https://fap.fpt.edu.vn/')
    })
  })

  it('serves default FPTU URLs immediately without loading state when outside project context', () => {
    renderHeader('/project/home', null)
    fireEvent.click(screen.getByRole('button', { name: /Cổng FPTU/i }))
    expect(screen.getByRole('menuitem', { name: /FLM/i }).getAttribute('href')).toBe('https://flm.fpt.edu.vn/')
    expect(screen.getByRole('menuitem', { name: /EduNext/i }).getAttribute('href')).toBe('https://fu-edunext.fpt.edu.vn/')
    expect(screen.getByRole('menuitem', { name: /FAP/i }).getAttribute('href')).toBe('https://fap.fpt.edu.vn/')
  })

  it('dispatches toggle events from icon-only Chat & AI utility buttons and renders lowered unread badge', async () => {
    mocks.chatUnread = 2
    const chatEvents = vi.fn()
    const aiEvents = vi.fn()
    window.addEventListener(chatDockToggleEvent, chatEvents)
    window.addEventListener(assistantToggleEvent, aiEvents)
    try {
      renderHeader('/project/home', 99)
      const chatBtn = screen.getByRole('button', { name: /Tin nhắn/i })
      const aiBtn = screen.getByRole('button', { name: /Trợ lý AI/i })
      expect(screen.getByRole('link', { name: 'Lịch tổng hợp' }).getAttribute('href')).toBe('/calendar')

      fireEvent.click(chatBtn)
      fireEvent.click(aiBtn)
      expect(chatEvents).toHaveBeenCalledTimes(1)
      expect(aiEvents).toHaveBeenCalledTimes(1)

      await waitFor(() => {
        const bell = screen.getByRole('button', { name: /4 chưa đọc/ })
        expect(bell.querySelector('.ws-icon-btn__badge')?.textContent).toBe('4')
      })
    } finally {
      window.removeEventListener(chatDockToggleEvent, chatEvents)
      window.removeEventListener(assistantToggleEvent, aiEvents)
    }
  })

  it('hides the TopHeader chat launcher when server denies chat access', () => {
    mocks.chatDenied = true
    renderHeader('/project/home', 99)
    expect(screen.queryByRole('button', { name: /Tin nhắn/i })).toBeNull()
  })
})
