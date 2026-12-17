import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { AuthSessionContext, type AuthSessionContextValue } from '../../features/auth/context/auth-session-context'
import { clearExplicitLogout, isExplicitLogout } from '../../features/auth/utils/intended-destination'
import { AcademicWorkflowContext } from '../context/academic-workflow-context'
import { StudentJourneyContext, type StudentJourneyContextValue } from '../context/StudentJourneyContext'
import { Sidebar } from './Sidebar'

vi.mock('../../features/auth/components/SelfAvatarImage', () => ({ SelfAvatarImage: ({ initials }: { initials: string }) => <span>{initials}</span> }))

afterEach(() => {
  cleanup()
  clearExplicitLogout()
})

function mount(path = '/project/home', loading = false, roles: string[] = ['STUDENT'], projectStatus: string | null = 'ACTIVE') {
  const auth: AuthSessionContextValue = {
    session: {
      accessToken: 'unit-test',
      tokenType: 'Bearer',
      expiresAtUtc: '',
      refreshToken: '',
      refreshTokenExpiresAtUtc: '',
      user: {
        id: 1,
        fullName: roles.includes('DEPARTMENT_STAFF') ? 'Cán bộ Khoa' : roles.includes('LECTURER') ? 'Giảng viên' : roles.includes('ADMIN') ? 'Quản trị hệ thống' : 'Sinh viên kiểm thử',
        email: 'user@fpt.edu.vn',
        roles,
      },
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
    project: projectStatus ? ({ id: 1, status: projectStatus } as NonNullable<StudentJourneyContextValue['project']>) : null,
    assignments: [],
    workflowContext: null,
    teamActions: null,
    projectActions: null,
    isLoading: loading,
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
            <Sidebar isOpen={false} onClose={() => {}} />
          </MemoryRouter>
        </StudentJourneyContext.Provider>
      </AcademicWorkflowContext.Provider>
    </AuthSessionContext.Provider>,
  )
}

describe('Sidebar Option A balanced role navigation', () => {
  it('renders 14 balanced student links in 4 open groups without nested accordions or bottom utility clutter', () => {
    mount('/project/stages', false, ['STUDENT'], 'FinalSubmission')
    const nav = screen.getByRole('navigation', { name: 'Danh mục chức năng' })
    // Option A: clean flat open groups (zero collapsible accordion buttons)
    expect(nav.querySelectorAll('button[aria-expanded]')).toHaveLength(0)
    const groupHeadings = Array.from(nav.querySelectorAll('.sidebar-group-heading')).map((el) => el.textContent?.trim())
    expect(groupHeadings).toEqual([
      'Tổng quan & Hồ sơ',
      'Tiến độ & Thực thi',
      'Tài liệu & Minh chứng',
      'Đánh giá & Bàn giao',
    ])
    expect(nav.querySelectorAll('a[href]')).toHaveLength(14)
    expect(screen.getByRole('link', { name: 'Tổng quan lộ trình' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Nhóm, Hồ sơ & Cam kết' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Tiến trình Chặng 1–3' }).getAttribute('aria-current')).toBe('page')
    expect(screen.getByRole('link', { name: 'Công việc' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Cột mốc & Gantt' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Đánh giá chéo Mốc 4' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Bàn giao cuối & FAP' })).toBeDefined()
    // Retired duplicate /project/workspace, pre-ACTIVE topics/periods, and TopHeader utilities are not in ACTIVE sidebar
    expect(screen.queryByRole('link', { name: 'Phối hợp nhóm' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Danh mục đề tài' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Tin nhắn' })).toBeNull()
  })

  it('renders 6 balanced lecturer links in 2 open groups with /profile?tab=lecturer', () => {
    mount('/lecturer/inbox', false, ['LECTURER'])
    const nav = screen.getByRole('navigation', { name: 'Danh mục chức năng' })
    expect(nav.querySelectorAll('a[href]')).toHaveLength(6)
    expect(screen.getByRole('link', { name: 'Việc cần xử lý' }).getAttribute('aria-current')).toBe('page')
    expect(screen.getByRole('link', { name: 'Đồ án phụ trách' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Phản biện Chặng' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Đề xuất đề tài' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Lịch bận & Lịch .ics' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Hồ sơ & Hạn mức' }).getAttribute('href')).toBe('/profile?tab=lecturer')
  })

  it('renders 10 balanced department links in 3 open groups including 6-tab Academic Setup', () => {
    mount('/department/stage-reviews', false, ['DEPARTMENT_STAFF'])
    const nav = screen.getByRole('navigation', { name: 'Danh mục chức năng' })
    expect(nav.querySelectorAll('button[aria-expanded]')).toHaveLength(0)
    expect(nav.querySelectorAll('a[href]')).toHaveLength(10)
    const groupHeadings = Array.from(nav.querySelectorAll('.sidebar-group-heading')).map((el) => el.textContent?.trim())
    expect(groupHeadings).toEqual([
      'Điều hành & Sinh viên',
      'Đề tài & Phân công',
      'Chặng, Hội đồng & Cấu hình',
    ])
    expect(screen.getByRole('link', { name: 'Tổng quan & Danh mục' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Sinh viên & Nhóm' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Cấu hình Học vụ (6 Tab)' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Điều phối Chặng 1–3' }).getAttribute('aria-current')).toBe('page')
    expect(screen.getByRole('link', { name: 'Đề xuất Hội đồng (.xlsx)' })).toBeDefined()
  })

  it('renders 5 clean platform admin links isolated from academic governance menus', () => {
    mount('/admin/users', false, ['ADMIN'])
    const nav = screen.getByRole('navigation', { name: 'Danh mục chức năng' })
    expect(nav.querySelectorAll('a[href]')).toHaveLength(5)
    expect(screen.getByRole('link', { name: 'Quản trị tài khoản' }).getAttribute('aria-current')).toBe('page')
    expect(screen.getByRole('link', { name: 'Tổ chức & Bộ môn' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Học kỳ & Cổng FPTU' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Kiểm toán & Quyền' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Giám sát & Cờ AI' })).toBeDefined()
    expect(screen.queryByRole('link', { name: 'Duyệt đề cương' })).toBeNull()
  })

  it('shows navigation skeleton while student journey is loading', () => {
    mount('/project/home', true, ['STUDENT'])
    expect(screen.getByRole('status', { name: 'Đang tải điều hướng' })).toBeDefined()
  })

  it('sets aria-current="page" on merged/alias subroutes across roles', () => {
    mount('/supervisor/projects/7/workspace', false, ['LECTURER'])
    expect(screen.getByRole('link', { name: 'Đồ án phụ trách' }).getAttribute('aria-current')).toBe('page')
    cleanup()

    mount('/profile?tab=lecturer', false, ['LECTURER'])
    expect(screen.getByRole('link', { name: 'Hồ sơ & Hạn mức' }).getAttribute('aria-current')).toBe('page')
    cleanup()

    mount('/team', false, ['STUDENT'], 'ACTIVE')
    expect(screen.getByRole('link', { name: 'Nhóm, Hồ sơ & Cam kết' }).getAttribute('aria-current')).toBe('page')
    cleanup()

    mount('/project/gantt', false, ['STUDENT'], 'ACTIVE')
    expect(screen.getByRole('link', { name: 'Cột mốc & Gantt' }).getAttribute('aria-current')).toBe('page')
    cleanup()

    mount('/project/result', false, ['STUDENT'], 'ACTIVE')
    expect(screen.getByRole('link', { name: 'Bàn giao cuối & FAP' }).getAttribute('aria-current')).toBe('page')
  })

  it('surfaces /topics and /project/periods prominently in Group 1 for pre-ACTIVE students', () => {
    mount('/project/home', false, ['STUDENT'], null)
    const nav = screen.getByRole('navigation', { name: 'Danh mục chức năng' })
    const groupHeadings = Array.from(nav.querySelectorAll('.sidebar-group-heading')).map((el) => el.textContent?.trim())
    expect(groupHeadings).toEqual(['Tổng quan & Hồ sơ', 'Tài liệu & Minh chứng'])
    expect(screen.getByRole('link', { name: 'Danh mục đề tài' }).getAttribute('href')).toBe('/topics')
    expect(screen.getByRole('link', { name: 'Kỳ đăng ký đồ án' }).getAttribute('href')).toBe('/project/periods')
  })

  it('marks explicit logout and navigates cleanly to /login without state.from (T07)', async () => {
    const logoutSpy = vi.fn().mockResolvedValue(undefined)
    function LoginSpy() {
      const loc = useLocation()
      return <p data-testid="sidebar-login-state">{JSON.stringify(loc.state ?? null)}</p>
    }
    const auth: AuthSessionContextValue = {
      session: {
        accessToken: 'unit-test',
        tokenType: 'Bearer',
        expiresAtUtc: '',
        refreshToken: '',
        refreshTokenExpiresAtUtc: '',
        user: { id: 1, fullName: 'Sinh viên', email: 'sv@fpt.edu.vn', roles: ['STUDENT'] },
      },
      status: 'authenticated',
      error: null,
      login: async () => { throw new Error('unused') },
      logout: logoutSpy,
      refreshProfile: async () => {},
      restoreSession: async () => {},
    }
    render(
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
          <MemoryRouter initialEntries={['/profile']}>
            <Routes>
              <Route path="/login" element={<LoginSpy />} />
              <Route path="*" element={<Sidebar isOpen={false} onClose={() => {}} />} />
            </Routes>
          </MemoryRouter>
        </AcademicWorkflowContext.Provider>
      </AuthSessionContext.Provider>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Đăng xuất' }))
    expect(isExplicitLogout()).toBe(true)
    await waitFor(() => {
      expect(logoutSpy).toHaveBeenCalledTimes(1)
      expect(JSON.parse(screen.getByTestId('sidebar-login-state').textContent ?? 'null')).toEqual({ loggedOut: true })
    })
  })
})
