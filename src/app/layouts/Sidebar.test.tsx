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

describe('Sidebar grouped role navigation with V5.2 screens', () => {
  it('renders 5 collapsible student groups with full execution + V5.2 links and supports toggling groups', () => {
    mount('/project/stages', false, ['STUDENT'], 'FinalSubmission')
    const groupButtons = screen.getByRole('navigation', { name: 'Danh mục chức năng' }).querySelectorAll('button[aria-expanded]')
    expect(groupButtons).toHaveLength(5)
    expect(screen.getByRole('link', { name: 'Phối hợp nhóm' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Tiến trình các Chặng' }).getAttribute('aria-current')).toBe('page')
    expect(screen.getByRole('link', { name: 'Công việc' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Đánh giá chéo nội bộ' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Bàn giao cuối — EduNext' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Kết quả — FAP' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Thành viên nhóm' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Tin nhắn' })).toBeDefined()

    // Collapse group 2 and confirm its link hides
    const workGroup = screen.getByRole('button', { name: /2\. Thực thi công việc/i })
    fireEvent.click(workGroup)
    expect(workGroup.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByRole('link', { name: 'Công việc' })).toBeNull()
  })

  it('renders full lecturer navigation including Mentor, Stage Reviews, Topics & Schedule, and Profile', () => {
    mount('/lecturer/inbox', false, ['LECTURER'])
    expect(screen.getByRole('link', { name: 'Việc cần xử lý' }).getAttribute('aria-current')).toBe('page')
    expect(screen.getByRole('link', { name: 'Đồ án hướng dẫn' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Cố vấn chuyên ngành' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Phản biện Chặng' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Đề xuất đề tài' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Lịch bận cá nhân' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Hồ sơ giảng viên' })).toBeDefined()
  })

  it('renders 4 collapsible department groups including all original features and 4 Dev 1 V5.2 screens', () => {
    mount('/department/stage-reviews', false, ['DEPARTMENT_STAFF'])
    const groupButtons = screen.getByRole('navigation', { name: 'Danh mục chức năng' }).querySelectorAll('button[aria-expanded]')
    expect(groupButtons).toHaveLength(4)
    expect(screen.getByRole('link', { name: 'Quản lý sinh viên' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Nhập sinh viên & Ghép nhóm' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Cấu hình học vụ & Cổng FPTU' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Tổ chức Phiên Chặng 1–3' }).getAttribute('aria-current')).toBe('page')
    expect(screen.getByRole('link', { name: 'Đề xuất Hội đồng bảo vệ' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Danh mục đồ án' })).toBeDefined()
  })

  it('renders platform admin links isolated from academic governance menus', () => {
    mount('/admin/users', false, ['ADMIN'])
    expect(screen.getByRole('link', { name: 'Quản trị tài khoản' }).getAttribute('aria-current')).toBe('page')
    expect(screen.getByRole('link', { name: 'Tổ chức & Bộ môn' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Học kỳ nền tảng' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Kiểm toán & Ma trận quyền' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Giám sát hệ thống AI' })).toBeDefined()
    expect(screen.queryByRole('link', { name: 'Duyệt đề cương' })).toBeNull()
  })

  it('shows navigation skeleton while student journey is loading', () => {
    mount('/project/home', true, ['STUDENT'])
    expect(screen.getByRole('status', { name: 'Đang tải điều hướng' })).toBeDefined()
  })

  it('sets aria-current="page" on alias subroutes like /supervisor/projects/7/workspace', () => {
    mount('/supervisor/projects/7/workspace', false, ['LECTURER'])
    expect(screen.getByRole('link', { name: 'Đồ án hướng dẫn' }).getAttribute('aria-current')).toBe('page')
  })

  it('orders Hồ sơ & Đề tài ahead of Nghiệm thu & Kết quả for pre-ACTIVE students', () => {
    mount('/project/home', false, ['STUDENT'], null)
    const groupButtons = Array.from(
      screen.getByRole('navigation', { name: 'Danh mục chức năng' }).querySelectorAll('button[aria-expanded]'),
    ).map((btn) => btn.textContent ?? '')
    expect(groupButtons).toHaveLength(2)
    expect(groupButtons[0]).toContain('Hồ sơ & Đề tài')
    expect(groupButtons[1]).toContain('Nghiệm thu & Kết quả')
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
